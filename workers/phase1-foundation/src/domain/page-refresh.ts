// Owns refreshing one live page after a deploy: the page is drawn again by the code that is deployed now, from the content its own
// live publication recorded (page_publications.snapshot_json), so guests get the new code and nothing else. Whatever the owner
// saved but did not publish stays unpublished: menu and page edits, the logo, cover, palette and page style, the visitor Wi-Fi form
// and the loyalty line. That holds for a page of any age, because the draft is never read.
// A page that comes out the same is left as it is. A new version shares the old one's photos, menu file and Wi-Fi code file, so a
// cleanup of old versions must keep every file a kept manifest names.
// Also takes one refresh back. Excludes which pages, in what order and when to stop (page-refresh-run.ts).
import type { D1PreparedStatement, Fetcher } from "@cloudflare/workers-types";
import type { BusinessProfileViewModel } from "../profile-ui/profile-view-model";
import { getProfileTemplate } from "../profile-templates";
import type { PublishedCatalog } from "./catalog";
import { sha256Hex } from "./digests";
import { DomainError } from "./errors";
import { presentationOf } from "./profile-presentation";
import { queueStaticPageStatement, refreshStaticPage, storeSharedStaticFiles } from "./public-static-host";
import { d1Manifest, type PublicationEnvironment } from "./publication";
import { applyPageFacts, renderLivePages } from "./publication-page-facts";
import { languagePageManifest, storeLanguagePage, type RenderedPage } from "./publication-pages";
import { writeAndVerify } from "./publication-media/derivatives";
import { readPublishPage, type PageRow } from "./publication-reads";
import { readFullManifest, rollbackPublication } from "./publication-rollback";
import { assetsSource, missingSiteFiles, storeSiteAssets } from "./publication-site-assets";
import { liveOffersOf } from "./schedule-effects";

export const REFRESH_OPERATION = "publication.refresh";
export const REFRESH_UNDO_OPERATION = "publication.refresh_undo";

export type RefreshOutcome =
  /** `staticSynced` false: the new version is live in D1, but its guest files were not written yet (the cron finishes them). */
  | { result: "refreshed"; publicationId: string; previousPublicationId: string; staticSynced: boolean }
  | { result: "unchanged"; staticSynced: boolean }
  | { result: "skipped"; reason: "not_live" | "old_version" }
  /** The page was published, or the run was stopped, while the new version was being made. Nothing was changed. */
  | { result: "raced" };

interface LiveRow {
  id: string; version: number; snapshot_json: string; manifest_json: string | null; html_sha256: string;
  manifest_key: string | null; manifest_sha256: string | null; manifest_bytes: number | null;
}
interface Snapshot extends Record<string, unknown> {
  orderHoursOn?: number;
  presentation: ReturnType<typeof presentationOf>;
  profile: BusinessProfileViewModel;
  catalog: PublishedCatalog | null;
}
interface Artifact { key: string; contentType: string; byteLength: number; sha256: string }

/** `books`: the caller's own statements for this outcome, written in the same batch as the page's pointer. The first must change a row,
 *  or the whole refresh is given up (a run that was stopped meanwhile). */
export async function refreshPageFromLive(env: PublicationEnvironment, input: { businessId: string; pageId: string; actorId: string },
  books: (made: { publicationId: string; previousPublicationId: string }) => D1PreparedStatement[]): Promise<RefreshOutcome> {
  const [page, live] = await Promise.all([readPublishPage(env.DB, input.businessId, input.pageId), env.DB.prepare(`SELECT pub.id, pub.version,
      pub.snapshot_json, pub.manifest_json, pub.html_sha256, pub.manifest_key, pub.manifest_sha256, pub.manifest_bytes
    FROM business_pages p JOIN page_publications pub ON pub.id = p.published_publication_id WHERE p.id = ? AND p.business_id = ?`)
    .bind(input.pageId, input.businessId).first<LiveRow>()]);
  if (!page?.publishable || !live) return { result: "skipped", reason: "not_live" };
  if (page.published_publication_id !== live.id) return { result: "raced" };
  const snapshot = readSnapshot(live.snapshot_json);
  const template = getProfileTemplate(page.template_id);
  if (!snapshot || !template || !live.manifest_key || !live.manifest_sha256 || live.manifest_bytes === null) return { result: "skipped", reason: "old_version" };

  const next = withPageFacts(snapshot, page);
  const version = page.publication_version + 1;
  const manifestPrefix = `publications/${page.business_id}/${page.id}/v${version}`;
  const { primary, second } = await renderLivePages(env, template, page, { profile: next.profile, catalog: next.catalog,
    siteTemplate: next.presentation.siteTemplate ?? null, manifestPrefix });
  for (const made of second ? [primary, second] : [primary]) {
    const fault = pageFault(made, next.catalog);
    if (fault) throw new DomainError(fault, 422);
  }
  const shown = JSON.parse(live.manifest_json ?? "{}") as { languagePage?: { language: string; sha256: string } | null };
  if (primary.sha256 === live.html_sha256 && second?.sha256 === shown.languagePage?.sha256 && second?.language === shown.languagePage?.language) {
    // Its waiter and free-item pages are drawn by the deployed code too, so they are compared, and written only when they differ.
    await storeSharedStaticFiles(env, assetsSource(env.ASSETS)).catch(() => []);
    return { result: "unchanged", staticSynced: await refreshStaticPage(env, page.id, primary, false) };
  }

  const old = await readFullManifest(env.PUBLIC_OUTPUT, live.manifest_key, live.manifest_sha256, live.manifest_bytes) as
    ({ artifacts?: Artifact[]; media?: unknown[]; catalog?: unknown } & Record<string, unknown>) | null;
  if (!old) throw new DomainError("publication_manifest_integrity_failed", 502);
  const publicationId = crypto.randomUUID();
  const htmlKey = `${manifestPrefix}/${primary.sha256}.html`;
  const language = languagePageManifest(primary.files, second);
  const manifest = { ...old, publicationId, version,
    artifacts: [
      { key: htmlKey, contentType: "text/html; charset=utf-8", byteLength: primary.bytes.byteLength, sha256: primary.sha256 },
      ...(old.artifacts ?? []).filter((entry) => entry.key.includes("/wifi-qr/")),
      ...primary.files.map((file) => ({ key: file.key, contentType: file.contentType, byteLength: file.bytes.byteLength, sha256: file.sha256 })),
      ...language.artifacts,
    ],
    languagePage: language.languagePage };
  await storeSiteAssets(env.PUBLIC_OUTPUT, primary.files);
  await storeSharedStaticFiles(env, assetsSource(env.ASSETS));
  await writeAndVerify(env.PUBLIC_OUTPUT, htmlKey, primary.bytes, primary.sha256, "text/html; charset=utf-8");
  await storeLanguagePage(env.PUBLIC_OUTPUT, second);
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest));
  const manifestSha = await sha256Hex(manifestBytes);
  const manifestKey = `${manifestPrefix}/${manifestSha}.json`;
  await writeAndVerify(env.PUBLIC_OUTPUT, manifestKey, manifestBytes, manifestSha, "application/json");

  const now = new Date().toISOString();
  // D1 goes on after an update that changes no row, so a failed constraint takes the whole batch back.
  const orNothing = env.DB.prepare("INSERT INTO page_publications (page_id) SELECT NULL WHERE changes() = 0");
  const [claim, ...rest] = books({ publicationId, previousPublicationId: live.id });
  try {
    await env.DB.batch([
      // created_at stays the old one: it says how fresh the content is, and the owner's "not published yet" notes compare the loyalty
      // program and the Wi-Fi form with it (page-behind.ts). verified_at is when this version was made.
      env.DB.prepare(`INSERT INTO page_publications (id, page_id, business_id, version, snapshot_json, manifest_json, html_key, html_sha256,
          html_bytes, manifest_key, manifest_sha256, manifest_bytes, catalog_revision, verified_at, created_at)
        SELECT ?, pub.page_id, pub.business_id, ?, ?, ?, ?, ?, ?, ?, ?, ?, pub.catalog_revision, ?, pub.created_at
        FROM business_pages p JOIN page_publications pub ON pub.id = p.published_publication_id JOIN businesses b ON b.id = p.business_id
        WHERE p.id = ? AND pub.id = ? AND p.publication_version = ? AND p.availability_state != 'takedown' AND p.deleted_at IS NULL AND b.status = 'active'`)
        .bind(publicationId, version, JSON.stringify(next), JSON.stringify(d1Manifest(manifest)), htmlKey, primary.sha256, primary.bytes.byteLength,
          manifestKey, manifestSha, manifestBytes.byteLength, now, page.id, live.id, page.publication_version),
      orNothing,
      env.DB.prepare(`UPDATE business_pages SET published_publication_id = ?, publication_version = ?, updated_at = ?
        WHERE id = ? AND published_publication_id = ? AND publication_version = ?`)
        .bind(publicationId, version, now, page.id, live.id, page.publication_version),
      orNothing,
      ...(claim ? [claim, orNothing] : []),
      ...rest,
      // The photos are the same and only the live version's rows are ever read, so they move with it: a refresh leaves none behind.
      env.DB.prepare("UPDATE publication_media SET publication_id = ? WHERE publication_id = ?").bind(publicationId, live.id),
      env.DB.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
        VALUES (?, ?, ?, ?, 'publication', ?, 'succeeded', ?, ?)`)
        .bind(crypto.randomUUID(), input.actorId, REFRESH_OPERATION, page.business_id, publicationId,
          JSON.stringify({ pageId: page.id, version, from: live.version }), now),
      queueStaticPageStatement(env.DB, page.id, now),
    ]);
  } catch (error) {
    if (error instanceof Error && error.message.includes("NOT NULL constraint failed: page_publications.page_id")) return { result: "raced" };
    throw error;
  }
  return { result: "refreshed", publicationId, previousPublicationId: live.id, staticSynced: await refreshStaticPage(env, page.id, primary) };
}

/** Puts back the version a refresh replaced. False when the page has moved on since (its owner published): that newer version stays. */
export async function undoPageRefresh(env: PublicationEnvironment, input: {
  runId: string; businessId: string; pageId: string; actorId: string; publicationId: string; previousPublicationId: string;
}, alongside: D1PreparedStatement[]): Promise<boolean> {
  const current = await env.DB.prepare(`SELECT pub.id, pub.version FROM business_pages p JOIN page_publications pub ON pub.id = p.published_publication_id
    WHERE p.id = ?`).bind(input.pageId).first<{ id: string; version: number }>();
  if (current?.id !== input.publicationId) return false;
  const operationId = `page-refresh-undo:${input.runId}:${input.pageId}`;
  try {
    await rollbackPublication(env, { actorId: input.actorId, businessId: input.businessId, pageId: input.pageId,
      publicationId: input.previousPublicationId, expectedVersion: current.version, operationId, idempotencyKey: operationId },
    { auditOperation: REFRESH_UNDO_OPERATION, alongside: [...alongside, env.DB.prepare(`UPDATE publication_media SET publication_id = ?1 WHERE publication_id = ?2
      AND EXISTS (SELECT 1 FROM business_pages WHERE id = ?3 AND published_publication_id = ?1)`)
      .bind(input.previousPublicationId, input.publicationId, input.pageId)] });
    return true;
  } catch (error) {
    if (error instanceof DomainError && error.code === "revision_conflict") return false;
    throw error;
  }
}

/** Site files are the same for every page, so one run reads each of them once. */
export function rememberedAssets(assets: Fetcher | undefined): Fetcher | undefined {
  if (!assets) return undefined;
  const read = new Map<string, Promise<{ status: number; bytes: ArrayBuffer }>>();
  return { fetch: async (address: string) => {
    const found = read.get(address) ?? assets.fetch(address).then(async (response) => ({ status: response.status, bytes: await response.arrayBuffer() }));
    read.set(address, found);
    found.catch(() => read.delete(address));
    const { status, bytes } = await found;
    return new Response(bytes, { status });
  } } as unknown as Fetcher;
}

function readSnapshot(json: string): Snapshot | null {
  const value = JSON.parse(json) as Partial<Snapshot>;
  return value.profile && value.presentation?.palette?.primary && value.presentation.preset?.id ? { catalog: null, ...value } as Snapshot : null;
}

/** The recorded content with what the plan, the clock and the code add to it worked out again. The clock is the publish's own, so a page
 *  whose code did not change comes out the same to the byte. */
function withPageFacts(snapshot: Snapshot, page: PageRow): Snapshot {
  const profile = { ...snapshot.profile };
  profile.pageTimeZone ??= page.timezone ?? "Africa/Cairo";
  const publishedAt = (profile.orderPlan as { at?: number } | null | undefined)?.at;
  applyPageFacts(profile, page, { now: publishedAt ? new Date(publishedAt) : new Date(), orderHoursOn: snapshot.orderHoursOn === 1 });
  const { preset, palette, siteTemplate } = snapshot.presentation;
  const presentation = presentationOf({ businessTypePresetId: preset.id, orderModes: (profile as { orderModes?: unknown }).orderModes },
    { siteTemplateId: siteTemplate ?? null }, palette);
  profile.presentation = presentation;
  if (snapshot.catalog) profile.liveOffers = liveOffersOf(snapshot.catalog);
  return { ...snapshot, presentation, profile };
}

/** Why the new page must not go live, or null: it is cut short, names a site file the deployment lacks, or its data lost a menu item. */
function pageFault(made: RenderedPage, catalog: PublishedCatalog | null): string | null {
  const html = new TextDecoder().decode(made.bytes);
  if (!html.trimEnd().endsWith("</html>")) return "refresh_page_incomplete";
  if (missingSiteFiles(html, made.files).length > 0) return "refresh_site_file_missing";
  const block = /<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!block) return "refresh_page_data_missing";
  try {
    const data = JSON.parse(block) as { catalog?: { products?: Array<{ id: string }> } };
    const shown = new Set((data.catalog?.products ?? []).map((product) => product.id));
    return (catalog?.products ?? []).every((product) => shown.has(product.id)) ? null : "refresh_menu_item_missing";
  } catch { return "refresh_page_data_missing"; }
}

import type { D1Database, R2Bucket } from "../../index";
import type { PublicationManifestMediaV1, PublicationManifestV1, RendererMediaReference } from "../../publication-contracts";
import { serializeContactVCard } from "../contact/vcard";
import { hashSerializedManifest, sha256Hex, verifyPublicationManifest } from "../manifest";
import { renderPublicationHtml } from "../renderer";
import type { PublicationSnapshotInput } from "../../publication-snapshot";
import { defaultProfilePaletteId } from "../../../../../src/lib/business/profile-registry";

type ActivePublicationRow = {
  page_id: string;
  business_id: string;
  publication_id: string;
  publication_version: number;
  snapshot_json: string;
  artifact_key: string;
  manifest_json: string;
  manifest_sha256: string;
};

type SlugRow = { page_id: string; slug: string; kind: "canonical" | "alias" };

export type PagesExportPublication = {
  pageId: string;
  active: true;
  canonicalSlug: string;
  aliasSlugs: readonly string[];
  html: string;
  contactVcf?: string;
};

export type ActivePagesExport = {
  publications: readonly PagesExportPublication[];
  recoveryHtml: string;
};

/** Reads and verifies only active publications before producing static Pages input records. */
export async function buildActivePagesExport(input: {
  db: D1Database;
  publicMedia: R2Bucket;
  businessId?: string;
  mediaBaseUrl?: string;
  webAnalyticsToken?: string;
}): Promise<ActivePagesExport> {
  const businessFilter = input.businessId ? " AND p.business_id = ?" : "";
  const activeRows = await input.db.prepare(`SELECT p.id AS page_id, p.business_id,
      pp.id AS publication_id, pp.version AS publication_version, pp.snapshot_json,
      pp.artifact_key, pp.manifest_json, pp.manifest_sha256
    FROM business_pages p
    JOIN page_publications pp ON pp.id = p.published_publication_id AND pp.page_id = p.id
    WHERE p.is_active = 1 AND p.published_publication_id IS NOT NULL${businessFilter}
    ORDER BY p.business_id, p.page_type, p.id`)
    .bind(...(input.businessId ? [input.businessId] : [])).all<ActivePublicationRow>();
  if (!activeRows.success) throw new Error("pages_export_active_publications_unavailable");
  const rows = activeRows.results ?? [];
  if (!rows.length) return { publications: [], recoveryHtml: unavailablePagesHtml() };

  const slugRows = await input.db.prepare(`SELECT s.page_id, s.slug, s.kind
    FROM slug_registry s
    JOIN business_pages p ON p.id = s.page_id
    WHERE p.is_active = 1 AND p.published_publication_id IS NOT NULL${businessFilter}
      AND s.kind IN ('canonical', 'alias')
    ORDER BY p.business_id, s.page_id, CASE s.kind WHEN 'canonical' THEN 0 ELSE 1 END, s.slug`)
    .bind(...(input.businessId ? [input.businessId] : [])).all<SlugRow>();
  if (!slugRows.success) throw new Error("pages_export_slugs_unavailable");

  const slugsByPage = groupSlugs(slugRows.results ?? []);
  const publications = await Promise.all(rows.map(async (row) => {
    if (input.businessId && row.business_id !== input.businessId) throw new Error("pages_export_business_mismatch");
    const slugs = slugsByPage.get(row.page_id);
    if (!slugs?.canonical || !slugs.aliases.length) {
      if (!slugs?.canonical) throw new Error(`pages_export_canonical_slug_missing:${row.page_id}`);
    }

    const snapshot = parseSnapshot(row.snapshot_json, row.page_id, row.business_id);
    const manifest = await parseAndVerifyManifest(row, input.publicMedia, input.mediaBaseUrl);
    const mediaReferences = rendererReferences(manifest.media);
    const pageSnapshot: PublicationSnapshotInput = {
      ...snapshot,
      page: { ...snapshot.page, slug: slugs.canonical, has_menu: getHasMenu(snapshot.page) },
    };
    const html = renderPublicationHtml(pageSnapshot, {
      mediaBaseUrl: input.mediaBaseUrl,
      mediaReferences,
      webAnalyticsToken: input.webAnalyticsToken,
    });
    const contactVcf = buildPublishedContactVCard(snapshot);
    return {
      pageId: row.page_id,
      active: true as const,
      canonicalSlug: slugs.canonical,
      aliasSlugs: slugs.aliases,
      html,
      ...(contactVcf ? { contactVcf } : {}),
    };
  }));

  return { publications, recoveryHtml: unavailablePagesHtml() };
}

/** Verifies and exports the complete active static Pages corpus across businesses. */
export function buildAllBusinessPagesExport(input: {
  db: D1Database;
  publicMedia: R2Bucket;
  mediaBaseUrl?: string;
  webAnalyticsToken?: string;
}): Promise<ActivePagesExport> {
  return buildActivePagesExport(input);
}

async function parseAndVerifyManifest(
  row: ActivePublicationRow,
  publicMedia: R2Bucket,
  mediaBaseUrl?: string,
): Promise<PublicationManifestV1> {
  let parsed: unknown;
  try { parsed = JSON.parse(row.manifest_json); }
  catch { throw new Error(`pages_export_manifest_malformed:${row.publication_id}`); }
  if (!isManifest(parsed, row)) throw new Error(`pages_export_manifest_identity_mismatch:${row.publication_id}`);

  const canonical = await hashSerializedManifest(parsed);
  const storedHash = await sha256Hex(new TextEncoder().encode(row.manifest_json));
  if (canonical.manifestJson !== row.manifest_json || storedHash !== row.manifest_sha256 || canonical.manifestSha256 !== row.manifest_sha256) {
    throw new Error(`pages_export_manifest_hash_mismatch:${row.publication_id}`);
  }
  if (row.artifact_key !== parsed.html.key) throw new Error(`pages_export_artifact_key_mismatch:${row.publication_id}`);

  const references = rendererReferences(parsed.media);
  await verifyPublicationManifest(publicMedia, parsed, references, mediaBaseUrl);
  return parsed;
}

function rendererReferences(media: readonly PublicationManifestMediaV1[]): RendererMediaReference[] {
  const references: RendererMediaReference[] = [];
  for (const item of media) {
    if (!item.sourceMediaIds.length) throw new Error(`pages_export_media_source_missing:${item.key}`);
    for (const sourceMediaId of item.sourceMediaIds) {
      references.push({
        sourceMediaId,
        slot: sourceMediaId,
        publicKey: item.key,
        ...(item.width !== undefined && item.height !== undefined ? { width: item.width, height: item.height } : {}),
      });
    }
  }
  return references;
}

function groupSlugs(rows: readonly SlugRow[]): Map<string, { canonical: string; aliases: string[] }> {
  const groups = new Map<string, { canonical: string; aliases: string[] }>();
  for (const row of rows) {
    if (!row.page_id || !row.slug || (row.kind !== "canonical" && row.kind !== "alias")) {
      throw new Error("pages_export_slug_row_malformed");
    }
    const group = groups.get(row.page_id) ?? { canonical: "", aliases: [] };
    if (row.kind === "canonical") {
      if (group.canonical) throw new Error(`pages_export_multiple_canonical_slugs:${row.page_id}`);
      group.canonical = row.slug;
    } else {
      group.aliases.push(row.slug);
    }
    groups.set(row.page_id, group);
  }
  return groups;
}

function parseSnapshot(value: string, pageId: string, businessId: string): PublicationSnapshotInput {
  let parsed: unknown;
  try { parsed = JSON.parse(value); }
  catch { throw new Error(`pages_export_snapshot_malformed:${pageId}`); }
  if (!isRecord(parsed) || !isRecord(parsed.page) || !isRecord(parsed.business)
      || parsed.page.id !== pageId || parsed.page.businessId !== businessId || parsed.business.id !== businessId
      || typeof parsed.page.hasMenu !== "boolean" || !Array.isArray(parsed.sections)) {
    throw new Error(`pages_export_snapshot_identity_mismatch:${pageId}`);
  }
  const page = { ...parsed.page, paletteId: parsed.page.paletteId ?? defaultProfilePaletteId };
  return { ...parsed, page } as PublicationSnapshotInput;
}

function buildPublishedContactVCard(snapshot: PublicationSnapshotInput): string | undefined {
  const snapshotWithPublishedContact = snapshot as PublicationSnapshotInput & { contact?: unknown };
  const contact = isRecord(snapshotWithPublishedContact.contact)
    ? snapshotWithPublishedContact.contact
    : snapshot.contactProjection;
  if (!isRecord(contact) || contact.version !== 1 || contact.enabled !== true || contact.showDownloadLink === false) return undefined;
  return serializeContactVCard(contact) ?? undefined;
}

function getHasMenu(page: Record<string, unknown>): boolean {
  if (typeof page.hasMenu === "boolean") return page.hasMenu;
  if (typeof page.has_menu === "boolean") return page.has_menu;
  throw new Error("pages_export_menu_flag_missing");
}

function isManifest(value: unknown, row: ActivePublicationRow): value is PublicationManifestV1 {
  if (!isRecord(value) || value.version !== 1 || value.publicationId !== row.publication_id
      || value.publicationVersion !== row.publication_version || !Array.isArray(value.media)
      || !isRecord(value.html) || value.html.kind !== "html" || typeof value.html.key !== "string") return false;
  if (typeof value.candidateId !== "string" || !value.candidateId) return false;
  return value.media.every((item) => isRecord(item) && item.kind === "media" && typeof item.key === "string"
    && typeof item.sha256 === "string" && typeof item.byteLength === "number" && typeof item.contentType === "string"
    && Array.isArray(item.sourceMediaIds) && item.sourceMediaIds.every((id) => typeof id === "string")
    && ((item.width === undefined && item.height === undefined)
      || (Number.isSafeInteger(item.width) && Number(item.width) > 0 && Number.isSafeInteger(item.height) && Number(item.height) > 0)));
}

export function unavailablePagesHtml(): string {
  return "<!doctype html><html lang=\"en\" dir=\"ltr\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"color-scheme\" content=\"light\"><title>NexTap | Profile unavailable</title><style>body{margin:0;background:#f5f7f6;color:#182b30;font:16px/1.6 system-ui,sans-serif}main{max-width:720px;margin:auto;min-height:100vh;padding:24px;background:#fff}a{color:#126b5b}</style></head><body><main><p>NexTap</p><h1>Profile unavailable</h1><p>This profile is not available.</p></main></body></html>";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

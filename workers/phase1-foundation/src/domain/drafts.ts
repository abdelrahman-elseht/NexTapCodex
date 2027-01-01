// Owns draft section persistence and media-reference updates; excludes route authorization and profile-view field semantics.
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { COUNTED_IMAGE_SQL, UNCOUNTED_IMAGE_KEYS, assertImageLimit, getEntitlements, requireBusinessFeature } from "./entitlements";
import { validateProfileQuickActions, type QuickActionsPerRow } from "./profile-quick-actions";
import { validateVodafoneCashNumber } from "./profile-vodafone-cash";
import { validateProfileContacts, withStoredPayments } from "./profile-contacts";
import { validateProfileVisitorSettings } from "./profile-visitor-settings";
import { validateOrderCharges } from "./order-charges";
import { validateOrderDeals, validateOrderDealsBestOnly } from "./order-deals";
import { validateProfileSectionLists } from "../profile-ui/profile-sections";
import { validateProfileContentFields, validateProfileRatings, validateProfileSocialHandles } from "./profile-validation";
import { validateProfileTranslations } from "./profile-translations";
import { validateProfileLabels } from "./profile-labels";
import { validateProfileCtas } from "./profile-cta";
import { contentPrint } from "./content-print";

type SectionUpdate = { pageId: string; businessId: string; sectionKind: string; content: unknown; expectedRevision: number; actorId: string; ownerOnlyFieldsLocked?: boolean; after?: string[] | undefined;
  /** The part of the stored content the `after` prints were taken of; the whole of it when not given. */
  printed?: ((stored: Record<string, unknown>) => unknown) | undefined;
  /** A second part an `after` print may have been taken of: what another of this phone's writes leaves stored. */
  alsoPrinted?: ((stored: Record<string, unknown>) => unknown) | undefined };

/** `after`: prints of the same phone's saves, sent from `expectedRevision`, that had not answered when this one left (the
 *  page was closing). This one is taken whether they landed or not, and still refused when the page was saved by anyone else. */
export async function updateSection(db: D1Database, input: SectionUpdate): Promise<number> {
  // One of the earlier saves may land between this one's read and its write: read again, once for each.
  for (let again = input.after?.length ?? 0; ; again -= 1) {
    try {
      return await writeSection(db, input);
    } catch (error) {
      if (again <= 0 || !(error instanceof DomainError) || error.status !== 409) throw error;
    }
  }
}

async function writeSection(db: D1Database, input: SectionUpdate): Promise<number> {
  if (input.sectionKind === "profile-view") {
    if (!input.content || typeof input.content !== "object" || Array.isArray(input.content)) throw new DomainError("invalid_profile_view", 422);
    validateProfileSectionLists(input.content as { sectionOrder?: unknown; hiddenSections?: unknown });
    validateProfileQuickActions(input.content);
    validateProfileRatings(input.content);
    validateProfileSocialHandles(input.content);
    validateProfileContentFields(input.content);
    validateVodafoneCashNumber(input.content);
    validateProfileContacts(input.content);
    validateProfileVisitorSettings(input.content);
    validateProfileTranslations(input.content);
    validateProfileLabels(input.content);
    validateProfileCtas(input.content);
    if (input.content && typeof input.content === "object") {
      validateOrderCharges((input.content as { orderCharges?: unknown }).orderCharges);
      validateOrderDeals((input.content as { orderDeals?: unknown }).orderDeals);
      validateOrderDealsBestOnly((input.content as { orderDealsBestOnly?: unknown }).orderDealsBestOnly);
    }
  }
  const page = await db.prepare("SELECT draft_revision FROM business_pages WHERE id = ? AND business_id = ? AND deleted_at IS NULL")
    .bind(input.pageId, input.businessId).first<{ draft_revision: number }>();
  if (!page) throw new DomainError("page_not_found", 404);
  const ahead = page.draft_revision - input.expectedRevision;
  if (ahead !== 0 && !(ahead > 0 && ahead <= (input.after?.length ?? 0))) throw new DomainError("revision_conflict", 409);
  const section = await db.prepare("SELECT content_json FROM page_sections WHERE page_id = ? AND section_kind = ?")
    .bind(input.pageId, input.sectionKind).first<{ content_json: string }>();
  if (!section) throw new DomainError("section_not_found", 404);
  if (ahead > 0) {
    // What is stored must be one of those earlier saves, or someone else saved.
    const stored = JSON.parse(section.content_json) as Record<string, unknown>;
    const known = [input.printed ? input.printed(stored) : stored, ...(input.alsoPrinted ? [input.alsoPrinted(stored)] : [])];
    if (!known.some((part) => input.after!.includes(contentPrint(part)))) throw new DomainError("revision_conflict", 409);
    input = { ...input, expectedRevision: page.draft_revision };
  }
  if (input.ownerOnlyFieldsLocked && input.sectionKind === "profile-view") input = { ...input, content: withStoredOwnerFields(input.content, section.content_json) };
  if (input.sectionKind === "profile-view") await refuseAddedDeals(db, input.businessId, input.content, section.content_json);

  const now = new Date().toISOString();
  const references = collectMediaReferences(input.content);
  const referenceStatements = await sectionReferenceStatements(db, input, references, section.content_json);
  const results = await db.batch([
    // A page saved since it was read makes the revision NULL, which fails the whole batch: the statements after this one
    // are fenced on the new revision, which that other save has just reached.
    db.prepare(`UPDATE business_pages SET draft_revision = CASE WHEN draft_revision = ? THEN draft_revision + 1 END, updated_at = ?
      WHERE id = ? AND business_id = ? AND EXISTS (
        SELECT 1 FROM page_sections WHERE page_id = ? AND section_kind = ?
      )`).bind(input.expectedRevision, now, input.pageId, input.businessId, input.pageId, input.sectionKind),
    ...referenceStatements,
    db.prepare(`UPDATE page_sections SET content_json = ?, revision = revision + 1, updated_at = ?
    WHERE page_id = ? AND section_kind = ? AND EXISTS (
      SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND draft_revision = ?
    )`).bind(JSON.stringify(input.content), now, input.pageId, input.sectionKind, input.pageId, input.businessId, input.expectedRevision + 1),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, 'draft.section.update', ?, 'section', ?, 'succeeded', ?, ? WHERE EXISTS (
        SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND draft_revision = ?
      )`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.sectionKind, JSON.stringify({ revision: input.expectedRevision + 1 }), now,
        input.pageId, input.businessId, input.expectedRevision + 1),
  ]).catch((error: unknown) => {
    if (error instanceof Error && error.message.includes("NOT NULL constraint failed: business_pages.draft_revision")) {
      throw new DomainError("section_not_found_or_conflict", 409);
    }
    throw error;
  });
  if (results.some((result) => !result.success) || results[0]?.meta.changes !== 1 ||
    results.at(-2)?.meta.changes !== 1 || results.at(-1)?.meta.changes !== 1) {
    throw new DomainError("section_not_found_or_conflict", 409);
  }
  return input.expectedRevision + 1;
}


/** Checkout offers (`orderDeals`) are offers: a save that holds more of them than the stored page needs the plan to have
 * offers. A page that already has some can still save its other edits, and remove them. The plan is read only then. */
async function refuseAddedDeals(db: D1Database, businessId: string, content: unknown, storedJson: string | undefined): Promise<void> {
  const count = (value: unknown) => {
    const deals = (value as { orderDeals?: unknown } | null | undefined)?.orderDeals;
    return Array.isArray(deals) ? deals.length : 0;
  };
  const added = count(content);
  if (added && added > count(storedJson ? JSON.parse(storedJson) : undefined)) await requireBusinessFeature(db, businessId, "offers");
}

/** The fields only the business's owner may change (where guests send money, and the fees added to an order). */
const OWNER_ONLY_PROFILE_FIELDS = ["vodafoneCash", "orderCharges"] as const;

/** A collaborator's edit keeps the saved owner-only fields as they are: whatever the edit says about them is dropped. */
function withStoredOwnerFields(content: unknown, storedJson: string): unknown {
  if (!content || typeof content !== "object" || Array.isArray(content)) return content;
  let stored: Record<string, unknown> = {};
  try { const parsed = JSON.parse(storedJson) as unknown; if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) stored = parsed as Record<string, unknown>; } catch { /* nothing saved */ }
  const next: Record<string, unknown> = { ...(content as Record<string, unknown>) };
  for (const field of OWNER_ONLY_PROFILE_FIELDS) {
    if (field in stored) next[field] = stored[field]; else delete next[field];
  }
  return withStoredPayments(next, stored);
}

export async function setQuickActionsPerRow(db: D1Database, input: {
  businessId: string; pageId: string; expectedRevision: number; quickActionsPerRow: QuickActionsPerRow; actorId: string;
}): Promise<number> {
  const now = new Date().toISOString();
  const writes = await db.batch([
    db.prepare(`UPDATE business_pages SET draft_revision=draft_revision+1,updated_at=?
      WHERE id=? AND business_id=? AND deleted_at IS NULL AND draft_revision=? AND EXISTS (
        SELECT 1 FROM page_sections WHERE page_id=? AND section_kind='profile-view' AND json_type(content_json)='object'
      )`).bind(now, input.pageId, input.businessId, input.expectedRevision, input.pageId),
    db.prepare(`UPDATE page_sections SET content_json=json_set(content_json,'$.quickActionsPerRow',?),
      revision=revision+1,updated_at=? WHERE page_id=? AND section_kind='profile-view' AND changes()=1`)
      .bind(input.quickActionsPerRow, now, input.pageId),
    db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'draft.quick_actions.update',?,'page',?,'succeeded',?,? WHERE changes()=1`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.pageId,
        JSON.stringify({ quickActionsPerRow: input.quickActionsPerRow, revision: input.expectedRevision + 1 }), now),
  ]);
  if (writes.some((write) => !write.success || write.meta.changes !== 1)) throw new DomainError("revision_conflict", 409);
  return input.expectedRevision + 1;
}

export async function createSection(
  db: D1Database,
  input: { pageId: string; businessId: string; sectionKind: string; position: number; content: unknown; actorId: string; expectedRevision: number },
): Promise<number> {
  if (!input.sectionKind.trim() || input.sectionKind.length > 80 || !Number.isSafeInteger(input.position) || input.position < 0) {
    throw new DomainError("invalid_section", 400);
  }
  if (input.sectionKind === "profile-view") {
    if (!input.content || typeof input.content !== "object" || Array.isArray(input.content)) throw new DomainError("invalid_profile_view", 422);
    validateProfileSectionLists(input.content as { sectionOrder?: unknown; hiddenSections?: unknown });
    validateProfileQuickActions(input.content);
    validateProfileRatings(input.content);
    validateProfileSocialHandles(input.content);
    validateProfileContentFields(input.content);
    validateProfileContacts(input.content);
    validateProfileTranslations(input.content);
    validateProfileLabels(input.content);
    validateProfileCtas(input.content);
    if (input.content && typeof input.content === "object") {
      validateOrderCharges((input.content as { orderCharges?: unknown }).orderCharges);
      validateOrderDeals((input.content as { orderDeals?: unknown }).orderDeals);
      validateOrderDealsBestOnly((input.content as { orderDealsBestOnly?: unknown }).orderDealsBestOnly);
    }
  }
  if (input.sectionKind === "profile-view") await refuseAddedDeals(db, input.businessId, input.content, undefined);
  const now = new Date().toISOString();
  const references = collectMediaReferences(input.content);
  const referenceStatements = await sectionReferenceStatements(db, input, references, undefined);
  const result = await db.batch([
    db.prepare(`UPDATE business_pages SET draft_revision = draft_revision + 1, updated_at = ? WHERE id = ? AND business_id = ?
      AND draft_revision = ? AND NOT EXISTS (SELECT 1 FROM page_sections WHERE page_id = ? AND (section_kind = ? OR position = ?))`)
      .bind(now, input.pageId, input.businessId, input.expectedRevision, input.pageId, input.sectionKind, input.position),
    ...referenceStatements,
    db.prepare(`INSERT INTO page_sections (id, page_id, section_kind, position, enabled, content_json, revision, updated_at)
      SELECT ?, ?, ?, ?, 1, ?, 1, ? WHERE EXISTS (
        SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND draft_revision = ?
      )`)
      .bind(crypto.randomUUID(), input.pageId, input.sectionKind, input.position, JSON.stringify(input.content), now,
        input.pageId, input.businessId, input.expectedRevision + 1),
    db.prepare(`INSERT INTO audit_events (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, ?, 'draft.section.create', ?, 'section', ?, 'succeeded', ?, ? WHERE EXISTS (
        SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND draft_revision = ?
      )`)
      .bind(crypto.randomUUID(), input.actorId, input.businessId, input.sectionKind, JSON.stringify({ revision: input.expectedRevision + 1 }), now,
        input.pageId, input.businessId, input.expectedRevision + 1),
  ]);
  if (result.some((entry) => !entry.success) || result[0]?.meta.changes !== 1 ||
    result.at(-2)?.meta.changes !== 1 || result.at(-1)?.meta.changes !== 1) {
    throw new DomainError("section_create_conflict", 409);
  }
  return input.expectedRevision + 1;
}

async function sectionReferenceStatements(
  db: D1Database,
  input: { pageId: string; businessId: string; sectionKind: string; expectedRevision: number },
  references: Array<{ id: string; key: string }>,
  previousContent: string | undefined,
): Promise<D1PreparedStatement[]> {
  if (previousContent) JSON.parse(previousContent);
  const tier = await db.prepare("SELECT plan_tier FROM businesses WHERE id = ? AND status = 'active'")
    .bind(input.businessId).first<{ plan_tier: string | null }>();
  const imageLimit = getEntitlements(tier?.plan_tier).maxPageImages;
  const desiredIds = new Set(references.map((reference) => reference.id));
  const counts = (reference: { key: string }) => !(UNCOUNTED_IMAGE_KEYS as readonly string[]).includes(`section:${input.sectionKind}:${reference.key}`);
  const countedIds = new Set(references.filter(counts).map((reference) => reference.id));
  const nonSectionIds = await db.prepare(`SELECT DISTINCT media_asset_id FROM page_media_references
    WHERE page_id = ? AND reference_key NOT LIKE ? AND ${COUNTED_IMAGE_SQL}`).bind(input.pageId, `section:${input.sectionKind}:%`).all<{ media_asset_id: string }>();
  const uniqueAssets = new Set((nonSectionIds.results ?? []).map((row) => row.media_asset_id));
  for (const id of countedIds) uniqueAssets.add(id);
  await assertImageLimit(db, input.pageId, uniqueAssets.size, imageLimit);
  for (const id of desiredIds) {
    const media = await db.prepare(`SELECT id FROM media_assets WHERE id = ? AND business_id = ? AND page_id = ?
      AND privacy = 'private' AND deleted_at IS NULL`).bind(id, input.businessId, input.pageId).first<{ id: string }>();
    if (!media) throw new DomainError("media_reference_invalid", 409);
  }
  const fence = (revision: number) => `EXISTS (SELECT 1 FROM business_pages WHERE id = ? AND business_id = ? AND draft_revision = ${revision})`;
  const newRevision = input.expectedRevision + 1;
  // Race guard, first in the batch (before the DELETE): fails only a save that grows the page past its limit, judged as the
  // counted photos outside this section plus the ones being written, against the page's count now. A page already over its
  // limit still saves what does not grow it. A duplicate page_catalogs key rolls the whole batch back.
  const afterCount = `(SELECT COUNT(*) FROM (
        SELECT media_asset_id FROM page_media_references WHERE page_id = ? AND reference_key NOT LIKE ? AND ${COUNTED_IMAGE_SQL}
        UNION SELECT value FROM json_each(?)))`;
  const sectionKeys = `section:${input.sectionKind}:%`;
  const statements = imageLimit === null ? [] : [db.prepare(`INSERT INTO page_catalogs (page_id, revision, updated_at)
    SELECT page_id, revision, updated_at FROM page_catalogs WHERE page_id = ? AND ${fence(newRevision)}
      AND ${afterCount} > ?
      AND ${afterCount} > (SELECT COUNT(DISTINCT media_asset_id) FROM page_media_references WHERE page_id = ? AND ${COUNTED_IMAGE_SQL})`)
    .bind(input.pageId, input.pageId, input.businessId,
      input.pageId, sectionKeys, JSON.stringify([...countedIds]), imageLimit,
      input.pageId, sectionKeys, JSON.stringify([...countedIds]), input.pageId)];
  statements.push(db.prepare(`DELETE FROM page_media_references WHERE page_id = ? AND reference_key LIKE ? AND ${fence(newRevision)}`)
    .bind(input.pageId, sectionKeys, input.pageId, input.businessId));
  const now = new Date().toISOString();
  for (const reference of references) {
    statements.push(db.prepare(`INSERT INTO page_media_references (page_id, media_asset_id, reference_key, created_at)
      SELECT ?, ?, ?, ? WHERE ${fence(newRevision)} AND EXISTS (
        SELECT 1 FROM media_assets WHERE id = ? AND business_id = ? AND page_id = ? AND privacy = 'private' AND deleted_at IS NULL
      )`).bind(input.pageId, reference.id, `section:${input.sectionKind}:${reference.key}`, now,
      input.pageId, input.businessId, reference.id, input.businessId, input.pageId));
  }
  return statements;
}

function collectMediaReferences(value: unknown, path = "root"): Array<{ id: string; key: string }> {
  if (Array.isArray(value)) return value.flatMap((entry, index) => collectMediaReferences(entry, `${path}.${index}`));
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const refs = typeof record.mediaAssetId === "string" ? [{ id: record.mediaAssetId, key: path }] : [];
  return [...refs, ...Object.entries(record).flatMap(([key, entry]) => collectMediaReferences(entry, `${path}.${key}`))];
}

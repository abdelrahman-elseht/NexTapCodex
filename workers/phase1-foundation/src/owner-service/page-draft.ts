import type { D1Database, D1PreparedStatement } from "../index";
import type { OwnerAccessIdentity } from "./authorization";
import type { OwnerExpectedRevisions, OwnerPageCapability } from "./authorization";

export type OwnerPageRow = {
  id: string;
  businessId: string;
  pageType: "main" | "branch";
  branchName: string | null;
  pageRevision: number;
  publishedPublicationId: string | null;
  published: number;
  publishedVersion: number | null;
  publishedPageRevision: number | null;
  enabled: number | null;
  grantRevision: number | null;
  ownerDraftRevision: number;
  assignmentRevision: number;
};

export type OwnerSectionRow = {
  id: string;
  sectionKey: string;
  title: string;
  position: number;
  enabled: number;
  kind: string;
  contentJson: string;
};

export type DraftSectionPatch = { sectionId: string; content: Record<string, unknown> };
export type OwnerDraftPatch = { sections?: DraftSectionPatch[]; order?: string[] };

const MAX_OWNER_DRAFT_BYTES = 524288;
const MAX_OWNER_DRAFT_ITEMS = 400;

export function isWithinOwnerDraftLimits(draft: OwnerDraftPatch): boolean {
  const serialized = JSON.stringify(draft);
  if (new TextEncoder().encode(serialized).byteLength > MAX_OWNER_DRAFT_BYTES) return false;

  let itemCount = 0;
  const countItems = (value: unknown): void => {
    if (Array.isArray(value)) {
      itemCount += value.length;
      for (const item of value) countItems(item);
    } else if (isPlainObject(value)) {
      for (const field of Object.values(value)) countItems(field);
    }
  };
  for (const section of draft.sections ?? []) countItems(section.content);
  return itemCount <= MAX_OWNER_DRAFT_ITEMS;
}

const SECTION_CAPABILITIES: Record<string, OwnerPageCapability> = {
  hero: "profile:details_edit",
  about: "profile:details_edit",
  hours: "hours:weekly_edit",
  contact: "contact:edit",
  quick_actions: "links:edit",
  social: "links:edit",
  payments: "payments:edit",
  links: "links:edit",
  services: "services:edit",
  gallery: "gallery:edit",
  reviews: "reviews:edit",
  faq: "faq:edit",
  testimonials: "testimonials:edit",
  branch: "branches:edit",
};

const CONTENT_FIELDS: Record<string, ReadonlySet<string>> = {
  hero: new Set(["tagline", "description", "coverUrl", "logoUrl", "coverMediaId", "logoMediaId", "language", "location", "openingSummary", "ctaLabel", "ctaUrl"]),
  about: new Set(["description"]),
  hours: new Set(["items"]),
  contact: new Set(["phone", "whatsapp", "email", "address", "mapsUrl", "menuUrl", "orderUrl"]),
  quick_actions: new Set(["items"]),
  social: new Set(["items"]),
  payments: new Set(["items"]),
  links: new Set(["items"]),
  services: new Set(["items", "cards"]),
  gallery: new Set(["items"]),
  reviews: new Set(["url", "items"]),
  faq: new Set(["items"]),
  testimonials: new Set(["items"]),
  branch: new Set(["items"]),
};

export async function loadOwnerPage(
  db: D1Database,
  identity: OwnerAccessIdentity,
  businessId: string,
  pageId: string,
): Promise<{ page: OwnerPageRow; sections: OwnerSectionRow[]; overlay: OwnerDraftPatch } | null> {
  const page = await db.prepare(`SELECT p.id, p.business_id AS businessId, p.page_type AS pageType,
      p.branch_name AS branchName, p.draft_revision AS pageRevision,
      p.published_publication_id AS publishedPublicationId,
      CASE WHEN p.published_publication_id IS NULL THEN 0 ELSE 1 END AS published,
      pp.version AS publishedVersion, pc.page_revision AS publishedPageRevision,
      s.enabled, s.grant_revision AS grantRevision, COALESCE(d.revision, 0) AS ownerDraftRevision,
      COALESCE(ar.revision, 0) AS assignmentRevision
    FROM business_pages p
    LEFT JOIN page_publications pp ON pp.id = p.published_publication_id AND pp.page_id = p.id
    LEFT JOIN publication_candidates pc ON pc.id = substr(pp.id, 5) AND pc.page_id = p.id
    LEFT JOIN owner_service_settings s ON s.business_id = p.business_id
    LEFT JOIN owner_page_drafts d ON d.business_id = p.business_id AND d.page_id = p.id
    LEFT JOIN page_assignment_revisions ar ON ar.business_id = p.business_id AND ar.page_id = p.id
    WHERE p.business_id = ? AND p.id = ? AND EXISTS (
      SELECT 1 FROM owner_identities i JOIN owner_memberships m ON m.identity_id = i.id
      WHERE i.issuer = ? AND i.subject = ? AND i.active = 1 AND m.business_id = p.business_id AND m.active = 1
    )`).bind(businessId, pageId, identity.issuer, identity.subject).first<OwnerPageRow>();
  if (!page) return null;
  const [sections, draft] = await Promise.all([
    db.prepare(`SELECT id, section_key AS sectionKey, title, position, enabled, kind, content_json AS contentJson
      FROM page_sections WHERE page_id = ? ORDER BY position`).bind(pageId).all<OwnerSectionRow>(),
    db.prepare("SELECT content_json FROM owner_page_drafts WHERE business_id = ? AND page_id = ?")
      .bind(businessId, pageId).first<{ content_json: string }>(),
  ]);
  if (!sections.success) throw new Error("Owner page sections unavailable");
  const parsed = safeJsonObject(draft?.content_json ?? "{}");
  return { page, sections: sections.results ?? [], overlay: parsed as OwnerDraftPatch };
}
export function projectOwnerSections(
  sections: OwnerSectionRow[],
  overlay: OwnerDraftPatch,
  capabilities: readonly OwnerPageCapability[],
  assignments: Readonly<Record<string, { assigned: boolean; revision: number }>> = {},
): Array<Record<string, unknown>> {
  const values = Array.isArray(overlay.sections) ? overlay.sections : [];
  const visibleSections = sections.filter((section) => assignments[moduleForSection(section.kind)]?.assigned === true);
  const order = Array.isArray(overlay.order) ? overlay.order : visibleSections.map((section) => section.id);
  const positions = new Map(order.map((id, index) => [id, index]));
  return visibleSections.map((section) => {
    const capability = SECTION_CAPABILITIES[section.kind];
    const base = safeJsonObject(section.contentJson);
    const override = values.find((entry) => entry.sectionId === section.id)?.content;
    const content = override && typeof override === "object" && !Array.isArray(override)
      ? { ...base, ...(override as Record<string, unknown>) }
      : base;
    return {
      id: section.id,
      sectionKey: section.sectionKey,
      title: section.title,
      position: positions.get(section.id) ?? section.position,
      enabled: section.enabled === 1,
      kind: section.kind,
      content,
      editable: Boolean(capability && capabilities.includes(capability)),
      capabilities: capability ? [capability] : [],
    };
  }).sort((left, right) => Number(left.position) - Number(right.position));
}

export function validateOwnerDraftPatch(
  patch: unknown,
  sections: OwnerSectionRow[],
  capabilities: readonly OwnerPageCapability[],
  assignments: Readonly<Record<string, { assigned: boolean; revision: number }>> = {},
): OwnerDraftPatch | null {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return null;
  const input = patch as Record<string, unknown>;
  if (Object.keys(input).some((key) => key !== "sections" && key !== "order")) return null;
  const existing = new Map(sections.map((section) => [section.id, section]));
  let updates: DraftSectionPatch[] = [];
  if (input.sections !== undefined) {
    if (!Array.isArray(input.sections) || input.sections.length > 40) return null;
    const seen = new Set<string>();
    for (const item of input.sections) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const entry = item as Record<string, unknown>;
      if (typeof entry.sectionId !== "string" || seen.has(entry.sectionId) || !isPlainObject(entry.content)) return null;
      const section = existing.get(entry.sectionId);
      if (!section) return null;
      const capability = SECTION_CAPABILITIES[section.kind];
      const fields = CONTENT_FIELDS[section.kind];
      const content = entry.content;
      if (!capability || !fields || !capabilities.includes(capability)
        || assignments[moduleForSection(section.kind)]?.assigned !== true) return null;
      if (Object.keys(content).some((field) => !fields.has(field))) return null;
      if (["coverMediaId", "logoMediaId"].some((field) => {
        const mediaId = content[field];
        return !isOptionalMediaId(mediaId);
      })) return null;
      if (!isValidContentValue(section.kind, content)) return null;
      seen.add(entry.sectionId);
      updates.push({ sectionId: entry.sectionId, content });
    }
  }
  let order: string[] | undefined;
  if (input.order !== undefined) {
    const assignedSections = sections.filter((section) => assignments[moduleForSection(section.kind)]?.assigned === true);
    if (!Array.isArray(input.order) || assignedSections.length === 0 || input.order.length !== assignedSections.length
      || !input.order.every((id) => typeof id === "string")
      || new Set(input.order).size !== assignedSections.length
      || assignedSections.some((section) => !(input.order as string[]).includes(section.id))
      || !capabilities.includes("page:reorder")) return null;
    order = input.order as string[];
  }
  if (!updates.length && order === undefined) return null;
  return { ...(updates.length ? { sections: updates } : {}), ...(order ? { order } : {}) };
}

export async function saveOwnerDraft(input: {
  db: D1Database;
  identity: OwnerAccessIdentity;
  businessId: string;
  pageId: string;
  expectedRevisions: OwnerExpectedRevisions;
  currentRevisions: OwnerExpectedRevisions;
  patch: OwnerDraftPatch;
  idempotencyKey: string;
  operationId: string;
  fingerprint: string;
  now: string;
}): Promise<{ ok: true; revisions: OwnerExpectedRevisions } | { ok: false; code: "revision_conflict" | "idempotency_conflict" | "storage_unavailable" }> {
  const { db, identity, pageId, currentRevisions } = input;
  const next = { ...currentRevisions, draft: currentRevisions.draft + 1, page: currentRevisions.page + 1 };
  const patchJson = JSON.stringify(input.patch);
  const receiptResult = JSON.stringify({ ok: true, revisions: next });
  const existsReceipt = await db.prepare(`SELECT request_fingerprint AS fingerprint, result_json AS result
    FROM owner_operation_receipts WHERE actor_subject = ? AND operation = 'owner.save_draft' AND idempotency_key = ?`)
    .bind(identity.subject, input.idempotencyKey).first<{ fingerprint: string; result: string }>();
  if (existsReceipt) {
    if (existsReceipt.fingerprint !== input.fingerprint) return { ok: false, code: "idempotency_conflict" };
    try { return { ok: true, revisions: (JSON.parse(existsReceipt.result) as { revisions: OwnerExpectedRevisions }).revisions }; }
    catch { return { ok: false, code: "storage_unavailable" }; }
  }
  const requirements = await deriveDraftRequirements(db, input.patch, pageId);
  if (!requirements.ok) return { ok: false, code: requirements.code };
  const batchInput = { input, next, patchJson, receiptResult };
  try {
    const result = await db.batch(buildOwnerDraftStatements(db, batchInput, requirements.value));
    if ((result[0]?.meta.changes ?? 0) !== 1 || (result[1]?.meta.changes ?? 0) !== 1
      || (result[2]?.meta.changes ?? 0) !== 1 || (result[3]?.meta.changes ?? 0) !== 1) {
      return { ok: false, code: "revision_conflict" };
    }
    return { ok: true, revisions: next };
  } catch {
    return { ok: false, code: "storage_unavailable" };
  }
}

type DraftRequirements = {
  grantChecks: Set<OwnerPageCapability>;
  modules: Set<string>;
  mediaIds: Set<string>;
};

type DraftRequirementResult =
  | { ok: true; value: DraftRequirements }
  | { ok: false; code: "revision_conflict" | "storage_unavailable" };

async function deriveDraftRequirements(
  db: D1Database,
  patch: OwnerDraftPatch,
  pageId: string,
): Promise<DraftRequirementResult> {
  const requirements: DraftRequirements = {
    grantChecks: new Set(["page:read"]),
    modules: new Set(),
    mediaIds: new Set(),
  };
  for (const update of patch.sections ?? []) {
    const section = await db.prepare("SELECT kind FROM page_sections WHERE id = ? AND page_id = ?")
      .bind(update.sectionId, pageId).first<{ kind: string }>();
    if (!section) return { ok: false, code: "revision_conflict" };
    const capability = SECTION_CAPABILITIES[section.kind];
    if (capability) requirements.grantChecks.add(capability);
    requirements.modules.add(moduleForSection(section.kind));
    addMediaRequirements(requirements.mediaIds, section.kind, update.content);
  }
  if (patch.order) {
    requirements.grantChecks.add("page:reorder");
    const sections = await db.prepare(`SELECT kind FROM page_sections WHERE page_id = ?
      AND id IN (SELECT value FROM json_each(?))`)
      .bind(pageId, JSON.stringify(patch.order)).all<{ kind: string }>();
    if (!sections.success) return { ok: false, code: "storage_unavailable" };
    if (sections.results?.length !== patch.order.length) return { ok: false, code: "revision_conflict" };
    for (const section of sections.results ?? []) requirements.modules.add(moduleForSection(section.kind));
  }
  return { ok: true, value: requirements };
}

function addMediaRequirements(mediaIds: Set<string>, kind: string, content: Record<string, unknown>): void {
  const itemMediaIds = Array.isArray(content.items)
    ? content.items.filter(isPlainObject).flatMap((item) => [item.mediaId, item.imageMediaId])
    : [];
  const serviceCards = kind === "services" && Array.isArray(content.cards)
    ? content.cards.filter(isPlainObject).map((card) => card.imageMediaId)
    : [];
  for (const mediaId of [content.coverMediaId, content.logoMediaId, ...itemMediaIds, ...serviceCards]) {
    if (typeof mediaId === "string" && mediaId) mediaIds.add(mediaId);
  }
}

type DraftBatchInput = {
  input: Parameters<typeof saveOwnerDraft>[0];
  next: OwnerExpectedRevisions;
  patchJson: string;
  receiptResult: string;
};

function buildOwnerDraftStatements(
  db: D1Database,
  batchInput: DraftBatchInput,
  requirements: DraftRequirements,
): D1PreparedStatement[] {
  const exactAuthority = buildDraftAuthorityPredicate(requirements);
  const mediaIdsJson = JSON.stringify([...requirements.mediaIds]);
  return [
    buildDraftWriteStatement(db, batchInput, exactAuthority, mediaIdsJson),
    buildPageRevisionStatement(db, batchInput, exactAuthority, mediaIdsJson),
    buildDraftReceiptStatement(db, batchInput),
    buildDraftAuditStatement(db, batchInput),
  ];
}

function buildDraftAuthorityPredicate(requirements: DraftRequirements): string {
  const grantChecks = [...requirements.grantChecks].map((capability) => `EXISTS (
    SELECT 1 FROM owner_page_grants g WHERE g.membership_id = m.id AND g.business_id = p.business_id
      AND g.page_id = p.id AND g.capability = '${capability}'
  )`).join(" AND ");
  const moduleChecks = [...requirements.modules].map((moduleId) => `EXISTS (
    SELECT 1 FROM page_module_assignments a WHERE a.page_id=p.id AND a.business_id=p.business_id
      AND a.module_id='${moduleId}' AND a.assigned=1
  )`).join(" AND ");
  return `EXISTS (
    SELECT 1 FROM owner_identities i
    JOIN owner_memberships m ON m.identity_id = i.id AND m.business_id = p.business_id AND m.active = 1
    JOIN owner_service_settings ss ON ss.business_id = p.business_id AND ss.enabled = 1 AND ss.grant_revision = ?
    WHERE i.issuer = ? AND i.subject = ? AND i.active = 1 AND (
      m.role = 'owner' OR (${grantChecks})
    )
      AND ${moduleChecks}
      AND NOT EXISTS (
        SELECT 1 FROM json_each(?) requested WHERE NOT EXISTS (
          SELECT 1 FROM media_assets ma WHERE ma.id=requested.value AND ma.business_id=p.business_id
            AND (ma.owner_page_id IS NULL OR ma.owner_page_id=p.id)
        )
      )
  )`;
}

function buildAssignmentFence(): string {
  return "(SELECT COALESCE(revision, 0) FROM page_assignment_revisions WHERE page_id = p.id AND business_id = p.business_id)";
}

function buildDraftWriteStatement(
  db: D1Database,
  { input, next, patchJson }: DraftBatchInput,
  exactAuthority: string,
  mediaIdsJson: string,
): D1PreparedStatement {
  const { identity, businessId, pageId, expectedRevisions } = input;
  const assignmentFence = buildAssignmentFence();
  return db.prepare(`INSERT INTO owner_page_drafts (page_id,business_id,revision,content_json,updated_by_subject,updated_at)
    SELECT p.id,p.business_id,?, ?, ?, ? FROM business_pages p
    WHERE p.id = ? AND p.business_id = ? AND p.draft_revision = ? AND ${exactAuthority}
      AND COALESCE((SELECT revision FROM owner_page_drafts WHERE page_id = p.id AND business_id = p.business_id),0) = ?
      AND COALESCE(${assignmentFence},0) = ?
      AND NOT EXISTS (SELECT 1 FROM owner_operation_receipts WHERE actor_subject = ? AND operation = 'owner.save_draft' AND idempotency_key = ?)
    ON CONFLICT(page_id) DO UPDATE SET revision=excluded.revision,content_json=excluded.content_json,
      updated_by_subject=excluded.updated_by_subject,updated_at=excluded.updated_at`).bind(
    next.draft, patchJson, identity.subject, input.now, pageId, businessId, expectedRevisions.page,
    expectedRevisions.grant, identity.issuer, identity.subject, mediaIdsJson, expectedRevisions.draft, expectedRevisions.assignment,
    identity.subject, input.idempotencyKey,
  );
}

function buildPageRevisionStatement(
  db: D1Database,
  { input, next }: DraftBatchInput,
  exactAuthority: string,
  mediaIdsJson: string,
): D1PreparedStatement {
  const { identity, businessId, pageId, expectedRevisions } = input;
  const assignmentFence = buildAssignmentFence();
  return db.prepare(`UPDATE business_pages AS p SET draft_revision = ?, updated_at = ?
    WHERE p.id = ? AND p.business_id = ? AND p.draft_revision = ? AND ${exactAuthority}
      AND COALESCE((SELECT revision FROM owner_page_drafts WHERE page_id = p.id AND business_id = p.business_id),0) = ?
      AND COALESCE(${assignmentFence},0) = ?`)
    .bind(next.page, input.now, pageId, businessId, expectedRevisions.page, expectedRevisions.grant,
      identity.issuer, identity.subject, mediaIdsJson, next.draft, expectedRevisions.assignment);
}

function buildDraftReceiptStatement(db: D1Database, { input, next, receiptResult }: DraftBatchInput): D1PreparedStatement {
  const { identity, businessId, pageId } = input;
  return db.prepare(`INSERT INTO owner_operation_receipts
    (actor_subject,operation,idempotency_key,request_fingerprint,operation_id,entity_id,result_json,created_at)
    SELECT ?, 'owner.save_draft', ?, ?, ?, ?, ?, ? WHERE EXISTS (
      SELECT 1 FROM business_pages p JOIN owner_page_drafts d ON d.page_id=p.id AND d.business_id=p.business_id
      WHERE p.id=? AND p.business_id=? AND p.draft_revision=? AND d.revision=? AND d.updated_by_subject=? AND d.updated_at=?
        AND NOT EXISTS (SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.save_draft' AND idempotency_key=?)
    )`).bind(identity.subject, input.idempotencyKey, input.fingerprint, input.operationId, pageId, receiptResult,
    input.now, pageId, businessId, next.page, next.draft, identity.subject, input.now, identity.subject, input.idempotencyKey);
}

function buildDraftAuditStatement(db: D1Database, { input, next }: DraftBatchInput): D1PreparedStatement {
  const { identity, pageId } = input;
  return db.prepare(`INSERT INTO audit_events (id,actor_subject,action,entity_type,entity_id,details_json,created_at)
    SELECT ?, ?, 'owner.draft_saved', 'page', ?, ?, ? WHERE EXISTS (
      SELECT 1 FROM owner_operation_receipts WHERE actor_subject=? AND operation='owner.save_draft' AND idempotency_key=? AND operation_id=?
    )`).bind(input.operationId, identity.subject, pageId, JSON.stringify({
    businessId: input.businessId, pageId, draftRevision: next.draft, pageRevision: next.page,
  }), input.now, identity.subject, input.idempotencyKey, input.operationId);
}

export function ownerPageRevisions(page: OwnerPageRow): OwnerExpectedRevisions {
  return {
    draft: page.ownerDraftRevision,
    page: page.pageRevision,
    grant: page.grantRevision ?? 0,
    assignment: page.assignmentRevision,
  };
}

export function sectionEditCapability(kind: string): OwnerPageCapability | undefined {
  return SECTION_CAPABILITIES[kind];
}

export function moduleForSection(kind: string): string {
  if (kind === "gallery") return "gallery";
  if (kind === "branch") return "branches";
  if (["hero", "about", "hours", "contact", "quick_actions", "social", "payments", "links", "services", "reviews", "faq", "testimonials", "featured_items"].includes(kind)) {
    return "profile";
  }
  return "unsupported";
}

function safeJsonObject(value: string): Record<string, unknown> {
  try {
    const result: unknown = JSON.parse(value);
    return isPlainObject(result) ? result : {};
  } catch { return {}; }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isValidContentValue(kind: string, value: Record<string, unknown>): boolean {
  const json = JSON.stringify(value);
  if (new TextEncoder().encode(json).byteLength > 524288) return false;
  for (const [key, fieldValue] of Object.entries(value)) {
    if (typeof fieldValue === "string" && fieldValue.length > 16384) return false;
    if (key.endsWith("Url") && typeof fieldValue === "string" && fieldValue !== "" && !isSafeContentUrl(fieldValue)) return false;
    if (Array.isArray(fieldValue) && (fieldValue.length > 100 || !fieldValue.every(isPlainObject))) return false;
    if (!Array.isArray(fieldValue) && typeof fieldValue !== "string") return false;
    if (key === "items" && Array.isArray(fieldValue) && !fieldValue.every((entry) => validSectionEntry(kind, entry))) return false;
    if (kind === "services" && key === "cards" && Array.isArray(fieldValue)
      && !fieldValue.every((card) => isOptionalMediaId(card.imageMediaId))) return false;
  }
  return true;
}

function validSectionEntry(kind: string, entry: Record<string, unknown>): boolean {
  const allowedFields = kind === "faq" ? ["id", "question", "answer"]
    : kind === "testimonials" ? ["id", "quote", "authorName", "context"]
      : kind === "gallery" ? ["id", "url", "mediaId", "alt", "caption"] : null;
  if (allowedFields && Object.keys(entry).some((key) => !allowedFields.includes(key))) return false;
  if (kind === "gallery" && !isOptionalMediaId(entry.mediaId)) return false;
  if (Object.entries(entry).some(([key, field]) => !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(key) || typeof field !== "string")) return false;
  if ((kind === "faq" && (typeof entry.question !== "string" || typeof entry.answer !== "string"))
    || (kind === "testimonials" && (typeof entry.quote !== "string" || typeof entry.authorName !== "string"))) return false;
  for (const [key, field] of Object.entries(entry)) {
    if ((key.endsWith("Url") || key === "url" || key === "href")
      && typeof field === "string" && field && !isSafeContentUrl(field)) return false;
  }
  return true;
}

function isOptionalMediaId(value: unknown): boolean {
  return value === undefined || value === "" || (typeof value === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(value));
}

function isSafeContentUrl(value: string): boolean {
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") && !value.split("/").includes("..")) return true;
  try {
    const url = new URL(value);
    return ["https:", "http:", "tel:", "mailto:"].includes(url.protocol)
      && (url.protocol !== "https:" && url.protocol !== "http:" || (!url.username && !url.password));
  } catch {
    return false;
  }
}

// Owns owner-scoped page draft reads and section presentation mutations; excludes authorization and publication.
import { operatingPageCondition } from "./operating-pages";
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";

export interface OwnerDraftPage {
  pageId: string;
  businessId: string;
  title: string;
  slug: string;
  language: string;
  direction: string;
  businessTypePresetId: string;
  draftRevision: number;
  publishedRevision: number | null;
  /** The page's IANA time zone, which dates a later offer for the owner. */
  timezone: string;
  /** True while customers do not see something the owner saved, or the page was never published. */
  unpublishedChanges: boolean;
  sections: Array<{ kind: string; position: number; enabled: boolean; revision: number; content: unknown }>;
}

/** Compared with what is live: the page content (a republish of the live content keeps the draft's revision, so the
 *  revision alone would miss it), the draft revision (address, business type, hidden sections), the menu, the brand (page
 *  style, palette), and the stamps program and visitor Wi-Fi form, which the page carries from its last publish. */
const UNPUBLISHED_SQL = `p.published_publication_id IS NULL
  OR EXISTS (SELECT 1 FROM page_sections s WHERE s.page_id=p.id AND s.section_kind='profile-view'
    AND s.published_content_json IS NOT NULL AND s.content_json!=s.published_content_json)
  OR EXISTS (SELECT 1 FROM page_publications pp WHERE pp.id=p.published_publication_id
    AND (COALESCE(json_extract(pp.snapshot_json,'$.draftRevision'),-1)!=p.draft_revision
      OR EXISTS (SELECT 1 FROM business_brand_settings b WHERE b.business_id=p.business_id
        AND b.revision!=COALESCE(json_extract(pp.snapshot_json,'$.brand.revision'),b.revision))))
  OR EXISTS (SELECT 1 FROM page_catalogs c WHERE c.page_id=p.id AND c.revision!=c.published_revision
    AND EXISTS (SELECT 1 FROM catalog_products cp WHERE cp.page_id=c.page_id))
  OR EXISTS (SELECT 1 FROM page_publications pp WHERE pp.id=p.published_publication_id
    AND (EXISTS (SELECT 1 FROM loyalty_programs l WHERE l.business_id=p.business_id AND l.updated_at>pp.created_at)
      OR EXISTS (SELECT 1 FROM wifi_forms f WHERE f.page_id=p.id AND f.updated_at>pp.created_at)))`;

export interface OwnerBusinessDiscovery {
  businessId: string;
  name: string;
  membershipKind: "owner" | "staff";
  pages: Array<{ pageId: string; pageKind: string; title: string; slug: string; operatesInStore: boolean;
    /** A team member's grants on this page, so the app offers only the screens they can use; an owner has no list. */
    capabilities?: string[] }>;
}

/** Lists active owner workspaces and only pages the mapped identity may read. */
export async function listOwnerBusinessPages(db: D1Database, input: {
  identityId: string; issuer: string; subject: string;
}): Promise<OwnerBusinessDiscovery[]> {
  type DiscoveryRow = Omit<OwnerBusinessDiscovery, "pages"> & { pageId: string; pageKind: string; title: string; slug: string; operates: number; capabilities: string | null };
  const rows = await db.prepare(`SELECT m.business_id AS businessId,b.name,m.membership_kind AS membershipKind,
      p.id AS pageId,p.page_kind AS pageKind,p.title,p.slug,
      CASE WHEN ${operatingPageCondition("p")} THEN 1 ELSE 0 END AS operates,
      CASE WHEN m.membership_kind='owner' THEN NULL ELSE (SELECT group_concat(x.capability) FROM owner_page_grants x
        WHERE x.membership_id=m.id AND x.business_id=b.id AND x.page_id=p.id AND x.active=1) END AS capabilities
    FROM owner_identities i
    JOIN owner_memberships m ON m.identity_id=i.id AND m.active=1
    JOIN businesses b ON b.id=m.business_id AND b.status='active'
    JOIN owner_service_settings s ON s.business_id=b.id AND s.enabled=1
    JOIN business_pages p ON p.business_id=b.id AND p.deleted_at IS NULL
    LEFT JOIN owner_page_grants g ON g.membership_id=m.id AND g.business_id=b.id
      AND g.page_id=p.id AND g.capability='page:read' AND g.active=1
    WHERE i.id=? AND i.issuer=? AND i.subject=? AND i.active=1
      AND (m.membership_kind='owner' OR g.page_id IS NOT NULL)
    ORDER BY b.name COLLATE NOCASE,b.id,
      CASE p.page_kind WHEN 'main' THEN 0 ELSE 1 END,p.title COLLATE NOCASE,p.id`)
    .bind(input.identityId,input.issuer,input.subject)
    .all<DiscoveryRow>();
  const businesses = new Map<string, OwnerBusinessDiscovery>();
  for (const row of rows.results ?? []) {
    let business = businesses.get(row.businessId);
    if (!business) {
      business = { businessId: row.businessId, name: row.name, membershipKind: row.membershipKind, pages: [] };
      businesses.set(row.businessId, business);
    }
    business.pages.push({ pageId: row.pageId, pageKind: row.pageKind, title: row.title, slug: row.slug, operatesInStore: row.operates === 1,
      ...(row.membershipKind === "staff" ? { capabilities: row.capabilities?.split(",").sort() ?? [] } : {}) });
  }
  return [...businesses.values()];
}

export function validateOwnerSectionOrder(currentKinds: string[], requestedKinds: string[]): void {
  if (!requestedKinds.length || new Set(requestedKinds).size !== requestedKinds.length ||
    requestedKinds.some((kind) => !kind.trim() || kind.length > 80)) throw new DomainError("invalid_section_order",400);
  const current = [...currentKinds].sort();
  const requested = [...requestedKinds].sort();
  if (current.length !== requested.length || current.some((kind,index) => kind !== requested[index])) {
    throw new DomainError("invalid_section_order",400);
  }
}

export async function getOwnerDraftPage(db: D1Database, input: { businessId: string; pageId: string }): Promise<OwnerDraftPage> {
  const page = await db.prepare(`SELECT id,business_id,title,slug,language,business_type_preset_id,draft_revision,timezone,
    (SELECT version FROM page_publications WHERE id=p.published_publication_id) AS published_revision,
    (${UNPUBLISHED_SQL}) AS unpublished
    FROM business_pages p WHERE id=? AND business_id=? AND deleted_at IS NULL`)
    .bind(input.pageId, input.businessId)
    .first<{ id: string; business_id: string; title: string; slug: string; language: string; business_type_preset_id: string; draft_revision: number; published_revision: number | null; timezone: string; unpublished: number }>();
  if (!page) throw new DomainError("page_not_found", 404);
  const rows = await db.prepare(`SELECT section_kind,position,enabled,revision,content_json
    FROM page_sections WHERE page_id=? ORDER BY position,section_kind`).bind(input.pageId)
    .all<{ section_kind: string; position: number; enabled: number; revision: number; content_json: string }>();
  return { pageId: page.id, businessId: page.business_id, title: page.title, slug: page.slug, language: page.language,
    businessTypePresetId: page.business_type_preset_id,
    direction: page.language === "ar" ? "rtl" : "ltr", draftRevision: page.draft_revision,
    publishedRevision: page.published_revision, timezone: page.timezone, unpublishedChanges: page.unpublished === 1,
    sections: (rows.results ?? []).map((row) => ({ kind: row.section_kind, position: row.position,
      enabled: row.enabled === 1, revision: row.revision, content: JSON.parse(row.content_json) })) };
}

export async function setOwnerSectionEnabled(db: D1Database, input: {
  businessId: string; pageId: string; sectionKind: string; enabled: boolean; expectedRevision: number; actorId: string;
}): Promise<number> {
  const now = new Date().toISOString();
  const writes = await db.batch([
    db.prepare(`UPDATE business_pages SET draft_revision=draft_revision+1,updated_at=?
      WHERE id=? AND business_id=? AND deleted_at IS NULL AND draft_revision=? AND EXISTS
      (SELECT 1 FROM page_sections WHERE page_id=? AND section_kind=?)`)
      .bind(now,input.pageId,input.businessId,input.expectedRevision,input.pageId,input.sectionKind),
    db.prepare(`UPDATE page_sections SET enabled=?,revision=revision+1,updated_at=? WHERE page_id=? AND section_kind=?
      AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND draft_revision=?)`)
      .bind(Number(input.enabled),now,input.pageId,input.sectionKind,input.pageId,input.businessId,input.expectedRevision+1),
    db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
      SELECT ?,?,'owner.section.visibility',?,'section',?,'succeeded',?,? WHERE EXISTS
      (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND draft_revision=?)`)
      .bind(crypto.randomUUID(),input.actorId,input.businessId,input.sectionKind,JSON.stringify({ enabled: input.enabled,
        revision: input.expectedRevision+1 }),now,input.pageId,input.businessId,input.expectedRevision+1),
  ]);
  if (writes.some((write) => !write.success) || writes.some((write) => write.meta.changes !== 1)) {
    throw new DomainError("revision_conflict",409);
  }
  return input.expectedRevision+1;
}

export async function reorderOwnerSections(db: D1Database, input: {
  businessId: string; pageId: string; sectionKinds: string[]; expectedRevision: number; actorId: string;
}): Promise<number> {
  const existing = await db.prepare("SELECT section_kind FROM page_sections WHERE page_id=? ORDER BY section_kind")
    .bind(input.pageId).all<{ section_kind: string }>();
  const currentKinds = (existing.results ?? []).map((row) => row.section_kind).sort();
  validateOwnerSectionOrder(currentKinds, input.sectionKinds);
  const now = new Date().toISOString();
  const next = input.expectedRevision+1;
  const statements = [db.prepare(`UPDATE business_pages SET draft_revision=draft_revision+1,updated_at=?
    WHERE id=? AND business_id=? AND deleted_at IS NULL AND draft_revision=?`)
    .bind(now,input.pageId,input.businessId,input.expectedRevision),
  db.prepare(`UPDATE page_sections SET position=position+1000000 WHERE page_id=? AND EXISTS
    (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND draft_revision=?)`)
    .bind(input.pageId,input.pageId,input.businessId,next)];
  input.sectionKinds.forEach((kind,position) => statements.push(db.prepare(`UPDATE page_sections SET position=?,revision=revision+1,updated_at=?
    WHERE page_id=? AND section_kind=? AND EXISTS (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND draft_revision=?)`)
    .bind(position,now,input.pageId,kind,input.pageId,input.businessId,next)));
  statements.push(db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    SELECT ?,?,'owner.section.reorder',?,'page',?,'succeeded',?,? WHERE EXISTS
    (SELECT 1 FROM business_pages WHERE id=? AND business_id=? AND draft_revision=?)`)
    .bind(crypto.randomUUID(),input.actorId,input.businessId,input.pageId,JSON.stringify({ count: input.sectionKinds.length, revision: next }),
      now,input.pageId,input.businessId,next));
  const writes = await db.batch(statements);
  if (writes.some((write) => !write.success) || writes[0]?.meta.changes !== 1 ||
    writes[1]?.meta.changes !== input.sectionKinds.length || writes.slice(2).some((write) => write.meta.changes !== 1)) {
    throw new DomainError("revision_conflict",409);
  }
  return next;
}

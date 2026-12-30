// Owns staff-scoped business/page discovery and overview reads; excludes mutations and owner access.
import type { D1Database } from "@cloudflare/workers-types";

export interface StaffBusinessSummary {
  businessId: string;
  name: string;
  status: string;
  branchCount: number;
  ownerEmail: string | null;
  templateId: string | null;
  updatedAt: string;
}

export async function listStaffBusinesses(
  db: D1Database,
  input: { subject: string; search: string; limit: number; showArchived?: boolean },
): Promise<StaffBusinessSummary[]> {
  const rows = await db.prepare(`SELECT b.id AS businessId,b.name,CASE WHEN b.archived_at IS NOT NULL THEN 'archived' ELSE b.status END AS status,
      (SELECT COUNT(*) FROM business_pages p WHERE p.business_id=b.id AND p.page_kind='branch' AND p.deleted_at IS NULL) AS branchCount,
      (SELECT oi.verified_email FROM owner_memberships om JOIN owner_identities oi ON oi.id=om.identity_id
        WHERE om.business_id=b.id AND om.membership_kind='owner' AND om.active=1 AND oi.active=1 ORDER BY om.created_at LIMIT 1) AS ownerEmail,
      (SELECT bp.template_id FROM business_pages bp WHERE bp.business_id=b.id AND bp.deleted_at IS NULL
        ORDER BY CASE bp.page_kind WHEN 'main' THEN 0 ELSE 1 END,bp.created_at LIMIT 1) AS templateId,
      b.updated_at AS updatedAt
    FROM businesses b JOIN staff_business_grants g ON g.business_id=b.id AND g.subject=?
    WHERE b.status!='deleted' AND (?=1 OR b.archived_at IS NULL) AND (?='' OR instr(lower(b.name),lower(?))>0 OR instr(lower(b.id),lower(?))>0)
    ORDER BY b.updated_at DESC,b.id LIMIT ?`)
    .bind(input.subject, input.showArchived ? 1 : 0, input.search, input.search, input.search, input.limit)
    .all<StaffBusinessSummary>();
  return rows.results ?? [];
}

export async function getStaffBusinessOverview(
  db: D1Database,
  input: { subject: string; businessId: string; showArchived?: boolean },
) {
  const business = await db.prepare(`SELECT b.id AS businessId,b.name,CASE WHEN b.archived_at IS NOT NULL THEN 'archived' ELSE b.status END AS status,b.plan_tier AS planTier,b.plan_pro AS planPro,
      b.updated_at AS updatedAt,b.revision
    FROM businesses b JOIN staff_business_grants g ON g.business_id=b.id AND g.subject=?
    WHERE b.id=? AND b.status!='deleted'`)
    .bind(input.subject, input.businessId)
    .first<{ businessId: string; name: string; status: string; planTier: string | null; planPro: number; updatedAt: string }>();
  if (!business) return null;
  const pages = await db.prepare(`SELECT p.id AS pageId,p.parent_page_id AS parentPageId,p.page_kind AS pageKind,
      p.title,p.slug,p.template_id AS templateId,p.availability_state AS availabilityState,
      p.draft_revision AS draftRevision,p.revision,p.archived_at AS archivedAt,p.publication_version AS publicationVersion,
      p.published_publication_id AS publishedPublicationId,p.updated_at AS updatedAt,p.timezone,
      CASE WHEN p.published_publication_id IS NOT NULL AND EXISTS (SELECT 1 FROM page_sections s WHERE s.page_id=p.id AND s.section_kind='profile-view'
        AND CASE WHEN s.published_content_json IS NOT NULL THEN s.content_json!=s.published_content_json
          ELSE COALESCE((SELECT json_extract(pp.snapshot_json,'$.draftRevision') FROM page_publications pp WHERE pp.id=p.published_publication_id),-1)!=p.draft_revision END)
        THEN 1 ELSE 0 END AS hasUnpublishedChanges,
      (SELECT COUNT(*) FROM page_schedules s WHERE s.page_id=p.id AND s.state IN ('draft','scheduled','active')) AS activeScheduleCount
    FROM business_pages p WHERE p.business_id=? AND p.deleted_at IS NULL AND (?=1 OR p.archived_at IS NULL)
    ORDER BY CASE p.page_kind WHEN 'main' THEN 0 ELSE 1 END,p.title COLLATE NOCASE,p.id`)
    .bind(input.businessId, input.showArchived ? 1 : 0).all<{ hasUnpublishedChanges: number }>();
  const activity = await db.prepare(`SELECT id,actor_id AS actorId,operation,entity_type AS entityType,
      entity_id AS entityId,outcome,created_at AS createdAt
    FROM audit_events WHERE business_id=? ORDER BY created_at DESC,id DESC LIMIT 20`)
    .bind(input.businessId).all();
  const cards = await db.prepare(`SELECT c.state,COUNT(*) AS count FROM cards c
    JOIN card_batches cb ON cb.id=c.batch_id WHERE cb.business_id=? GROUP BY c.state ORDER BY c.state`)
    .bind(input.businessId).all();
  // The draft is ahead of the live page when the profile content differs from what the owner last published (a tier change or a
  // sold-out republish keeps that content, so it never clears this). Pages published before that content was kept compare revisions.
  const pageRows = (pages.results ?? []).map((page) => ({ ...page, hasUnpublishedChanges: page.hasUnpublishedChanges === 1 }));
  return { business, pages: pageRows, recentActivity: activity.results ?? [], cardsByState: cards.results ?? [] };
}

export async function searchStaffAudit(
  db: D1Database,
  input: { subject: string; businessId: string; search: string; limit: number },
) {
  const rows = await db.prepare(`SELECT a.id,a.actor_id AS actorId,a.operation,a.entity_type AS entityType,
      a.entity_id AS entityId,a.outcome,a.created_at AS createdAt
    FROM audit_events a JOIN staff_business_grants g ON g.business_id=a.business_id AND g.subject=?
    WHERE a.business_id=? AND (?='' OR instr(lower(a.operation),lower(?))>0 OR instr(lower(a.entity_type),lower(?))>0 OR instr(lower(a.entity_id),lower(?))>0)
    ORDER BY a.created_at DESC,a.id DESC LIMIT ?`)
    .bind(input.subject, input.businessId, input.search, input.search, input.search, input.search, input.limit)
    .all();
  return rows.results ?? [];
}

export async function listStaffBranches(db: D1Database, businessId: string) {
  const rows = await db.prepare(`SELECT id AS pageId,parent_page_id AS parentPageId,title,slug,language,
      template_id AS templateId,availability_state AS availabilityState,draft_revision AS draftRevision,revision,archived_at AS archivedAt,
      publication_version AS publicationVersion,timezone,updated_at AS updatedAt
    FROM business_pages WHERE business_id=? AND page_kind='branch' AND deleted_at IS NULL
    ORDER BY title COLLATE NOCASE,id`).bind(businessId).all();
  return rows.results ?? [];
}

export async function getStaffRecoveryStatus(db: D1Database, businessId: string) {
  const candidates = await db.prepare(`SELECT c.id AS candidateId,c.page_id AS pageId,c.version,c.status,
      c.created_at AS createdAt,c.verified_at AS verifiedAt,c.activated_at AS activatedAt
    FROM publication_candidates c WHERE c.business_id=? ORDER BY c.created_at DESC LIMIT 50`)
    .bind(businessId).all();
  const publications = await db.prepare(`SELECT id AS publicationId,page_id AS pageId,version,verified_at AS verifiedAt,created_at AS createdAt
    FROM page_publications WHERE business_id=? ORDER BY created_at DESC LIMIT 50`)
    .bind(businessId).all();
  const catalogRepairs = await db.prepare(`SELECT r.page_id AS pageId,r.revision,r.attempts,
      r.last_error_code AS lastErrorCode,r.updated_at AS updatedAt
    FROM catalog_reference_reconciliation r JOIN business_pages p ON p.id=r.page_id
    WHERE p.business_id=? ORDER BY r.updated_at DESC LIMIT 50`)
    .bind(businessId).all();
  return { publicationCandidates: candidates.results ?? [], publications: publications.results ?? [],
    pendingCatalogRepairs: catalogRepairs.results ?? [] };
}

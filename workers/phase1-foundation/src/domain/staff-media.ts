// Owns staff page-scoped private media discovery and usage counts; excludes object delivery and mutation. A photo's WebP twin
// (a private row whose source_asset_id is its AVIF file, domain/media.ts) is part of that photo and is not listed.
import type { D1Database } from "@cloudflare/workers-types";

export async function listStaffPageMedia(db: D1Database, input: {
  businessId: string; pageId: string; search: string; limit: number;
}) {
  const rows = await db.prepare(`SELECT m.id,m.content_type AS contentType,m.byte_length AS byteLength,m.sha256,
      m.width,m.height,m.created_at AS createdAt,
      (SELECT COUNT(*) FROM page_media_references r WHERE r.media_asset_id=m.id) AS referencesCount
    FROM media_assets m JOIN business_pages p ON p.id=m.page_id AND p.business_id=m.business_id
    WHERE m.business_id=? AND m.page_id=? AND m.privacy='private' AND m.deleted_at IS NULL AND p.deleted_at IS NULL
      AND m.source_asset_id IS NULL
      AND (?='' OR instr(lower(m.id),lower(?))>0 OR instr(lower(m.content_type),lower(?))>0)
    ORDER BY m.created_at DESC,m.id DESC LIMIT ?`)
    .bind(input.businessId, input.pageId, input.search, input.search, input.search, input.limit)
    .all();
  return rows.results ?? [];
}

export async function listStaffBusinessMedia(db: D1Database, input: {
  subject: string; businessId: string; search: string; limit: number;
}) {
  const rows = await db.prepare(`SELECT m.id,m.page_id AS pageId,p.title AS pageTitle,p.slug AS pageSlug,
      p.page_kind AS pageKind,m.media_role AS mediaRole,m.content_type AS contentType,m.byte_length AS byteLength,m.sha256,
      m.width,m.height,m.created_at AS createdAt,
      (SELECT COUNT(*) FROM page_media_references r WHERE r.media_asset_id=m.id) AS referencesCount
    FROM media_assets m
    JOIN business_pages p ON p.id=m.page_id AND p.business_id=m.business_id AND p.deleted_at IS NULL
    JOIN businesses b ON b.id=m.business_id AND b.status!='deleted'
    JOIN staff_business_grants g ON g.business_id=b.id AND g.subject=?
    WHERE m.business_id=? AND m.privacy='private' AND m.media_role IN ('original','draft') AND m.deleted_at IS NULL
      AND m.source_asset_id IS NULL
      AND (?='' OR instr(lower(m.id),lower(?))>0 OR instr(lower(m.content_type),lower(?))>0
        OR instr(lower(p.title),lower(?))>0 OR instr(lower(p.slug),lower(?))>0)
    ORDER BY m.created_at DESC,m.id DESC LIMIT ?`)
    .bind(input.subject, input.businessId, input.search, input.search, input.search, input.search, input.search, input.limit)
    .all();
  return rows.results ?? [];
}

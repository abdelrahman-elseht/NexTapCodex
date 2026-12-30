// Owns the reads only a publish makes: the page's row, its profile content and the live publication's photos.
// Excludes the publish itself, its order of reads and its write (publication.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { operatingPageCondition } from "./operating-pages";
import { collectMediaIds } from "./publication-media";
import { liveMediaKey } from "./publication-media/derivatives";

export interface PageRow {
  id: string;
  business_id: string;
  slug: string;
  page_kind: string;
  /** 1 when the page runs in-store operations such as the guest pager (see operating-pages). */
  operates: number;
  template_id: string;
  plan_tier: string;
  plan_pro: number;
  draft_revision: number;
  publication_version: number;
  published_publication_id: string | null;
  has_menu: number;
  business_type_preset_id: string;
  timezone: string | null;
  /** The live publication's record of the schedules on the page (publication-schedules.ts); null without one. */
  shown_schedules: string | null;
  /** 1 when the live publication was made with ordering times on (its snapshot's orderHoursOn). */
  order_hours_on: number | null;
  /** 0 for a page on takedown or of a business that is not active: it cannot be published. */
  publishable: number;
}

/** What a publish needs to know about the page, in one read; null when the business has no such page. */
export async function readPublishPage(db: D1Database, businessId: string, pageId: string): Promise<PageRow | null> {
  return db.prepare(`SELECT p.id, p.business_id, p.slug, p.page_kind, p.template_id, p.draft_revision, p.publication_version,
    p.published_publication_id, p.has_menu, p.business_type_preset_id, p.timezone, b.plan_tier, b.plan_pro,
    json_extract(live.snapshot_json, '$.orderHoursOn') AS order_hours_on,
    json_extract(live.snapshot_json, '$.scheduleEffects') AS shown_schedules,
    CASE WHEN ${operatingPageCondition("p")} THEN 1 ELSE 0 END AS operates,
    CASE WHEN p.availability_state != 'takedown' AND b.status = 'active' THEN 1 ELSE 0 END AS publishable
    FROM business_pages p JOIN businesses b ON b.id = p.business_id
    LEFT JOIN page_publications live ON live.id = p.published_publication_id
    WHERE p.id = ? AND p.business_id = ? AND p.deleted_at IS NULL`)
    .bind(pageId, businessId).first<PageRow>();
}

/** The photos of the page's live publication (one D1 read by the publication's key), as liveMediaKey values. */
export async function livePublicationMedia(db: D1Database, pageId: string): Promise<Set<string>> {
  const rows = await db.prepare(`SELECT pm.media_asset_id AS id, pm.sha256, pm.byte_length AS bytes FROM business_pages p
    JOIN publication_media pm ON pm.publication_id = p.published_publication_id WHERE p.id = ?`)
    .bind(pageId).all<{ id: string; sha256: string; bytes: number }>();
  return new Set((rows.results ?? []).map((row) => liveMediaKey(row.id, row.sha256, Number(row.bytes))));
}

/** The profile content to publish: the draft, or with live the content last published by the owner (a page published
 *  before that copy was kept has none, and its draft is used as before). */
export async function loadProfileContent(db: D1Database, pageId: string, live: boolean): Promise<{ json: string; language: "en" | "ar" }> {
  const row = await db.prepare(`SELECT CASE WHEN ? = 1 THEN COALESCE(s.published_content_json, s.content_json) ELSE s.content_json END AS json,
    p.language FROM page_sections s JOIN business_pages p ON p.id=s.page_id
    WHERE s.page_id = ? AND s.section_kind = 'profile-view' AND s.enabled = 1`)
    .bind(live ? 1 : 0, pageId).first<{ json: string; language: "en" | "ar" }>();
  if (!row) throw new DomainError("profile_view_missing", 422);
  return row;
}

/** The photos the live content uses, so a republish of it finds them though the draft dropped them. */
export function liveMediaIds(json: string): string[] {
  try { return collectMediaIds(JSON.parse(json)); } catch { return []; }
}

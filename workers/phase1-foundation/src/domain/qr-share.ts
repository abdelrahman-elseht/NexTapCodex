// Owns what the owner Share screen and the staff QR downloads need to draw a page's profile QR: its canonical /b/{slug}
// address, whether it is live, the business's QR style and whether a brand logo exists. Excludes drawing (apps/shared/qr),
// style rules (qr-style.ts) and authorization (the routes).
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { storedQrStyle, type QrStyle } from "./qr-style";

export interface PageQrTarget {
  pageId: string;
  pageKind: string;
  title: string;
  slug: string;
  /** Canonical profile address. A path (/b/{slug}) in local development, where the app's own origin serves it; null when
   * this environment has no public origin configured. */
  url: string | null;
  /** The page is published, available and its business active, so the address opens a profile today. */
  live: boolean;
  /** Set only when the page is turned off, which the owner cannot undo by publishing. */
  turnedOff?: true;
}

export interface BusinessQrShare {
  businessName: string;
  style: QrStyle;
  /** Style revision fence (the brand settings revision; 1 before the settings row exists, which is the row's first revision). */
  revision: number;
  /** File name of the private brand logo under the media routes ("{id}.webp|.avif"), or null when none is set. */
  logoFile: string | null;
  pages: PageQrTarget[];
}

type Env = { DB: D1Database; APP_ENV: string; PUBLIC_PROFILE_ORIGIN?: string };

/** The canonical address printed in a profile QR. Cards keep their own /c/{token} links; this is the page's own. */
export function canonicalProfileUrl(env: Omit<Env, "DB">, slug: string): string | null {
  const path = `/b/${encodeURIComponent(slug)}`;
  if (env.APP_ENV === "local") return path;
  const origin = env.PUBLIC_PROFILE_ORIGIN?.trim().replace(/\/$/, "");
  if (!origin || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin)) return null;
  return origin + path;
}

/** QR details for one page (the owner Share screen) or every non-archived page of the business (staff downloads). */
export async function getBusinessQrShare(env: Env, businessId: string, pageId?: string): Promise<BusinessQrShare> {
  const brand = await env.DB.prepare(`SELECT b.name, COALESCE(s.revision, 1) AS revision, s.qr_style_json, m.id AS logo_id, m.content_type AS logo_type
    FROM businesses b LEFT JOIN business_brand_settings s ON s.business_id=b.id
    LEFT JOIN media_assets m ON m.id=s.logo_media_asset_id AND m.business_id=b.id AND m.deleted_at IS NULL
    WHERE b.id=? AND b.status!='deleted'`).bind(businessId)
    .first<{ name: string; revision: number; qr_style_json: string | null; logo_id: string | null; logo_type: string | null }>();
  if (!brand) throw new DomainError("business_not_found", 404);
  const rows = await env.DB.prepare(`SELECT p.id, p.page_kind, p.title, p.slug,
      CASE WHEN p.published_publication_id IS NOT NULL AND p.availability_state='available' AND b.status='active'
        AND b.archived_at IS NULL THEN 1 ELSE 0 END AS live,
      p.availability_state<>'available' AS turnedOff
    FROM business_pages p JOIN businesses b ON b.id=p.business_id
    WHERE p.business_id=? AND p.deleted_at IS NULL AND p.archived_at IS NULL AND (? IS NULL OR p.id=?)
    ORDER BY CASE p.page_kind WHEN 'main' THEN 0 ELSE 1 END, p.title COLLATE NOCASE, p.id`)
    .bind(businessId, pageId ?? null, pageId ?? null)
    .all<{ id: string; page_kind: string; title: string; slug: string; live: number; turnedOff: number }>();
  const extension = brand.logo_type === "image/webp" ? ".webp" : brand.logo_type === "image/avif" ? ".avif" : null;
  return {
    businessName: brand.name,
    style: storedQrStyle(brand.qr_style_json),
    revision: brand.revision,
    logoFile: brand.logo_id && extension ? brand.logo_id + extension : null,
    pages: rows.results.map((row) => ({ pageId: row.id, pageKind: row.page_kind, title: row.title, slug: row.slug,
      url: canonicalProfileUrl(env, row.slug), live: row.live === 1, ...(row.turnedOff === 1 ? { turnedOff: true as const } : {}) })),
  };
}

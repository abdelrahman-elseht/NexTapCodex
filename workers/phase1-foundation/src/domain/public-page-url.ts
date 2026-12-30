// Owns the address where a page's published profile opens; excludes publication, rendering and slug changes.
import type { D1Database } from "@cloudflare/workers-types";

/**
 * The live profile address for a page, or null when this environment has no public address configured.
 * Local development serves published pages under /local/live/b/{slug} on the app origin; elsewhere the
 * PUBLIC_PROFILE_ORIGIN variable (an https origin such as https://nextap.example) is required.
 */
export async function publicPageUrl(
  env: { DB: D1Database; APP_ENV: string; PUBLIC_PROFILE_ORIGIN?: string },
  businessId: string,
  pageId: string,
): Promise<string | null> {
  const row = await env.DB.prepare("SELECT slug FROM business_pages WHERE id=? AND business_id=? AND deleted_at IS NULL")
    .bind(pageId, businessId).first<{ slug: string }>();
  return row ? pageAddress(env, row.slug) : null;
}

/** publicPageUrl for a slug the caller already holds, so it costs no read. */
export function pageAddress(env: { APP_ENV: string; PUBLIC_PROFILE_ORIGIN?: string }, slug: string): string | null {
  return env.APP_ENV === "local" ? `/local/live/b/${encodeURIComponent(slug)}` : publicProfileUrlForSlug(env, slug);
}

/** A discovery answer's businesses, each page with its own public address, which staff send a guest (apps/owner order-made.tsx). */
export const withPageAddresses = <P extends { slug: string }, B extends { pages: P[] }>(env: { APP_ENV: string; PUBLIC_PROFILE_ORIGIN?: string }, businesses: B[]) =>
  businesses.map((business) => ({ ...business, pages: business.pages.map((page) => ({ ...page, url: pageAddress(env, page.slug) })) }));

/** The absolute https address of a published profile on PUBLIC_PROFILE_ORIGIN, or null when that origin is unset or not https. */
export function publicProfileUrlForSlug(env: { PUBLIC_PROFILE_ORIGIN?: string }, slug: string): string | null {
  const origin = env.PUBLIC_PROFILE_ORIGIN?.trim().replace(/\/$/, "");
  if (!origin || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin)) return null;
  return `${origin}/b/${encodeURIComponent(slug)}`;
}

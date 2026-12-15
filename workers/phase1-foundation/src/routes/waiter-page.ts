// Owns the waiter scan page routes on the app's own host: `/b/<slug>/waiter` and the local live view's
// `/local/live/b/<slug>/waiter`. In production the profile host serves `b/<slug>/waiter` straight from the static host,
// where publish writes it (domain/public-static-host.ts), so no Worker route is needed there; this route serves that same
// copy, and renders it from the live page only when the copy is not written yet. The page is tier 2 and up
// (profile-ui/site/waiter-page.ts): a live page whose data lacks `waiter: 1` has none. Mounted in src/index.ts; the
// /local/live/ route answers only locally, where the local demo page shows its waiter page whatever its tier.
import { Hono } from "hono";
import type { Context } from "hono";
import type { AppVariables, Env } from "../env";
import { freeItemPage } from "../domain/loyalty-guest";
import { STATIC_PAGE_CACHE_CONTROL, staticWaiterPageKey } from "../domain/public-static-host";
import { renderWaiterPage, waiterPageParts } from "../profile-ui/site/waiter-page";
import { northsideDemoProfile } from "../profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../profile-ui/site/site-demo-ar";
import { demoPageUrl, localDemoPage } from "./local-demo-page";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();

const PAGE_HEADERS = { "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };

async function liveHtml(context: Context<App>, slug: string): Promise<string | null> {
  const row = await context.env.DB.prepare(`SELECT pub.html_key AS key FROM slug_registry s
    JOIN business_pages p ON p.id = s.page_id JOIN businesses b ON b.id = p.business_id
    JOIN page_publications pub ON pub.id = p.published_publication_id
    WHERE s.slug = ? AND b.status = 'active' AND p.availability_state = 'available' AND p.deleted_at IS NULL`)
    .bind(slug).first<{ key: string }>();
  const artifact = row ? await context.env.PUBLIC_OUTPUT.get(row.key) : null;
  return artifact ? await artifact.text() : null;
}

// A live page that has no waiter page (tier 1, or no menu yet) answers a short page in the café's language, not the app's
// JSON 404 (job 7: a waiter opening the link on a tier 1 café saw {"error":"not_found"}).
const NO_WAITER_PAGE = {
  en: ["No waiter page", "This café's plan doesn't include the waiter page, or its menu isn't published yet. Ask the café owner."],
  ar: ["لا توجد صفحة للنادل", "باقة هذا المقهى لا تشمل صفحة النادل، أو قائمته لم تُنشر بعد. اسأل صاحب المقهى."],
} as const;

function noWaiterPage(context: Context<App>, liveHtml: string) {
  const ar = /<html[^>]*\slang="ar"/.test(liveHtml);
  const [title, text] = NO_WAITER_PAGE[ar ? "ar" : "en"];
  const html = `<!doctype html><html lang="${ar ? "ar" : "en"}" dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>`
    + `<body style="font:16px/1.5 system-ui,sans-serif;margin:2rem auto;max-width:32rem;padding:0 1rem"><h1 style="font-size:1.25rem">${title}</h1><p>${text}</p></body></html>`;
  return context.html(html, 404, { ...PAGE_HEADERS, "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
    "cache-control": "public, max-age=60" });
}

async function waiterPage(context: Context<App>, local: boolean) {
  if (local && context.env.APP_ENV !== "local") return context.notFound();
  const slug = context.req.param("slug") ?? "";
  if (!slug || slug.length > 120) return context.notFound();
  if (!local) {
    const stored = await context.env.PUBLIC_OUTPUT.get(staticWaiterPageKey(slug));
    if (stored) {
      const headers = new Headers({ ...PAGE_HEADERS, etag: stored.httpEtag, "content-type": "text/html; charset=utf-8",
        "cache-control": stored.httpMetadata?.cacheControl ?? STATIC_PAGE_CACHE_CONTROL });
      if (stored.customMetadata?.csp) headers.set("content-security-policy", stored.customMetadata.csp);
      if (context.req.header("if-none-match") === stored.httpEtag) return new Response(null, { status: 304, headers });
      return new Response(await stored.arrayBuffer(), { headers });
    }
  }
  const demo = context.env.APP_ENV === "local" && context.env.LOCAL_DEMO_PAGE_SLUG === slug;
  const arabic = context.req.query("lang") === "ar";
  // the demo page is drawn from the Northside content, so it needs no publication (the public demo's page is never
  // published; Dec 15: its waiter page answered 404 there)
  const html = demo ? await localDemoPage(context.env, slug, arabic, demoPageUrl(context, arabic)) : await liveHtml(context, slug);
  if (html === null) return context.notFound();
  const parts = waiterPageParts(html);
  let page = await freeItemPage(context.env.DB, slug, demo);
  if (!page) return context.notFound();
  if (!parts || (!demo && !parts.waiter)) return noWaiterPage(context, html);
  if (demo) {
    const profile = arabic ? northsideDemoProfileAr : northsideDemoProfile;
    page = { ...page, businessName: profile.businessName, language: profile.language, logo: profile.logo, cover: profile.cover, mediaBasePath: profile.mediaBasePath };
  }
  const rendered = await renderWaiterPage(page, parts, { slug });
  return context.html(rendered.html, 200, { ...PAGE_HEADERS, "content-security-policy": rendered.csp,
    "cache-control": local || demo ? "private, no-store" : STATIC_PAGE_CACHE_CONTROL });
}

router.get("/b/:slug/waiter", (context) => waiterPage(context, false));
router.get("/local/live/b/:slug/waiter", (context) => waiterPage(context, true));

export default router;

// Owns the free-item page routes on the app's own host: `/b/<slug>/free` and the local live view's
// `/local/live/b/<slug>/free`. In production the profile host serves `b/<slug>/free` straight from the static host, where
// publish writes it (domain/public-static-host.ts), so no Worker route is needed there; this route serves that same copy,
// and renders it only when the copy is not written yet. The page shows only business-level facts; the guest's token stays
// in the fragment (profile-ui/site/free-item-page.ts). Mounted in src/index.ts; the /local/live/ route answers only
// locally, like routes/domain.ts's other local live routes.
import { Hono } from "hono";
import type { Context } from "hono";
import type { AppVariables, Env } from "../env";
import { freeItemPage, type FreeItemPage } from "../domain/loyalty-guest";
import { publicProfileUrlForSlug } from "../domain/public-page-url";
import { STATIC_PAGE_CACHE_CONTROL, staticFreePageKey } from "../domain/public-static-host";
import { renderFreeItemPage } from "../profile-ui/site/free-item-page";
import { northsideDemoProfile } from "../profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../profile-ui/site/site-demo-ar";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();

/** The address a link preview names: the public origin's /b/<slug>/free when set, else the request's own https address. */
function sharedAddress(context: Context<App>, slug: string, local: boolean): string | null {
  const configured = local ? null : publicProfileUrlForSlug(context.env, slug);
  if (configured) return `${configured}/free`;
  const url = new URL(context.req.url), host = context.req.header("host") ?? url.host;
  const https = url.protocol === "https:" || context.req.header("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
  return https && /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `https://${host}${url.pathname}` : null;
}

/** The local demo page shows the Northside content instead of its saved profile (routes/domain.ts); its free page does too. */
function withLocalDemo(context: Context<App>, slug: string, page: FreeItemPage): FreeItemPage {
  if (context.env.APP_ENV !== "local" || !context.env.LOCAL_DEMO_PAGE_SLUG || context.env.LOCAL_DEMO_PAGE_SLUG !== slug) return page;
  const demo = context.req.query("lang") === "ar" ? northsideDemoProfileAr : northsideDemoProfile;
  return { ...page, businessName: demo.businessName, language: demo.language, logo: demo.logo, cover: demo.cover, mediaBasePath: demo.mediaBasePath };
}

const PAGE_HEADERS = { "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };

async function freePage(context: Context<App>, local: boolean) {
  if (local && context.env.APP_ENV !== "local") return context.notFound();
  const slug = context.req.param("slug") ?? "";
  if (!slug || slug.length > 120) return context.notFound();
  if (!local) {
    const stored = await context.env.PUBLIC_OUTPUT.get(staticFreePageKey(slug));
    if (stored) {
      const headers = new Headers({ ...PAGE_HEADERS, etag: stored.httpEtag, "content-type": "text/html; charset=utf-8",
        "cache-control": stored.httpMetadata?.cacheControl ?? STATIC_PAGE_CACHE_CONTROL });
      if (stored.customMetadata?.csp) headers.set("content-security-policy", stored.customMetadata.csp);
      if (context.req.header("if-none-match") === stored.httpEtag) return new Response(null, { status: 304, headers });
      return new Response(await stored.arrayBuffer(), { headers });
    }
  }
  const demo = context.env.APP_ENV === "local" && context.env.LOCAL_DEMO_PAGE_SLUG === slug;
  const found = await freeItemPage(context.env.DB, slug, demo);
  if (!found) return context.notFound();
  const { html, csp } = await renderFreeItemPage(withLocalDemo(context, slug, found), { slug, pageUrl: sharedAddress(context, slug, local) });
  // A live page's copy is not written yet: the same business-level page, so it caches like the static one.
  return context.html(html, 200, { ...PAGE_HEADERS, "content-security-policy": csp,
    "cache-control": local || demo ? "private, no-store" : STATIC_PAGE_CACHE_CONTROL });
}

router.get("/b/:slug/free", (context) => freePage(context, false));
router.get("/local/live/b/:slug/free", (context) => freePage(context, true));

export default router;

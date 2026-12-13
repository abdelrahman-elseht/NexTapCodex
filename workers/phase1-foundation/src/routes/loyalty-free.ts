// Owns the free-item page routes: `/b/<slug>/free` (production needs a Worker route for it on the profile host, which
// otherwise serves /b/* from the static host) and the local live view's `/local/live/b/<slug>/free`. The page shows only
// business-level facts; the guest's token stays in the fragment (profile-ui/site/free-item-page.ts). Mounted in
// src/index.ts; the /local/live/ route answers only locally, like routes/domain.ts's other local live routes.
import { Hono } from "hono";
import type { Context } from "hono";
import type { AppVariables, Env } from "../env";
import { freeItemPage, type FreeItemPage } from "../domain/loyalty-guest";
import { publicProfileUrlForSlug } from "../domain/public-page-url";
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

async function freePage(context: Context<App>, local: boolean) {
  if (local && context.env.APP_ENV !== "local") return context.notFound();
  const slug = context.req.param("slug") ?? "";
  if (!slug || slug.length > 120) return context.notFound();
  const demo = context.env.APP_ENV === "local" && context.env.LOCAL_DEMO_PAGE_SLUG === slug;
  const found = await freeItemPage(context.env.DB, slug, demo);
  if (!found) return context.notFound();
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const html = renderFreeItemPage(withLocalDemo(context, slug, found), { slug, pageUrl: sharedAddress(context, slug, local), nonce });
  return context.html(html, 200, {
    "cache-control": "private, no-store",
    "x-robots-tag": "noindex, nofollow",
    "referrer-policy": "no-referrer",
    "content-security-policy": `default-src 'none'; script-src 'self' 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self' https: data:; `
      + "connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  });
}

router.get("/b/:slug/free", (context) => freePage(context, false));
router.get("/local/live/b/:slug/free", (context) => freePage(context, true));

export default router;

// Owns the local demo page (LOCAL_DEMO_PAGE_SLUG): a real published page in the codespace that shows the Northside demo
// content, rendered and named by content hash like a publish, and its link-preview address. Local routes only:
// routes/domain.ts (/b/<slug>, /local/live/b/<slug>) and routes/waiter-page.ts (its waiter scan page).
import type { Env } from "../env";
import { northsideDemoProfile } from "../profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../profile-ui/site/site-demo-ar";
import { renderSitePage } from "../profile-ui/site/render-site-page";
import { assetsSource, fingerprintSitePage, storeSiteAssets } from "../domain/publication-site-assets";
import { storeSharedStaticFiles } from "../domain/public-static-host";

// The demo page's address for its link preview: the Host it was asked on, when asked over https (directly or via the codespace
// or tunnel's x-forwarded-proto); plain http (localhost) gives null and the page keeps the text tags only. Local routes only.
export function demoPageUrl(context: { req: { url: string; header(name: string): string | undefined } }, arabic: boolean): string | null {
  const url = new URL(context.req.url), host = context.req.header("host") ?? url.host;
  const https = url.protocol === "https:" || context.req.header("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
  return https && /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `https://${host}${url.pathname}${arabic ? "?lang=ar" : ""}` : null;
}

/** The demo shows the language switch (owner, Dec 15): it links to the same address with the other ?lang. */
export function withDemoLanguageSwitch<T extends object>(profile: T, arabic: boolean): T & { languageSwitchHref: string } {
  return { ...profile, languageSwitchHref: arabic ? "?lang=en#lang" : "?lang=ar#lang" };
}

// The demo page named by content hash like a published page, so the files are the ones a publish would store.
export async function localDemoPage(env: Env, slug: string, arabic: boolean, pageUrl: string | null): Promise<string> {
  const page = await fingerprintSitePage(renderSitePage(withDemoLanguageSwitch(arabic ? northsideDemoProfileAr : northsideDemoProfile, arabic),
    { publicPageSlug: slug, scriptBundle: env.SITE_SCRIPT_BUNDLE === "true", pageUrl }), assetsSource(env.ASSETS));
  await storeSiteAssets(env.PUBLIC_OUTPUT, page.files);
  await storeSharedStaticFiles(env, assetsSource(env.ASSETS));
  return page.html;
}

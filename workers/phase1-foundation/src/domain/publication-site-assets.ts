// Owns content-hashed names for the site CSS, JS, fonts and images a published customer page loads, and storing those
// files in R2. A published page names each file by its content (`site.css` -> `site.<16 hex>.css`), so the offline service
// worker can keep it (it saves only hashed names) and an old page keeps the exact files it was published with.
// Excludes rendering (render-site-page.ts), the page's other artifacts (publication.ts) and serving (index.ts).
//
// Map: siteAssetContentType, LAZY_SITE_ASSET_PATHS, fingerprintSitePage, inlineSiteStylesheet, readSiteStylesheet,
// plainSiteAssetHtml, storeSiteAssets, assetsSource.
import type { Fetcher, R2Bucket } from "@cloudflare/workers-types";
import { sha256Hex } from "./digests";
import { DERIVATIVE_COPY_CONCURRENCY, forEachLimited, writeAndVerify } from "./publication-media/derivatives";

const extensions = /\.(css|js|woff2|png|jpe?g|webp|avif|svg)$/;
// A path this module may rename: a file of the site folder, or the cart script shared with the older public page.
// Vendor files are loaded by plain name from JS (windows.js), so they keep their name.
const renamable = (path: string) => extensions.test(path) && !hashedSiteAsset.test(path)
  && (path === "/profile-assets/profile-cart-routing.js"
    || (/^\/profile-assets\/site\/[A-Za-z0-9._/-]+$/.test(path) && !path.startsWith("/profile-assets/site/assets/vendor/") && !path.includes("..")));
/** A content-hashed site file. Same rule as the service worker's "immutable" class (profile-sw-routing.js). */
export const hashedSiteAsset = /^\/profile-assets\/(?:site\/[A-Za-z0-9._/-]+|profile-cart-routing)\.[a-f0-9]{16}\.(?:css|js|woff2|png|jpe?g|webp|avif|svg)$/;

const contentTypes: Record<string, string> = {
  css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", woff2: "font/woff2", png: "image/png",
  jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml",
};
export function siteAssetContentType(path: string): string {
  return contentTypes[path.split(".").at(-1) ?? ""] ?? "application/octet-stream";
}

/** Files lazy-loader.js loads by plain name after first paint (its GROUPS, the overlay sheet, and the files cart.js asks
 *  for only when needed: phone.js (window.SitePhone), sent-order.js with order-ready.js and order-card.js (SiteSentOrder), empty-cart.js (SiteEmptyCart),
 *  stamps.js (SiteStamps) and group-cart.js (SiteGroup, SiteWaiterCode); receipt.js, which cart.js adds on the first touch in the cart, with paper-sound.js, crumple.js and receipt-away.js on the
 *  first touch of the order's details or summary; the order pager's paper.js and pager-show.js, which cart.js adds for a phone with a sent order; cart-split.js, once a friend's code was added; the gift PIN's pin-card.js (with a stamps card), pin-ask.js (order-ready.js, on a cashier's request) and the pin-kit.js both load; cart-rows.js, which it adds once the cart is open with something in it, and cart-time.js, on the first tap of Change beside a time, and gift.js with gift-line.js, only on a phone with a loyalty gift that works in the cart or a shared cart with a friend's, and friend-gifts.js after them for that, and gift-help.js, on one with a ready gift whose code another browser keeps; stamps.js asks for
 *  the films stamp-card.js and last-stamp.js, and for their sounds, stamp-sound.js), and menu-refresh.js with order-times.js, which catalog-data.js loads
 *  on the first tap of an item or the cart tab (menu-refresh.js keeps the open page's menu current; order-times.js, only on
 *  a page with order times, says when an order cannot be sent), group-after.js, which group-cart.js loads once a friend's code was read or shown, and quick-add.js, which catalog.js loads once the menu is on screen (what the + does). The page lists their hashed names in #nextap-asset-map.
 *  menu-times.js and menu-times-view.js join the catalog group only on a page with menu times; cart.js adds menu-times-cart.js on such a page,
 *  and menu-times-view.js adds menu-times-window.js when an item window or card first draws an item that is off or has choices.
 *  tests/unit/publication-site-assets.test.ts keeps this list equal to the loader's. */
export const LAZY_SITE_ASSET_PATHS = [
  "/profile-assets/site/site-overlay.css",
  "/profile-assets/site/catalog-data.js", "/profile-assets/site/select-pill.js", "/profile-assets/site/morph-dialog.js",
  "/profile-assets/site/catalog.js", "/profile-assets/site/windows.js", "/profile-assets/profile-cart-routing.js",
  "/profile-assets/site/cart-order.js", "/profile-assets/site/pager-request.js", "/profile-assets/site/cart.js",
  "/profile-assets/site/phone.js", "/profile-assets/site/sent-order.js", "/profile-assets/site/group-cart.js",
  "/profile-assets/site/empty-cart.js", "/profile-assets/site/stamps.js", "/profile-assets/site/order-ready.js",
  "/profile-assets/site/order-card.js", "/profile-assets/site/cart-time.js", "/profile-assets/site/cart-rows.js",
  "/profile-assets/site/gift.js", "/profile-assets/site/gift-line.js", "/profile-assets/site/friend-gifts.js", "/profile-assets/site/gift-help.js", "/profile-assets/site/cart-split.js",
  "/profile-assets/site/pin-card.js", "/profile-assets/site/pin-ask.js", "/profile-assets/site/pin-kit.js",
  "/profile-assets/site/stamp-card.js", "/profile-assets/site/last-stamp.js", "/profile-assets/site/receipt.js",
  "/profile-assets/site/paper-sound.js", "/profile-assets/site/crumple.js", "/profile-assets/site/receipt-away.js",
  "/profile-assets/site/stamp-sound.js", "/profile-assets/site/paper.js", "/profile-assets/site/pager-show.js",
  "/profile-assets/site/menu-refresh.js", "/profile-assets/site/order-times.js",
  "/profile-assets/site/group-after.js", "/profile-assets/site/quick-add.js",
  "/profile-assets/site/menu-times.js", "/profile-assets/site/menu-times-view.js", "/profile-assets/site/menu-times-cart.js",
  "/profile-assets/site/menu-times-window.js",
] as const;

export interface SiteAssetFile {
  /** Path the page loads, with the hash: /profile-assets/site/site.<hash>.css */
  path: string;
  /** R2 key in PUBLIC_OUTPUT: the path without its leading slash. */
  key: string;
  contentType: string;
  bytes: Uint8Array<ArrayBuffer>;
  sha256: string;
}

/** Reads a deployed site file by its plain path; null when the deployment has no such file. */
export type SiteAssetSource = (path: string) => Promise<Uint8Array | null>;

// In the page's own markup only code, fonts and icons are renamed. Photos keep their plain names: catalog.js and
// morph-dialog.js compare a markup photo's address with the same photo named in the page data (the offer card lookup, the
// item window's wide photo), and renaming one side would bring back the photo jump and blink (docs/known-issues/customer-site.md).
// Real pages load their photos from /media, which this module does not touch.
const pageFile = /\.(?:css|js|woff2|svg)$/;
const attributeReference = /\b(src|href)="(\/profile-assets\/[^"?#]+)"/g;
const cssUrl = /url\(\s*(["']?)([^"')\s]+)\1\s*\)/g;
const assetMapScript = /<script type="application\/json" id="nextap-asset-map">[^<]*<\/script>/;

function resolveCssReference(reference: string, cssPath: string): string | null {
  if (/^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|#|\/\/)/.test(reference)) return null;
  if (reference.startsWith("/")) return reference;
  const parts = cssPath.split("/").slice(0, -1);
  for (const part of reference.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "." && part !== "") parts.push(part);
  }
  return parts.join("/");
}

// The page's own stylesheet (site.css) is written into the page (owner, 2026-12-13: "do it anyway", after being told it
// saves no time on a first visit, since the intro covers the download, and adds about 15 KB to every load). The <style>
// takes the <link>'s place in the body, so the cascade is the same, and the head preload goes. Its url()s are absolute.
// Undo: drop the inlineSiteStylesheet calls (here and in index.ts's /local/preview/site); nothing else depends on it.
// The same holds for the Arabic sheet below.
const SITE_SHEET = "/profile-assets/site/site.css";
const siteSheetLink = /<link rel="stylesheet" href="(\/profile-assets\/site\/site(?:\.[a-f0-9]{16})?\.css)">/;
const siteSheetPreload = /<link rel="preload" href="\/profile-assets\/site\/site(?:\.[a-f0-9]{16})?\.css" as="style">/;

// The Arabic sheet (site-rtl.css, about 1.5 KB brotli, owner 2026-12-15 "the Arabic page should be as fast") is written in
// the same way, in its <link>'s place in the head: as a file it blocked the first paint behind about 20 preloads (Arabic
// first paint 7.8 s against English 2.8 s on a slow 3G test; 2.9 s inline).
export const SITE_RTL_SHEET = "/profile-assets/site/site-rtl.css";
const rtlSheetLink = /<link rel="stylesheet" href="(\/profile-assets\/site\/site-rtl(?:\.[a-f0-9]{16})?\.css)">/;

// The marks let plainSiteAssetHtml give back the renderer's own page (the static export compares with it).
const inlineSheetMark = "<!-- site.css inline -->";
const inlineSheet = /<style data-site-sheet>[\s\S]*?<\/style>/;
const inlineRtlSheet = /<style data-site-rtl-sheet>[\s\S]*?<\/style>/;
const safeCss = (css: string | null | undefined): css is string => Boolean(css) && !/<\/style/i.test(css!);

/** The page with site.css written in place of its <link> (and a short mark in place of its preload), and on an Arabic page
 *  site-rtl.css in place of its <link>. Each is left a file without its text, or when the text could end the <style> early. */
export function inlineSiteStylesheet(html: string, css: string | null, rtlCss: string | null = null): string {
  let result = html;
  if (safeCss(css) && siteSheetLink.test(result)) {
    result = result.replace(siteSheetPreload, inlineSheetMark).replace(siteSheetLink, () => `<style data-site-sheet>${css}</style>`);
  }
  if (safeCss(rtlCss) && rtlSheetLink.test(result)) result = result.replace(rtlSheetLink, () => `<style data-site-rtl-sheet>${rtlCss}</style>`);
  return result;
}

/** A site stylesheet as deployed (site.css unless told otherwise), with its url()s made absolute so it works inside the
 *  page; null when the deployment lacks it. */
export async function readSiteStylesheet(source: SiteAssetSource, sheetPath = SITE_SHEET): Promise<string | null> {
  const bytes = await source(sheetPath);
  if (!bytes) return null;
  return new TextDecoder().decode(bytes).replace(cssUrl, (whole, quote: string, reference: string) => {
    const path = reference ? resolveCssReference(reference, sheetPath) : null;
    return path ? `url(${quote}${path}${quote})` : whole;
  });
}

/**
 * Gives the site CSS, JS, fonts and icons the page loads a content-hashed name. A stylesheet's own url() references are renamed first (and
 * made absolute), so its hash covers the names it points to. A file the source does not have keeps its plain name.
 * Returns the page with the new names, site.css written into it (inlineSiteStylesheet) and, before </body>, the lazy
 * loader's list of hashed names.
 */
export async function fingerprintSitePage(html: string, source: SiteAssetSource): Promise<{ html: string; files: SiteAssetFile[] }> {
  const named = new Map<string, Promise<SiteAssetFile | null>>();
  const nameFor = (path: string): Promise<SiteAssetFile | null> => {
    let pending = named.get(path);
    if (!pending) {
      pending = (async () => {
        const original = await source(path);
        if (!original) return null;
        let bytes = Uint8Array.from(original);
        if (path.endsWith(".css")) {
          const css = new TextDecoder().decode(bytes);
          const references = [...css.matchAll(cssUrl)].map((match) => resolveCssReference(match[2] ?? "", path));
          const files = await Promise.all(references.map((reference) => reference && renamable(reference) ? nameFor(reference) : null));
          let index = 0;
          bytes = new TextEncoder().encode(css.replace(cssUrl, (whole, quote: string) => {
            const file = files[index++];
            return file ? `url(${quote}${file.path}${quote})` : whole;
          }));
        }
        const sha256 = await sha256Hex(bytes);
        const hashed = path.replace(extensions, `.${sha256.slice(0, 16)}.$1`);
        return { path: hashed, key: hashed.slice(1), contentType: siteAssetContentType(path), bytes, sha256 };
      })();
      named.set(path, pending);
    }
    return pending;
  };
  const referenced = [...new Set([...html.matchAll(attributeReference)].map((match) => match[2] ?? "")
    .filter((path) => renamable(path) && pageFile.test(path)))];
  const pageFiles = new Map(await Promise.all(referenced.map(async (path) => [path, await nameFor(path)] as const)));
  const lazyFiles = await Promise.all(LAZY_SITE_ASSET_PATHS.map(async (path) => [path, await nameFor(path)] as const));
  let result = html.replace(attributeReference, (whole, attribute: string, path: string) => {
    const file = pageFiles.get(path);
    return file ? `${attribute}="${file.path}"` : whole;
  });
  const sheetText = (link: RegExp) => {
    const sheetPath = link.exec(result)?.[1];
    const sheet = [...pageFiles.values()].find((file) => file !== null && file.path === sheetPath);
    return sheet ? new TextDecoder().decode(sheet.bytes) : null;
  };
  result = inlineSiteStylesheet(result, sheetText(siteSheetLink), sheetText(rtlSheetLink));
  const map = Object.fromEntries(lazyFiles.flatMap(([path, file]) => file ? [[path, file.path]] : []));
  const end = result.lastIndexOf("</body>");
  if (Object.keys(map).length > 0 && end >= 0) {
    const json = JSON.stringify(map).replaceAll("<", "\\u003c");
    result = `${result.slice(0, end)}<script type="application/json" id="nextap-asset-map">${json}</script>${result.slice(end)}`;
  }
  const files = new Map<string, SiteAssetFile>();
  for (const pending of named.values()) {
    const file = await pending;
    if (file) files.set(file.key, file);
  }
  return { html: result, files: [...files.values()].sort((left, right) => left.key.localeCompare(right.key)) };
}

/** The page as the renderer wrote it: plain site file names and no hashed-name list (the static export compares with it). */
export function plainSiteAssetHtml(html: string): string {
  return html.replace(assetMapScript, "")
    .replace(inlineSheetMark, `<link rel="preload" href="${SITE_SHEET}" as="style">`)
    .replace(inlineSheet, () => `<link rel="stylesheet" href="${SITE_SHEET}">`)
    .replace(inlineRtlSheet, () => `<link rel="stylesheet" href="${SITE_RTL_SHEET}">`)
    .replace(attributeReference, (whole, attribute: string, path: string) => hashedSiteAsset.test(path)
    ? `${attribute}="${path.replace(/\.[a-f0-9]{16}(\.[a-z0-9]+)$/, "$1")}"` : whole);
}

/** Site files the finished page still names plainly, because the deployment lacks them: the static host has no such file, so
 *  the page would load without it. Empty for a sound page. */
export function missingSiteFiles(html: string, files: readonly SiteAssetFile[]): string[] {
  const stored = new Set(files.map((file) => file.path));
  const named = [...html.matchAll(attributeReference)].map((match) => match[2] ?? "")
    .filter((path) => pageFile.test(path) && (renamable(path) || (hashedSiteAsset.test(path) && !stored.has(path))));
  const lazy = LAZY_SITE_ASSET_PATHS.filter((path) => !files.some((file) => file.path.replace(/\.[a-f0-9]{16}(\.[a-z0-9]+)$/, "$1") === path));
  return [...new Set([...named, ...lazy])];
}

// Keys already in R2, known to this Worker instance. A key holds its content's hash, so once there it never changes.
const storedKeys = new Set<string>();

/** Writes each hashed site file to R2 unless it is already there. Old files are never replaced or removed here, so pages
 *  published earlier keep loading the files they were published with. */
export async function storeSiteAssets(bucket: R2Bucket, files: SiteAssetFile[]): Promise<void> {
  await forEachLimited(files, DERIVATIVE_COPY_CONCURRENCY, async (file) => {
    if (storedKeys.has(file.key)) return;
    const existing = await bucket.head(file.key);
    if (!existing || existing.customMetadata?.sha256 !== file.sha256) {
      await writeAndVerify(bucket, file.key, file.bytes, file.sha256, file.contentType);
    }
    storedKeys.add(file.key);
  });
}

/** Reads site files from the Worker's static assets. 404 means the deployment has no such file; other failures throw. */
export function assetsSource(assets: Fetcher | undefined): SiteAssetSource {
  return async (path) => {
    if (!assets) return null;
    const response = await assets.fetch(`https://assets.invalid${path}`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Site asset ${path} could not be read (${response.status})`);
    return new Uint8Array(await response.arrayBuffer());
  };
}

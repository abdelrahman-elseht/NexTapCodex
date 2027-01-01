import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import {
  LAZY_SITE_ASSET_PATHS, SITE_RTL_SHEET, fingerprintSitePage, hashedSiteAsset, inlineSiteStylesheet, plainSiteAssetHtml, readSiteStylesheet,
  storeSiteAssets, type SiteAssetSource,
} from "../../workers/phase1-foundation/src/domain/publication-site-assets";

const publicRoot = new URL("../../workers/phase1-foundation/public", import.meta.url);
const fromPublicFolder: SiteAssetSource = async (path) => {
  try { return readFileSync(new URL(`.${path}`, `${publicRoot.href}/`)); } catch { return null; }
};
const context = createContext({ URL });
runInContext(readFileSync(new URL("profile-assets/profile-sw-routing.js", `${publicRoot.href}/`), "utf8"), context);
const routing = (context as unknown as { profileSwRouting: { classify(method: string, path: string): string } }).profileSwRouting;
// the code, fonts and icons a page loads (photos and links such as the contact card .vcf keep their names)
const references = (html: string) => [...html.matchAll(/\b(?:src|href)="(\/profile-assets\/[^"]+\.(?:css|js|woff2|svg))"/g)].map((match) => match[1] ?? "");

describe("content-hashed site files on a published page", () => {
  it("names every site file the page loads by its content, and the offline worker keeps them", async () => {
    const plain = renderSitePage(northsideDemoProfile, { publicPageSlug: "cafe" });
    const { html, files } = await fingerprintSitePage(plain, fromPublicFolder);
    const byPath = new Map(files.map((file) => [file.path, file]));
    const loaded = references(html);
    expect(loaded.filter((path) => path.startsWith("/profile-assets/site/")).length).toBeGreaterThan(5);
    for (const path of loaded) {
      expect(hashedSiteAsset.test(path), path).toBe(true);
      expect(routing.classify("GET", path), path).toBe("immutable");
      const file = byPath.get(path);
      expect(file, path).toBeDefined();
      expect(file?.key).toBe(path.slice(1));
      expect(path).toContain(`.${createHash("sha256").update(file?.bytes ?? new Uint8Array()).digest("hex").slice(0, 16)}.`);
    }
    // markup photos keep their plain names (the photo comparisons in catalog.js and morph-dialog.js)
    expect(html).toContain('src="/profile-assets/site/assets/logo-photo.avif"');
    // site.css is written into the page, where its <link> was, with absolute names; no request and no preload for it
    expect(html).not.toMatch(/href="\/profile-assets\/site\/site[.a-f0-9]*\.css"/);
    const sheet = /<style data-site-sheet>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";
    expect(sheet).toContain("--app-css");
    expect(html.indexOf("<style data-site-sheet>")).toBeGreaterThan(html.indexOf("<body"));
    expect(sheet).not.toMatch(/url\(\s*["']?\.\//);
    expect(sheet).toMatch(/url\("\/profile-assets\/site\/assets\/nav-tab-home\.[a-f0-9]{16}\.svg"\)/);
    expect(html).toContain('href="/profile-assets/site/shell.');
    // The renderer's own page comes back exactly when the names are undone (the static export compares this way).
    expect(plainSiteAssetHtml(html)).toBe(plain);
  });

  it("renames the fonts a stylesheet points to, so the stylesheet's name covers them", async () => {
    const { html, files } = await fingerprintSitePage(renderSitePage(northsideDemoProfile), fromPublicFolder);
    const fontsCss = files.find((file) => /^profile-assets\/site\/fonts\/fonts\.[a-f0-9]{16}\.css$/.test(file.key));
    expect(fontsCss).toBeDefined();
    const css = new TextDecoder().decode(fontsCss?.bytes);
    const urls = [...css.matchAll(/url\(([^)]+)\)/g)].map((match) => (match[1] ?? "").replace(/["']/g, ""));
    expect(urls.length).toBeGreaterThan(5);
    for (const url of urls) {
      expect(hashedSiteAsset.test(url), url).toBe(true);
      expect(files.some((file) => file.path === url), url).toBe(true);
    }
    // the preloaded first-view fonts are the same files the stylesheet names
    for (const preload of [...html.matchAll(/rel="preload" href="([^"]+\.woff2)"/g)].map((match) => match[1])) {
      expect(urls).toContain(preload);
    }
    // site.css points to its pictures by hashed absolute path; its iOS fixes stay byte for byte
    const siteCss = new TextDecoder().decode(files.find((file) => /^profile-assets\/site\/site\.[a-f0-9]{16}\.css$/.test(file.key))?.bytes);
    expect(siteCss).not.toMatch(/url\(["']?\.\/assets\//);
    expect(siteCss).toMatch(/url\("\/profile-assets\/site\/assets\/nextap-logo\.[a-f0-9]{16}\.svg"\)/);
    expect(siteCss).toContain("url(#fwr-fade)");
    const source = readFileSync(new URL("profile-assets/site/site.css", `${publicRoot.href}/`), "utf8");
    expect(siteCss.match(/translate3d/g)?.length).toBe(source.match(/translate3d/g)?.length);
    expect(siteCss.match(/-webkit-/g)?.length).toBe(source.match(/-webkit-/g)?.length);
  });

  it("lists the lazy loader's files by hashed name, and the list matches lazy-loader.js", async () => {
    const loader = readFileSync(new URL("profile-assets/site/lazy-loader.js", `${publicRoot.href}/`), "utf8");
    const groups = /const GROUPS = \{([\s\S]*?)\n {2}\};/.exec(loader)?.[1] ?? "";
    const named = [...groups.matchAll(/scripts: \[([^\]]*)\]/g)].flatMap((list) => [...(list[1] ?? "").matchAll(/'([a-z-]+)'/g)])
      .map((match) => `/profile-assets/site/${match[1]}.js`);
    expect(groups).toContain("SHARED");
    // phone.js, sent-order.js, empty-cart.js and group-cart.js are outside the groups: the loader loads each by name only when cart.js asks
    // (window.SitePhone, SiteSentOrder, SiteEmptyCart, SiteGroup, SiteWaiterCode). Every such name must be in the list, or a published page
    // asks the static host for a plain name it does not have.
    // stamps.js, asked for the same way, loads the two films and their sounds itself: load('stamp-card'), load('last-stamp') and load('stamp-sound').
    // quick-add.js: catalog.js adds it itself, once the menu is on screen and the phone is idle.
    // menu-refresh.js and order-times.js are outside it too: catalog-data.js loads them on the first tap of an item or the cart tab, from this same map.
    expect(loader).toContain("window.SitePhone = () => loadScript('phone')");
    const byName = [...new Set([...loader.matchAll(/loadScript\('([a-z-]+)'\)/g)].map((match) => `/profile-assets/site/${match[1]}.js`))];
    expect(byName).toEqual(expect.arrayContaining(["/profile-assets/site/phone.js", "/profile-assets/site/sent-order.js", "/profile-assets/site/empty-cart.js", "/profile-assets/site/stamps.js", "/profile-assets/site/group-cart.js"]));
    const films = [...readFileSync(new URL("profile-assets/site/stamps.js", `${publicRoot.href}/`), "utf8").matchAll(/ load\('([a-z-]+)'\)/g)].map((match) => `/profile-assets/site/${match[1]}.js`);
    expect(films).toEqual(["/profile-assets/site/stamp-card.js", "/profile-assets/site/last-stamp.js", "/profile-assets/site/stamp-sound.js"]);
    // cart.js itself adds order-ready.js, just before it asks for sent-order.js, and receipt.js on the first touch in the cart, with the receipt's
    // sounds, ball and bin (paper-sound.js, crumple.js, receipt-away.js) on the first touch of the order's details or summary.
    const own = [...readFileSync(new URL("profile-assets/site/cart.js", `${publicRoot.href}/`), "utf8").matchAll(/lateFile\('([a-z-]+)'/g)].map((match) => `/profile-assets/site/${match[1]}.js`);
    // group-cart.js adds group-after.js itself (and the QR drawing, by its one plain name)
    const group = [...readFileSync(new URL("profile-assets/site/group-cart.js", `${publicRoot.href}/`), "utf8").matchAll(/ load\('[A-Za-z]+', '([^']+)'\)/g)].map((match) => match[1] ?? "").filter((path) => !path.includes("/vendor/"));
    expect(group).toEqual(["/profile-assets/site/group-after.js"]);
    // for a phone with a sent order it also adds the order pager, after the receipt, its sounds and the ball: paper.js and pager-show.js
    // how those cards look and read, order-card.js, comes before order-ready.js; cart-time.js, the window that sets a time, on its first tap; cart-rows.js,
    // how a line leaves, once the cart is open with something in it; gift.js and gift-line.js, only with a loyalty gift that works in the cart or a friend's in a shared one, friend-gifts.js, only with a friend's, gift-help.js, only with a ready one and no code;
    // cart-split.js, each person's part of a group order, only once a friend's code was added; pin-card.js, only with a stamps card. gift-help.js and
    // pin-card.js also come with a tap on "Have a gift?" under the empty cart; menu-times-cart.js, only on a menu with times or when the server
    // refuses an order for one (reason off_time)
    expect(own).toEqual(["cart-split", "cart-time", "gift-help", "pin-card", "gift", "gift-line", "friend-gifts", "gift-help", "pin-card", "order-card", "order-ready", "receipt", "paper-sound", "crumple", "paper", "pager-show", "menu-times-cart", "receipt", "cart-rows", "paper-sound", "crumple", "receipt-away", "menu-times-cart"].map((name) => `/profile-assets/site/${name}.js`));
    // menu-times.js and menu-times-view.js join the catalog group only on a page with menu times.
    const timed = [...(/GROUPS\.catalog\.scripts\.splice\(3, 0, ([^)]*)\)/.exec(loader)?.[1] ?? "").matchAll(/'([a-z-]+)'/g)].map((match) => `/profile-assets/site/${match[1]}.js`);
    expect(timed).toEqual(["/profile-assets/site/menu-times.js", "/profile-assets/site/menu-times-view.js"]);
    // catalog.js adds quick-add.js, and menu-times-view.js menu-times-window.js, by their short names (late).
    const short = ["catalog.js", "menu-times-view.js"].flatMap((file) => [...readFileSync(new URL(`profile-assets/site/${file}`, `${publicRoot.href}/`), "utf8").matchAll(/\blate\('([a-z-]+)'/g)].map((match) => `/profile-assets/site/${match[1]}.js`));
    expect(short).toEqual(["/profile-assets/site/quick-add.js", "/profile-assets/site/menu-times-window.js"]);
    // the gift PIN: order-ready.js adds pin-ask.js on a cashier's request (by its whole path), and it and pin-card.js each load pin-kit.js
    const source = (name: string) => readFileSync(new URL(`profile-assets/site/${name}.js`, `${publicRoot.href}/`), "utf8");
    const gift = [...source("order-ready").matchAll(/'(\/profile-assets\/site\/pin-[a-z-]+\.js)'/g), ...["pin-ask", "pin-card"].flatMap((name) => [...source(name).matchAll(/ load\('(pin-[a-z-]+)'\)/g)])]
      .map((match) => match[1]!.startsWith("/") ? match[1]! : `/profile-assets/site/${match[1]}.js`);
    expect(gift).toEqual(["pin-ask", "pin-kit", "pin-kit"].map((name) => `/profile-assets/site/${name}.js`));
    expect([...LAZY_SITE_ASSET_PATHS].sort()).toEqual([...new Set([...own, ...group, ...gift, "/profile-assets/site/site-overlay.css", "/profile-assets/profile-cart-routing.js", "/profile-assets/site/menu-refresh.js", "/profile-assets/site/order-times.js", ...short, ...named, ...timed, ...byName, ...films])].sort());
    const { html } = await fingerprintSitePage(renderSitePage(northsideDemoProfileAr), fromPublicFolder);
    const map = JSON.parse(/<script type="application\/json" id="nextap-asset-map">([^<]*)<\/script><\/body>/.exec(html)?.[1] ?? "{}") as Record<string, string>;
    expect(Object.keys(map).sort()).toEqual([...LAZY_SITE_ASSET_PATHS].sort());
    for (const path of Object.values(map)) expect(routing.classify("GET", path), path).toBe("immutable");
    // Arabic: its own sheet is written into the head where its <link> was (owner 2026-12-15, Arabic first paint), and the
    // already-hashed Tajawal fonts keep their names
    expect(html).not.toMatch(/href="\/profile-assets\/site\/site-rtl[.a-f0-9]*\.css"/);
    const rtl = /<style data-site-rtl-sheet>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? "";
    expect(rtl).toContain("[dir=");
    expect(html.indexOf("<style data-site-rtl-sheet>")).toBeLessThan(html.indexOf("</head>"));
    expect(rtl).toContain('url("/profile-assets/fonts/tajawal-400-500.65d457016b34bfa0.woff2")');
    expect(html).toContain('href="/profile-assets/fonts/tajawal-400-500.65d457016b34bfa0.woff2"');
    expect(plainSiteAssetHtml(html)).toBe(renderSitePage(northsideDemoProfileAr));
  });

  it("keeps the old name for an unchanged file and gives a changed file a new one", async () => {
    const plain = renderSitePage(northsideDemoProfile);
    const first = await fingerprintSitePage(plain, fromPublicFolder);
    const again = await fingerprintSitePage(plain, fromPublicFolder);
    expect(again.html).toBe(first.html);
    const changed = await fingerprintSitePage(plain, async (path) => path === "/profile-assets/site/shell.js"
      ? new TextEncoder().encode("/* edited */") : fromPublicFolder(path));
    const shell = (html: string) => /src="(\/profile-assets\/site\/shell\.[a-f0-9]{16}\.js)"/.exec(html)?.[1];
    expect(shell(changed.html)).toBeDefined();
    expect(shell(changed.html)).not.toBe(shell(first.html));
    // the shell is named twice (its early preload and its script tag), so every mention changes and nothing else does
    expect(changed.html.replace(/shell\.[a-f0-9]{16}/g, "")).toBe(first.html.replace(/shell\.[a-f0-9]{16}/g, ""));
  });

  it("writes site.css into the local demo page too, with its relative names made absolute", async () => {
    const css = await readSiteStylesheet(fromPublicFolder);
    expect(css).not.toBeNull();
    expect(css).toContain('url("/profile-assets/site/assets/nav-tab-home.svg")');
    const plain = renderSitePage(northsideDemoProfile);
    const page = inlineSiteStylesheet(plain, css);
    expect(page).not.toContain('/profile-assets/site/site.css"');
    expect(page).toContain(`<style data-site-sheet>${css}</style>`);
    expect(plainSiteAssetHtml(page)).toBe(plain);
    expect(inlineSiteStylesheet(plain, null)).toBe(plain);
    expect(inlineSiteStylesheet(plain, "a{}</style><script>")).toBe(plain);
    // ?lang=ar: the Arabic sheet too
    const plainAr = renderSitePage(northsideDemoProfileAr);
    const rtl = await readSiteStylesheet(fromPublicFolder, SITE_RTL_SHEET);
    const pageAr = inlineSiteStylesheet(plainAr, css, rtl);
    expect(pageAr).toContain(`<style data-site-rtl-sheet>${rtl}</style>`);
    expect(pageAr).not.toContain('/profile-assets/site/site-rtl.css"');
    expect(plainSiteAssetHtml(pageAr)).toBe(plainAr);
    expect(inlineSiteStylesheet(plainAr, css, "a{}</style>")).toContain('/profile-assets/site/site-rtl.css"');
  });

  it("keeps the plain name of a file the deployment does not have", async () => {
    const plain = renderSitePage(northsideDemoProfile);
    const { html, files } = await fingerprintSitePage(plain, async () => null);
    expect(html).toBe(plain);
    expect(files).toEqual([]);
  });

  it("writes each file to R2 once and never replaces a stored one", async () => {
    const puts: string[] = [];
    const heads: string[] = [];
    const store = new Map<string, { sha256: string; bytes: Uint8Array }>();
    const bucket = {
      async head(key: string) { heads.push(key); const entry = store.get(key); return entry ? { customMetadata: { sha256: entry.sha256 } } : null; },
      async put(key: string, bytes: Uint8Array, options: { customMetadata: { sha256: string } }) {
        puts.push(key);
        if (!store.has(key)) store.set(key, { sha256: options.customMetadata.sha256, bytes });
      },
      async get(key: string) { const entry = store.get(key); return entry ? { arrayBuffer: async () => entry.bytes.slice().buffer } : null; },
    };
    const { files } = await fingerprintSitePage(renderSitePage(northsideDemoProfile, { publicPageSlug: "unit" }), async (path) => {
      const bytes = await fromPublicFolder(path);
      return bytes && path.endsWith(".js") ? new TextEncoder().encode(`${new TextDecoder().decode(bytes)}\n/* store test */`) : bytes;
    });
    const already = files.find((file) => file.key.endsWith(".css"));
    if (!already) throw new Error("no stylesheet");
    store.set(already.key, { sha256: already.sha256, bytes: already.bytes });
    await storeSiteAssets(bucket as never, files);
    expect(puts.sort()).toEqual(files.map((file) => file.key).filter((key) => key !== already.key).sort());
    puts.length = 0;
    heads.length = 0;
    await storeSiteAssets(bucket as never, files);
    expect(puts).toEqual([]);
    expect(heads).toEqual([]);
  });
});

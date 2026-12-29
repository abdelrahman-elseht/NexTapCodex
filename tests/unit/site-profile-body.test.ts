import { fitName, headingFace, textWidth } from "../../workers/phase1-foundation/src/profile-ui/site/heading-fit";
import { describe, expect, it } from "vitest";
import { renderSiteProfileBody } from "../../workers/phase1-foundation/src/profile-ui/site/site-body-profile";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { sitePreloaderGateScript } from "../../workers/phase1-foundation/src/profile-ui/site/site-body-preloader";
import { sitePreloaderStyle } from "../../workers/phase1-foundation/src/profile-ui/site/site-preloader-style";
import { sitePageColor } from "../../workers/phase1-foundation/src/profile-ui/site/site-page-color";
import { getBusinessTypePreset } from "../../workers/phase1-foundation/src/domain/profile-presentation";
import { contrastRatio, sitePalette } from "../../workers/phase1-foundation/src/profile-ui/site/site-palette";
import { checkPaletteTokens, paletteTokens, rgbOf, type Rgb } from "../../workers/phase1-foundation/src/domain/palette-colors";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";
import { validateProfileContentFields } from "../../workers/phase1-foundation/src/domain/profile-validation";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { sitePageData } from "../../workers/phase1-foundation/src/profile-ui/site/site-page-data";

// The demo with its live offers removed: a page with no catalog has no Top picks band.
const withoutLiveOffers = (): BusinessProfileViewModel => {
  const model: BusinessProfileViewModel = { ...northsideDemoProfile };
  delete model.liveOffers;
  return model;
};

const sparse: BusinessProfileViewModel = {
  language: "en",
  direction: "ltr",
  brandName: "Kiosk",
  businessName: "Kiosk",
  logo: { src: "/profile-assets/site/assets/logo.svg", alt: "Kiosk logo" },
  cover: { src: "/profile-assets/site/assets/cover.png", alt: "" },
  location: "",
  openStatus: "",
  rating: "",
  contact: { phone: "+14165550148" },
  actions: { directions: "https://maps.google.com/?q=Kiosk" },
  services: [],
  testimonials: [],
  about: { body: "" },
  gallery: [],
  socialLinks: [],
  openingHours: [],
  branches: [],
  faqs: [],
  payments: [],
  footerLogo: { src: "", alt: "" },
};

const sectionHeadings = ["Services", "Top picks", "Reviews", "Gallery", "Social links", "Opening hours", "Locations", "FAQs", "Payment options"];

describe("bound site profile body", () => {
  it("keeps a hidden About out of the empty cart too", () => {
    const model: BusinessProfileViewModel = { ...sparse, about: { body: "We bake every morning." } };
    expect(sitePageData(model).aboutText).toBe("We bake every morning.");
    expect(sitePageData({ ...model, hiddenSections: ["about"] }).aboutText).toBe("");
  });

  it("puts the first-paint gate in the head before stylesheets", () => {
    const html = renderSitePage(northsideDemoProfile);
    const head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"));
    const gate = head.indexOf(":where(body > :not(#preloader)) { visibility: var(--app-css, hidden); }");
    // Stylesheets may sit in the body (after the preloader); the gate must still come before the first one in the document.
    const stylesheet = html.indexOf('<link rel="stylesheet"') - html.indexOf("<head>");
    expect(gate).toBeGreaterThan(-1);
    expect(stylesheet).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(stylesheet);
    expect(head).toContain("html[data-loading] body > :not(#preloader) { opacity: 0 !important; }");
    expect(html).toContain('aria-hidden="true" focusable="false" data-index="2" style="opacity:0"><circle');
  });

  it("draws the bottom bar's bubbles and icons inline, with the same paths and colours as their asset files and no image request", () => {
    const html = renderSitePage(northsideDemoProfile);
    const nav = html.slice(html.indexOf('<nav class="tabbar"'), html.indexOf("</nav>"));
    expect(nav).not.toContain("<img");
    for (const name of ["nav-tab-home", "nav-tab-catalog", "nav-tab-cart", "nav-icon-home", "nav-icon-catalog", "nav-icon-cart"]) {
      const file = readFileSync(`workers/phase1-foundation/public/profile-assets/site/assets/${name}.svg`, "utf8");
      const paths = [...file.matchAll(/<path id="[^"]*" d="([^"]+)"/g)].map((m) => `<path d="${m[1]}"/>`).join("");
      expect(paths.length).toBeGreaterThan(0);
      expect(nav).toContain(paths);
    }
    expect(nav.match(/class="tab-bubble"[^>]*><circle cx="71.6667" cy="30" r="25" fill="#D4AF6A" stroke-width="2" stroke="#F7F4EB"\/><g stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="#3D1221">/g)).toHaveLength(3);
    expect(nav.match(/class="tab-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="#F7F4EB"/g)).toHaveLength(3);
  });

  it("draws the WhatsApp and Reviews tiles' icons from the page's symbols, with the same path as their asset files", () => {
    const html = renderSitePage(northsideDemoProfile);
    expect(html).not.toMatch(/<img class="qa-icon"/);
    for (const name of ["whatsapp", "google"]) {
      expect(html).toContain(`<svg class="qa-icon" aria-hidden="true"><use href="#site-icon-${name}"/></svg>`);
      const file = readFileSync(`workers/phase1-foundation/public/profile-assets/site/assets/icon-${name}.svg`, "utf8");
      const d = /<path id="Vector" d="([^"]+)" fill="#490F24"\/>/.exec(file)?.[1];
      expect(d).toBeDefined();
      expect(html).toContain(`<symbol id="site-icon-${name}" viewBox="0 0 24 24" fill="none"><path d="${d}" fill="#490F24"/></symbol>`);
    }
  });

  it("paints a café's own palette on the guest page, and leaves the default palette's page exactly as the template", () => {
    const preset = getBusinessTypePreset(null);
    const withPalette = (primary: string, secondary: string) => renderSitePage({ ...northsideDemoProfile,
      presentation: { preset, palette: { primary, secondary } } });
    const plain = renderSitePage({ ...northsideDemoProfile, presentation: { preset, palette: { primary: "#491024", secondary: "#D7AD58" } } });
    expect(plain).toBe(renderSitePage(northsideDemoProfile));
    // The default palette (#491024 / #D7AD58) is the template's own: nothing added.
    expect(withPalette("#491024", "#D7AD58")).toBe(plain);
    const teal = withPalette("#0B3D5C", "#F2B33D");
    const htmlTag = /<html[^>]*>/.exec(teal)?.[0] ?? "";
    expect(htmlTag).toContain('style="background-color:#0b3d5c;--primary:#0b3d5c;--accent:#f2b33d;--announcement:#105783;');
    expect(htmlTag).toContain("--g-base:5 29 43");
    // the dark tints over the photos and the offer panel follow too (template mockup review, 2026-12-15)
    expect(htmlTag).toContain("--tint-deep:5 27 41;--tint-panel:7 38 57;--tint-hero:5 27 40");
    // and site.css draws no burgundy of its own outside the tokens
    const css = readFileSync("workers/phase1-foundation/public/profile-assets/site/site.css", "utf8");
    expect(css).not.toMatch(/rgba\(\s*(?:73,\s*15,\s*36|33,\s*9,\s*22|45,\s*9,\s*23|32,\s*7,\s*19)\b/);
    expect(teal).toContain('<meta name="theme-color" content="#0b3d5c">');
    expect(teal).toContain('[fill="#490F24" i]{fill:var(--primary)}');
    expect(htmlTag).toContain("--ink:#072639;--ink-dark:#062335;--tint-deep:5 27 41;--tint-panel:7 38 57;--tint-hero:5 27 40;--tint-shade:5 26 40");
    // the Wi-Fi QR in the café's colours (accent and cream on the main colour, N mark too), drawn by the swarm, not the stored gold SVG
    expect(teal).toContain('id="wifi-qr" data-qr="#f2b33d,#f8f4ec,#f2b33d"');
    expect(plain).not.toContain("data-qr");
    const stored = { ...northsideDemoProfile, wifi: { ...northsideDemoProfile.wifi!, qrSvgPath: "/publications/b/p/v1/wifi-qr/abc.svg" } };
    expect(renderSitePage(stored)).toContain('"qrSvgPath":"/publications/b/p/v1/wifi-qr/abc.svg"');
    expect(renderSitePage({ ...stored, presentation: { preset, palette: { primary: "#0B3D5C", secondary: "#F2B33D" } } })).not.toContain("qrSvgPath");
    expect(teal).toContain('[stroke="#2D0917" i]{stroke:var(--ink)}');
    // custom palettes only: 579 B raw, 245 B gzip (Dec 15, six more tokens for the burgundy tones site.css had as literals; limit 600 OK'd by the owner)
    expect(teal.length - plain.length).toBeLessThan(600);
    // A bad colour never reaches the page.
    expect(withPalette("red;}</style>", "#F2B33D")).toBe(plain);
    expect(sitePalette({ primary: "#0b3d5c", secondary: "#f2b33d" })).toMatchObject({ pageColor: "#0b3d5c" });
    expect(sitePalette(null)).toEqual({ pageColor: sitePageColor, vars: "", css: "", wifiQr: "" });
    // the home tab's raised bubble used to stay gold and wine whatever the palette
    expect(sitePalette({ primary: "#0b3d5c", secondary: "#f2b33d" }).css).toContain(".tab-bubble circle{fill:var(--accent)}");
  });

  it("keeps every palette contrast pair at WCAG AA on every seeded palette (e2e Dec 15: Terracotta and Olive ink failed)", () => {
    const seeded: Record<string, [string, string]> = { oliveInk: ["#3f4a2b", "#c8a45d"], terracotta: ["#a4502f", "#e2b07a"], harbor: ["#1f4e6b", "#8fc1d4"], berry: ["#6b1f4a", "#e3a1c4"] };
    const token = (vars: string, name: string) => rgbOf(new RegExp(`--${name}:(#[0-9a-f]{6})`).exec(vars)![1]!);
    const triplet = (vars: string, name: string) => new RegExp(`--${name}:(\\d+) (\\d+) (\\d+)`).exec(vars)!.slice(1).map(Number) as Rgb;
    for (const [name, [primary, accent]] of Object.entries(seeded)) {
      const vars = sitePalette({ primary, secondary: accent }).vars;
      // the page writes what the shared pair list checks
      const tokens = { ...paletteTokens(token(vars, "primary"), token(vars, "accent")), announcement: token(vars, "announcement"),
        ink: token(vars, "ink"), inkDark: token(vars, "ink-dark"), gLift: triplet(vars, "g-lift"), gBase: triplet(vars, "g-base") };
      for (const pair of checkPaletteTokens(tokens)) expect(pair.ratio, `${name} ${pair.label}`).toBeGreaterThanOrEqual(pair.minimum);
      expect(contrastRatio(token(vars, "accent"), token(vars, "primary")), `${name} accent on main`).toBeGreaterThanOrEqual(4.5);
    }
    // Palettes that already pass keep their own colours.
    expect(sitePalette({ primary: "#6b1f4a", secondary: "#e3a1c4" }).vars).toContain("--primary:#6b1f4a;--accent:#e3a1c4;");
  });

  it("paints the page colour from the first bytes in every language, and keeps it equal to site.css and the intro's panels", () => {
    const css = readFileSync("workers/phase1-foundation/public/profile-assets/site/site.css", "utf8");
    expect(/:root\s*\{[^}]*--primary:\s*(#[0-9a-f]{6})/i.exec(css)?.[1]?.toLowerCase()).toBe(sitePageColor);
    expect(sitePreloaderStyle).toContain(`#preloader .pl-shade {\n    position: absolute;\n    background-color: var(--primary, ${sitePageColor});`);
    expect(css).not.toContain("#preloader");
    expect(css).not.toContain("@keyframes pl-");
    for (const html of [renderSitePage(northsideDemoProfile), renderSitePage(northsideDemoProfileAr)]) {
      const htmlTag = /<html[^>]*>/.exec(html)?.[0] ?? "";
      expect(htmlTag).toContain(`style="background-color:${sitePageColor}"`);
      expect(html.indexOf(htmlTag)).toBeLessThan(html.indexOf("<head>"));
      expect(html).toContain(`<meta name="theme-color" content="${sitePageColor}">`);
      expect(html).toContain(`#preloader { position: fixed; inset: 0; z-index: 1000; background-color: var(--primary, ${sitePageColor}); }`);
    }
    expect(readFileSync("workers/phase1-foundation/public/profile-assets/site/site.css", "utf8")).not.toContain(":where(body");
  });

  it("wraps a long café name inside the hero instead of running off the screen (job 7)", () => {
    // each line is sized to the page when it is published (heading-fit.ts), so no line is wider than it
    for (const name of ["The Very Long Neighbourhood Coffee Roastery Company", "Donaudampfschifffahrtsgesellschaft"]) {
      const { size, lines } = fitName(name, headingFace("en"));
      expect(renderSiteProfileBody({ ...northsideDemoProfile, businessName: name })).toContain(`<h1 class="site-hero-name pop-sb" style="font-size:${size}px">`);
      for (const line of lines) expect((textWidth(line, headingFace("en")) - 0.05 * line.length) * size).toBeLessThanOrEqual(362);
    }
  });

  it("places the stylesheet after the preloader and before the page content", () => {
    const html = renderSiteProfileBody(northsideDemoProfile);
    expect(html.indexOf('id="preloader"')).toBeLessThan(html.indexOf('<!-- site stylesheet -->'));
    expect(html.indexOf('<!-- site stylesheet -->')).toBeLessThan(html.indexOf('<div class="app">'));
  });

  it("renders the intro left-to-right in both languages, so the counter and letters read the same", () => {
    const english = renderSitePage(northsideDemoProfile);
    const arabic = renderSitePage(northsideDemoProfileAr);
    for (const html of [english, arabic]) expect(html).toMatch(/<div id="preloader" hidden data-look="[0-9a-z]+" dir="ltr">/);
  });

  it("scales the intro to final-next x 0.8: hides at 6 s, the gate fallback waits past the hide", () => {
    const css = sitePreloaderStyle;
    expect(css).toContain("animation: pl-hide 0s linear 6s forwards;");
    expect(css).toContain("animation: pl-rule 6s linear forwards;");
    expect(css).toContain("animation-delay: 4.48s;");
    expect(css).toContain("animation-duration: 1.04s;");
    const fallback = Number(/setTimeout\(fallback, (\d{4,})\)/.exec(sitePreloaderGateScript)?.[1]);
    expect(fallback).toBeGreaterThan(6000);
  });

  // Runs the gate with a stored first-visit flag, a stylesheet that has or has not applied after the wait, and the
  // page's first-view fonts and pictures in (whole) or still loading.
  // seen: true is the old stored mark "1", a string is a stored first-screen look; look is the page's data-look.
  const runGate = (seen: boolean | string, styled: boolean, whole = true, look?: string) => {
    const listeners: Record<string, Array<(event: unknown) => void>> = {};
    const storage: Record<string, string> = {};
    const el = {
      hidden: true, removed: false, isConnected: true, style: {} as Record<string, string>,
      dataset: (look ? { look } : {}) as Record<string, string>,
      remove() { this.removed = true; this.isConnected = false; },
      addEventListener(type: string, fn: (event: unknown) => void) { (listeners[type] ??= []).push(fn); },
      getAnimations: () => [] as Array<{ playState: string }>,
    };
    const timers: Array<() => void> = [];
    const delays: number[] = [];
    const root = { dataset: {} as Record<string, string> };
    const sheet = { styled };
    const page = { whole, readyState: "interactive" };
    const docListeners: Record<string, Array<() => void>> = {};
    const face = { get status() { return page.whole ? "loaded" : "loading"; } };
    const fonts = {
      get status() { return page.whole ? "loaded" : "loading"; },
      forEach: (fn: (f: typeof face) => void) => fn(face),
      addEventListener(type: string, fn: () => void) { (docListeners["fonts:" + type] ??= []).push(fn); },
      removeEventListener(type: string, fn: () => void) { docListeners["fonts:" + type] = (docListeners["fonts:" + type] ?? []).filter((f) => f !== fn); },
    };
    const picture = { get complete() { return page.whole; } };
    vm.runInNewContext(sitePreloaderGateScript, {
      document: {
        getElementById: () => el, documentElement: root, fonts, querySelectorAll: () => [picture],
        get readyState() { return page.readyState; },
        addEventListener(type: string, fn: () => void) { (docListeners[type] ??= []).push(fn); },
        removeEventListener(type: string, fn: () => void) { docListeners[type] = (docListeners[type] ?? []).filter((f) => f !== fn); },
      },
      localStorage: { getItem: (k: string) => storage[k] ?? (seen === true ? "1" : seen || null), setItem: (k: string, v: string) => { storage[k] = v; } },
      location: { host: "example.test", pathname: "/b/demo" },
      matchMedia: () => ({ matches: false }),
      getComputedStyle: () => ({ getPropertyValue: () => (sheet.styled ? " visible" : "") }),
      setTimeout: (fn: () => void, ms: number) => { timers.push(fn); delays.push(ms); },
      dispatchEvent() {},
      Event: class { constructor(public type: string) {} },
      performance: { now: () => 0 },
    });
    const fire = (type: string, event: unknown) => (listeners[type] ?? []).forEach((fn) => fn(event));
    const fireDoc = (type: string) => [...(docListeners[type] ?? [])].forEach((fn) => fn());
    return { el, timers, delays, root, fire, fireDoc, page, sheet, storage };
  };

  it("plays the intro on a first visit, and on a later visit only when the page's files are still loading", () => {
    expect(runGate(false, false).el.hidden).toBe(false);
    const cached = runGate(true, true);
    expect(cached.el.hidden).toBe(true);
    cached.timers[0]!();
    expect(cached.el.removed).toBe(true);
    const slow = runGate(true, false);
    slow.timers[0]!();
    expect(slow.el.hidden).toBe(false);
  });

  it("plays the intro once more when what a guest sees first has changed, and not for an unchanged page", () => {
    const changed = runGate("look-a", true, true, "look-b");
    expect(changed.el.hidden).toBe(false);
    expect(Object.values(changed.storage)).toEqual(["look-b"]);
    const same = runGate("look-b", true, true, "look-b");
    expect(same.el.hidden).toBe(true);
    same.timers[0]!();
    expect(same.el.removed).toBe(true);
    // A visitor from before looks existed is taken as unchanged, and gets the current look stored.
    const old = runGate(true, true, true, "look-b");
    expect(old.el.hidden).toBe(true);
    expect(Object.values(old.storage)).toEqual(["look-b"]);
  });

  it("marks the first screen by its name, cover, logo, language and tiles, not by text further down", async () => {
    const { firstScreenLook } = await import("../../workers/phase1-foundation/src/profile-ui/site/site-body-profile");
    const base = firstScreenLook(northsideDemoProfile);
    expect(renderSitePage(northsideDemoProfile)).toContain(`<div id="preloader" hidden data-look="${base}"`);
    expect(firstScreenLook({ ...northsideDemoProfile, businessName: "Another Cafe" })).not.toBe(base);
    expect(firstScreenLook({ ...northsideDemoProfile, cover: { ...northsideDemoProfile.cover, src: "/other.avif" } })).not.toBe(base);
    expect(firstScreenLook({ ...northsideDemoProfile, actions: { ...northsideDemoProfile.actions, reviews: "" } })).not.toBe(base);
    expect(firstScreenLook({ ...northsideDemoProfile, rating: "1.0" })).toBe(base);
    expect(firstScreenLook({ ...northsideDemoProfile, services: northsideDemoProfile.services.slice(1) })).toBe(base);
  });

  it("holds a later visit's page hidden until its fonts and top pictures are in, and plays the intro if they are not by then", () => {
    const quick = runGate(true, true, false);
    expect(quick.root.dataset.loading).toBe("");
    expect(quick.el.hidden).toBe(true);
    quick.fireDoc("load");
    expect(quick.root.dataset.loading).toBe("");
    quick.page.whole = true;
    quick.fireDoc("fonts:loadingdone");
    expect(quick.root.dataset.loading).toBeUndefined();
    expect(quick.el.removed).toBe(true);
    expect(quick.root.dataset.intro).toBe("off");
    quick.timers[0]!();
    expect(quick.el.hidden).toBe(true);

    const late = runGate(true, true, false);
    late.timers[0]!();
    expect(late.root.dataset.loading).toBeUndefined();
    expect(late.el.hidden).toBe(false);
    expect(late.root.dataset.intro).toBe("on");

    const first = runGate(false, false, false);
    expect(first.root.dataset.loading).toBeUndefined();
  });

  it("waits only on top pictures that are <img> elements, so an inline icon never holds a repeat visit", () => {
    const selector = /querySelectorAll\("([^"]+)"\)\)\.every\(\(img\) => img\.complete\)/.exec(sitePreloaderGateScript)?.[1];
    expect(selector).toBeDefined();
    for (const part of selector!.split(",").map((p) => p.trim())) expect(part).toMatch(/(^|\s)img(\.[\w-]+)*$/);
  });

  it("counts the intro's touch and removal timers from its first animation, so a late stylesheet never cuts it short", () => {
    const gate = runGate(false, false);
    expect(gate.el.hidden).toBe(false);
    expect(gate.root.dataset.intro).toBe("on");
    // No timers while the stylesheet (and with it the CSS clock) has not started.
    expect(gate.delays).toEqual([]);
    gate.fire("animationstart", { animationName: "pl-rule" });
    gate.fire("animationstart", { animationName: "pl-rows" });
    expect(gate.root.dataset.intro).toBe("run");
    expect(gate.delays).toEqual([4480, 6500, 4300]);
    // The fallback waits while an intro animation still runs (a paused tab), and removes it once none does.
    const running = [{ playState: "running" }];
    gate.el.getAnimations = () => running;
    gate.timers[1]!();
    expect(gate.el.removed).toBe(false);
    running[0]!.playState = "finished";
    gate.timers[3]!();
    expect(gate.el.removed).toBe(true);
    expect(gate.root.dataset.intro).toBe("off");
  });

  it("holds the intro before its panels open while site.css has not applied, and resumes it when it does", () => {
    const gate = runGate(false, false);
    const anim = (playState: string, currentTime: number) => ({ playState, currentTime, paused: false, played: false, pause() { this.paused = true; }, play() { this.played = true; } });
    const rolling = anim("running", 4310), late = anim("running", 4600), done = anim("finished", 6000);
    gate.el.getAnimations = () => [rolling, late, done];
    gate.fire("animationstart", { animationName: "pl-rule" });
    gate.timers[2]!(); // the 4.3 s hold check; site.css is still missing
    expect([rolling.paused, late.paused, done.paused]).toEqual([true, true, false]);
    expect(late.currentTime).toBe(4470);
    expect(rolling.currentTime).toBe(4310);
    // Touch is not released and the fallback does not remove the paused intro while held.
    gate.timers[0]!();
    expect(gate.el.style.pointerEvents).toBeUndefined();
    gate.timers[1]!();
    expect(gate.el.removed).toBe(false);
    gate.sheet.styled = true;
    gate.fireDoc("load");
    expect([rolling.played, late.played, done.played]).toEqual([true, true, false]);
    expect(gate.el.style.pointerEvents).toBe("none");
  });

  it("does not hold the intro when site.css applied before the panels open", () => {
    const gate = runGate(false, true);
    const a = { playState: "running", currentTime: 4310, pause: () => { throw new Error("paused"); }, play() {} };
    gate.el.getAnimations = () => [a];
    gate.fire("animationstart", { animationName: "pl-rule" });
    gate.timers[3]!(); // the hold check finds site.css applied (timers[0] is the 1 s safety net)
    gate.timers[1]!();
    expect(gate.el.style.pointerEvents).toBe("none");
  });

  it("removes the intro once its hide animation ends", () => {
    const gate = runGate(false, true);
    gate.fire("animationend", { target: gate.el, animationName: "pl-hide" });
    expect(gate.el.removed).toBe(true);
    expect(gate.root.dataset.intro).toBe("off");
  });

  it("renders the prototype profile sections from the northside fixture", () => {
    const html = renderSiteProfileBody(northsideDemoProfile);
    expect(html).toMatch(/<h1 class="site-hero-name pop-sb"[^>]*><span dir="auto" class="site-hero-line">Northside<\/span> <span dir="auto" class="site-hero-line">Coffee<\/span><\/h1>/);
    for (const heading of [...sectionHeadings, "About Northside"]) expect(html).toContain(`<span>${heading}</span></h2>`);
    expect(html.match(/class="flip"/g)).toHaveLength(3);
    // Top picks is filled by catalog.js with the menu's own cards, so only the three locations are server-rendered cards.
    expect(html).toContain("id=\"home-offers\"");
    expect(html.match(/class="photo-card"/g)).toHaveLength(3);
    expect(html.match(/class="review"/g)).toHaveLength(3);
    // Book now's WhatsApp link is built here, with the service and its price in the message (site-cta.ts).
    expect(html).toContain(`href="https://wa.me/14165550148?text=${encodeURIComponent("Hi Northside Coffee, I'd like to book: Thoughtful brews, from 60.00 EGP").replace(/'/g, "&#39;")}"`);
    expect(html).toContain('href="tel:+14165550148"');
    expect(html).toContain('href="https://wa.me/14165550148"');
  });

  it("omits every section whose data is empty and keeps the hidden FAQ and payment bands for faq.js", () => {
    const html = renderSiteProfileBody(sparse);
    for (const heading of [...sectionHeadings, "About Kiosk"]) expect(html).not.toContain(heading);
    expect(html).toContain('<section class="band" id="faq-band" hidden></section>');
    expect(html).toContain('<section class="band" id="payment-band" hidden></section>');
    expect(html).toContain('id="footer-host"');
    expect(html).not.toContain('id="wifi-qa"');
    expect(html).not.toContain("hero-meta");
  });

  it("escapes every text value and keeps unsafe links out of href", () => {
    const html = renderSiteProfileBody({
      ...northsideDemoProfile,
      businessName: "<script>alert(1)</script>",
      brandName: "<b>Brand</b>",
      testimonials: [{ quote: "<img src=x onerror=alert(1)>", author: "<i>A</i>", rating: "5.0", note: "<em>note</em>" }],
      faqs: [{ question: "<q>?</q>", answer: "<a>x</a>" }],
      socialLinks: [{ label: "Site", href: "javascript:alert(1)", icon: "icon-tiktok.svg", handle: "<u>h</u>" }],
    });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("&lt;em&gt;note&lt;/em&gt;");
    expect(html).toContain("&lt;q&gt;?&lt;/q&gt;");
    expect(html).toContain("&lt;b&gt;Brand&lt;/b&gt;");
    expect(html).not.toContain("javascript:alert");
  });

  it("shows the review note as the second line under the author, and omits it when empty", () => {
    const html = renderSiteProfileBody(northsideDemoProfile);
    expect(html).toContain('<b dir="auto">MAYA R.</b><span dir="auto">Regular since 2022</span>');
    const noNote = renderSiteProfileBody({ ...northsideDemoProfile, testimonials: [{ quote: "Plain", author: "ANA", rating: "4.0" }] });
    expect(noNote).toContain("ANA");
    expect(noNote).toContain('<b dir="auto">ANA</b></p>');
  });

  it("uses the custom About heading when set, otherwise About <business name>", () => {
    expect(renderSiteProfileBody({ ...northsideDemoProfile, about: { heading: "", body: "Hello" } })).toContain("<span>About Northside Coffee</span></h2>");
    expect(renderSiteProfileBody({ ...northsideDemoProfile, about: { body: "Hello" } })).toContain("<span>About Northside Coffee</span></h2>");
    expect(renderSiteProfileBody(northsideDemoProfile)).toContain("<span>About Northside</span></h2>");
  });

  it("shows Top picks only on a page with a catalog, for catalog.js to fill", () => {
    const withCatalog = renderSiteProfileBody(northsideDemoProfile);
    expect(withCatalog).toContain("<span>Top picks</span></h2>");
    expect(withCatalog).toContain('id="home-offers"');
    const withoutCatalog = renderSiteProfileBody(withoutLiveOffers());
    expect(withoutCatalog).not.toContain("<span>Top picks</span></h2>");
    expect(withoutCatalog).not.toContain('id="home-offers"');
  });

  it("makes the logo a button that opens the larger logo in a morph window", () => {
    const html = renderSiteProfileBody(northsideDemoProfile);
    expect(html).toContain('class="hero-logo site-hero-logo-btn" type="button" data-md-trigger aria-controls="logo-view" aria-haspopup="dialog" aria-label="Show the logo larger"');
    expect(html).toContain('<dialog class="md-dialog is-center" id="logo-view"');
    expect(html).toContain('<div class="md-surface logo-view" data-part="surface" data-md-picture>');
    expect(html).toContain('/profile-assets/site/assets/logo-photo-view.avif');
    // Arabic copy for the button label.
    expect(renderSiteProfileBody(northsideDemoProfileAr)).toContain('aria-label="عرض الشعار بحجم أكبر"');
  });

  it("adds the Wi-Fi tile only when Wi-Fi is published", () => {
    expect(renderSiteProfileBody(northsideDemoProfile)).toContain('id="wifi-qa"');
    const withoutWifi: BusinessProfileViewModel = { ...northsideDemoProfile };
    delete withoutWifi.wifi;
    expect(renderSiteProfileBody(withoutWifi)).not.toContain('id="wifi-qa"');
  });
});

describe("profile content validation", () => {
  it("keeps drafts without the new fields valid", () => {
    expect(() => validateProfileContentFields({ testimonials: [{ quote: "q", author: "a" }], about: { body: "x" } })).not.toThrow();
  });

  it("rejects a review note over 60 characters", () => {
    expect(() => validateProfileContentFields({ testimonials: [{ quote: "q", author: "a", note: "x".repeat(61) }] })).toThrow();
    expect(() => validateProfileContentFields({ testimonials: [{ quote: "q", author: "a", note: "x".repeat(60) }] })).not.toThrow();
  });
});

describe("site profile body without photos", () => {
  it("draws no cover box and no empty image when the business has no cover photo", () => {
    const html = renderSiteProfileBody({ ...sparse, cover: { src: "", alt: "" } });
    // the logo stands on the page's own colours in the cover's place
    expect(html).toContain('<section class="site-hero is-plain">');
    expect(html).toContain('<div class="site-hero-cover"></div><button class="hero-logo');
    expect(html).not.toContain('src=""');
  });
});

// Covers the rules behind the page step's three screens (which one opens, what Continue and Skip leave behind, the bar), the hours day
// groups, the style colours, for-you row and search, and the full-page demo (the owner's name, logo and cover in it, nothing real in it).
import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { demoGuard, demoGuarded, withDemoGuard } from "@/apps/owner/screens/onboarding/demo-guard";
import { demoModel, demoPageHtml, type DemoInput } from "@/apps/owner/screens/onboarding/demo-page";
import { COLOUR_STYLES, colourOf, forYouStyles, moodsIn, searchStyles, STYLE_COLOURS, stylesIn } from "@/apps/owner/screens/onboarding/style-colours";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import type { PreviewContext } from "@/workers/phase1-foundation/src/domain/preview-page";
import { siteTemplates } from "@/workers/phase1-foundation/src/domain/site-templates";

const fresh = (name = "Cafe") => normalizeProfileModel({ businessName: name, language: "ar" }, "rtl");

describe("style colours", () => {
  it("gives every one of the page styles exactly one colour", () => {
    const all = STYLE_COLOURS.flatMap((colour) => [...COLOUR_STYLES[colour]]);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(siteTemplates.map((template) => template.id).sort());
    for (const colour of STYLE_COLOURS) {
      expect(stylesIn(colour)).toHaveLength(COLOUR_STYLES[colour].length);
      expect(moodsIn(colour).flatMap((mood) => stylesIn(colour, mood))).toEqual(stylesIn(colour));
    }
    expect(colourOf("olive")).toBe("green");
  });

  it("fills 'for you' to five, the suggested first, and starts from classic with no suggestion", () => {
    const some = forYouStyles(["ember", "olive"], "olive");
    expect(some.slice(0, 2)).toEqual(["olive", "ember"]);
    expect(new Set(some).size).toBe(5);
    expect(forYouStyles([], null)[0]).toBe("classic");
    expect(forYouStyles([], null)).toHaveLength(5);
  });

  it("searches names, colour words and mood words in both languages", () => {
    expect(searchStyles("espre")).toEqual(["espresso"]);
    expect(searchStyles("أخضر")).toEqual(stylesIn("green"));
    expect(searchStyles("اخضر")).toEqual(stylesIn("green"));
    expect(searchStyles("green")).toEqual(stylesIn("green"));
    expect(searchStyles("هادئ").every((id) => siteTemplates.find((template) => template.id === id)!.group === "calm")).toBe(true);
    expect(searchStyles("هادئ").length).toBeGreaterThan(0);
    expect(searchStyles("zzz")).toEqual([]);
    expect(searchStyles("  ")).toEqual([]);
  });
});

describe("the full-page demo", () => {
  const context: PreviewContext = {
    pageId: "p1", templateId: "site", language: "ar", planTier: "tier3", planPro: true, presetId: null,
    brand: { paletteId: "default", logoAssetId: null, coverAssetId: null, siteTemplateId: null }, classicPalette: null, wifiFields: [], loyalty: null,
    catalogEnabled: true, catalog: null, media: {}, basePath: "/owner/businesses/b1/pages/p1",
  };
  const input = (language: "ar" | "en", name: string): DemoInput => ({ model: fresh(name), context, template: "olive", language, name, area: "الزمالك", fallbackName: "نشاطك" });

  it("draws the classic demo in the owner's own palette, changing nothing else", () => {
    const classic = siteTemplate("classic").colors;
    const demo = (classicPalette: PreviewContext["classicPalette"], template = "classic") => demoPageHtml({ ...input("en", "Morning Bun"), template, context: { ...context, classicPalette } });
    // the classic colours passed as a palette give the same page as no palette: only the colours come from it
    expect(demo({ primary: classic.main, secondary: classic.accent })).toBe(demo(null));
    expect(demo({ primary: "#7a1f4d", secondary: "#f2c14e" })).toContain("#7a1f4d");
    // another style keeps its own colours
    expect(demo({ primary: "#7a1f4d", secondary: "#f2c14e" }, "olive")).toBe(demo(null, "olive"));
  });

  it.each(["ar", "en"] as const)("carries the owner's name and area and no demo name, contact or analytics (%s)", (language) => {
    const html = demoPageHtml(input(language, "Morning Bun"));
    expect(html).toContain("Morning Bun");
    expect(html).toContain("الزمالك");
    expect(html).not.toMatch(/Northside|northside|نورثسايد/);
    expect(html).not.toContain("logo-photo");
    // the only outside address left is the inert WhatsApp number the order types need; the guard blocks its taps anyway
    expect(html).not.toMatch(/href="https:\/\/(?!wa\.me\/0[?"])/);
    expect(html.indexOf("demoGuard")).toBeLessThan(html.indexOf("<script src="));
  });

  it("shows the owner's own logo and cover, and none of the demo's when there is none yet", () => {
    const none = demoModel(input("en", ""));
    expect(none.businessName).toBe("نشاطك");
    expect(none.logo.src).not.toContain("logo-photo");
    expect(none.cover.src).not.toContain("morning-bun-cover");
    const model = { ...fresh(), logo: { src: "/mine.avif", alt: "" }, cover: { src: "/mine-cover.avif", alt: "" } };
    const mine = demoModel({ ...input("en", "Cafe"), model });
    expect(mine.logo.src).toBe("/mine.avif");
    expect(mine.cover.src).toBe("/mine-cover.avif");
  });

  it("injects the guard first in the head", () => {
    expect(withDemoGuard("<head><script src=a></script></head>")).toMatch(/^<head>\n<script>\(function demoGuard/);
  });

  it("lets reads through and nothing else, keeps storage in memory and never follows a link", async () => {
    const sent: string[] = [];
    const listeners: Record<string, (event: unknown) => void> = {};
    const scrolled: string[] = [];
    const win = {
      document: {
        addEventListener: (type: string, listener: (event: unknown) => void) => { listeners[type] = listener; },
        getElementById: (id: string) => ({ scrollIntoView: () => scrolled.push(id) }),
      },
      navigator: {},
      fetch: async (url: string) => { sent.push(url); return "read"; },
    } as unknown as Window & typeof globalThis;
    const doc = { defaultView: win } as unknown as Document;
    expect(demoGuarded(doc)).toBe(false);
    demoGuard(win);
    expect(demoGuarded(doc)).toBe(true);
    await expect(win.fetch("/catalog.json")).resolves.toBe("read");
    await expect(win.fetch("/api/wifi-forms", { method: "POST" })).rejects.toThrow();
    expect(sent).toEqual(["/catalog.json"]);
    expect(win.navigator.sendBeacon("/t")).toBe(true);
    win.localStorage.setItem("cart", "1");
    expect(win.localStorage.getItem("cart")).toBe("1");
    (win as unknown as { SiteCartOrder: object }).SiteCartOrder = { whatsappUrl: () => "https://wa.me/1" };
    expect((win as unknown as { SiteCartOrder: { whatsappUrl: () => string } }).SiteCartOrder.whatsappUrl()).toBe("javascript:void 0");
    const click = (href: string, opensWindow = false) => {
      let prevented = false;
      listeners.click!({ preventDefault: () => { prevented = true; }, stopPropagation: () => undefined, target: { closest: (selector: string) => (selector === "a[href]" ? { getAttribute: () => href, hasAttribute: () => opensWindow } : null) } });
      return prevented;
    };
    expect(click("tel:+2010")).toBe(true);
    expect(click("#wifi")).toBe(true);
    expect(scrolled).toEqual(["wifi"]);
    // a link that opens a window is not scrolled to
    expect(click("#wifi", true)).toBe(true);
    expect(scrolled).toEqual(["wifi"]);
  });
});

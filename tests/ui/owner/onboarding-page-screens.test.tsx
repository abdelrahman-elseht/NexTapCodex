// Covers the rules behind the page step's three screens (which one opens, what Continue and Skip leave behind, the bar), the hours day
// groups, the style colours, for-you row and search, and the full-page demo (the owner's name, logo and cover in it, nothing real in it).
import { describe, expect, it } from "vitest";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { demoGuard, demoGuarded, withDemoGuard } from "@/apps/owner/screens/onboarding/demo-guard";
import { demoModel, demoPageHtml, type DemoInput } from "@/apps/owner/screens/onboarding/demo-page";
import { closedDays, closeDays, dayRangeLabel, groupRows, openDays, timeRangeLabel, WEEK_ORDER } from "@/apps/owner/screens/onboarding/hours-groups";
import { emptyWeek, everyDay, withWeek } from "@/apps/owner/screens/onboarding/hours-week";
import { barSegments, completeScreen, screenToOpen, skipScreen } from "@/apps/owner/screens/onboarding/page-screens";
import { buildResume } from "@/apps/owner/screens/onboarding/resume";
import { COLOUR_STYLES, colourOf, forYouStyles, moodsIn, searchStyles, STYLE_COLOURS, stylesIn } from "@/apps/owner/screens/onboarding/style-colours";
import { emptyStatuses, type FieldStatuses } from "@/apps/owner/screens/onboarding/types";
import { resumeSchema } from "@/workers/phase1-foundation/src/domain/onboarding-progress";
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";
import type { PreviewContext } from "@/workers/phase1-foundation/src/domain/preview-page";
import { siteTemplates } from "@/workers/phase1-foundation/src/domain/site-templates";

const fresh = (name = "Cafe") => normalizeProfileModel({ businessName: name, language: "ar" }, "rtl");
const statuses = (change: Partial<FieldStatuses> = {}): FieldStatuses => ({ ...emptyStatuses(), ...change });

describe("the page step's screens", () => {
  it("opens a red field first, then a skipped screen still undone, then any undone one, else the first", () => {
    const full = withWeek({ ...fresh(), location: "Zamalek" }, everyDay({ start: "09:00", end: "17:00" }));
    const open = (change: Partial<Parameters<typeof screenToOpen>[0]>) => screenToOpen({ model: full, fields: statuses(), unfinished: [], templateChosen: true, ...change });
    expect(open({ fields: statuses({ hours: "unsure" }) })).toBe("hours");
    expect(open({ fields: statuses({ area: "unsure", hours: "unsure" }) })).toBe("name");
    expect(open({ model: fresh(), unfinished: ["style"], templateChosen: false })).toBe("style");
    expect(open({ model: fresh(), templateChosen: false })).toBe("hours");
    expect(open({ templateChosen: false })).toBe("style");
    expect(open({})).toBe("name");
  });

  it("keeps the page step unfinished while a screen of it is still skipped", () => {
    expect(skipScreen(["style"], "name")).toEqual(["name", "style"]);
    expect(completeScreen(["name"], "hours")).toEqual({ unfinished: ["name"], pageDone: false });
    expect(completeScreen(["name"], "name")).toEqual({ unfinished: [], pageDone: true });
    expect(completeScreen([], "name")).toEqual({ unfinished: [], pageDone: false });
    expect(completeScreen([], "style")).toEqual({ unfinished: [], pageDone: true });
    expect(completeScreen(["hours"], "style")).toEqual({ unfinished: ["hours"], pageDone: false });
  });

  it("counts the page step as three bar segments", () => {
    expect(barSegments(["page", "quick"])).toEqual(["name", "hours", "style", "quick"]);
  });

  it("saves the open screen and the skipped ones in the view state, which older saves load without", () => {
    const view = { picked: null, found: new Set<never>(), hoursHint: "", photos: {} };
    expect(buildResume({ ...view, screen: "name", unfinished: [] })).toEqual({});
    const saved = buildResume({ ...view, screen: "hours", unfinished: ["name"] });
    expect(saved).toEqual({ screen: "hours", unfinished: ["name"] });
    expect(resumeSchema.parse(saved)).toEqual(saved);
    expect(resumeSchema.parse({ template: "olive" })).toEqual({ template: "olive" });
    expect(resumeSchema.safeParse({ screen: "publish" }).success).toBe(false);
  });
});

describe("opening hours as day groups", () => {
  const morning = { start: "08:00", end: "23:00" }, late = { start: "12:00", end: "02:00" };

  it("groups days with equal times in each language's week order, and leaves the rest closed", () => {
    const rows = openDays(openDays(emptyWeek(), [5, 6, 0, 1, 2], morning), [3, 4], late);
    expect(groupRows(rows, WEEK_ORDER.ar).map((group) => group.days)).toEqual([[5, 6, 0, 1, 2], [3, 4]]);
    expect(groupRows(rows, WEEK_ORDER.en).map((group) => group.days)).toEqual([[0, 1, 2, 5, 6], [3, 4]]);
    expect(closedDays(closeDays(rows, [4]), WEEK_ORDER.ar)).toEqual([4]);
  });

  it("moving or closing a day changes that day only", () => {
    const rows = openDays(openDays(emptyWeek(), [0, 1], morning), [2, 3], late);
    const moved = openDays(rows, [1], late);
    expect(moved[1]).toEqual({ open: true, ...late });
    expect(moved.filter((_, index) => index !== 1)).toEqual(rows.filter((_, index) => index !== 1));
    const closed = closeDays(rows, [2]);
    expect(closed.filter((_, index) => index !== 2)).toEqual(rows.filter((_, index) => index !== 2));
    expect(closed[2]!.open).toBe(false);
  });

  it("reads runs as ranges and short lists day by day, in both languages", () => {
    expect(dayRangeLabel([5, 6, 0, 1, 2], "ar")).toBe("سبت لـ أربع");
    expect(dayRangeLabel([3, 4], "ar")).toBe("خميس وجمعة");
    expect(dayRangeLabel([0, 1, 2, 3], "en")).toBe("Mon to Thu");
    expect(dayRangeLabel([4, 5], "en")).toBe("Fri and Sat");
    expect(dayRangeLabel([0, 2, 4], "en")).toBe("Mon, Wed and Fri");
    expect(dayRangeLabel([4], "en")).toBe("Friday");
    expect(dayRangeLabel([0, 1, 2, 3, 4, 5, 6], "ar")).toBe("كل يوم");
    expect(timeRangeLabel(morning, "ar")).toBe("8 ص لـ 11 م");
    expect(timeRangeLabel({ start: "12:00", end: "00:30" }, "en")).toBe("12 PM to 12:30 AM");
    expect(timeRangeLabel({ start: "09:00", end: "09:00" }, "en")).toBe("24 hours");
  });
});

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
    pageId: "p1", templateId: "site", language: "ar", planTier: "tier3", presetId: null,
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

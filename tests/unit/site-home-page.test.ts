import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { defaultFooterWord } from "../../workers/phase1-foundation/src/domain/profile-labels";
import { northsideDemoProfile as cafe } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { fitName, fitTitle, footerLines, headingFace, textWidth } from "../../workers/phase1-foundation/src/profile-ui/site/heading-fit";
import { openingHoursRows } from "../../workers/phase1-foundation/src/profile-ui/site/opening-hours-groups";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";

// The home page of Dec 29: the name first, each section its own colour, words sized when the page is published.
const bands = (html: string) => [...html.matchAll(/<section class="band (bg-[\w-]+)"[^>]*>/g)].map((match) => match[1]!);
const en = headingFace("en"), ar = headingFace("ar");

describe("the sections' colours", () => {
  const next = (tones: string[]) => tones.every((tone, index) => tone !== tones[index - 1]);

  it("starts on another colour than the light block above it and never repeats one beside itself", () => {
    const tones = bands(renderSitePage(cafe));
    expect(tones).toHaveLength(10);
    expect(tones[0]).toBe("bg-paper");
    expect(next(["bg-page", ...tones, "bg-main"])).toBe(true);
  });

  it("holds in any order the owner picks, with sections missing, and when the Top picks band goes", () => {
    const orders = [["reviews", "social-links", "faq"], ["social-links", "reviews", "top-picks", "about"], ["gallery", "top-picks", "services"]];
    for (const sectionOrder of orders) {
      const html = renderSitePage({ ...cafe, sectionOrder, services: [] });
      expect(next(["bg-page", ...bands(html)])).toBe(true);
      expect(next(["bg-page", ...bands(html.replace(/<section class="band [\w-]+" id="home-picks"/, "<section "))])).toBe(true);
    }
    expect(next(["bg-page", ...bands(renderSitePage({ ...cafe, catalogEnabled: false }))])).toBe(true);
  });
});

describe("the way to the menu", () => {
  it("stands beside Top picks and beside Add to contacts, in the business's own terms, and is not there without a menu", () => {
    expect(renderSitePage(cafe).match(/data-open-menu/g)).toHaveLength(2);
    expect(renderSitePage({ ...cafe, liveOffers: undefined } as never)).toMatch(/contacts-band[\s\S]{0,2000}data-open-menu>Menu</);
    const none = renderSitePage({ ...cafe, catalogEnabled: false });
    expect(none).not.toContain("data-open-menu");
    expect(none).not.toContain('id="home-picks"');
    expect(none).not.toContain("data-again=");
  });
});

describe("the first screen", () => {
  it("leaves out what a business does not have", () => {
    const bare = renderSitePage({ ...cafe, location: "", rating: "", openStatus: "", cover: { src: "", alt: "" }, logo: { src: "", alt: "" }, openingHours: [], openingWeek: undefined, update: undefined } as never);
    for (const gone of ["site-place", "hero-stars", 'class="hero-line"', 'class="site-hero-cover"', 'class="hero-logo ', 'class="tape"']) expect(bare.split("<body")[1]).not.toContain(gone);
  });

  it("draws the gold ring with two classes, so the buttons' own shadow never replaces it", () => {
    const css = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/site.css", import.meta.url), "utf8");
    expect(css).toContain(".has-logo > .hero-logo { box-shadow: 0 0 0 2px var(--accent); }");
  });

  it("puts the logo at the start of the Open now line, and keeps the line as it was without one", () => {
    const line = (over: object) => renderSitePage({ ...cafe, ...over } as never).match(/<div class="hero-line[\s\S]*?<\/div>/)![0];
    expect(line({})).toMatch(/^<div class="hero-line has-logo"><button class="hero-logo [\s\S]*?<\/button><div><button[^>]*class="hero-open [\s\S]*hero-stars/);
    expect(line({ logo: { src: "", alt: "" } })).toMatch(/^<div class="hero-line"><button[^>]*class="hero-open /);
  });

  it("sends a tap on the open line and the stars to their sections, only when the page has them", () => {
    expect(renderSitePage(cafe)).toMatch(/data-to="opening-hours"[\s\S]*data-to="reviews"[\s\S]*id="home-reviews"[\s\S]*id="home-opening-hours"/);
    const without = renderSitePage({ ...cafe, testimonials: [], hiddenSections: ["opening-hours"] });
    expect(without).not.toContain("data-to=");
    expect(without).toContain('<p class="hero-stars site-hero-rating">');
  });

  it("never leaves one quick button alone in a row", () => {
    const row = (count: number) => {
      const contactEntries = Array.from({ length: count }, (_, i) => ({ id: `c${i}`, kind: "mobile", value: `+20100000000${i}`, buttons: true, contact: true, footer: false }));
      const html = renderSitePage({ ...cafe, wifi: undefined, contactEntries } as never);
      return [html.match(/<a class="qa"/g)!.length, Number(/--cols:(\d+)/.exec(html)![1])] as const;
    };
    for (let count = 2; count <= 13; count += 1) { const [tiles, cols] = row(count); expect(cols).toBeLessThanOrEqual(5); expect(tiles % cols, `${tiles} in rows of ${cols}`).not.toBe(1); }
  });
});

describe("words sized at publish", () => {
  it("gives the name one to three lines, as large as they let it be, inside the page", () => {
    expect(fitName("Northside Coffee", en).lines).toEqual(["Northside", "Coffee"]);
    expect(fitName("KFC", en)).toEqual({ size: 84, lines: ["KFC"] });
    const long = fitName("The Little Corner Kitchen And Bakery", en);
    expect(long.lines).toHaveLength(3);
    for (const [name, face] of [["Northside Coffee", en], ["Supercalifragilistic", en], ["مطبخ ومخبز الركن الصغير في الزمالك", ar]] as const) {
      const { size, lines } = fitName(name, face);
      expect(lines.join(" ")).toBe(name);
      for (const line of lines) expect((textWidth(line, face) - (face === en ? 0.05 * line.length : 0)) * size).toBeLessThanOrEqual(360);
    }
  });

  it("shrinks a long title, then takes it to more lines, never under a readable size", () => {
    expect(fitTitle("FAQs", en)).toEqual({ size: 76, wraps: false });
    expect(fitTitle("Opening hours", en).size).toBeLessThan(60);
    const sentence = fitTitle("About our wonderful neighbourhood bakery and kitchen", en);
    expect(sentence.wraps).toBe(true);
    expect(sentence.size).toBeGreaterThanOrEqual(28);
  });

  it("puts one or two words across the footer on one line, and a longer name on its two most even lines", () => {
    const lines = (name: string, face = en) => footerLines(defaultFooterWord(name), face).map((line) => line.text);
    expect(lines("KFC")).toEqual(["KFC"]);
    expect(lines("Northside Coffee")).toEqual(["NORTHSIDE COFFEE"]);
    expect(lines("The Green Apple Kitchen")).toEqual(["THE GREEN", "APPLE KITCHEN"]);
    expect(lines("مقهى نورثسايد", ar)).toEqual(["مقهى نورثسايد"]);
  });
});

describe("which row of Opening hours is today's", () => {
  const rows = (list: Array<[string, string]>) => openingHoursRows(list.map(([day, hours]) => ({ day, hours })), "en").map(({ row, days }) => [row.day, days]);

  it("knows the days of joined rows, single days and an owner's own range, and claims none for other words", () => {
    expect(rows([["Sunday", "9"], ["Monday", "9"], ["Tuesday", "9"], ["Wednesday", "10"], ["Thursday", "11"], ["Friday", "Closed"], ["Saturday", "9"]]))
      .toEqual([["Wednesday", [3]], ["Thursday", [4]], ["Friday", [5]], ["Sat – Tue", [6, 0, 1, 2]]]);
    expect(rows([["MON — FRI", "7"], ["SATURDAY", "8"], ["Holidays", "9"]])).toEqual([["MON — FRI", [1, 2, 3, 4, 5]], ["SATURDAY", [6]], ["Holidays", []]]);
  });
});

describe("the page's own language", () => {
  it("keeps every movement's rule in site.css where the minifier cannot fold it away", () => {
    const css = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/site.css", import.meta.url), "utf8");
    // lightningcss folds animation-timeline into an animation shorthand and drops it
    for (const rule of css.match(/\{[^{}]*animation-timeline[^{}]*\}/g)!) expect(rule).not.toMatch(/[\s;{]animation:/);
  });

  it("draws an Arabic page with its own words and no quick button in capitals", () => {
    const html = renderSitePage(northsideDemoProfileAr);
    expect(html).toContain('data-open-menu>القائمة<');
    expect(renderSitePage(cafe)).toMatch(/qa-label">WhatsApp<[\s\S]*qa-label">Wi-Fi</);
  });
});

describe("the footer's row", () => {
  const css = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/site.css", import.meta.url), "utf8");

  it("sets each action's label on two lines, in English and Arabic", () => {
    for (const [model, share, save] of [[cafe, "Share profile", "Save contact"], [northsideDemoProfileAr, "مشاركة الملف", "حفظ\u00a0جهة الاتصال"]] as const) {
      const labels = [...renderSitePage(model).matchAll(/class="footer-action"[^>]*>[\s\S]*?<span>([^<]*)<\/span>/g)].map((match) => match[1]!);
      expect(labels).toHaveLength(3);
      expect(labels.slice(0, 2)).toEqual([share, save]);
      // the line breaks only at a plain space, and each label has one (a joined pair keeps its non-breaking one)
      for (const label of labels) expect(label.split(" ")).toHaveLength(2);
    }
    expect(css).toContain(".footer-action span { width: min-content; }");
  });

  it("gives the social icons what is left of the actions' row, where they wrap among themselves", () => {
    expect(css).toContain(".footer-top { flex-wrap: wrap; }");
    expect(css).toContain(".footer-socials { flex: 1; flex-wrap: wrap; justify-content: flex-end; }");
    expect(css).toMatch(/\.footer-action svg \{ flex: none; width: 20px; height: 20px;/);
  });

  it("draws WhatsApp's ring with the built-in glyph, not the page's icon file, which is dark on the dark footer", () => {
    const socialLinks = [{ label: "WhatsApp", href: "https://wa.me/201550000001", icon: "icon-whatsapp.svg", handle: "+20 155 000 0001" }];
    const html = renderSitePage({ ...cafe, socialLinks });
    const ring = /<a [^>]*class="footer-social"[^>]*>([\s\S]*?)<\/a>/.exec(html)![1]!;
    expect(ring).toMatch(/^<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21l/);
  });
});

describe("the plain top above the photo", () => {
  const css = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/site.css", import.meta.url), "utf8");

  it("starts the cover under the Open now line, taller by as much, so what shows below the line stays", () => {
    const [, height, up] = /\.hero-line \+ \.site-hero-cover \{ height: (\d+)px; margin-top: -(\d+)px; \}/.exec(css)!;
    expect(Number(height) - Number(up)).toBe(252);
    expect(renderSitePage(cafe)).toMatch(/<\/div><\/div><div class="site-hero-cover">/);
  });

  it("keeps the place's row as low as the language switch needs, the switch inside it", () => {
    const html = renderSitePage({ ...cafe, languageSwitchHref: "/b/cafe/ar" } as never);
    const row = Number(/\.site-place \{[^}]*height: (\d+)px/.exec(css)![1]);
    const [, top, height] = /\.site-lang\{[^}]*top:(\d+)px;[^}]*height:(\d+)px/.exec(html)!;
    expect(html).toContain(`html .site-head{min-height:${row}px}`);
    expect(Number(top) + Number(height)).toBeLessThanOrEqual(row);
  });
});

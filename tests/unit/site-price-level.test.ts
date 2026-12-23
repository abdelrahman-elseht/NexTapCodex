// "ج.م" beside a number on Arabic pages (profile-ui/site/site-price-level.ts): as tall as the digits and on their centre, on the
// default page and every template, and catalog.js gives every written currency its own element for that one rule.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { siteTemplates } from "../../workers/phase1-foundation/src/domain/site-templates";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { bodyInk, headingInk, priceLevel, sitePriceStyle } from "../../workers/phase1-foundation/src/profile-ui/site/site-price-level";

const marker = "html[dir=rtl] .cur{font-size:var(--cur-size);line-height:0;position:relative;top:var(--cur-top)}";
const headingName = (file: string) => file.split("-arabic")[0]!;

describe("Arabic price level", () => {
  it("is on the Arabic page of the default look and of every template, and on no English or other-currency page", () => {
    for (const id of [undefined, ...siteTemplates.map((template) => template.id)]) {
      const options = id ? { siteTemplateId: id } : {};
      expect(renderSitePage(northsideDemoProfileAr, options), `${id} ar`).toContain(marker);
      expect(renderSitePage(northsideDemoProfile, options), `${id} en`).not.toContain("--cur-size");
      expect(renderSitePage({ ...northsideDemoProfileAr, currency: "SAR" }, options), `${id} sar`).not.toContain("--cur-size");
    }
  });

  it("has the ink numbers of every heading face that draws card prices", () => {
    for (const template of siteTemplates) {
      if (!template.arabic || template.arabicPlain) continue;
      expect(headingInk[headingName(template.arabic.file)], template.id).toBeDefined();
    }
  });

  it("puts the currency's ink on the digits' centre, as tall as the digits and at most 1.15 times that, at 16 px", () => {
    for (const template of siteTemplates) {
      const style = sitePriceStyle(template.id, "ج.م");
      const body = bodyInk[template.body ?? "classic"];
      // the currency is the body face's; the digits are too, or the heading face's where it draws the card prices
      const heading = template.arabic && !template.arabicPlain ? headingInk[headingName(template.arabic.file)] : undefined;
      for (const digits of heading ? [body, heading] : [body]) {
        const { size, rise, drop } = priceLevel(digits, body);
        expect(style, template.id).toContain(`--cur-size:${Number(size.toFixed(3))}em;--cur-top:${Number((-rise).toFixed(3))}em;--price-drop:${Number(drop.toFixed(3))}em`);
        const [up, down] = digits[0];
        for (const [, , ascent, descent] of body) {
          const ratio = (size * (ascent + descent)) / (up + down);
          expect(ratio, `${template.id} height`).toBeGreaterThanOrEqual(1);
          expect(ratio, `${template.id} height`).toBeLessThanOrEqual(1.15);
          // the currency rises rise × size (in the digits' em) against the number
          const apart = (up - down) / 2000 - (size * (ascent - descent)) / 2000 - rise * size;
          expect(Math.abs(apart * 16), `${template.id} centre`).toBeLessThanOrEqual(0.5);
        }
      }
    }
  });
});

// The wrapping rule of catalog.js, run over a small stand-in page.
class Node_ {
  parentElement: Element_ | null = null;
  constructor(public nodeType: number) {}
  get parentNode() { return this.parentElement; }
  replaceWith(other: Node_) { const list = this.parentElement!.childNodes; list.splice(list.indexOf(this), 1, other); other.parentElement = this.parentElement; }
}
class Text_ extends Node_ { constructor(public data: string) { super(3); } get textContent() { return this.data; } }
class Element_ extends Node_ {
  childNodes: Node_[] = [];
  constructor(public tag: string, public className = "") { super(1); }
  append(...nodes: Array<Node_ | string>) { for (const item of nodes) { const node = typeof item === "string" ? new Text_(item) : item; node.parentElement = this; this.childNodes.push(node); } }
  closest(selector: string): Element_ | null {
    const parts = selector.split(",");
    return parts.includes(`.${this.className}`) || parts.includes(this.tag) ? this : this.parentElement?.closest(selector) ?? null;
  }
  get textContent(): string { return this.childNodes.map((node) => (node as Element_ | Text_).textContent).join(""); }
}
const texts = (root: Element_): Text_[] => root.childNodes.flatMap((node) => node instanceof Text_ ? [node] : texts(node as Element_));
const shape = (node: Node_): string => node instanceof Text_ ? node.data : `<${(node as Element_).tag}.${(node as Element_).className}>${(node as Element_).childNodes.map(shape).join("")}</>`;

function mark(currency: string, body: Element_) {
  const source = readFileSync("workers/phase1-foundation/public/profile-assets/site/catalog.js", "utf8");
  const from = source.indexOf("function markCurrency("), to = source.indexOf("\n  }\n", source.indexOf("if (CURRENCY === 'ج.م')", from)) + 4;
  expect(from, "catalog.js marks the currency").toBeGreaterThan(0);
  const walker = (root: Element_) => {
    const list = texts(root);
    let at = -1;
    const next = () => list[(at += 1)] ?? null;
    const walk = { currentNode: null as Text_ | null, nextNode: () => (walk.currentNode = next()) };
    return walk;
  };
  runInContext(source.slice(from, to), createContext({
    CURRENCY: currency,
    el: (tag: string, className: string, text: string) => { const node = new Element_(tag, className); node.append(text); return node; },
    MutationObserver: class { observe() {} },
    document: { body, createTreeWalker: walker },
  }));
}

function page() {
  const body = new Element_("body"), line = new Element_("p", "cf-sub"), card = new Element_("p", "product-price"), cur = new Element_("span", "cur"), data = new Element_("script");
  line.append("2 × 5.80 ج.م · +10 ج.م"); cur.append("ج.م"); card.append("4.75 ", cur); data.append('{"currency":"ج.م"}');
  body.append(line, card, data);
  return { body, line, card, data };
}

describe("catalog.js currency marking", () => {
  it("gives each currency written in a text its own .cur, keeping the words and one node for the receipt's pictures", () => {
    const { body, line, card, data } = page();
    mark("ج.م", body);
    expect(line.textContent).toBe("2 × 5.80 ج.م · +10 ج.م");
    expect(line.childNodes.map(shape)).toEqual(["<x-m.amt>2 × 5.80 <x-c.cur>ج.م</> · +10 <x-c.cur>ج.م</></>"]);
    // already marked, or not words of the page: untouched
    expect(card.childNodes.map(shape)).toEqual(["4.75 ", "<span.cur>ج.م</>"]);
    expect(data.childNodes.map(shape)).toEqual(['{"currency":"ج.م"}']);
  });

  it("leaves a page in another currency alone", () => {
    const { body, line } = page();
    mark("EGP", body);
    expect(line.childNodes.map(shape)).toEqual(["2 × 5.80 ج.م · +10 ج.م"]);
  });
});

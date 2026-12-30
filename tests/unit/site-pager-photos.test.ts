import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// The dishes' photos on the order pager: paper.js with pager-show.js's own element, logo and photo helpers, on a stand-in page.
// An offer takes the menu's photo, and the café's logo never stands for a dish among dishes that have one. Nothing is drawn here.
const site = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, site), "utf8");
const show = read("pager-show.js");
const helpers = show.slice(show.indexOf("  const el = (tag, cls, to, words)"), show.indexOf("  const SWIFT = "));

class Fake {
  children: Fake[] = [];
  parent: Fake | undefined;
  textContent = "";
  src = "";
  hidden = false;
  isConnected = false;
  offsetTop = 10;
  offsetHeight = 400;
  width = 0;
  style: Record<string, unknown> & { setProperty: () => void } = { setProperty: () => undefined };
  onerror?: () => void;
  private names = new Set<string>();
  classList = {
    add: (n: string) => void this.names.add(n), remove: (n: string) => void this.names.delete(n),
    contains: (n: string) => this.names.has(n), toggle: (n: string, on: boolean) => void (on ? this.names.add(n) : this.names.delete(n)),
  };
  constructor(public tag: string, public className = "", private found: Record<string, Fake> = {}) {}
  get firstChild() { return this.children[0] as Fake; }
  append(...all: Fake[]) { for (const e of all) { e.remove(); e.parent = this; this.children.push(e); } }
  prepend(e: Fake) { e.remove(); e.parent = this; this.children.unshift(e); }
  remove() { this.parent?.children.splice(this.parent.children.indexOf(this), 1); this.parent = undefined; }
  replaceWith(e: Fake) { const p = this.parent as Fake; p.children[p.children.indexOf(this)] = e; e.parent = p; this.parent = undefined; }
  querySelector(selector: string) { return this.found[selector]; }
  getAnimations() { return []; }
  animate() { return { cancel: () => undefined }; }
  cloneNode() { return new Fake(this.tag, this.className); }
  insertAdjacentHTML() {}
  removeAttribute() {}
  all(name: string): Fake[] { return this.children.flatMap((e) => [...(e.className.split(" ").includes(name) ? [e] : []), ...e.all(name)]); }
}

type Line = { id: string; name: string; quantity?: number };
/** The pager for one order. menu: catalog.js's PRODUCTS (absent: not loaded); broken: photos the phone cannot have. */
const pager = (items: Line[], { menu, broken = [] as string[] }: { menu?: { id: string; name: string; photo: string }[]; broken?: string[] } = {}) => {
  const found: Record<string, Fake> = {};
  for (const s of [".cf-paper", ".cf-content", ".rp-ring", ".rp-coin", ".rp-seal", ".pg-n", ".cf-head", ".cf-grain"]) found[s] = new Fake("div", s.slice(1));
  (found[".rp-coin"] as Fake).append(new Fake("div"), new Fake("div"));
  const doc = { createElement: (tag: string) => new Fake(tag, "", found), querySelector: (s: string) => (s === "img.site-hero-logo" ? { src: "/logo.png" } : null) };
  const waiting: (() => void)[] = [];
  class Picture extends Fake {
    constructor() { super("img"); }
    decode() { return new Promise<void>((ok, no) => waiting.push(() => (broken.includes(this.src) ? no(new Error("gone")) : ok()))); }
  }
  const data = { catalog: { products: ["latte", "tea", "cake", "bun", "juice", "pie", "roll"].map((id) => ({ id, imageAssetId: id })).concat({ id: "water", imageAssetId: "" }) } };
  const context: Record<string, unknown> = { Math, Object, Set, Promise, encodeURIComponent, setTimeout: () => 0, Image: Picture, doc, data, name: "Cafe",
    still: { matches: true }, SiteEscape: { html: String }, SiteReceipt: { kit: { dress: () => undefined, bill: () => "" } }, ...(menu && { PRODUCTS: menu }) };
  context.window = context;
  createContext(context);
  const kit = runInContext(`(() => {\n${helpers}\nreturn { el, move, fade, photo, logo, photoOf, photos };\n})()`, context);
  runInContext(read("paper.js"), context);
  const look = (context.PagerLook as (k: object) => Record<string, (o: object) => never>)({ ...kit, covered: () => false, label: () => "", flip: () => undefined,
    arc: () => ({ rest: () => undefined }), circle: () => ["", "", 1], T: { items: "Items" }, ar: false, still: { matches: true }, name: "Cafe", doc, TURN: "" });
  const o = { body: { items: items.map((i) => ({ quantity: 1, ...i })) } };
  const settle = async () => { while (waiting.length) { waiting.splice(0).forEach((go) => go()); for (let i = 0; i < 5; i++) await Promise.resolve(); } };
  return { o, look, found, settle };
};

/** The big paper, torn: its cards, and what each one shows. */
const fan = (items: Line[], options?: Parameters<typeof pager>[1]) => {
  const page = pager(items, options);
  const p = (page.look.make as unknown as () => { box: Fake; fill: (o: object) => void; ready: (brief: boolean) => void; room: () => number })();
  p.fill(page.o);
  p.ready(true);
  const cards = () => p.box.all("rp-t");
  const faces = () => cards().map((t) => (t.style.visibility === "hidden" ? "unseen" : t.all("pg-l").length ? "logo" : t.all("pg-p")[0]?.src));
  const badges = () => cards().map((t) => t.children.find((e) => e.tag === "b" && !e.className)?.textContent ?? "");
  return { ...page, p, cards, faces, badges };
};
const coffee = { id: "latte", name: "Latte" }, tea = { id: "tea", name: "Tea" }, water = { id: "water", name: "Water" };
const combo = { id: "__bundle_offer_0", name: "Breakfast combo" };
const offer = { id: "__bundle_offer_0", name: "Breakfast combo", photo: "/media/combo.avif" }, menu = [offer];

describe("the dishes on the order pager", () => {
  it("gives a bundle offer the photo the menu gives it, with no logo while it loads", async () => {
    const paper = fan([combo], { menu });
    expect(paper.faces()).toEqual(["unseen"]);
    expect(paper.cards().flatMap((t) => t.all("pg-l"))).toEqual([]);
    await paper.settle();
    expect(paper.faces()).toEqual(["/media/combo.avif"]);
  });

  it("leaves out an offer whose place now holds another, and one on a page with no menu read", async () => {
    for (const options of [{ menu: [{ ...offer, name: "Dinner for two" }] }, {}]) {
      const paper = fan([combo, coffee], options);
      await paper.settle();
      expect(paper.faces()).toEqual(["/media/latte.avif"]);
    }
  });

  it("finds an offer whose long title the order cut short", async () => {
    const paper = fan([combo], { menu: [{ ...offer, name: "Breakfast combo with fresh juice" }] });
    await paper.settle();
    expect(paper.faces()).toEqual(["/media/combo.avif"]);
  });

  it("lays the fan out for the lines that have a photo, and keeps the counts", async () => {
    const paper = fan([water, { ...coffee, quantity: 2 }, tea]);
    await paper.settle();
    expect(paper.faces()).toEqual(["/media/latte.avif", "/media/tea.avif"]);
    expect(paper.badges()).toEqual(["2×", ""]);
    expect(paper.cards().map((t) => t.style.width)).toEqual(["164.0px", "164.0px"]);   // two cards' size, not three's
    expect(paper.p.room()).toBe(62);
  });

  it("says how many more lines there are on the sixth card, the lines without a photo among them", async () => {
    const paper = fan([water, coffee, tea, ...["cake", "bun", "juice", "pie", "roll"].map((id) => ({ id, name: id }))]);
    await paper.settle();
    expect(paper.cards()).toHaveLength(6);
    expect(paper.badges().at(-1)).toBe("+3");
  });

  it("takes away a card whose photo cannot be had, and lays the others out again", async () => {
    const paper = fan([coffee, tea], { broken: ["/media/tea.avif"] });
    await paper.settle();
    expect(paper.faces()).toEqual(["/media/latte.avif"]);
    expect(paper.cards().map((t) => t.style.width)).toEqual(["176.0px"]);
  });

  it("shows the logo only where no dish has a photo to show", async () => {
    const none = fan([water, { ...water, name: "Sparkling" }]);
    expect(none.faces()).toEqual(["logo", "logo"]);
    const lost = fan([coffee, tea], { broken: ["/media/latte.avif", "/media/tea.avif"] });
    await lost.settle();
    expect(lost.faces()).toEqual(["logo"]);
  });

  it("keeps the ring's coin unseen until its photo is in, and shows the logo if it never comes", async () => {
    for (const [broken, face] of [[[], "pg-p"], [["/media/latte.avif"], "pg-l"]] as [string[], string][]) {
      const paper = fan([coffee], { broken });
      const side = (paper.found[".rp-coin"] as Fake).firstChild, logo = side.firstChild;
      expect(logo.style.visibility).toBe("hidden");
      await paper.settle();
      expect(side.firstChild.className).toBe(face);
      expect(side.firstChild.style.visibility || "").toBe("");
    }
  });

  it("does the same for the small one over the other pages", async () => {
    const small = async (items: Line[], options?: Parameters<typeof pager>[1]) => {
      const page = pager(items, options), { box } = (page.look.tiny as unknown as (o: object) => { box: Fake })(page.o);
      await page.settle();
      return [box.firstChild.className, box.all("tn-t").map((t) => (t.all("pg-l").length ? "logo" : t.all("pg-p")[0]?.src))];
    };
    expect(await small([water, coffee, tea], { broken: ["/media/tea.avif"] })).toEqual(["tn-up n1", ["/media/latte.avif"]]);
    expect(await small([combo], { menu })).toEqual(["tn-up n1", ["/media/combo.avif"]]);
    expect(await small([water])).toEqual(["tn-up n1", ["logo"]]);
    expect(await small([coffee], { broken: ["/media/latte.avif"] })).toEqual(["tn-up n1", ["logo"]]);
  });
});

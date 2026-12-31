// Covers the card's + (quick-add.js): an item not yet in the cart turns its card over and goes in only when Add is pressed,
// with required choices as with none. Runs quick-add.js on a stand-in page, with catalog.js's pieces stubbed. Excludes the
// turn and the flight (tests/e2e) and the item window's choice rules (site-item-window-picks.test.ts).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { fakeElement, type FakeElement } from "./site-menu-fake-dom";

const source = readFileSync("workers/phase1-foundation/public/profile-assets/site/quick-add.js", "utf8");
interface Group { id: string; required?: boolean }

function quickAdd(options: Group[]) {
  const item = { id: "tea", name: "Tea", price: 12.5, options };
  const added: unknown[] = [], timers: Array<() => void> = [], made: FakeElement[] = [];
  const context = createContext({
    SiteCopy: { t: (key: string) => key }, SiteEscape: { html: String }, CURRENCY: "EGP", RTL: 1, NF_MONEY: {}, GLIDE: "", LAND: "", PLUS: "",
    document: { querySelector: () => fakeElement(), createElement: () => { const node = fakeElement(); made.push(node); return node; } },
    window: { siteTap() {}, Cart: { add: (line: unknown, quantity: number) => added.push([line, quantity]) } },
    setTimeout: (run: () => void) => timers.push(run), clearTimeout() {}, MutationObserver: class { observe() {} },
    getComputedStyle: () => ({ getPropertyValue: () => "" }), reduceMotion: { matches: true },
    move: () => ({ cancel() {}, currentTime: null, finished: Promise.resolve() }),
    optionsHost: fakeElement(), builtGroups: new Map([[item, options.map(() => fakeElement())]]), chipButtons: [], chipIndex: 0,
    countOf: () => 0, paintCounts() {}, optionDelta: () => 0, lineFor: (p: { id: string }) => p.id, picked: new Set<string>(),
  });
  // catalog.js's own: what is picked, and a press on Add with a required choice still open
  runInContext(`let current, onPick = null;
    function startChoices(p) { current = p; }
    const missingChoice = () => current.options.find((group) => group.required && !picked.has(group.id));
    const askMissing = () => Boolean(missingChoice());
    const selectedOptions = () => [];
    this.pick = (id) => { picked.add(id); onPick(); };`, context);
  runInContext(source, context);
  const card = fakeElement(), run = context as unknown as { SiteQuick: { plus(p: unknown, c: unknown): void }; pick(id: string): void };
  const foot = made.find((node) => node.className === "card-turn")!.children[1]!.children[1]!.children[2]!;
  const addButton = foot.children[1]!;
  // every timer the page set runs, and the animations end
  const settle = async () => { for (let i = 0; i < 3; i += 1) { timers.splice(0).forEach((t) => t()); await Promise.resolve(); } };
  return { added, addButton, settle, plus: () => run.SiteQuick.plus(item, card), pick: (id: string) => run.pick(id), press: () => addButton.onclick!() };
}

describe("quick add", () => {
  it("adds an item with only required choices when Add is pressed, not with the last choice", async () => {
    const page = quickAdd([{ id: "size", required: true }, { id: "milk", required: true }]);
    page.plus();
    page.pick("size");
    page.pick("milk");
    await page.settle();
    expect(page.added).toEqual([]);
    expect(page.addButton.hidden).toBe(false);
    page.press();
    await page.settle();
    expect(page.added).toEqual([["tea", 1]]);
  });

  it("adds nothing when Add is pressed with a required choice still open", async () => {
    const page = quickAdd([{ id: "size", required: true }]);
    page.plus();
    page.press();
    await page.settle();
    expect(page.added).toEqual([]);
  });

  it("turns the card of an item with no choices too, and adds it only with Add", async () => {
    const page = quickAdd([]);
    page.plus();
    await page.settle();
    expect(page.added).toEqual([]);
    page.press();
    await page.settle();
    expect(page.added).toEqual([["tea", 1]]);
  });
});

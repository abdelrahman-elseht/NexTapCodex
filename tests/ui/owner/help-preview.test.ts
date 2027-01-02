// How lessons find parts of the Pages preview and place them on the owner's screen (help/tour/preview.ts), and what
// each save or send button reports to a lesson. No browser here: the selectors are checked against the real preview
// markup and bridge scripts, the geometry with stand-in elements. Real taps in the frame are checked by hand.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAGE_SECTIONS } from "@/apps/owner/help/anchors";
import { litBox, previewParts, previewPresent, previewSelector, onScreen, partBox, readPreview, slideIn } from "@/apps/owner/help/tour/preview";
import { followDone, subscribeDone, doneState, reportDone } from "@/apps/owner/screens/live-editor/editors/done-result";
import { soldOutState } from "@/apps/owner/screens/live-editor/editors/sold-out-switch";
import { renderSitePage } from "@/workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfile } from "@/workers/phase1-foundation/src/profile-ui/demo-fixtures";

const source = (path: string) => readFileSync(new URL(`../../../workers/phase1-foundation/public/profile-assets/${path}`, import.meta.url), "utf8");

describe("the parts a lesson can name", () => {
  it.each([
    ["page.profile-hero", '[data-edit-section="profile-hero"]'],
    ["page.faq.add", '[data-edit-section="faq"] [data-editor-action="add"]'],
    ["page.toolbar.up", ".nextap-editor-toolbar:not([hidden]) button:nth-of-type(2)"],
    ["page.toolbar.down", ".nextap-editor-toolbar:not([hidden]) button:nth-of-type(3)"],
    ["page.toolbar.hide", ".nextap-editor-toolbar:not([hidden]) button:nth-of-type(4)"],
    ["page.tab.catalog", '.tab[data-index="1"]'],
  ])("finds %s", (anchor, selector) => {
    expect(previewSelector(anchor)).toBe(selector);
  });

  it("names only sections the preview markup, its scripts or the bridge really mark", () => {
    const markup = renderSitePage(northsideDemoProfile, { editor: true });
    const scripts = source("site/editor-marks.js") + source("editor/editor-bridge.js");
    const missing = Object.keys(PAGE_SECTIONS).filter((id) =>
      !markup.includes(`data-edit-section="${id}"`) && !scripts.includes(`editSection = '${id}'`) && !scripts.includes(`editSection = "${id}"`));
    expect(missing).toEqual([]);
  });

  it("counts the section toolbar's buttons in the order the bridge builds them", () => {
    const bridge = source("editor/editor-bridge.js");
    const bar = bridge.slice(bridge.indexOf("toolbar.replaceChildren("));
    const order = ["label", "change", "up", "down", "button(labels.hide", "close"].map((part) => bar.indexOf(part));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height });
const element = (box: ReturnType<typeof rect>, children: unknown[] = []) => ({ getBoundingClientRect: () => box, children }) as unknown as Element;
const docWith = (pills: ReturnType<typeof rect>[]) => ({ querySelectorAll: () => pills.map((box) => element(box)) }) as unknown as Document;

it.each([["the open tab", 0, 1], ["a tab beside the screen", 390, 0], ["a tab beside it the other way", -390, 0]])("counts a part of %s as there: %#", (_name, left, found) => {
  const panel = { getBoundingClientRect: () => rect(left, 0, 390, 700) };
  const part = {
    closest: (selector: string) => (selector === ".page" ? panel : null),
    getBoundingClientRect: () => rect(left, 900, 390, 200),
    ownerDocument: { defaultView: { innerWidth: 390 } },
  };
  expect(previewParts({ querySelectorAll: () => [part] } as unknown as Document, "page.gallery")).toHaveLength(found);
});

it.each([["the pressed part's buttons lie over it", true, false], ["nothing is over it", false, true]])("names the menu tab only when it can be pressed: %s", (_name, pressed, named) => {
  const shown = (box: ReturnType<typeof rect>) => ({ getBoundingClientRect: () => box, closest: () => null, children: [], ownerDocument: { defaultView: { innerWidth: 390 } } });
  const parts: Record<string, unknown> = { [previewSelector("page.tab.catalog")]: shown(rect(130, 640, 130, 70)), ...(pressed ? { [previewSelector("page.toolbar")]: shown(rect(0, 560, 390, 150)) } : {}) };
  const doc = { querySelectorAll: (selector: string) => (parts[selector] ? [parts[selector]] : []) } as unknown as Document;
  expect(previewPresent(doc).includes("page.tab.catalog")).toBe(named);
});

it.each([["past the right edge", 420, [{ left: 290 }]], ["past the left edge", -200, [{ left: -210 }]], ["already in sight", 40, []]])(
  "slides a carousel to a card %s, never the tabs: %#", (_name, left, moves) => {
    const slid: unknown[] = [];
    const scroller = (className: string, parentElement: unknown) => ({
      className, parentElement, scrollWidth: 900, clientWidth: 370,
      getBoundingClientRect: () => rect(10, 0, 370, 200),
      scrollBy: (to: object) => slid.push(className === "carousel" ? to : className),
    });
    const tab = scroller("page", scroller("stage", null));
    const card = {
      parentElement: scroller("carousel", tab), closest: () => tab, getBoundingClientRect: () => rect(left, 0, 250, 200),
      ownerDocument: { defaultView: { getComputedStyle: () => ({ overflowX: "auto" }) } },
    };
    slideIn(card as unknown as Element, "auto");
    expect(slid).toEqual(moves.map((move) => ({ ...move, behavior: "auto" })));
  });

it.each([["is at rest", 0, "ready"], ["is still sliding in", 353, "loading"], ["has not started to move", 390, "loading"]])(
  "reads the preview's tab only once its page %s", (_name, left, state) => {
    const stage = element(rect(0, 0, 390, 700));
    const panel = (at: number) => ({ getBoundingClientRect: () => rect(at, 0, 390, 700), parentElement: stage });
    const doc = {
      readyState: "complete",
      querySelector: (selector: string) => (selector === ".nextap-editor-toolbar" ? {} : { getAttribute: () => "1" }),
      querySelectorAll: () => [panel(left - 390), panel(left)],
    };
    const root = { querySelector: (selector: string) => (selector.includes("customer") ? null : { contentDocument: doc }) };
    expect(readPreview(root as unknown as ParentNode, () => true)?.state).toBe(state);
  });

describe("the lit box of a part", () => {
  const section = element(rect(0, 200, 390, 150));

  it("takes in the section's own Edit pill, above it or inside it, and no other", () => {
    expect(partBox(docWith([rect(300, 168, 80, 28)]), section)).toEqual({ top: 168, left: 0, width: 390, height: 182 });
    expect(partBox(docWith([rect(300, 206, 80, 28), rect(300, 420, 80, 28)]), section)).toEqual({ top: 200, left: 0, width: 390, height: 150 });
  });

  it("takes in no pill for an add card: the pills beside it belong to sections", () => {
    const card = { getBoundingClientRect: () => rect(300, 420, 90, 44), children: [], matches: () => true } as unknown as Element;
    expect(partBox(docWith([rect(304, 388, 80, 28)]), card)).toEqual({ top: 420, left: 300, width: 90, height: 44 });
  });

  it("is made of the children where the section itself has no box", () => {
    const wrapper = element(rect(0, 0, 0, 0), [element(rect(10, 100, 100, 40)), element(rect(120, 110, 100, 60))]);
    expect(partBox(docWith([]), wrapper)).toEqual({ top: 100, left: 10, width: 210, height: 70 });
  });

  it("moves with the frame", () => {
    expect(onScreen({ top: 140, left: 445 }, { top: 10, left: 5, width: 100, height: 20 })).toEqual({ top: 150, left: 450, width: 100, height: 20 });
  });

  const visible = { top: 140, bottom: 700, left: 0, right: 390 };
  it.each([
    ["inside", { top: 200, left: 10, width: 100, height: 50 }, { top: 200, left: 10, width: 100, height: 50 }],
    ["cut by the preview's top edge", { top: 100, left: 0, width: 390, height: 100 }, { top: 140, left: 0, width: 390, height: 60 }],
    ["longer than the preview", { top: 0, left: 0, width: 390, height: 2000 }, { top: 140, left: 0, width: 390, height: 560 }],
  ])("lights only what the preview shows of a part %s", (_name, full, lit) => {
    expect(litBox(full, visible)).toEqual(lit);
  });

  it.each([["above", 20, (top: number) => top < 0], ["below", 900, (top: number) => top > 700]] as const)(
    "leaves no hole over the owner app for a part scrolled %s the preview", (_name, top, outside) => {
      const lit = litBox({ top, left: 0, width: 390, height: 100 }, visible);
      expect(lit.height).toBe(0);
      expect(outside(lit.top)).toBe(true);
    });
});

describe("what a Done tells a lesson", () => {
  const settle = () => new Promise((done) => setTimeout(done, 0));

  it.each([["took it", () => Promise.resolve(true), "saved"], ["refused it", () => Promise.resolve(false), "failed"], ["broke", () => Promise.reject(new Error("x")), "failed"]] as const)(
    "says saving, then what happened when the server %s", async (_name, answer, ending) => {
      reportDone("idle");
      const seen: string[] = [];
      const stop = subscribeDone(() => seen.push(doneState()));
      followDone(answer());
      await settle();
      stop();
      expect(seen).toEqual(["saving", ending]);
    });
});

it.each([
  [{ live: true, soldOutUntilUtc: null }, "published"],
  [{ live: false, soldOutUntilUtc: null }, "offline"],
  [{ live: false, soldOutUntilUtc: null, publishError: "x" }, "saved"],
])("never says guests see a sold-out change that is not live", (result, state) => {
  expect(soldOutState(result)).toBe(state);
});

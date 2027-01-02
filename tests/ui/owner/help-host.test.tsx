// Covers the on-screen side of Help without a browser: where the bubble and the blocked areas go, which marked control
// is chosen, when a typed field counts, what is remembered on the phone, and what the pieces say in both languages.
// Focus moves and real taps need a browser; they are checked by hand (HELP_AND_LESSONS_SPEC.md, section 9).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { changePrice } from "@/apps/owner/help/topics/menu";
import { connectPhone, counterMode } from "@/apps/owner/help/topics/pager";
import { findAnchor, topDialog } from "@/apps/owner/help/tour/dom";
import { fieldFinished } from "@/apps/owner/help/tour/listen";
import { Bar, Bubble, ContinueCard, Sheet } from "@/apps/owner/help/tour/pieces";
import { blockers, holeFor, place, scrollDelta, type Box } from "@/apps/owner/help/tour/place";
import { markTourOffered, offeredTours, readResume, saveResume, takeTour, tourTaken } from "@/apps/owner/help/tour/storage";
import { endingTitle, shownValue } from "@/apps/owner/help/tour/words";

const area = { top: 56, bottom: 780, width: 390 };
const bubble = { width: 280, height: 90 };
const box = (top: number, height = 44): Box => ({ top, left: 40, width: 200, height });
const overlaps = (top: number, target: Box) => top < target.top + target.height && top + bubble.height > target.top;

describe("placing the bubble", () => {
  it.each([["a control near the top", box(120), "up"], ["a control just above the bar", box(700), "down"]] as const)("never covers %s", (_name, target, arrow) => {
    const at = place(target, bubble, area);
    expect(at.arrow).toBe(arrow);
    expect(overlaps(at.top, target)).toBe(false);
    expect(at.top + bubble.height).toBeLessThanOrEqual(area.bottom);
  });

  it("goes above on request, keeping the app's error under the control readable", () => {
    expect(place(box(400), bubble, area).arrow).toBe("up");
    expect(place(box(400), bubble, area, true).arrow).toBe("down");
    expect(scrollDelta(box(60), bubble.height, area, true)).toBeLessThan(0);
  });

  it("stays inside a narrow screen", () => {
    const at = place({ top: 120, left: 260, width: 30, height: 30 }, bubble, { ...area, width: 320 });
    expect(at.left + bubble.width).toBeLessThanOrEqual(320 - 12);
    expect(at.left + at.arrowLeft).toBe(260 + 15);
  });

  it("never sits on a label that always shows", () => {
    const target = box(130, 600), low = { ...area, top: 90 };
    expect(place(target, { width: 280, height: 80 }, low).top).toBeLessThan(90);
    expect(place(target, { width: 280, height: 80 }, { ...low, ceiling: 90 }).top).toBeGreaterThanOrEqual(90);
  });

  it("waits at the edge without an arrow while the control is scrolled away", () => {
    expect(place(box(-200), bubble, area)).toMatchObject({ offScreen: true, arrow: null, top: area.top + 12 });
    expect(place(box(900), bubble, area)).toMatchObject({ offScreen: true, arrow: null });
  });

  it("scrolls only when the control or the room for the bubble is missing, and puts a long list under it", () => {
    expect(scrollDelta(box(200), bubble.height, area)).toBe(0);
    expect(scrollDelta(box(900), bubble.height, area)).toBeGreaterThan(0);
    const listTop = 600 - scrollDelta(box(600, 2000), bubble.height, area);
    expect(listTop).toBeGreaterThanOrEqual(bubble.height + 12);
    expect(place(box(listTop, 2000), bubble, area).arrow).toBe("down");
  });
});

describe("a lit list taller than the screen", () => {
  const short = { width: 280, height: 44 };

  it.each([["scrolled far up", -300], ["with its first rows at the top bar", 40]] as const)("moves the bubble onto the dimmed top bar when it is %s", (_name, top) => {
    const target = box(top, 2000);
    const at = place(target, short, area);
    expect(at).toMatchObject({ arrow: null, offScreen: false });
    expect(at.top).toBeGreaterThanOrEqual(0);
    expect(at.top + short.height).toBeLessThanOrEqual(area.top);
    // The top bar stays dimmed: the hole starts under it.
    expect(holeFor(target, area).top).toBe(area.top);
  });

  it("keeps the old place when the bubble is taller than the top bar, or there is no top bar", () => {
    expect(place(box(40, 2000), bubble, area).top).toBe(area.top);
    expect(place(box(-600, 2000), bubble, area).top).toBe(area.bottom - bubble.height - 12);
    expect(place(box(20, 2000), short, { ...area, top: 0 }).top).toBe(0);
  });

  it("leaves a control inside the top bar lit", () => {
    expect(holeFor(box(8), area).top).toBe(2);
  });
});

describe("blocked taps", () => {
  const covered = (rects: Box[], x: number, y: number) => rects.some((r) => x >= r.left && x < r.left + r.width && y >= r.top && y < r.top + r.height);

  it("leaves only the lit control open to the owner's own tap", () => {
    const rects = blockers(390, 844, holeFor(box(300), area));
    expect(covered(rects, 140, 322)).toBe(false);
    for (const [x, y] of [[140, 100], [140, 800], [10, 322], [380, 322]] as const) expect(covered(rects, x, y)).toBe(true);
  });

  it("blocks the control too on a page tour", () => {
    expect(covered(blockers(390, 844, null), 140, 322)).toBe(true);
  });
});

type Fake = { name: string; item: string | null; box: { left: number; right: number; width: number; height: number }; inHelp?: boolean };
const fake = ({ item, box: rect, inHelp }: Fake) => ({
  getBoundingClientRect: () => rect,
  closest: (selector: string) => selector === "[data-help-item]" ? (item ? { getAttribute: () => item } : null) : inHelp ? {} : null,
}) as unknown as HTMLElement;
const rootOf = (elements: HTMLElement[]) => ({ querySelectorAll: () => elements }) as unknown as ParentNode;
const shown = { left: 10, right: 110, width: 100, height: 40 };

describe("finding the control", () => {
  const first = fake({ name: "p1", item: "p1", box: shown });
  const second = fake({ name: "p2", item: "p2", box: shown });
  const hidden = fake({ name: "closed", item: "p2", box: { left: 0, right: 0, width: 0, height: 0 } });
  const parked = fake({ name: "collapsed menu", item: null, box: { left: -250, right: -10, width: 240, height: 40 } });

  it("takes the one in the product opened last, and only one that is on screen", () => {
    expect(findAnchor(rootOf([hidden, first, second]), "catalog.product.price", "p2", 390)).toBe(second);
    expect(findAnchor(rootOf([hidden, first]), "catalog.product.price", "p2", 390)).toBe(first);
    expect(findAnchor(rootOf([hidden, parked]), "nav.catalog", null, 390)).toBeNull();
  });

  it("does not mistake Help's own sheet for a dialog of the page", () => {
    const own = fake({ name: "help", item: null, box: shown, inHelp: true });
    const theirs = fake({ name: "confirm", item: null, box: shown });
    expect(topDialog(rootOf([own]), 390)).toBeNull();
    expect(topDialog(rootOf([theirs, own]), 390)).toBe(theirs);
  });
});

describe("a finished field", () => {
  const field = (value: string, invalid = false) => ({ value, getAttribute: () => invalid ? "true" : null,
    closest: () => ({ getAttribute: () => "catalog.product.price" }) }) as unknown as HTMLInputElement;

  it("counts a changed value the app accepts, and nothing else", () => {
    expect(fieldFinished({ element: field("5.00"), before: "4.75" })).toEqual({ type: "fill", anchor: "catalog.product.price", value: "5.00" });
    expect(fieldFinished({ element: field("4.75"), before: "4.75" })).toBeNull();
    expect(fieldFinished({ element: field("5.555", true), before: "4.75" })).toBeNull();
  });

  it.each([["an accepted value left as it was", "4.75", false, "4.75"], ["an empty field", "", false, null], ["a refused value", "4.755", true, null]] as const)(
    "after the owner went into it, judges %s", (_name, value, invalid, counted) => {
      const finished = fieldFinished({ element: field(value, invalid), before: value, visited: true });
      expect(finished).toEqual(counted === null ? null : { type: "fill", anchor: "catalog.product.price", value: counted });
    });
});

describe("remembered on the phone", () => {
  afterEach(() => vi.unstubAllGlobals());
  const phone = (saved = new Map<string, string>()) => {
    vi.stubGlobal("window", { localStorage: { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); }, removeItem: (key: string) => { saved.delete(key); } } });
    return saved;
  };

  it("keeps the place per business and page, and the tours offered for the phone, with nothing else", () => {
    const saved = phone();
    saveResume("b1", "p1", { topicId: "change-price", step: 2, checkpoint: 0 });
    expect(markTourOffered("catalog")).toBe(true);
    markTourOffered("catalog");
    expect(readResume("b1", "p1")).toEqual({ topicId: "change-price", step: 2, checkpoint: 0 });
    expect(readResume("b1", "p2")).toBeNull();
    expect(offeredTours()).toEqual(["catalog"]);
    saveResume("b1", "p1", null);
    expect(readResume("b1", "p1")).toBeNull();
    expect([...saved.values()]).toEqual(['["catalog"]']);
  });

  it("offers no tour on a screen whose tour was already opened, however it was opened", () => {
    phone();
    expect(tourTaken("loyalty")).toBe(false);
    takeTour("loyalty");
    expect(tourTaken("loyalty")).toBe(true);
    expect(offeredTours()).toEqual(["loyalty"]);
  });

  it("offers no tour when the phone cannot remember the answer", () => {
    const refuse = () => { throw new Error("blocked"); };
    vi.stubGlobal("window", { localStorage: { getItem: refuse, setItem: refuse, removeItem: refuse } });
    expect(offeredTours()).toBeNull();
    expect(markTourOffered("catalog")).toBe(false);
  });

  it("forgets what another version or a broken write left", () => {
    phone(new Map([["nextap.help.v1.b1.p1", '{"v":2,"resume":{"topicId":"change-price","step":1,"checkpoint":0}}'], ["nextap.help.v1.b1.p2", "{"]]));
    expect(readResume("b1", "p1")).toBeNull();
    expect(readResume("b1", "p2")).toBeNull();
  });

  it("carries on without an error when storage is blocked", () => {
    const blocked = () => { throw new Error("SecurityError"); };
    vi.stubGlobal("window", { localStorage: { getItem: blocked, setItem: blocked, removeItem: blocked } });
    expect(() => saveResume("b1", "p1", { topicId: "change-price", step: 1, checkpoint: 0 })).not.toThrow();
    expect(readResume("b1", "p1")).toBeNull();
  });
});

describe("what the owner reads", () => {
  const nothing = () => undefined;

  it("lists the steps before starting", () => {
    const html = renderToStaticMarkup(<Sheet title="Change a price" steps={changePrice.steps} current={-1} locale="en" primary={{ label: "Start", onClick: nothing }} />);
    for (const step of changePrice.steps) expect(html).toContain(step.title.en);
    expect(html).not.toContain('data-state="past"');
  });

  it.each([["en", "Step 3 of 4", "Close the lesson", "Show all steps"], ["ar", "خطوة 3 من 4", "أغلق الدرس", "كل الخطوات"]] as const)("names the bar's ticks and buttons in %s", (locale, step, close, all) => {
    const html = renderToStaticMarkup(<Bar topic={changePrice} current={2} short="x" locale={locale} thin={false} onExpand={nothing} onClose={nothing} />);
    for (const label of [step, close, all]) expect(html).toContain(`aria-label="${label}"`);
    expect(html.match(/data-state="past"/g)).toHaveLength(2);
  });

  it("offers Continue or Stop after leaving midway", () => {
    const html = renderToStaticMarkup(<ContinueCard topic={changePrice} current={2} locale="en" onContinue={nothing} onStop={nothing} />);
    expect(html).toContain("Continue: Change a price?");
    expect(html).toContain(">Stop</button>");
  });

  it("warns about a risky step with what is lost and how to keep it", () => {
    const html = renderToStaticMarkup(<Bubble locale="en" place={null} onGoTo={nothing} text={{ say: "Delete Tea?", risk: { lose: "You lose its price.", keep: "To keep it, tap the X below." }, note: "Guests see it until you publish" }} />);
    for (const part of ["Delete Tea?", "You lose its price.", "Guests see it until you publish", "To keep it, tap the X below."]) expect(html).toContain(part);
  });

  it.each([["en", "Not yet, I have more changes"], ["ar", "ليس بعد، لدي تعديلات أخرى"]] as const)("puts Not yet inside the publish bubble in %s", (locale, label) => {
    const html = renderToStaticMarkup(<Bubble locale={locale} place={null} onGoTo={nothing} onLater={nothing} text={{ say: "Publish now?" }} />);
    expect(html).toContain(`>${label}</button>`);
    expect(renderToStaticMarkup(<Bubble locale={locale} place={null} onGoTo={nothing} text={{ say: "Publish now?" }} />)).not.toContain(label);
  });

  it.each([["en", "Saved. Only you see it", "When you’re ready, tap Publish changes on Products."], ["ar", "تم الحفظ. أنت فقط من يراه", "عندما تكون جاهزًا، اضغط «نشر التغييرات» في «المنتجات»."]] as const)(
    "ends a lesson left unpublished with the publish step unticked, in %s", (locale, title, line) => {
      const publish = changePrice.steps[3]!;
      expect(endingTitle(changePrice, "later", "5", locale)).toBe(title);
      const html = renderToStaticMarkup(<Sheet title={title} steps={changePrice.steps} current={3} unticked line={publish.later![locale]} locale={locale} />);
      expect(html).toContain(line);
      expect(html.match(/data-state="past"/g)).toHaveLength(3);
      expect(html).not.toContain('data-state="now"');
    });

  it("shows a typed price as the product list does", () => {
    expect(shownValue("5")).toBe("5.00");
    expect(shownValue("5.5")).toBe("5.50");
    expect(shownValue("abc")).toBe("abc");
  });
});

it.each([
  ["offline", "5", "Publish your page first, then guests see it"],
  ["published", "5", "Customers see 5.00 now"],
  ["published", null, "Customers see it now"],
] as const)("titles the Done sheet for a %s ending", (outcome, value, title) => {
  expect(endingTitle(changePrice, outcome, value, "en")).toBe(title);
});

describe("the bubble's note", () => {
  const icon = (unseen: boolean) => renderToStaticMarkup(createElement(Bubble, {
    text: { say: "Tap Save.", note: "A note", unseen, failed: false }, place: { top: 0, left: 0, arrow: null, arrowLeft: 0, offScreen: false },
    bubbleRef: { current: null }, locale: "en", onGoTo: () => {},
  }));

  it("crosses the eye out only when the step says guests do not see it yet", () => {
    expect(icon(true)).toContain("eye-off");
    expect(icon(false)).not.toContain("eye");
  });
});

describe("a lesson with nothing to save", () => {
  it.each([
    [connectPhone, "This phone rings for new orders", "يرن هذا الهاتف للطلبات الجديدة"],
    [counterMode, "Counter mode is on. Keep this app open", "وضع الكاونتر يعمل. اترك التطبيق مفتوحًا"],
  ])("ends with what is true now, not with its own name", (lesson, en, ar) => {
    expect(endingTitle(lesson, null, null, "en")).toBe(en);
    expect(endingTitle(lesson, null, null, "ar")).toBe(ar);
  });
});

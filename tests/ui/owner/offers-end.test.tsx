// Covers the offers list asking before an offer ends (words per offer state, Keep and Escape, focus, one card at a
// time, one request, the real error), what it says after a save (guests see it at the next publish; a later offer's
// start date) and how it joins product names. Excludes layout and the native window's Escape,
// which need a browser. There is no DOM in these tests: the components run over a small stand-in for React's state,
// with the owner API faked.
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({
  slots: new Map<string, unknown>(), effects: [] as Array<{ key: string; run: () => void; deps: unknown[] }>,
  path: "", index: 0,
  slot<T>(initial: () => T): [string, T] {
    const key = `${react.path}#${react.index++}`;
    if (!react.slots.has(key)) react.slots.set(key, initial());
    return [key, react.slots.get(key) as T];
  },
}));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const [key, value] = react.slot(() => typeof initial === "function" ? (initial as () => unknown)() : initial);
    return [value, (next: unknown) => { react.slots.set(key, typeof next === "function" ? (next as (previous: unknown) => unknown)(react.slots.get(key)) : next); }];
  },
  useRef: (initial: unknown) => react.slot(() => ({ current: initial }))[1],
  useEffect: (run: () => void, deps: unknown[]) => { react.effects.push({ key: `${react.path}#${react.index++}`, run, deps }); },
}));

const api = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPost: vi.fn(), ownerPut: vi.fn() }));
vi.mock("@/apps/owner/api", async (original) => ({ ...await original<typeof import("@/apps/owner/api")>(), ...api }));

import { OffersEditor } from "@/apps/owner/screens/live-editor/editors/offers-editor";
import type { Locale } from "@/apps/owner/screens/live-editor/copy";

type Element = ReactElement<Record<string, unknown>>;
const OWN = new Set(["OffersEditor", "OfferCard"]);
const PAST = "2000-01-01T00:00:00.000Z", FUTURE = "2999-01-01T00:00:00.000Z";
/** The line every running card carries: the day FUTURE falls on in Cairo. */
const RUNS = "Ends on 1 Jan";

let locale: Locale;
let effectDeps: Map<string, unknown[]>;
/** The words of the button that last took the focus. */
let focused: string;
const onSaved = vi.fn();
const onChanged = vi.fn();
const onShowPublish = vi.fn();
/** False: someone who may not publish. */
let mayPublish = true;
/** What `/draft` says about the page: published or not, and its time zone. */
let page: { publishedRevision: number | null; timezone: string };

const words = (node: unknown): string => typeof node === "string" ? node
  : Array.isArray(node) ? node.map(words).join("")
  : node && typeof node === "object" && "props" in node ? words((node as Element).props.children) : "";

function draw(): Element[] {
  const found: Element[] = [];
  react.effects = [];
  const walk = (node: unknown, path: string) => {
    if (Array.isArray(node)) { node.forEach((child, at) => walk(child, `${path}.${(child as Element | null)?.key ?? at}`)); return; }
    if (!node || typeof node !== "object" || !("props" in node)) return;
    const element = node as Element;
    if (typeof element.type === "function" && OWN.has(element.type.name)) {
      react.path = `${path}/${element.type.name}`; react.index = 0;
      walk((element.type as (props: unknown) => ReactNode)(element.props), react.path);
      return;
    }
    found.push(element);
    Object.entries(element.props).forEach(([name, value]) => { if (name !== "ref") walk(value, `${path}.${name}`); });
  };
  walk(<OffersEditor ctx={{ businessId: "b1", pageId: "p1", locale }} onSaved={onSaved} onChanged={onChanged} onShowPublish={mayPublish ? onShowPublish : undefined} onCancel={() => undefined} />, "");
  // As React does: refs are attached before the effects run.
  for (const element of found) {
    const ref = element.props.ref as { current: unknown } | undefined;
    if (ref) ref.current = { focus: () => { focused = words(element); } };
  }
  for (const effect of react.effects) {
    const before = effectDeps.get(effect.key);
    effectDeps.set(effect.key, effect.deps);
    if (!before || effect.deps.some((value, at) => !Object.is(value, before[at]))) effect.run();
  }
  return found;
}

const offer = (id: string, patch: Record<string, unknown> = {}) => ({
  id, kind: "offer", revision: 2, generation: 3, state: "active", cancelledAt: null, startsAtUtc: PAST, endsAtUtc: FUTURE,
  draft: { productIds: ["tea", "cake"], discount: { type: "price", value: 900 }, badge: "combo", title: id }, ...patch,
});

async function open(schedules: ReturnType<typeof offer>[], language: Locale = "en") {
  locale = language;
  api.ownerGet.mockImplementation((_business: string, _page: string, path: string) => Promise.resolve(path === "/schedules" ? { schedules }
    : path === "/draft" ? page
    : { revision: 1, categories: [], products: [{ id: "tea", title: { en: "Tea", ar: "شاي" } }, { id: "cake", title: { en: "Cake", ar: "كيك" } }] }));
  draw();
  await vi.advanceTimersByTimeAsync(0);
}

/** The card of one offer, by its title. */
const card = (title: string) => draw().find((element) => element.props.className === "grid gap-2 rounded-lg border p-3" && words(element).startsWith(title))!;
const inside = (node: unknown): Element[] => Array.isArray(node) ? node.flatMap(inside)
  : node && typeof node === "object" && "props" in node ? [node as Element, ...inside((node as Element).props.children)] : [];
const button = (title: string, label: string) => inside(card(title)).find((element) => element.props.onClick && words(element) === label)!;
const press = (title: string, label: string) => { const found = button(title, label); if (!found.props.disabled) (found.props.onClick as () => void)(); };
const paragraphs = (title: string) => inside(card(title)).filter((element) => element.type === "p").map(words);
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** Taps End offer, waits as long as a person does, then confirms. */
async function confirm(title: string) {
  press(title, "End offer");
  draw();
  await wait(400);
  press(title, "End offer");
  await wait(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  react.slots.clear(); effectDeps = new Map(); focused = ""; mayPublish = true;
  onSaved.mockReset(); onChanged.mockReset(); onShowPublish.mockReset(); api.ownerGet.mockReset(); api.ownerPost.mockReset(); api.ownerPut.mockReset();
  api.ownerPost.mockResolvedValue({});
  api.ownerPut.mockResolvedValue({ revision: 3, generation: 3 });
  page = { publishedRevision: 4, timezone: "Africa/Cairo" };
});
afterEach(() => { vi.useRealTimers(); });

describe("ending an offer", () => {
  const STOPS = "Guests stop seeing it. You can’t turn it back on.";
  const NEVER_STARTS = "It won’t start. You can’t turn it back on.";

  it.each([
    ["running", "en", {}, STOPS],
    ["waiting for its start", "en", { state: "scheduled", startsAtUtc: FUTURE }, NEVER_STARTS],
    ["never published", "en", { state: "draft" }, NEVER_STARTS],
    ["past its end", "en", { endsAtUtc: PAST }, "You can’t turn it back on."],
    ["running, in Arabic", "ar", {}, "لن يراه العملاء بعد ذلك، ولا يمكنك تشغيله مرة أخرى."],
    ["waiting for its start, in Arabic", "ar", { state: "scheduled", startsAtUtc: FUTURE }, "لن يبدأ، ولا يمكنك تشغيله مرة أخرى."],
  ] as const)("asks in the card first, with the truth about an offer %s", async (_name, language, patch, warning) => {
    await open([offer("Morning", patch)], language);
    press("Morning", language === "en" ? "End offer" : "إنهاء العرض");
    expect(paragraphs("Morning")).toEqual([language === "en" ? "End this offer now?" : "هل تريد إنهاء العرض الآن؟", warning]);
    expect(focused).toBe(language === "en" ? "Keep" : "إبقاء");
    expect(api.ownerPost).not.toHaveBeenCalled();
  });

  it.each(["Keep", "Escape"])("returns to the End offer button after %s, with nothing sent", async (answer) => {
    await open([offer("Morning")]);
    press("Morning", "End offer");
    draw();
    const event = { key: "Escape", preventDefault: vi.fn(), stopPropagation: vi.fn() };
    if (answer === "Keep") press("Morning", "Keep");
    else (card("Morning").props.onKeyDown as (pressed: typeof event) => void)(event);
    expect(paragraphs("Morning")).toEqual([RUNS]);
    expect(focused).toBe("End offer");
    expect(button("Morning", "Edit")).toBeDefined();
    expect(api.ownerPost).not.toHaveBeenCalled();
    // Kept from the window around the card, which Escape would otherwise close.
    expect(event.preventDefault).toHaveBeenCalledTimes(answer === "Escape" ? 1 : 0);
  });

  it("lets only one card ask at a time", async () => {
    await open([offer("Morning"), offer("Evening")]);
    press("Morning", "End offer");
    draw();
    press("Evening", "End offer");
    expect(paragraphs("Morning")).toEqual([RUNS]);
    expect(paragraphs("Evening")[0]).toBe("End this offer now?");
    expect(focused).toBe("Keep");
  });

  it("does not take a double tap as the answer", async () => {
    await open([offer("Morning")]);
    press("Morning", "End offer");
    draw();
    await wait(100);
    press("Morning", "End offer");
    expect(api.ownerPost).not.toHaveBeenCalled();
  });

  it("ends the offer once, however often it is pressed, and then closes", async () => {
    await open([offer("Morning"), offer("Evening")]);
    let answer!: () => void;
    api.ownerPost.mockImplementation(() => new Promise<void>((resolve) => { answer = resolve; }));
    await confirm("Morning");
    press("Morning", "End offer");
    press("Morning", "Keep");
    // No other card can ask while this one is ending.
    press("Evening", "End offer");
    expect(paragraphs("Morning")[0]).toBe("End this offer now?");
    expect(paragraphs("Evening")).toEqual([RUNS]);
    expect(onSaved).not.toHaveBeenCalled();
    answer();
    await wait(0);
    expect(api.ownerPost.mock.calls.map((call) => [call[2], call[3].expectedRevision, call[3].expectedGeneration])).toEqual([["/schedules/Morning/cancel", 2, 3]]);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("says why ending failed, in the card, and ends it on the next press", async () => {
    await open([offer("Morning")]);
    api.ownerPost.mockRejectedValueOnce(new Error("Couldn't reach NexTap."));
    await confirm("Morning");
    expect(words(inside(card("Morning")).find((element) => element.props.role === "alert"))).toBe("Couldn't reach NexTap.");
    expect(onSaved).not.toHaveBeenCalled();
    press("Morning", "End offer");
    await wait(0);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});

describe("after saving an offer", () => {
  const LINE = { en: "Guests don’t see it yet. Publish when you’re ready.", ar: "لا يراه العملاء بعد. انشر عندما تكون جاهزًا." };
  const LINK = { en: "Show me the Publish button", ar: "اعرض لي زر النشر" };
  // 22:30 UTC on 29 December is already 30 December in Cairo.
  const LATER = "2999-12-29T22:30:00.000Z";

  const all = () => words(draw().filter((element) => element.type === "p").map((element) => element.props.children));
  /** Edit, then the card's Save offer. */
  async function save(title: string, language: Locale = "en") {
    press(title, language === "en" ? "Edit" : "تعديل");
    (draw().find((element) => typeof element.props.onSave === "function")!.props.onSave as () => void)();
    await wait(0);
  }
  const link = (language: Locale) => draw().find((element) => element.props.onClick && words(element) === LINK[language]);

  it.each(["en", "ar"] as const)("keeps the window open and says guests do not see a running one yet (%s)", async (language) => {
    await open([offer("Morning")], language);
    expect(all()).not.toContain(LINE[language]);
    await save("Morning", language);
    expect(onSaved).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(all()).toContain(LINE[language]);
    (link(language)!.props.onClick as () => void)();
    expect(onShowPublish).toHaveBeenCalledTimes(1);
  });

  it.each([["en", "Guests don’t see it yet. Someone who can publish has to publish it."], ["ar", "لا يراه العملاء بعد. يلزم أن ينشره من له صلاحية النشر."]] as const)(
    "points someone who may not publish to who can, with no link to a button (%s)", async (language, line) => {
      mayPublish = false;
      await open([offer("Morning")], language);
      await save("Morning", language);
      expect(all()).toContain(line);
      expect(all()).not.toContain(LINE[language]);
      expect(link(language)).toBeUndefined();
    });

  it("drops the line when the next change starts", async () => {
    await open([offer("Morning")]);
    await save("Morning");
    press("Morning", "Edit");
    (draw().find((element) => typeof element.props.onBack === "function")!.props.onBack as () => void)();
    expect(all()).not.toContain(LINE.en);
  });

  it.each([["en", "Ends on 1 Jan"], ["ar", "ينتهي يوم 1 يناير"]] as const)(
    "says on each card which day the offer ends (%s)", async (language, ends) => {
      await open([offer("Morning"), offer("Open", { endsAtUtc: null })], language);
      expect(paragraphs("Morning")).toEqual([ends]);
      expect(paragraphs("Open")).toEqual([]);
    });

  it.each([["en", "Starts by itself on 30 Dec"], ["ar", "يبدأ تلقائيًا يوم 30 ديسمبر"]] as const)(
    "dates a later offer on its card in the page's time zone, without the line (%s)", async (language, starts) => {
      await open([offer("Box", { state: "scheduled", startsAtUtc: LATER }), offer("Morning")], language);
      expect(paragraphs("Box")[0]).toBe(starts);
      expect(paragraphs("Morning")).toHaveLength(1);
      await save("Box", language);
      expect(all()).not.toContain(LINE[language]);
      expect(link(language)).toBeUndefined();
    });

  it.each([["en", "Starts on 30 Dec. Guests see it once your page is published."], ["ar", "يبدأ يوم 30 ديسمبر. يراه العملاء بعد نشر صفحتك."]] as const)(
    "does not promise a later offer by itself on a page never published (%s)", async (language, starts) => {
      page = { publishedRevision: null, timezone: "Africa/Cairo" };
      await open([offer("Box", { state: "scheduled", startsAtUtc: LATER })], language);
      expect(paragraphs("Box")[0]).toBe(starts);
    });

  it("closes as before when the saved list cannot be read again", async () => {
    await open([offer("Morning")]);
    api.ownerGet.mockRejectedValue(new Error("Couldn't reach NexTap."));
    await save("Morning");
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});

it.each([["en", "Tea, Cake"], ["ar", "شاي، كيك"]] as const)("joins product names with the comma of the language (%s)", async (language, names) => {
  await open([offer("Morning"), offer("x", { draft: { productIds: ["tea", "cake"], discount: { type: "percent", value: 10 }, badge: null } })], language);
  expect(words(card("Morning"))).toContain(`Morning${names}`);
  // An offer with no title of its own is named by its products.
  expect(words(card(names))).toContain(names);
});

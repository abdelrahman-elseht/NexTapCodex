// Covers menu times in Products (apps/owner/screens/catalog/menu-times*, served-view.ts): an item's "Served" box and the
// window behind it (at the end), and the Menu times page: the line that opens it, the plan locks,
// adding from a ready-made time, ticking a section, Undo, a failed save, deleting a time, the two warnings, the bar past
// midnight, two times at once, dates with stops and Arabic. Excludes layout, which needs a browser. No DOM: the screen's
// own components run over a stand-in for React's state, and only the owner API and the plan are faked.
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({
  slots: new Map<string, unknown>(), effects: [] as Array<{ key: string; run: () => unknown; deps: unknown[] | undefined }>,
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
  useId: () => react.slot(() => `id${react.index}`)[1],
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
  useEffect: (run: () => unknown, deps?: unknown[]) => { react.effects.push({ key: `${react.path}#${react.index++}`, run, deps }); },
}));

const api = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPut: vi.fn(), ownerPost: vi.fn(), ownerBusinessRequest: vi.fn() }));
vi.mock("@/apps/owner/api", async (original) => ({ ...await original<typeof import("@/apps/owner/api")>(), ...api }));

// The address and its history, so use-view.ts itself runs and Back can be pressed.
const nav = vi.hoisted(() => ({ entries: [{ search: "", state: null as unknown }], at: 0, back() { this.at -= 1; } }));
vi.mock("react-router-dom", async (original) => ({
  ...await original<typeof import("react-router-dom")>(),
  useLocation: () => ({ state: nav.entries[nav.at]!.state }),
  useNavigate: () => (delta: number) => { nav.at += delta; },
  useSearchParams: () => [new URLSearchParams(nav.entries[nav.at]!.search), (next: Record<string, string>, options?: { replace?: boolean; state?: unknown }) => {
    const entry = { search: new URLSearchParams(next).toString(), state: options?.state ?? null };
    if (options?.replace) nav.entries[nav.at] = entry;
    else { nav.entries.splice(nav.at + 1, Infinity, entry); nav.at += 1; }
  }],
}));

const plans = vi.hoisted(() => ({ now: undefined as unknown }));
vi.mock("@/apps/owner/plan-features", async (original) => ({ ...await original<typeof import("@/apps/owner/plan-features")>(), usePlanFeatures: () => plans.now }));
// The page and the window are loaded at once here; the app loads each when it is opened.
vi.mock("@/apps/owner/screens/catalog/menu-times/lazy", async () => ({ MenuTimesPage: (await import("@/apps/owner/screens/catalog/menu-times/page")).default,
  ServedSheet: (await import("@/apps/owner/screens/catalog/menu-times/served-sheet")).default }));

import { OwnerConflictError } from "@/apps/owner/api";
import Catalog from "@/apps/owner/screens/catalog/index";
import type { CatalogCategory, CatalogProduct, Locale } from "@/apps/owner/screens/catalog/catalog-model";
import { axisOf, emptyHours, openWeek, outsideHours } from "@/apps/owner/screens/catalog/menu-times/day";
import { nextRamadan, removeTime } from "@/apps/owner/screens/catalog/menu-times/model";
import { daysWords, hoursWords } from "@/apps/owner/screens/catalog/menu-times/words";
import type { MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";

type Element = ReactElement<Record<string, unknown>>;
const OWN = new Set(["CatalogEditor", "ProductList", "ProductRow", "PublishBar", "MenuTimesLine", "MenuTimesPage", "TimeRow", "TimeSheet", "RangeFields", "DayChips", "TickChips",
  "DayBar", "DeleteTime", "NewButtons", "MenuStarts", "MenuSheet", "MenuRow", "Warning", "SheetFrame", "QuietLine", "FeatureLock", "ProLock", "Locked", "ServedSheet", "Choice"]);

const time = (id: string, en: string, hours: Array<[number, number]>, more: Partial<MenuTime> = {}): MenuTime => ({ id, name: { en, ar: `ع ${en}` }, hours, ...more });
const BREAKFAST = time("b", "Breakfast", [[480, 720]]);
const LUNCH = time("l", "Lunch", [[720, 1020]]);
const DINNER = time("d", "Dinner", [[1080, 60]]);
const category = (id: string, times?: string[]): CatalogCategory => ({ id, title: { en: id, ar: `قسم ${id}` }, ...(times ? { times } : {}) });
const product = (id: string, patch: Partial<CatalogProduct> = {}): CatalogProduct =>
  ({ id, productCode: id, title: { en: id, ar: "شاي" }, options: [], priceMinor: 500, visible: true, priceVisible: true, categoryIds: ["eggs"], ...patch });
/** Open 8:00 AM to 1:00 AM every day. */
const HOURS = { openingWeek: { timezone: "Africa/Cairo", intervals: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 480, endMinute: 60, allDay: false })) } };
const TIER_3 = { tier: 3, pro: true, features: {}, featureTiers: {} };

type Stored = { revision: number; categories: CatalogCategory[]; products: CatalogProduct[]; menuTimes?: MenuTime[] };
let stored: Stored;
let sent: Array<Record<string, unknown>>;
let effects: Map<string, { deps: unknown[] | undefined }>;
let locale: Locale;
/** The words drawn inside the Menu times page. */
let said = "";

function draw(): Element[] {
  const found: Element[] = [];
  react.effects = [];
  said = "";
  // `inside`: within the page; `read`: reached as a child, so a string here is shown.
  const walk = (node: unknown, path: string, inside = false, read = true) => {
    if (Array.isArray(node)) { node.forEach((child, at) => walk(child, `${path}.${(child as Element | null)?.key ?? at}`, inside, read)); return; }
    if (inside && read && (typeof node === "string" || typeof node === "number")) said += String(node);
    if (!node || typeof node !== "object" || !("props" in node)) return;
    const element = node as Element;
    if (typeof element.type === "function" && OWN.has(element.type.name)) {
      const own = `${path}/${element.type.name}${element.key ? `:${element.key}` : ""}`;
      react.path = own; react.index = 0;
      walk((element.type as (props: unknown) => ReactNode)(element.props), own, inside, read);
      return;
    }
    found.push(element);
    const within = inside || element.props["data-testid"] === "menu-times";
    Object.entries(element.props).forEach(([name, value]) => walk(value, `${path}.${name}`, within, read && (name === "children" || typeof value === "object")));
  };
  walk(Catalog({ businessId: "b1", pageId: "p1", locale, mayPublish: true }), "");
  for (const effect of react.effects) {
    const before = effects.get(effect.key);
    effects.set(effect.key, { deps: effect.deps });
    if (!before || !effect.deps || effect.deps.some((value, at) => !Object.is(value, before.deps![at]))) effect.run();
  }
  return found;
}

const words = (node: unknown): string => typeof node === "string" || typeof node === "number" ? String(node)
  : Array.isArray(node) ? node.map(words).join("")
  : node && typeof node === "object" && "props" in node ? words((node as Element).props.children) : "";
const all = (test: (props: Record<string, unknown>) => boolean) => draw().filter((element) => test(element.props));
const byId = (id: string) => all((props) => props["data-testid"] === id)[0];
const click = (element: Element) => (element.props.onClick as () => void)();
const pressId = (id: string) => click(byId(id)!);
const wait = (ms = 500) => vi.advanceTimersByTimeAsync(ms);
/** Lets every save run: a waiting one starts when the screen is next drawn. */
const settle = async () => { for (let turn = 0; turn < 4; turn++) { await wait(); draw(); } };
const tick = (id: string) => click(all((props) => props["data-item"] === id)[0]!);
const page = () => { draw(); return said; };
/** Where each stretch is drawn on its row: [from the start side, width], in percent. */
const stretches = () => all((props) => props["data-stretch"] !== undefined).map((element) => {
  const style = element.props.style as { insetInlineStart: string; width: string };
  return [Math.round(Number.parseFloat(style.insetInlineStart)), Math.round(Number.parseFloat(style.width))];
});
const rows = () => all((props) => props["data-bar"] !== undefined);
const line = () => all((props) => props["data-help"] === "catalog.menu-times")[0];
/** What stands beside Undo, and Undo itself. */
const undo = () => draw().find((element) => element.props["data-testid"] === "publish-undo" || words(element) === (locale === "en" ? "Undo" : "تراجع"));
const toast = () => draw().map(words).join("|");

async function open(value: Partial<Stored>, language: Locale = "en") {
  stored = { revision: 1, categories: [category("eggs"), category("drinks")], products: [product("omelette"), product("tea", { categoryIds: ["drinks"] })], ...value };
  locale = language;
  draw();
  await wait(0);
}
async function openTimes(value: Partial<Stored>, language: Locale = "en") {
  await open(value, language);
  click(line()!);
  draw();
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-30T10:00:00Z") });
  react.slots.clear(); effects = new Map(); nav.entries = [{ search: "", state: null }]; nav.at = 0; sent = []; plans.now = TIER_3;
  Object.values(api).forEach((mock) => mock.mockReset());
  api.ownerGet.mockImplementation((_business: string, _page: string, path: string) => Promise.resolve(
    path === "/catalog" ? stored : path === "/catalog/definitions" ? { customFields: [], optionGroups: [] }
      : path === "/draft" ? { language: "en", timezone: "Africa/Cairo", sections: [{ kind: "profile-view", content: HOURS }] } : {}));
  api.ownerBusinessRequest.mockResolvedValue({ presets: [] });
  api.ownerPut.mockImplementation((_business: string, _page: string, _path: string, body: Record<string, unknown>) => {
    sent.push(structuredClone(body));
    const value = structuredClone(body) as unknown as Stored & { expectedRevision: number };
    stored = { revision: stored.revision + 1, categories: value.categories.map((one) => { if (one.times === null) delete one.times; return one; }),
      products: value.products, ...(value.menuTimes ?? stored.menuTimes ? { menuTimes: value.menuTimes ?? stored.menuTimes! } : {}) };
    return Promise.resolve(stored);
  });
});
afterEach(() => { vi.useRealTimers(); });

describe("the line above the first section", () => {
  it("says none, or names the times", async () => {
    await open({});
    expect(words(line())).toBe("Menu timesNone, all day");
    react.slots.clear(); effects.clear();
    await open({ menuTimes: [BREAKFAST, LUNCH] });
    expect(words(line())).toBe("Menu timesBreakfast, Lunch");
    click(line()!);
    expect(page()).toContain("Menu times");
  });

  it("is the app's locked note below tier 3", async () => {
    plans.now = { tier: 2, pro: true, features: { menuTimes: false, menuTimesEdit: false }, featureTiers: {} };
    await open({});
    expect(line()).toBeUndefined();
    expect(toast()).toContain("Menu times: included from tier 3");
  });

  it("opens a page tier 3 without Pro can read and not change", async () => {
    plans.now = { tier: 3, pro: false, features: { menuTimesEdit: false }, featureTiers: {} };
    await openTimes({ menuTimes: [BREAKFAST], categories: [category("eggs", ["b"]), category("drinks")] });
    expect(page()).toContain("Menu times: Comes with Pro");
    expect(page()).toContain("8:00 AM to 12:00 PM · Every day");
    expect(page()).toContain("All day: drinks");
    expect(byId("time-head")).toBeUndefined();
    expect(byId("new-time")).toBeUndefined();
    expect(byId("new-menu")).toBeUndefined();
  });
});

describe("the Special menu button", () => {
  const starts = () => all((props) => props["data-start"] !== undefined).map((element) => element.props["data-start"]);

  it.each([["en", "Special menu"], ["ar", "قائمة خاصة"]] as const)("opens the occasions, then the window, and New time no longer lists them (%s)", async (language, name) => {
    await openTimes({}, language);
    pressId("new-time");
    expect(all((props) => props["data-preset"] !== undefined).length).toBeGreaterThan(0);
    expect(starts()).toEqual([]);
    nav.back();
    expect(words(byId("new-menu"))).toBe(name);
    pressId("new-menu");
    expect(starts()).toEqual(["weekend", "days", "ramadan", "last_ten", "fitr", "adha", "christmas", "dates"]);
    click(all((props) => props["data-start"] === "weekend")[0]!);
    expect(byId("menu-next")).toBeDefined();
    nav.back();
    expect(byId("menu-times")).toBeDefined();
    expect(byId("menu-next")).toBeUndefined();
  });
});

describe("Use again on a special menu that ended", () => {
  const over = (id: string, more: Partial<MenuTime>) => time(id, "Night menu", [[480, 480]], { only: true, ...more });
  const again = async (ended: MenuTime) => {
    await openTimes({ menuTimes: [ended], products: [product("omelette", { times: [ended.id] }), product("tea", { categoryIds: ["drinks"] })] });
    expect(page()).toContain("Ended");
    pressId("menu-head");
    expect(words(byId("menu-edit"))).toBe("Use again");
    pressId("menu-edit");
  };
  const kept = () => (sent.at(-1)?.menuTimes as MenuTime[] | undefined)?.[0];
  const date = (key: "from" | "to", value: string) => (all((props) => props["data-date"] === key)[0]!.props.onChange as (event: unknown) => void)({ target: { value } });

  it("runs a weekly one every week again, saved with no other change, and Publish waits", async () => {
    const weekly = over("w", { days: [5], to: "2026-12-20" });
    await again(weekly);
    pressId("menu-next");
    pressId("menu-save");
    await settle();
    expect(kept()).toEqual({ id: "w", name: weekly.name, hours: weekly.hours, days: [5], only: true });
    expect(page()).not.toContain("Ended");
    expect(toast()).toContain("Saved. Only you see it until you publish.");
  });

  it("asks for new dates, and never saves the past ones", async () => {
    await again(over("x", { from: "2026-12-01", to: "2026-12-20" }));
    const ask = "Choose the first and last day, from today on.";
    expect(toast()).not.toContain(ask);
    pressId("menu-next");
    expect(toast()).toContain(ask);
    date("from", "2026-12-01"); date("to", "2026-12-20");
    pressId("menu-next");
    expect(toast()).toContain(ask);
    expect([byId("menu-save"), sent]).toEqual([undefined, []]);
    date("from", "2027-01-05"); date("to", "2027-01-06");
    pressId("menu-next");
    pressId("menu-save");
    await settle();
    expect(kept()).toMatchObject({ from: "2027-01-05", to: "2027-01-06" });
  });

  it("proposes the next Ramadan, saved with no other change", async () => {
    await again({ ...over("r", { from: "2026-02-18", to: "2026-03-19" }), name: { en: "Ramadan menu", ar: "منيو رمضان" } });
    pressId("menu-next");
    pressId("menu-save");
    await settle();
    expect(kept()).toMatchObject({ from: "2027-02-08", to: "2027-03-08" });
  });

  it("still saves nothing when a menu that runs is opened and not changed", async () => {
    await openTimes({ menuTimes: [over("w", { days: [5] })], products: [product("omelette", { times: ["w"] })] });
    pressId("menu-head"); pressId("menu-edit"); pressId("menu-next"); pressId("menu-save");
    await settle();
    expect(sent).toEqual([]);
  });
});

describe("adding, ticking, Undo and a failed save", () => {
  const addBreakfast = () => {
    pressId("new-time");
    click(all((props) => props["data-preset"] === "breakfast")[0]!);
    pressId("time-save");
  };

  it("adds a ready-made time, ticks a section for it, and each save is sent at once", async () => {
    await openTimes({});
    expect(page()).toContain("No menu times yet. Everything is served all day.");
    addBreakfast();
    await wait();
    const [added] = sent[0]!.menuTimes as MenuTime[];
    expect(added).toMatchObject({ name: { en: "Breakfast", ar: "الفطار" }, hours: [[480, 720]] });
    expect(added!.id).toMatch(/^[a-z0-9-]{1,24}$/);
    expect(added).not.toHaveProperty("days");
    expect(toast()).toContain("Breakfast saved");
    pressId("time-head");
    click(all((props) => props["data-item"] === "eggs")[0]!);
    await wait();
    expect((sent[1]!.categories as CatalogCategory[]).map((one) => one.times)).toEqual([[added!.id], undefined]);
    // Only a change to the times sends them.
    expect(sent[1]).not.toHaveProperty("menuTimes");
    expect(toast()).toContain("eggs: Breakfast");
    expect(toast()).toContain("Saved. Only you see it until you publish.");
  });

  it("Undo puts the section back and saves that", async () => {
    await openTimes({ menuTimes: [BREAKFAST] });
    pressId("time-head");
    click(all((props) => props["data-item"] === "eggs")[0]!);
    await wait();
    click(undo()!);
    await wait();
    expect((sent[1]!.categories as CatalogCategory[])[0]!.times).toBeNull();
    expect(all((props) => props["data-item"] === "eggs")[0]!.props["aria-pressed"]).toBe(false);
    await wait(11_000);
    expect(undo()).toBeUndefined();
  });

  it("keeps the change on screen when the save fails, says why, and Save sends it", async () => {
    await openTimes({});
    api.ownerPut.mockRejectedValueOnce(new Error("Couldn't reach NexTap."));
    addBreakfast();
    await wait();
    expect(toast()).toContain("Not saved. Couldn't reach NexTap.");
    expect(page()).toContain("8:00 AM to 12:00 PM · Every day");
    expect(undo()).toBeUndefined();
    click(all((props) => props["data-help"] === "catalog.product.save")[0]!);
    await wait();
    expect((sent[0]!.menuTimes as MenuTime[])[0]!.name.en).toBe("Breakfast");
    expect(toast()).not.toContain("Not saved");
  });

  it("keeps the second range, the days, the dates and the stops of a time it changes, and an item's own times", async () => {
    const two = time("b", "Breakfast", [[480, 720], [1320, 1410]], { days: [0, 1], from: "2027-01-01", to: "2027-01-31", stops: ["l"] });
    await openTimes({ menuTimes: [two, LUNCH], products: [product("omelette", { times: [] }), product("tea", { categoryIds: ["drinks"], times: ["l"] })] });
    pressId("time-head");
    const [from] = all((props) => props.onChange !== undefined && typeof props.value === "number" && props.value === 480);
    (from!.props.onChange as (event: unknown) => void)({ target: { value: "450" } });
    await wait();
    expect((sent[0]!.menuTimes as MenuTime[])[0]).toEqual({ ...two, hours: [[450, 720], [1320, 1410]] });
    expect((sent[0]!.products as CatalogProduct[]).map((one) => one.times)).toEqual([[], ["l"]]);
  });

  it("does not save From and To the same", async () => {
    await openTimes({ menuTimes: [BREAKFAST] });
    pressId("time-head");
    const [from] = all((props) => props.onChange !== undefined && props.value === 480);
    (from!.props.onChange as (event: unknown) => void)({ target: { value: "720" } });
    await wait();
    expect(sent).toEqual([]);
    expect(page()).toContain("From and To are the same time. Change one of them.");
  });
});

describe("a second change while a save runs", () => {
  const sections = () => stored.categories.map((one) => one.times);
  /** The next PUT waits until it is answered, then behaves as the others do. */
  function held() {
    const usual = api.ownerPut.getMockImplementation()!;
    let answer!: (ok: boolean) => void;
    api.ownerPut.mockImplementationOnce((...args: unknown[]) => new Promise((resolve, reject) => {
      answer = (ok) => ok ? resolve((usual as (...values: unknown[]) => unknown)(...args)) : reject(new Error("Couldn't reach NexTap."));
    }));
    return (ok = true) => answer(ok);
  }
  async function ready() {
    await openTimes({ menuTimes: [BREAKFAST] });
    pressId("time-head");
  }

  it("is sent when made just after the first was answered", async () => {
    await ready();
    tick("eggs");
    await wait(50); draw();
    tick("drinks");
    await settle();
    expect(api.ownerPut).toHaveBeenCalledTimes(2);
    expect(sections()).toEqual([["b"], ["b"]]);
  });

  it("is sent after the first on a slow connection", async () => {
    await ready();
    const answer = held();
    tick("eggs"); draw();
    tick("drinks");
    await settle();
    expect(api.ownerPut).toHaveBeenCalledTimes(1);
    answer();
    await settle();
    expect(api.ownerPut).toHaveBeenCalledTimes(2);
    expect(sections()).toEqual([["b"], ["b"]]);
  });

  it("is sent, with the first, when the first fails", async () => {
    await ready();
    const answer = held();
    tick("eggs"); draw();
    tick("drinks");
    answer(false);
    await settle();
    expect(sections()).toEqual([["b"], ["b"]]);
    expect(undo()).toBeUndefined();
  });

  it("is sent after a save started by the Save changes button", async () => {
    await ready();
    api.ownerPut.mockRejectedValueOnce(new Error("Couldn't reach NexTap."));
    tick("eggs");
    await settle();
    const answer = held();
    click(all((props) => props["data-help"] === "catalog.product.save")[0]!); draw();
    tick("drinks");
    await settle();
    answer();
    await settle();
    expect(sections()).toEqual([["b"], ["b"]]);
  });
});

describe("changed somewhere else while the times were changed here", () => {
  /** The next PUT is refused, and the menu then reads as `theirs`. */
  function changedElsewhere(theirs: (now: Stored) => Partial<Stored>) {
    const now = structuredClone(stored);
    stored = { ...now, ...theirs(now), revision: now.revision + 1 };
    api.ownerPut.mockRejectedValueOnce(new OwnerConflictError("revision_conflict"));
  }
  const again = async () => { click(all((props) => props["data-help"] === "catalog.product.save")[0]!); await settle(); };
  const change = (value: number, to: number) => {
    const [field] = all((props) => props.onChange !== undefined && props.value === value);
    (field!.props.onChange as (event: unknown) => void)({ target: { value: String(to) } });
  };

  it("keeps the owner's time on screen and stores it with the other person's prices, sections and times", async () => {
    await openTimes({ menuTimes: [BREAKFAST, LUNCH] });
    pressId("time-head");
    changedElsewhere((now) => ({ menuTimes: [BREAKFAST, { ...LUNCH, hours: [[780, 1020]] }, DINNER], categories: [category("eggs"), category("drinks", ["d"])],
      products: now.products.map((one) => ({ ...one, priceMinor: 900 })) }));
    change(720, 690);
    await settle();
    expect(page()).toContain("8:00 AM to 11:30 AM");
    expect(page()).toContain("1:00 PM to 5:00 PM");
    await again();
    expect(stored.menuTimes).toEqual([{ ...BREAKFAST, hours: [[480, 690]] }, { ...LUNCH, hours: [[780, 1020]] }, DINNER]);
    expect(stored.categories.map((one) => one.times)).toEqual([undefined, ["d"]]);
    expect(stored.products.map((one) => one.priceMinor)).toEqual([900, 900]);
    expect(undo()).toBeUndefined();
  });

  it("keeps a ticked section, and drops a time deleted elsewhere from every section and item", async () => {
    await openTimes({ menuTimes: [BREAKFAST, LUNCH], categories: [category("eggs", ["l"]), category("drinks")],
      products: [product("omelette", { times: ["l"] }), product("tea", { categoryIds: ["drinks"] })] });
    pressId("time-head");
    changedElsewhere(() => ({ menuTimes: [BREAKFAST], categories: [category("eggs"), category("drinks")], products: [product("omelette", { times: [] }), product("tea", { categoryIds: ["drinks"] })] }));
    tick("eggs");
    await settle();
    expect(all((props) => props["data-item"] === "eggs")[0]!.props["aria-pressed"]).toBe(true);
    await again();
    expect(stored.categories.map((one) => one.times)).toEqual([["b"], undefined]);
    expect(stored.products[0]!.times).toEqual([]);
  });
});

describe("Back with the time window open", () => {
  it("closes only the window, and keeps what was typed for next time", async () => {
    await openTimes({});
    pressId("new-time");
    click(all((props) => props["data-preset"] === "lunch")[0]!);
    const name = () => all((props) => props["data-name"] === "en")[0]!;
    (name().props.onChange as (event: unknown) => void)({ target: { value: "Late lunch" } });
    draw();
    nav.back();
    expect(byId("menu-times")).toBeDefined();
    expect(byId("time-save")).toBeUndefined();
    pressId("new-time");
    draw();
    expect(name().props.value).toBe("Late lunch");
    pressId("time-save");
    await settle();
    expect(byId("time-save")).toBeUndefined();
    expect(byId("menu-times")).toBeDefined();
    nav.back();
    expect(byId("menu-times")).toBeUndefined();
  });
});

describe("deleting a time", () => {
  it("names the sections and items served only then, and asks what they become", async () => {
    await openTimes({ menuTimes: [BREAKFAST, LUNCH], categories: [category("eggs", ["b"]), category("drinks", ["b", "l"])],
      products: [product("omelette", { times: ["b"] }), product("tea", { categoryIds: ["drinks"] })] });
    pressId("time-head");
    pressId("time-delete");
    expect(toast()).toContain("Delete Breakfast?");
    expect(toast()).toContain("eggs and omelette are served only at Breakfast. When should they be served now?");
    click(all((props) => props["data-becomes"] === "l")[0]!);
    pressId("time-delete-yes");
    await wait();
    expect(sent[0]!.menuTimes).toEqual([LUNCH]);
    expect((sent[0]!.categories as CatalogCategory[]).map((one) => one.times)).toEqual([["l"], ["l"]]);
    expect((sent[0]!.products as CatalogProduct[])[0]!.times).toEqual(["l"]);
    expect(toast()).toContain("Breakfast deleted");
  });

  it("makes them all day unless told otherwise, and takes the time out of the others' stops", () => {
    const draft = { menuTimes: [BREAKFAST, time("i", "Iftar", [[1065, 1200]], { from: "2027-02-08", stops: ["b"] })],
      categories: [category("eggs", ["b"])], products: [product("omelette", { times: ["b"] })] };
    const left = removeTime(draft, "b", null);
    expect(left.categories[0]!.times).toBeNull();
    // [] is "all day" of the item's own.
    expect(left.products[0]!.times).toEqual([]);
    expect(left.menuTimes![0]).not.toHaveProperty("stops");
  });
});

describe("the bar and the warnings", () => {
  const sections = [category("eggs", ["b", "l", "d"]), category("drinks", ["b", "l", "d"])];

  it("warns of an open hour with nothing to order, and marks it", async () => {
    await openTimes({ menuTimes: [BREAKFAST, LUNCH, DINNER], categories: sections });
    expect(words(byId("empty-hours"))).toBe("Nothing can be ordered from 5:00 PM to 6:00 PMEvery section has a time, and none covers this hour.");
    expect(all((props) => props["data-gap"] !== undefined)).toHaveLength(3);
    expect(byId("outside-hours")).toBeUndefined();
  });

  it("does not warn while one item can be ordered all day", async () => {
    await openTimes({ menuTimes: [BREAKFAST], categories: [category("eggs", ["b"]), category("drinks")] });
    expect(byId("empty-hours")).toBeUndefined();
  });

  it("warns of a time that starts before the café opens, without blocking it", async () => {
    await openTimes({ menuTimes: [time("b", "Breakfast", [[420, 720]])] });
    expect(words(byId("outside-hours"))).toBe("Breakfast starts before you openYou open at 8:00 AM. Change this time or your opening hours.");
    expect(page()).toContain("Starts before you open");
    expect(all((props) => props["data-closed"] !== undefined).length).toBeGreaterThan(0);
    // The bar starts at the time, an hour before opening, and the closed hour is hatched.
    expect(page()).toContain("7 AM12 PM");
  });

  it("draws a time past midnight as one stretch and two times at once on their own rows", async () => {
    await openTimes({ menuTimes: [LUNCH, time("h", "Happy hour", [[900, 1080]]), DINNER] });
    expect(rows().map((row) => row.props["data-bar"])).toEqual(["l", "h", "d"]);
    // The bar is 8 AM to 1 AM (17 hours): Lunch at 12, Happy hour across it at 3 PM, Dinner from 6 PM to the end.
    expect(stretches()).toEqual([[24, 29], [41, 18], [59, 41]]);
  });

  it("shows dated days beside normal days, with the stopped time paused", async () => {
    const iftar = time("i", "Iftar", [[1065, 1200]], { from: "2027-02-08", to: "2027-03-09", stops: ["b"] });
    await openTimes({ menuTimes: [BREAKFAST, iftar], categories: [category("eggs", ["b"]), category("drinks", ["i"])] });
    expect(all((props) => props["data-view"] !== undefined).map(words)).toEqual(["Normal days", "8 Feb to 9 Mar"]);
    expect(rows().map((row) => row.props["data-bar"])).toEqual(["b"]);
    expect(page()).toContain("Paused 8 Feb to 9 Mar");
    click(all((props) => props["data-view"] !== undefined)[1]!);
    expect(rows().map((row) => row.props["data-bar"])).toEqual(["b", "i"]);
    expect(all((props) => props["data-paused"] !== undefined).map(words)).toEqual(["Paused"]);
  });

  it("reads right to left and in Arabic", async () => {
    await openTimes({ menuTimes: [BREAKFAST, LUNCH, DINNER], categories: sections }, "ar");
    expect(page()).toContain("أوقات القائمة");
    expect(page()).toContain("من 8:00 ص إلى 12:00 م · كل يوم");
    expect(words(byId("empty-hours"))).toContain("لا يمكن طلب أي شيء من 5:00 م إلى 6:00 م");
    // Logical positions: the start side is the right in Arabic.
    expect(all((props) => props["data-stretch"] !== undefined)[0]!.props.style).toHaveProperty("insetInlineStart");
  });
});

describe("the arithmetic on its own", () => {
  const week = openWeek(HOURS)!;

  it("ends the bar's day at the longest quiet stretch", () => {
    expect(axisOf(week, [[1080, 1500]])).toEqual([480, 1500]);
    // With no hours the day is taken as 6 AM to midnight.
    expect(axisOf(null, [[60, 240]])).toEqual([360, 1680]);
  });

  it("finds no empty hour on days a time does not stop, and finds one on days it does", () => {
    const draft = { menuTimes: [time("b", "All", [[480, 60]], { days: [0, 1, 2, 3, 4, 5] })], categories: [category("eggs", ["b"])], products: [product("omelette")] };
    expect(emptyHours(draft, { key: "normal" }, week, "2026-12-30")).toEqual([{ day: 6, from: 480, to: 1500 }]);
  });

  it("says nothing of a time inside the hours, and of one in the closed night says it is outside", () => {
    expect(outsideHours(DINNER, week)).toBeNull();
    expect(outsideHours(time("s", "Suhoor", [[120, 240]]), week)).toEqual({ kind: "outside" });
    expect(outsideHours(time("n", "Night", [[1320, 120]]), week)).toEqual({ kind: "after", at: 1500 });
  });

  it("writes days, several ranges and the next Ramadan", () => {
    expect(daysWords([0, 1, 2, 3, 4], "en")).toBe("Sun to Thu");
    expect(daysWords([5, 6], "en")).toBe("Sat, Fri");
    expect(daysWords(undefined, "ar")).toBe("كل يوم");
    expect(hoursWords({ hours: [[480, 720], [1320, 60]] }, "en")).toBe("8:00 AM to 12:00 PM, 10:00 PM to 1:00 AM");
    expect(nextRamadan("2026-12-30")).toEqual({ from: "2027-02-08", to: "2027-03-08" });
  });
});

/** A row's box: its label, its value and the line under it, run together. */
const box = (id: string) => words(byId(`served-${id}`));
const choice = (value: string) => all((props) => props["data-choice"] === value)[0]!;
const ticked = () => all((props) => props["data-choice"] !== undefined && props["aria-checked"] === true).map((element) => element.props["data-choice"]);
const pick = (value: string) => click(choice(value));
const itemTimes = (at = sent.length - 1) => (sent[at]!.products as CatalogProduct[]).map((one) => one.times);
const openBox = (id: string) => { pressId(`served-${id}`); draw(); };
const eggsAtBreakfast = () => [category("eggs", ["b"]), category("drinks")];

describe("the Served box on the list", () => {
  it("says All day while no time is made, whatever is stored", async () => {
    await open({ products: [product("omelette", { times: [] }), product("tea", { categoryIds: ["drinks"] })] });
    expect([box("omelette"), box("tea")]).toEqual(["ServedAll day", "ServedAll day"]);
  });

  it("says the category's time, its own times, its own all day, and names two categories", async () => {
    await open({ menuTimes: [BREAKFAST, LUNCH, DINNER], categories: eggsAtBreakfast(), products: [product("omelette"), product("tea", { categoryIds: ["drinks"] }),
      product("bun", { times: ["d", "l"] }), product("cake", { times: [] }), product("toast", { categoryIds: ["eggs", "drinks"] })] });
    expect([box("omelette"), box("tea"), box("bun"), box("cake"), box("toast")]).toEqual(["ServedBreakfast", "ServedAll day",
      "Own timeLunch and Dinner", "Own timeAll day", "ServedSame as its sectionseggs and drinks"]);
    // An item in two categories has its boxes once.
    expect(all((props) => props["data-testid"] === "served-toast")).toHaveLength(1);
    openBox("toast");
    expect(words(choice("same"))).toBe("Same as its sectionseggs and drinks: All day");
    expect(ticked()).toEqual(["same"]);
  });

  it("is written in Arabic", async () => {
    await open({ menuTimes: [BREAKFAST, LUNCH], categories: eggsAtBreakfast(), products: [product("omelette"), product("bun", { times: ["b", "l"] })] }, "ar");
    expect([box("omelette"), box("bun")]).toEqual(["يُقدَّمع Breakfast", "وقت خاصع Breakfast وع Lunch"]);
    openBox("omelette");
    expect(toast()).toContain("متى يُقدَّم هذا؟");
    expect(words(choice("same"))).toBe("مثل قسم «قسم eggs»ع Breakfast");
    expect(words(choice("all-day"))).toBe("طوال اليوم");
    pick("all-day");
    pressId("served-save");
    await wait();
    expect(box("omelette")).toBe("وقت خاصطوال اليوم");
    expect(toast()).toContain("شاي: طوال اليوم");
  });

  it("is locked below tier 3, without opening anything", async () => {
    plans.now = { tier: 2, pro: true, features: { menuTimes: false, menuTimesEdit: false }, featureTiers: {} };
    await open({ menuTimes: [BREAKFAST], categories: eggsAtBreakfast(), products: [product("omelette", { times: ["b"] })] });
    expect(byId("served-omelette")!.props.disabled).toBe(true);
    expect(box("omelette")).toBe("ServedAll dayMenu times from tier 3");
  });

  it("shows tier 3 without Pro the item's times, and lets nothing be changed", async () => {
    plans.now = { tier: 3, pro: false, features: { menuTimesEdit: false }, featureTiers: {} };
    await open({ menuTimes: [BREAKFAST], categories: eggsAtBreakfast(), products: [product("omelette", { times: ["b"] })] });
    expect(box("omelette")).toBe("Own timeBreakfast");
    openBox("omelette");
    expect(toast()).toContain("Menu times: Comes with Pro");
    expect(ticked()).toEqual(["b"]);
    expect(all((props) => props["data-choice"] !== undefined).map((element) => element.props.disabled)).toEqual([true, true, true]);
    expect(byId("served-save")).toBeUndefined();
    expect(byId("served-new-time")).toBeUndefined();
  });
});

describe("the window behind the Served box", () => {
  const menu = () => ({ menuTimes: [BREAKFAST, LUNCH, DINNER], categories: eggsAtBreakfast(), products: [product("omelette"), product("tea", { categoryIds: ["drinks"] })] });

  it("shows what is stored, and Save without a change sends nothing", async () => {
    await open(menu());
    openBox("omelette");
    expect(words(choice("same"))).toBe("Same as eggsBreakfast");
    expect(words(choice("l"))).toBe("Lunch12:00 PM to 5:00 PM");
    expect(ticked()).toEqual(["same"]);
    expect(byId("served-new-time")).toBeUndefined();
    pressId("served-save");
    await settle();
    expect(byId("served-save")).toBeUndefined();
    expect(sent).toEqual([]);
  });

  it("clears the ticks for the first two choices, and goes back to the category with no tick left", async () => {
    await open(menu());
    openBox("omelette");
    pick("d"); pick("l");
    expect(ticked()).toEqual(["l", "d"]);
    pick("all-day");
    expect(ticked()).toEqual(["all-day"]);
    pick("l"); pick("same");
    expect(ticked()).toEqual(["same"]);
    pick("l"); pick("l");
    expect(ticked()).toEqual(["same"]);
  });

  it("saves ticked times at once, in the menu's order, with Undo back to the category", async () => {
    await open(menu());
    openBox("omelette");
    pick("d"); pick("l");
    pressId("served-save");
    await wait();
    expect(byId("served-save")).toBeUndefined();
    expect(itemTimes()).toEqual([["l", "d"], undefined]);
    expect(sent[0]).not.toHaveProperty("menuTimes");
    expect(toast()).toContain("omelette: Lunch and Dinner");
    expect(toast()).toContain("Saved. Only you see it until you publish.");
    expect(box("omelette")).toBe("Own timeLunch and Dinner");
    click(undo()!);
    await wait();
    expect(itemTimes()).toEqual([null, undefined]);
    expect(box("omelette")).toBe("ServedBreakfast");
  });

  it("saves all day of its own, and the way from it back to the category, each with its Undo", async () => {
    await open(menu());
    openBox("omelette");
    pick("all-day");
    pressId("served-save");
    await wait();
    expect(itemTimes()).toEqual([[], undefined]);
    expect(box("omelette")).toBe("Own timeAll day");
    // The publish line names it: typing in another price box, and back, takes "Saved" off that line.
    const type = (value: string) => (all((props) => String(props["aria-label"]).startsWith("Price of tea"))[0]!.props.onChange as (event: unknown) => void)({ target: { value } });
    type("6"); draw(); type("5");
    expect(toast()).toContain("Waiting to be published: omelette.");
    openBox("omelette");
    pick("same");
    pressId("served-save");
    await wait();
    expect(itemTimes()).toEqual([null, undefined]);
    expect(toast()).toContain("omelette: same as its section");
    expect(box("omelette")).toBe("ServedBreakfast");
    click(undo()!);
    await wait();
    expect(itemTimes()).toEqual([[], undefined]);
    expect(box("omelette")).toBe("Own timeAll day");
  });

  it("keeps the change when the save fails, and Save changes sends it", async () => {
    await open(menu());
    api.ownerPut.mockRejectedValueOnce(new Error("Couldn't reach NexTap."));
    openBox("omelette");
    pick("all-day");
    pressId("served-save");
    await settle();
    expect(toast()).toContain("Not saved. Couldn't reach NexTap.");
    expect(box("omelette")).toBe("Own timeAll day");
    expect(undo()).toBeUndefined();
    click(all((props) => props["data-help"] === "catalog.product.save")[0]!);
    await settle();
    expect(itemTimes()).toEqual([[], undefined]);
  });

  it("sends a second item's change made while the first save runs", async () => {
    await open(menu());
    const usual = api.ownerPut.getMockImplementation()!;
    let answer!: () => void;
    api.ownerPut.mockImplementationOnce((...args: unknown[]) => new Promise((resolve) => { answer = () => resolve((usual as (...values: unknown[]) => unknown)(...args)); }));
    openBox("omelette"); pick("l"); pressId("served-save"); draw();
    openBox("tea"); pick("d"); pressId("served-save");
    await settle();
    expect(api.ownerPut).toHaveBeenCalledTimes(1);
    answer();
    await settle();
    expect(stored.products.map((one) => one.times)).toEqual([["l"], ["d"]]);
    expect([box("omelette"), box("tea")]).toEqual(["Own timeLunch", "Own timeDinner"]);
  });

  it.each([["all day of its own", undefined, "all-day", []], ["the category again", [] as string[], "same", undefined]] as const)(
    "keeps %s over a menu changed somewhere else", async (_name, before, chosen, after) => {
      const omelette = product("omelette", before ? { times: [...before] } : {});
      await open({ ...menu(), products: [omelette] });
      const theirs = structuredClone(stored);
      stored = { ...theirs, revision: theirs.revision + 1, products: theirs.products.map((one) => ({ ...one, priceMinor: 900 })) };
      api.ownerPut.mockRejectedValueOnce(new OwnerConflictError("revision_conflict"));
      openBox("omelette");
      pick(chosen);
      pressId("served-save");
      await settle();
      click(all((props) => props["data-help"] === "catalog.product.save")[0]!);
      await settle();
      expect(stored.products[0]!.priceMinor).toBe(900);
      expect(stored.products[0]!.times ?? undefined).toEqual(after);
    });

  it("offers New time when there is none, and comes back with it ticked for this item", async () => {
    await open({});
    openBox("omelette");
    expect(ticked()).toEqual(["same"]);
    pressId("served-new-time");
    expect(byId("served-save")).toBeUndefined();
    // Back closes only the time window.
    nav.back();
    expect(byId("served-new-time")).toBeDefined();
    pressId("served-new-time");
    click(all((props) => props["data-preset"] === "breakfast")[0]!);
    pressId("time-save");
    await settle();
    const [made] = sent[0]!.menuTimes as MenuTime[];
    expect(made!.name.en).toBe("Breakfast");
    expect(ticked()).toEqual([made!.id]);
    expect(itemTimes(0)).toEqual([undefined, undefined]);
    pressId("served-save");
    await settle();
    expect(itemTimes()).toEqual([[made!.id], undefined]);
    expect(box("omelette")).toBe("Own timeBreakfast");
  });
});

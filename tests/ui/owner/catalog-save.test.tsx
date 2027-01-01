// Covers the Products screen's Save changes button changing in place (idle, saving, saved, failed), the publish outcome
// attribute and the lesson markers (docs/specs/HELP_AND_LESSONS_SPEC.md). Excludes layout and focus, which need a browser.
// There is no DOM in these tests: the screen's own components run over a small stand-in for React's state, and only the
// owner API is faked.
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
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
  useEffect: (run: () => void, deps: unknown[]) => { react.effects.push({ key: `${react.path}#${react.index++}`, run, deps }); },
}));

const api = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPut: vi.fn(), ownerPost: vi.fn(), ownerBusinessRequest: vi.fn() }));
vi.mock("@/apps/owner/api", async (original) => ({ ...await original<typeof import("@/apps/owner/api")>(), ...api }));

// The address holds which part of the page is open (use-view.ts); here a plain value does.
const shown = vi.hoisted(() => ({ product: null as string | null, adding: false }));
vi.mock("@/apps/owner/screens/catalog/use-view", () => ({ useView: () => ({
  product: shown.product, adding: shown.adding,
  openProduct: (id: string) => { shown.product = id; }, openAdd: () => { shown.adding = true; }, close: () => { shown.product = null; shown.adding = false; },
}) }));

import { OwnerConflictError } from "@/apps/owner/api";
import Catalog from "@/apps/owner/screens/catalog/index";
import type { CatalogCategory, CatalogProduct, Locale } from "@/apps/owner/screens/catalog/catalog-model";

type Element = ReactElement<Record<string, unknown>>;
const OWN = new Set(["CatalogEditor", "ProductList", "ProductRow", "ProductPage", "PublishBar", "AddProductWindow", "CategorySheet", "SheetFrame", "QuietLine", "GroupBox", "ProductAdvanced", "AddFromMenu", "ItemTicks", "AlsoRow"]);

const product = (id: string, patch: Partial<CatalogProduct> = {}): CatalogProduct =>
  ({ id, productCode: id, title: { en: id, ar: "شاي" }, options: [], priceMinor: 500, visible: true, priceVisible: true, categoryIds: [], ...patch });
let stored: { revision: number; categories: CatalogCategory[]; products: CatalogProduct[] };
let effectDeps: Map<string, unknown[]>;
let locale: Locale;
let mayPublish: boolean;

/** Draws the screen: every element under the root, with the screen's own components expanded. */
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
    Object.entries(element.props).forEach(([name, value]) => walk(value, `${path}.${name}`));
  };
  walk(Catalog({ businessId: "b1", pageId: "p1", locale, mayPublish }), "");
  for (const effect of react.effects) {
    const before = effectDeps.get(effect.key);
    effectDeps.set(effect.key, effect.deps);
    if (!before || effect.deps.some((value, at) => !Object.is(value, before[at]))) effect.run();
  }
  return found;
}

const words = (node: unknown): string => typeof node === "string" ? node
  : Array.isArray(node) ? node.map(words).join("")
  : node && typeof node === "object" && "props" in node ? words((node as Element).props.children) : "";
/** The start of a product's own page among what is drawn. */
const pageStart = (all: Element[], id: string) => all.findIndex((element) => element.props["data-help-item"] === id && String(element.props["data-testid"]).startsWith("product-"));
/** Opens the product's page and its name-and-price window. The one button at the bottom saves the whole draft; the
 *  product keeps its own saved or failed state, which a lesson reads from the report. */
function view(id: string) {
  shown.product = id;
  const closed = draw();
  (closed.slice(pageStart(closed, id)).find((element) => element.props["data-help"] === "catalog.product.words")!.props.onClick as () => void)();
  const all = draw();
  const inside = all.slice(pageStart(all, id));
  const button = inside.find((element) => element.props["data-help"] === "catalog.product.save")!;
  const line = inside.find((element) => element.props["aria-live"] === "polite");
  const price = inside.find((element) => element.props["data-help"] === "catalog.product.price")!;
  const state = all.find((element) => element.props["data-help-report"] === "catalog.product.save")!.props["data-help-state"];
  return { all: inside, button, state, label: button ? words(button) : "", line: words(line), price };
}
/** A change that only the draft holds, so there is something to save. */
const change = (id: string, price = "6") => type(view(id).price, price);
const press = (element: Element) => { if (!element.props.disabled) (element.props.onClick as () => void)(); };
const type = (element: Element, value: string) => (element.props.onChange as (event: unknown) => void)({ target: { value } });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const pageNotice = () => draw().filter((element) => element.props.role === "status").map(words).join("");
const publishButton = () => draw().find((element) => element.props["data-help"] === "catalog.publish")!;
/** What a lesson is told: the button is gone once nothing waits. */
const published = () => draw().find((element) => element.props["data-help-report"] === "catalog.publish")!.props["data-help-state"];

/** What the Worker answers a draft save with: the sent products, at the next revision. */
function accept(_business: string, _page: string, _path: string, body: { products: CatalogProduct[] }) {
  stored = { revision: stored.revision + 1, categories: [], products: structuredClone(body.products) };
  return Promise.resolve(stored);
}

async function open(products: CatalogProduct[], language: Locale = "en") {
  stored = { revision: 1, categories: [], products };
  locale = language;
  draw();
  await wait(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  react.slots.clear(); effectDeps = new Map(); shown.product = null; shown.adding = false; mayPublish = true;
  Object.values(api).forEach((mock) => mock.mockReset());
  api.ownerGet.mockImplementation((_business: string, _page: string, path: string) => Promise.resolve(
    path === "/catalog" ? stored : path === "/catalog/definitions" ? { customFields: [], optionGroups: [] } : {}));
  api.ownerBusinessRequest.mockResolvedValue({ presets: [] });
  api.ownerPut.mockImplementation(accept);
});
afterEach(() => { vi.useRealTimers(); });

describe("Save changes changes in place", () => {
  it("turns for at least 400 ms, then says it is saved for that product only, with no second notice on the page", async () => {
    await open([product("tea"), product("cake")]);
    change("tea");
    expect(view("tea")).toMatchObject({ state: "idle", label: "Save changes", line: "Not saved yet." });
    press(view("tea").button);
    await wait(399);
    expect(view("tea")).toMatchObject({ state: "saving", label: "" });
    await wait(1);
    expect(view("tea")).toMatchObject({ state: "saved", label: "", line: "Saved. Only you see it until you publish." });
    expect(view("cake").state).toBe("idle");
    expect(pageNotice()).toBe("");
  });

  it("keeps turning, with the button off on every product, for as long as the request runs", async () => {
    await open([product("tea"), product("cake")]);
    let answer!: () => void;
    api.ownerPut.mockImplementation(() => new Promise((resolve) => { answer = () => resolve(stored); }));
    change("tea");
    press(view("tea").button);
    await wait(5_000);
    expect(view("tea").state).toBe("saving");
    expect(view("cake").button.props.disabled).toBe(true);
    answer();
    await wait(0);
    expect(view("tea").state).toBe("saved");
  });

  it("sends one request for a double tap", async () => {
    await open([product("tea")]);
    change("tea");
    const { button } = view("tea");
    press(button); press(button);
    await wait(400);
    expect(api.ownerPut).toHaveBeenCalledTimes(1);
  });

  it("says it was not saved with the real reason, keeps the typed price, and saves it on the next press", async () => {
    await open([product("tea")]);
    change("tea", "7.25");
    api.ownerPut.mockRejectedValueOnce(new Error("Couldn't reach NexTap."));
    press(view("tea").button);
    await wait(400);
    expect(view("tea")).toMatchObject({ state: "failed", label: "Not saved. Try again", line: "Not saved. Couldn't reach NexTap." });
    expect(view("tea").price.props.value).toBe("7.25");
    expect(pageNotice()).toBe("");
    press(view("tea").button);
    await wait(400);
    expect(view("tea").state).toBe("saved");
    expect(stored.products[0]!.priceMinor).toBe(725);
  });

  it("is failed, not saved, when another product's missing title stops the save before any request", async () => {
    await open([product("tea"), product("cake", { title: { en: "", ar: "" } })]);
    change("tea");
    press(view("tea").button);
    await wait(400);
    expect(view("tea")).toMatchObject({ state: "failed", line: "Not saved. Nothing was saved: 1 product needs a fix first. Press its name." });
    expect(api.ownerPut).not.toHaveBeenCalled();
    expect(words(draw().find((element) => element.props["data-testid"] === "row-cake"))).toContain("Needs a title");
    expect(pageNotice()).toBe("");
  });

  it.each([
    ["the save went through", () => accept, "saved"],
    ["the save failed", () => () => Promise.reject(new Error("No.")), "failed"],
  ] as const)("goes back to Save changes when the product is edited after %s", async (_name, answer, outcome) => {
    await open([product("tea")]);
    api.ownerPut.mockImplementation(answer());
    change("tea");
    press(view("tea").button);
    await wait(400);
    expect(view("tea").state).toBe(outcome);
    type(view("tea").price, "8");
    expect(view("tea")).toMatchObject({ state: "idle", label: "Save changes", line: "Not saved yet." });
  });

  it("does not say Saved when the price was changed while the request ran", async () => {
    await open([product("tea")]);
    change("tea");
    press(view("tea").button);
    type(view("tea").price, "9");
    await wait(400);
    expect(view("tea").state).toBe("idle");
  });

  it("drops another product's failure once a later save has stored the whole draft", async () => {
    await open([product("tea"), product("cake")]);
    api.ownerPut.mockRejectedValueOnce(new Error("No."));
    change("tea");
    press(view("tea").button);
    await wait(400);
    press(view("cake").button);
    await wait(400);
    expect(view("tea").state).toBe("idle");
    expect(view("cake").state).toBe("saved");
  });

  it("speaks Arabic when saved and when not saved", async () => {
    await open([product("tea")], "ar");
    change("tea");
    press(view("tea").button);
    await wait(400);
    expect(view("tea")).toMatchObject({ state: "saved", line: "تم الحفظ. لا يراه غيرك حتى تنشر." });
    api.ownerPut.mockRejectedValueOnce(new Error("مفيش اتصال."));
    change("tea", "8");
    press(view("tea").button);
    await wait(400);
    expect(view("tea")).toMatchObject({ label: "لم يُحفظ. حاول مرة أخرى", line: "لم يُحفظ. مفيش اتصال." });
  });
});

it("refuses a save while an item has no code, or another item's code, and says so on that item", async () => {
  await open([product("tea"), product("cake")]);
  const code = (id: string) => view(id).all.find((element) => element.props.maxLength === 80)!;
  for (const [typed, why] of [["", "Type a code for this item."], ["tea", "Another item has this code."]] as const) {
    type(code("cake"), typed);
    press(view("cake").button);
    await wait(400);
    expect(view("cake").all.map(words)).toContain(why);
    expect(api.ownerPut).not.toHaveBeenCalled();
  }
});

it.each([
  ["en", "Saved. Someone who can publish has to publish it."],
  ["ar", "تم الحفظ. يلزم أن ينشره من له صلاحية النشر."],
] as const)("gives a helper who may not publish no Publish button, only who has to (%s)", async (language, said) => {
  mayPublish = false;
  await open([product("tea")], language);
  change("tea");
  press(view("tea").button);
  await wait(400);
  expect(publishButton()).toBeUndefined();
  expect(words(draw().find((element) => element.props["data-help"] === "catalog.ask-publisher"))).toBe(said);
  expect(api.ownerPost).not.toHaveBeenCalled();
});

describe("Publish products outcome", () => {
  it.each([
    ["confirmed live (200)", () => Promise.resolve({ referenceStatus: "active", guestPage: "live" }), "published"],
    ["accepted but pending (202)", () => Promise.resolve({ referenceStatus: "pending", guestPage: "delayed" }), "sent"],
    ["refused", () => Promise.reject(new Error("No.")), "failed"],
  ] as const)("is publishing while the request runs and, when %s, ends as %s until the next change", async (_name, answer, outcome) => {
    await open([product("tea")]);
    let release!: () => void;
    api.ownerPost.mockImplementation(() => new Promise<void>((resolve) => { release = resolve; }).then(answer));
    press(publishButton());
    expect(published()).toBe("publishing");
    release();
    await wait(0);
    expect(published()).toBe(outcome);
    type(view("tea").price, "6");
    expect(published()).toBe("idle");
  });

  it("keeps the answer of the publish that went through when a second press is refused", async () => {
    await open([product("tea")]);
    api.ownerPost.mockResolvedValueOnce({ referenceStatus: "active", guestPage: "live" }).mockRejectedValueOnce(new Error("No."));
    const button = publishButton();
    press(button); press(button);
    await wait(0);
    expect(published()).toBe("published");
  });

  it("stops saying only the owner sees a saved product once it is published", async () => {
    await open([product("tea")]);
    change("tea");
    press(view("tea").button);
    await wait(400);
    api.ownerPost.mockResolvedValue({ referenceStatus: "active" });
    press(publishButton());
    await wait(0);
    expect(view("tea")).toMatchObject({ state: "saved", line: "" });
    expect(draw().some((element) => element.props["data-help"] === "catalog.nothing-waiting")).toBe(true);
  });
});

it("marks the products list, each product's row and its page and, with no products, the empty list for lessons", async () => {
  await open([product("tea", { categoryIds: [] })]);
  const marks = () => draw().map((element) => element.props["data-help"]).filter(Boolean);
  // With no category the list says so for the lessons that need one, then shows its one row and what waits.
  const list = ["catalog.list", "catalog.category.none", "catalog.search", "catalog.product", "catalog.product.open", "catalog.product.price", "catalog.product.offer",
    "catalog.product.ready", "catalog.product.served", "catalog.product.sold-out", "catalog.categories", "catalog.category.add"];
  expect(marks()).toEqual([...list, "catalog.publish"]);
  shown.product = "tea";
  for (const mark of ["catalog.back", "catalog.product.open", "catalog.product.words", "catalog.product.offer", "catalog.product.options", "catalog.product.options.none",
    "catalog.product.category", "catalog.product.ready", "catalog.product.hidden", "catalog.product.details", "catalog.product.code", "catalog.product.actions",
    "catalog.product.duplicate", "catalog.product.delete", "catalog.product.delete.confirm", "catalog.product.options.add", "catalog.publish"]) expect(marks()).toContain(mark);
  shown.product = null; shown.adding = true;
  for (const mark of ["catalog.add-product", "catalog.add-product.en", "catalog.add-product.ar", "catalog.add-product.price", "catalog.add-product.category",
    "catalog.add-product.no-category", "catalog.add-product.options", "catalog.add-product.next", "catalog.add-product.save"]) expect(marks()).toContain(mark);
  react.slots.clear(); effectDeps = new Map(); shown.adding = false;
  await open([]);
  expect(marks()).toEqual(["catalog.categories", "catalog.empty", "catalog.category.add", "catalog.publish"]);
});

type Draft = { expectedRevision: number; categories: CatalogCategory[]; products: CatalogProduct[] };
/** The Worker's side of a draft save: the revision fence, and the stored shape it answers with (defaults filled in). */
function fenced(_business: string, _page: string, _path: string, body: Draft) {
  if (body.expectedRevision !== stored.revision) return Promise.reject(new OwnerConflictError("revision_conflict"));
  stored = { revision: stored.revision + 1,
    categories: body.categories.map((category, position) => ({ ...structuredClone(category), position })),
    products: body.products.map((item, position) => ({ statusLabels: {}, imageAssetId: null, categoryIds: [], customFields: {}, ...structuredClone(item), position })) };
  return Promise.resolve(structuredClone(stored));
}
/** The save reaches the server; its answer does not reach the owner. */
const answerLost = (...args: Parameters<typeof fenced>) => fenced(...args).then(() => { throw new Error("Couldn't reach NexTap."); });
const save = async (id: string) => { press(view(id).button); await wait(400); };
/** Types a price, then saves. */
const saveChanged = async (id: string) => { change(id); await save(id); };

describe("a save the server refuses as out of date", () => {
  it.each([["unchanged", "7.25", 725], ["edited again", "8", 800]] as const)(
    "is saved on the next press when the earlier answer was lost and the price is %s", async (_name, second, minor) => {
      await open([product("tea")]);
      api.ownerPut.mockImplementation(fenced).mockImplementationOnce(answerLost);
      type(view("tea").price, "7.25");
      await save("tea");
      expect(view("tea").state).toBe("failed");
      type(view("tea").price, second);
      await save("tea");
      expect(view("tea").state).toBe("saved");
      expect(stored.products[0]!.priceMinor).toBe(minor);
      // It holds the new revision: the next save goes straight through.
      type(view("tea").price, "9");
      await save("tea");
      expect(view("tea").state).toBe("saved");
      expect(stored.products[0]!.priceMinor).toBe(900);
    });

  const loaded = "Your products were changed somewhere else. Those changes are loaded now and yours are kept. Press again to save.";

  it("writes nothing over someone else's change at first: loads it, keeps what was typed, and saves both on the next press", async () => {
    await open([product("tea"), product("cake")]);
    api.ownerPut.mockImplementation(fenced);
    stored = { ...stored, revision: 2, products: [product("tea"), product("cake", { priceMinor: 900 })] };
    type(view("tea").price, "7.25");
    await save("tea");
    expect(view("tea")).toMatchObject({ state: "failed", line: `Not saved. ${loaded}` });
    expect(view("tea").price.props.value).toBe("7.25");
    expect(view("cake").price.props.value).toBe("9.00");
    expect(stored.revision).toBe(2);
    await save("tea");
    expect(view("tea").state).toBe("saved");
    expect(stored).toMatchObject({ revision: 3, products: [{ priceMinor: 725 }, { priceMinor: 900 }] });
  });

  it("names a product changed in both places before this screen's price goes over the other one", async () => {
    await open([product("tea")]);
    api.ownerPut.mockImplementation(fenced);
    stored = { ...stored, revision: 2, products: [product("tea", { priceMinor: 600 })] };
    type(view("tea").price, "7.25");
    await save("tea");
    expect(view("tea").line).toBe(`Not saved. ${loaded} Changed in both places, yours is shown: tea.`);
    expect(stored).toMatchObject({ revision: 2, products: [{ priceMinor: 600 }] });
  });
});

it("keeps what was typed while a save ran, on any product, and saves it on the next press", async () => {
  await open([product("tea"), product("cake")]);
  let answer!: () => void;
  api.ownerPut.mockImplementation(fenced).mockImplementationOnce((...args: Parameters<typeof fenced>) =>
    new Promise((resolve) => { answer = () => resolve(fenced(...args)); }));
  const titled = (id: string, value: string) => view(id).all.find((element) => element.props.value === value && element.props.maxLength === 200)!;
  change("tea");
  press(view("tea").button);
  type(titled("tea", "tea"), "Green tea");
  type(titled("cake", "cake"), "Big cake");
  answer();
  await wait(400);
  expect(titled("tea", "Green tea")).toBeDefined();
  expect(titled("cake", "Big cake")).toBeDefined();
  expect(view("tea")).toMatchObject({ state: "idle", label: "Save changes" });
  await save("tea");
  expect(view("tea").state).toBe("saved");
  expect(stored).toMatchObject({ products: [{ title: { en: "Green tea" } }, { title: { en: "Big cake" } }] });
});

it("says changes are missing from a publish only when some are", async () => {
  await open([product("tea", { imageAssetId: "photo-1", imageContentType: "image/webp" })]);
  // a save's answer names the photo without its type, as the Worker's does
  api.ownerPut.mockImplementation(async (business: string, page: string, path: string, body: { products: CatalogProduct[] }) => {
    const answer = await accept(business, page, path, body);
    return { ...answer, products: answer.products.map((item) => { const named = { ...item }; delete named.imageContentType; return named; }) };
  });
  api.ownerPost.mockResolvedValue({ guestPage: "live" });
  const leftOut = () => draw().find((element) => typeof element.type === "function" && element.type.name === "CatalogPublishStatus")!.props.newerChanges;
  change("tea", "7");
  press(view("tea").button);
  await wait(400);
  press(publishButton());
  await wait(400);
  expect(published()).toBe("published");
  expect(leftOut()).toBe(false);
  change("tea", "8");
  expect(leftOut()).toBe(true);
});

it("sends one publish request for a double press", async () => {
  await open([product("tea")]);
  api.ownerPost.mockResolvedValue({ referenceStatus: "active", guestPage: "live" });
  const button = publishButton();
  press(button); press(button);
  await wait(0);
  expect(api.ownerPost).toHaveBeenCalledTimes(1);
  expect(published()).toBe("published");
});

it.each([
  ["has never been published", null, "not_published", "offline"],
  ["was published since the screen opened", 1, "live", "published"],
] as const)("tells the truth about guests when the page %s", async (_name, atPublish, guestPage, state) => {
  let publishedRevision: number | null = null;
  const usual = api.ownerGet.getMockImplementation()!;
  api.ownerGet.mockImplementation((business: string, page: string, path: string) =>
    path === "/draft" ? Promise.resolve({ publishedRevision }) : usual(business, page, path));
  await open([product("tea")]);
  await saveChanged("tea");
  publishedRevision = atPublish;
  api.ownerPost.mockResolvedValue({ referenceStatus: "active", guestPage });
  press(publishButton());
  await wait(0);
  expect(published()).toBe(state);
  // One message for one publish: the panel under the button says what guests see (publish-status.tsx), the page notice nothing.
  expect(draw().find((element) => typeof element.type === "function" && element.type.name === "CatalogPublishStatus")!.props.outcome).toMatchObject({ kind: guestPage });
  expect(pageNotice()).toBe("");
});

describe("sold out today around a save", () => {
  const UNTIL = "2999-01-01T02:00:00.000Z";
  const row = (id: string) => words(view(id).all[0]) + String(view(id).price.props.value);
  const soldOutSwitch = (id: string) => view(id).all.find((element) => typeof element.type === "function" && element.type.name === "SoldOutSwitch")!.props as
    unknown as { onChange: (until: string | null) => void };
  /** A save that answers when told to, without soldOutUntilUtc, as PUT /catalog does. */
  const held = () => {
    let answer!: () => void;
    api.ownerPut.mockImplementation((...args: Parameters<typeof accept>) => new Promise((resolve) => { answer = () => resolve(accept(...args)); }));
    return async () => { answer(); await wait(400); };
  };

  it("still says sold out after Save changes, though the save's answer does not say so", async () => {
    await open([product("tea", { soldOutUntilUtc: UNTIL }), product("cake")]);
    await saveChanged("tea");
    expect(row("tea")).toContain("Sold out today");
    expect(row("cake")).not.toContain("Sold out today");
  });

  it.each([
    ["on", undefined, UNTIL, true],
    ["off", UNTIL, null, false],
  ] as const)("keeps the switch turned %s while the save ran", async (_name, before, after, soldOut) => {
    await open([product("tea", { soldOutUntilUtc: before ?? null })]);
    const answer = held();
    change("tea");
    press(view("tea").button);
    soldOutSwitch("tea").onChange(after);
    await answer();
    expect(row("tea").includes("Sold out today")).toBe(soldOut);
  });

  it("keeps what was typed while the switch was still being saved", async () => {
    await open([product("tea")]);
    const { onChange } = soldOutSwitch("tea");
    type(view("tea").price, "7.25");
    draw();
    onChange(UNTIL);
    expect(row("tea")).toContain("7.25");
    expect(row("tea")).toContain("Sold out today");
  });
});

/** The first element after the product's card that matches. */
const inCard = (id: string, match: (element: Element) => boolean) => view(id).all.find(match)!;
const named = (name: string) => (element: Element) => typeof element.type === "function" && element.type.name === name;

describe("the top of a product's page", () => {
  const listed = { categoryIds: ["c"], title: { en: "Tea", ar: "شاي" } };
  const page = () => words(view("tea").all[0]);
  const heading = () => inCard("tea", (element) => element.props["data-help"] === "catalog.product.open");

  it.each([
    ["an orderable product", "en", {}, ["5.00"], ["Sold out today", "Hidden from customers", "No price"]],
    ["no price", "en", { priceMinor: null }, ["No price"], ["5.00"]],
    ["sold out", "en", { soldOutUntilUtc: "2999-01-01T00:00:00.000Z" }, ["Sold out today"], ["Hidden from customers"]],
    ["hidden", "en", { visible: false }, ["Hidden from customers"], ["Sold out today"]],
    ["sold out until a time that has passed", "en", { soldOutUntilUtc: "2000-01-01T00:00:00.000Z" }, ["5.00"], ["Sold out today"]],
    ["sold out, in Arabic", "ar", { soldOutUntilUtc: "2999-01-01T00:00:00.000Z" }, ["5.00", "نفد اليوم"], ["مخفي عن العملاء"]],
    ["hidden with no price, in Arabic", "ar", { priceMinor: null, visible: false }, ["بلا سعر", "مخفي عن العملاء"], ["نفد اليوم"]],
  ] as const)("shows the name, the price and what is wrong for %s", async (_name, language, patch, shownWords, absent) => {
    await open([product("tea", { ...listed, ...patch })], language);
    // The lesson takes the product's name from the heading's first child.
    expect(words((heading().props.children as unknown[])[0])).toBe(language === "en" ? "Tea" : "شاي");
    for (const sign of shownWords) expect(page()).toContain(sign);
    for (const sign of absent) expect(page()).not.toContain(sign);
  });

  it.each<[string, Partial<CatalogProduct>, string]>([
    ["no category", { categoryIds: [] }, "Not shown: no category"],
    ["no price", { categoryIds: [], priceMinor: null, priceVisible: false }, "Not shown: no price"],
    ["sizes with prices and no main price", { categoryIds: [], priceMinor: null, options: [{ id: "size", title: { en: "Size", ar: "الحجم" }, values: [{ label: { en: "Small", ar: "صغير" } }, { label: { en: "Large", ar: "كبير" }, priceMinorDelta: 2000 }] }] }, "Not shown: no main price"],
    ["a missing title", { title: { en: "", ar: "" } }, "Needs a title"],
  ])("still marks %s on the list", async (_name, patch, sign) => {
    await open([product("tea", { ...listed, ...patch }), product("cake")]);
    // Saving is what finds a missing title.
    await saveChanged("cake");
    expect(words(draw().find((element) => element.props["data-testid"] === "row-tea"))).toContain(sign);
  });

  it.each(["en", "ar"] as const)("keeps the product code on the opened product, filled in and editable (%s)", async (language) => {
    await open([product("tea", { ...listed, productCode: "demo-tea" })], language);
    expect(inCard("tea", (element) => element.props.maxLength === 80).props.value).toBe("demo-tea");
  });
});

describe("the delete question", () => {
  const STILL_SEEN = "Guests still see it until you publish. You can undo right after.";
  const GONE = "You can undo right after.";
  const tea = (patch: Partial<CatalogProduct> = {}) => product("tea", { title: { en: "Iced latte", ar: "لاتيه مثلج" }, categoryIds: ["c"], ...patch });
  const question = (id: string) => ({
    title: words(inCard(id, named("AlertDialogTitle"))), body: words(inCard(id, named("AlertDialogDescription"))),
  });
  /** `published`: the menu revision guests have (the loaded draft is revision 1); `page`: the page's own publication. */
  async function openWith(products: CatalogProduct[], { published = 1, page = 1 as number | null, language = "en" as Locale } = {}) {
    const usual = api.ownerGet.getMockImplementation()!;
    api.ownerGet.mockImplementation((business: string, pageId: string, path: string) => path === "/draft"
      ? Promise.resolve({ publishedRevision: page })
      : path === "/catalog" ? Promise.resolve({ ...stored, categories: [{ id: "c", title: { en: "Hot", ar: "" } }], publishedRevision: published })
      : usual(business, pageId, path));
    await open(products, language);
  }

  it.each([
    ["en", "Delete Iced latte?", STILL_SEEN],
    ["ar", "هل تريد حذف «لاتيه مثلج»؟", "سيظل العملاء يرونه حتى تنشر. ويمكنك التراجع بعد الحذف مباشرة."],
  ] as const)("names the product and says guests keep seeing a published one (%s)", async (language, title, body) => {
    await openWith([tea()], { language });
    expect(question("tea")).toEqual({ title, body });
  });

  it.each<[string, Partial<CatalogProduct>, { published?: number; page?: number | null }, string]>([
    ["the page was never published", {}, { page: null }, GONE],
    ["no menu was ever published", {}, { published: 0 }, GONE],
    ["it was hidden in the published menu", { visible: false }, {}, GONE],
    ["it had no category in the published menu", { categoryIds: [] }, {}, GONE],
    ["it had no price in the published menu", { priceMinor: null, priceVisible: false }, {}, GONE],
    // Hidden in the draft only: the published menu may still show it.
    ["it is hidden but the menu has unpublished changes", { visible: false }, { published: 9 }, STILL_SEEN],
  ])("when %s, says only what is true", async (_name, patch, state, body) => {
    await openWith([tea(patch)], state);
    expect(question("tea").body).toBe(body);
  });

  it("says guests see a product added on this screen only after it has been published", async () => {
    await openWith([tea()]);
    api.ownerPut.mockImplementation(fenced);
    press(inCard("tea", (element) => words(element) === "Duplicate" && Boolean(element.props.onClick)));
    await wait(0);
    const copy = stored.products[1]!.id;
    expect(question(copy).body).toBe(GONE);
    api.ownerPost.mockResolvedValue({ referenceStatus: "active" });
    press(publishButton());
    await wait(0);
    expect(question(copy).body).toBe(STILL_SEEN);
  });
});

describe("Undo after deleting a product", () => {
  const listed = () => draw().filter((element) => String(element.props["data-testid"]).startsWith("row-")).map((element) => String(element.props["data-testid"]).slice(4));
  const undo = () => draw().find((element) => element.props["data-testid"] === "undo-delete");
  const sent = () => api.ownerPut.mock.calls.map((call) => (call[3] as { products: CatalogProduct[] }).products.map((entry) => `${entry.id}:${entry.priceMinor}`));
  function remove(id: string) {
    shown.product = id;
    press(inCard(id, named("AlertDialogAction")));
  }
  const two = async () => open([product("tea"), product("cake")]);

  it("takes the product off the screen, sends nothing for 10 seconds, then sends the delete once", async () => {
    await two();
    remove("tea");
    expect(listed()).toEqual(["cake"]);
    expect(undo()).toBeDefined();
    await wait(9_999);
    expect(api.ownerPut).not.toHaveBeenCalled();
    await wait(1);
    expect(sent()).toEqual([["cake:500"]]);
    expect(listed()).toEqual(["cake"]);
    expect(undo()).toBeUndefined();
  });

  it("keeps the product on Undo, with nothing sent", async () => {
    await two();
    remove("tea");
    press(undo()!);
    await wait(20_000);
    expect(api.ownerPut).not.toHaveBeenCalled();
    expect(listed()).toEqual(["tea", "cake"]);
  });

  it("goes with another save, in the same request", async () => {
    await two();
    remove("tea");
    change("cake");
    press(view("cake").button);
    await wait(20_000);
    expect(sent()).toEqual([["cake:600"]]);
  });

  it("does not save what is typed on another product when its 10 seconds end", async () => {
    await two();
    change("cake");
    remove("tea");
    await wait(10_000);
    expect(sent()).toEqual([["cake:500"]]);
    expect(view("cake").price.props.value).toBe("6");
    expect(view("cake").line).toBe("Not saved yet.");
  });

  it("sends the first delete when a second product is deleted, which gets its own 10 seconds", async () => {
    await two();
    remove("tea");
    remove("cake");
    await wait(0);
    expect(sent()).toEqual([["cake:500"]]);
    await wait(10_000);
    expect(sent()).toEqual([["cake:500"], []]);
  });

  it("brings the product back and says so when the delete cannot be sent", async () => {
    await two();
    api.ownerPut.mockRejectedValue(new Error("Couldn't reach NexTap."));
    remove("tea");
    await wait(10_000);
    expect(listed()).toEqual(["tea", "cake"]);
    expect(pageNotice()).toBe("tea was not deleted. Couldn't reach NexTap.");
  });
});


it.each([
  ["en", "Delete category", "Move and delete", "“Hot drinks” deleted. Its 2 items are now in Bakery.", "ar", "تم حذف «مشروبات ساخنة». منتجاتها الآن في «مخبوزات» (منتجان)."],
  ["ar", "احذف الفئة", "انقل واحذف", "تم حذف «مشروبات ساخنة». منتجاتها الآن في «مخبوزات» (منتجان).", "en", "“Hot drinks” deleted. Its 2 items are now in Bakery."],
] as const)("says where a deleted category's items went, in the app's language (%s)", async (language, remove, confirm, said, switched, saidThen) => {
  const categories: CatalogCategory[] = [{ id: "hot", title: { en: "Hot drinks", ar: "مشروبات ساخنة" } }, { id: "bake", title: { en: "Bakery", ar: "مخبوزات" } }];
  stored = { revision: 1, categories, products: [product("tea", { categoryIds: ["hot"] }), product("cake", { categoryIds: ["hot"] })] };
  locale = language;
  api.ownerPut.mockImplementation(fenced);
  draw(); await wait(0);
  const sheetOwn = () => draw();
  (draw().find((element) => element.props["data-help"] === "catalog.category.edit")!.props.onClick as () => void)();
  press(sheetOwn().find((element) => words(element) === remove && element.props.onClick)!);
  press(sheetOwn().find((element) => element.props.role === "radio" && words(element) === categories[1]!.title[language])!);
  expect(draw().some((element) => element.props["data-testid"] === "catalog-said")).toBe(false);
  press(sheetOwn().find((element) => words(element) === confirm && element.props.onClick)!);
  await wait(0);
  expect(words(draw().find((element) => element.props["data-testid"] === "catalog-said"))).toBe(said);
  locale = switched;
  expect(words(draw().find((element) => element.props["data-testid"] === "catalog-said"))).toBe(saidThen);
  await wait(10_000);
  expect(draw().some((element) => element.props["data-testid"] === "catalog-said")).toBe(false);
});

// One item in several categories (menu times, job 0).
describe("an item in several categories", () => {
  const categories: CatalogCategory[] = [{ id: "break", title: { en: "Breakfast", ar: "الفطار" } }, { id: "bake", title: { en: "Bakery", ar: "المخبوزات" } }];
  async function openMenu(products: CatalogProduct[]) {
    stored = { revision: 1, categories, products };
    locale = "en";
    api.ownerPut.mockImplementation(fenced);
    draw(); await wait(0);
  }
  const by = (name: string, value: string) => draw().filter((element) => element.props[name] === value);
  const button = (label: string) => draw().find((element) => words(element) === label && element.props.onClick)!;
  const categoriesOf = () => Object.fromEntries(stored.products.map((entry) => [entry.id, entry.categoryIds]));

  it("shows a full row where it was put first and a short row under its other categories", async () => {
    await openMenu([product("tea", { categoryIds: ["bake", "break"] })]);
    expect(by("data-testid", "row-tea")).toHaveLength(1);
    expect(words(by("data-testid", "also-tea")[0])).toContain("Also in Bakery");
    press(by("data-testid", "also-tea")[0]!);
    expect(shown.product).toBe("tea");
  });

  it("is added from the menu in one go, not twice, and Undo takes it back out", async () => {
    await openMenu([product("tea", { categoryIds: ["bake"] }), product("cake", { categoryIds: ["bake"] }), product("egg", { categoryIds: ["break"] })]);
    press(button("From your menu"));
    const ticks = draw().filter((element) => element.props.role === "checkbox");
    expect(ticks.map((tick) => [words(tick), Boolean(tick.props.disabled)])).toEqual([["eggAlready in Breakfast", true], ["tea", false], ["cake", false]]);
    press(ticks[1]!);
    press(draw().filter((element) => element.props.role === "checkbox")[2]!);
    press(button("Add 2 items"));
    await wait(0);
    expect(categoriesOf()).toEqual({ tea: ["bake", "break"], cake: ["bake", "break"], egg: ["break"] });
    expect(draw().some((element) => element.props.role === "checkbox")).toBe(false);
    const undo = by("data-testid", "undo-add")[0]!;
    press(undo);
    await wait(0);
    expect(categoriesOf()).toEqual({ tea: ["bake"], cake: ["bake"], egg: ["break"] });
    expect(by("data-testid", "undo-add")).toHaveLength(0);
  });

  it("clears the menu search with its x, which is not placed by a transform the press style would replace", async () => {
    await openMenu([product("tea", { categoryIds: ["bake"] }), product("cake", { categoryIds: ["bake"] })]);
    press(button("From your menu"));
    const search = () => by("aria-label", "Search your menu")[0]!;
    type(search(), "cake");
    expect(draw().filter((element) => element.props.role === "checkbox")).toHaveLength(1);
    const clear = by("aria-label", "Clear the search")[0]!;
    // The shared button moves 1 px down while pressed with a translate of its own: centring by translate jumps away from the finger.
    expect(clear.props.className).not.toContain("translate");
    press(clear);
    expect(search().props.value).toBe("");
    expect(draw().filter((element) => element.props.role === "checkbox")).toHaveLength(2);
  });

  it("is deleted with nothing to choose when every item stays in another category", async () => {
    await openMenu([product("tea", { categoryIds: ["bake", "break"] })]);
    press(by("data-help", "catalog.category.edit")[0]!);
    press(button("Delete category"));
    expect(draw().some((element) => element.props.role === "radio")).toBe(false);
    press(by("data-help", "catalog.category.delete.yes")[0]!);
    await wait(0);
    expect(categoriesOf()).toEqual({ tea: ["bake"] });
  });

  it("is added to a second category on its own page, and leaving the only one asks first", async () => {
    await openMenu([product("tea", { categoryIds: ["bake"] })]);
    shown.product = "tea";
    // the chips on the item's own page, not the list's category tabs, which stay mounted behind it
    const chip = (name: string) => { const all = draw(); return all.slice(pageStart(all, "tea")).find((element) => element.props["aria-pressed"] !== undefined && words(element) === name)!; };
    press(chip("Breakfast"));
    expect(chip("Breakfast").props["aria-pressed"]).toBe(true);
    expect(chip("Bakery").props["aria-pressed"]).toBe(true);
    press(chip("Bakery"));
    press(chip("Breakfast"));
    expect(chip("Breakfast").props["aria-pressed"]).toBe(true);
    press(button("Take out"));
    expect(chip("Breakfast").props["aria-pressed"]).toBe(false);
  });
});

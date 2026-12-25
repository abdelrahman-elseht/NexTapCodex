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
const OWN = new Set(["CatalogEditor", "ProductList", "ProductRow", "ProductCard", "SaveChanges", "PublishBar", "AddProductForm"]);

const product = (id: string, patch: Partial<CatalogProduct> = {}): CatalogProduct =>
  ({ id, productCode: id, title: { en: id, ar: "شاي" }, options: [], priceMinor: 500, visible: true, priceVisible: true, categoryIds: [], ...patch });
let stored: { revision: number; categories: CatalogCategory[]; products: CatalogProduct[] };
let effectDeps: Map<string, unknown[]>;
let locale: Locale;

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
  walk(Catalog({ businessId: "b1", pageId: "p1", locale }), "");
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
/** Opens the product's page: its Save button, the line under it and its price input. */
function view(id: string) {
  shown.product = id;
  const all = draw();
  const at = pageStart(all, id);
  const inside = all.slice(at);
  const button = inside.find((element) => element.props["data-help"] === "catalog.product.save")!;
  const line = inside.find((element) => element.props["aria-live"] === "polite")!;
  const price = inside.find((element) => element.props["data-help"] === "catalog.product.price")!;
  return { all: inside, button, state: button.props["data-help-state"], label: words(button), line: words(line), price };
}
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
  react.slots.clear(); effectDeps = new Map(); shown.product = null; shown.adding = false;
  Object.values(api).forEach((mock) => mock.mockReset());
  api.ownerGet.mockImplementation((_business: string, _page: string, path: string) => Promise.resolve(
    path === "/catalog" ? stored : path === "/catalog/definitions" ? { customFields: [], optionGroups: [] } : {}));
  api.ownerBusinessRequest.mockResolvedValue({ presets: [] });
  api.ownerPut.mockImplementation(accept);
});
afterEach(() => { vi.useRealTimers(); });

describe("Save changes changes in place", () => {
  it("turns for at least 400 ms, then says Saved on that product only, with no second notice on the page", async () => {
    await open([product("tea"), product("cake")]);
    press(view("tea").button);
    await wait(399);
    expect(view("tea")).toMatchObject({ state: "saving", label: "", line: "" });
    expect(view("cake").state).toBe("idle");
    await wait(1);
    expect(view("tea")).toMatchObject({ state: "saved", label: "Saved", line: "Saved. Only you see it until you publish" });
    expect(view("cake")).toMatchObject({ state: "idle", label: "Save changes", line: "" });
    expect(pageNotice()).toBe("");
  });

  it("keeps turning, with the other products' buttons off, for as long as the request runs", async () => {
    await open([product("tea"), product("cake")]);
    let answer!: () => void;
    api.ownerPut.mockImplementation(() => new Promise((resolve) => { answer = () => resolve(stored); }));
    press(view("tea").button);
    await wait(5_000);
    expect(view("tea").state).toBe("saving");
    expect(view("cake").button.props.disabled).toBe(true);
    answer();
    await wait(0);
    expect(view("tea").state).toBe("saved");
    expect(view("cake").button.props.disabled).toBe(false);
  });

  it("sends one request for a double tap", async () => {
    await open([product("tea")]);
    const { button } = view("tea");
    press(button); press(button);
    await wait(400);
    expect(api.ownerPut).toHaveBeenCalledTimes(1);
  });

  it("says it was not saved with the real reason, keeps the typed price, and saves it on the next press", async () => {
    await open([product("tea")]);
    type(view("tea").price, "7.25");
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
    press(view("tea").button);
    await wait(400);
    expect(view("tea")).toMatchObject({ state: "failed", line: "Not saved. Nothing was saved: 1 product needs a fix first. Press its name." });
    expect(api.ownerPut).not.toHaveBeenCalled();
    expect(words(view("cake").all)).toContain("Needs a title");
    expect(pageNotice()).toBe("");
  });

  it.each([
    ["the save went through", () => accept, "saved"],
    ["the save failed", () => () => Promise.reject(new Error("No.")), "failed"],
  ] as const)("goes back to Save changes when the product is edited after %s", async (_name, answer, outcome) => {
    await open([product("tea")]);
    api.ownerPut.mockImplementation(answer());
    press(view("tea").button);
    await wait(400);
    expect(view("tea").state).toBe(outcome);
    type(view("tea").price, "8");
    expect(view("tea")).toMatchObject({ state: "idle", label: "Save changes", line: "" });
  });

  it("does not say Saved when the price was changed while the request ran", async () => {
    await open([product("tea")]);
    press(view("tea").button);
    type(view("tea").price, "9");
    await wait(400);
    expect(view("tea").state).toBe("idle");
  });

  it("drops another product's failure once a later save has stored the whole draft", async () => {
    await open([product("tea"), product("cake")]);
    api.ownerPut.mockRejectedValueOnce(new Error("No."));
    press(view("tea").button);
    await wait(400);
    press(view("cake").button);
    await wait(400);
    expect(view("tea").state).toBe("idle");
    expect(view("cake").state).toBe("saved");
  });

  it("speaks Arabic when saved and when not saved", async () => {
    await open([product("tea")], "ar");
    press(view("tea").button);
    await wait(400);
    expect(view("tea")).toMatchObject({ label: "اتحفظ", line: "اتحفظ. انت بس اللي شايفه لحد ما تنشر" });
    api.ownerPut.mockRejectedValueOnce(new Error("مفيش اتصال."));
    press(view("tea").button);
    await wait(400);
    expect(view("tea")).toMatchObject({ label: "متحفظش. حاول تاني", line: "متحفظش. مفيش اتصال." });
  });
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
    press(view("tea").button);
    await wait(400);
    api.ownerPost.mockResolvedValue({ referenceStatus: "active" });
    press(publishButton());
    await wait(0);
    expect(view("tea")).toMatchObject({ state: "saved", line: "Saved. " });
  });
});

it("marks the products list, each product's row and its page and, with no products, the empty list for lessons", async () => {
  await open([product("tea", { categoryIds: [] })]);
  const marks = () => draw().map((element) => element.props["data-help"]).filter(Boolean);
  // What waits (the stand-in names no published menu), then the list and its one row.
  const row = ["catalog.product", "catalog.product.open", "catalog.product.price", "catalog.product.offer", "catalog.product.ready", "catalog.product.sold-out"];
  expect(marks()).toEqual(["catalog.list", "catalog.search", ...row, "catalog.publish"]);
  shown.product = "tea";
  expect(marks()).toEqual(["catalog.back", "catalog.list", "catalog.search", ...row, "catalog.product", "catalog.product.open", "catalog.product.words", "catalog.product.price",
    "catalog.product.category", "catalog.product.hidden", "catalog.product.save", "catalog.product.actions", "catalog.product.duplicate",
    "catalog.product.delete", "catalog.product.delete.confirm", "catalog.publish"]);
  shown.product = null; shown.adding = true;
  expect(marks()).toEqual(["catalog.back", "catalog.list", "catalog.search", ...row, "catalog.add-product", "catalog.add-product.code", "catalog.add-product.price",
    "catalog.add-product.en", "catalog.add-product.ar", "catalog.add-product.no-category", "catalog.add-product.save", "catalog.publish"]);
  react.slots.clear(); effectDeps = new Map(); shown.adding = false;
  await open([]);
  expect(marks()).toEqual(["catalog.empty", "catalog.publish"]);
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

  it("never writes over someone else's change, keeps what was typed and says what to do", async () => {
    await open([product("tea")]);
    api.ownerPut.mockImplementation(fenced);
    stored = { ...stored, revision: 2, products: [product("tea", { priceMinor: 600 })] };
    type(view("tea").price, "7.25");
    for (let presses = 0; presses < 2; presses += 1) {
      await save("tea");
      expect(view("tea")).toMatchObject({ state: "failed", line: "Not saved. Products changed elsewhere. Note your changes, reload, and make them again." });
    }
    expect(view("tea").price.props.value).toBe("7.25");
    expect(stored).toMatchObject({ revision: 2, products: [{ priceMinor: 600 }] });
  });
});

it("keeps what was typed while a save ran, on any product or category, and saves it on the next press", async () => {
  await open([product("tea"), product("cake")]);
  let answer!: () => void;
  api.ownerPut.mockImplementation(fenced).mockImplementationOnce((...args: Parameters<typeof fenced>) =>
    new Promise((resolve) => { answer = () => resolve(fenced(...args)); }));
  const titled = (id: string, value: string) => view(id).all.find((element) => element.props.value === value && element.props.maxLength === 200)!;
  const categories = () => draw().find((element) => typeof element.type === "function" && element.type.name === "CategoriesPanel")!.props as
    unknown as { categories: CatalogCategory[]; onChange: (next: CatalogCategory[]) => void };
  press(view("tea").button);
  type(titled("tea", "tea"), "Green tea");
  type(titled("cake", "cake"), "Big cake");
  categories().onChange([{ id: "hot", title: { en: "Hot", ar: "" } }]);
  answer();
  await wait(400);
  expect(titled("tea", "Green tea")).toBeDefined();
  expect(titled("cake", "Big cake")).toBeDefined();
  expect(categories().categories).toMatchObject([{ id: "hot" }]);
  expect(view("tea")).toMatchObject({ state: "idle", label: "Save changes" });
  await save("tea");
  expect(view("tea").state).toBe("saved");
  expect(stored).toMatchObject({ categories: [{ id: "hot" }], products: [{ title: { en: "Green tea" } }, { title: { en: "Big cake" } }] });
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
  ["has never been published", null, "not_published", "offline", "Saved. Only you see it until you publish"],
  ["was published since the screen opened", 1, "live", "published", "Saved. "],
] as const)("tells the truth about guests when the page %s", async (_name, atPublish, guestPage, state, line) => {
  let publishedRevision: number | null = null;
  const usual = api.ownerGet.getMockImplementation()!;
  api.ownerGet.mockImplementation((business: string, page: string, path: string) =>
    path === "/draft" ? Promise.resolve({ publishedRevision }) : usual(business, page, path));
  await open([product("tea")]);
  await save("tea");
  publishedRevision = atPublish;
  api.ownerPost.mockResolvedValue({ referenceStatus: "active", guestPage });
  press(publishButton());
  await wait(0);
  expect(published()).toBe(state);
  // One message for one publish: the panel under the button says what guests see (publish-status.tsx), the page notice nothing.
  expect(draw().find((element) => typeof element.type === "function" && element.type.name === "CatalogPublishStatus")!.props.outcome).toMatchObject({ kind: guestPage });
  expect(pageNotice()).toBe("");
  expect(view("tea").line).toBe(line);
});

describe("sold out today around a save", () => {
  const UNTIL = "2999-01-01T02:00:00.000Z";
  const row = (id: string) => words(view(id).all.find((element) => element.props["data-help"] === "catalog.product.open"))
    + String(view(id).price.props.value);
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
    await save("tea");
    expect(row("tea")).toContain("Sold out today");
    expect(row("cake")).not.toContain("Sold out today");
  });

  it.each([
    ["on", undefined, UNTIL, true],
    ["off", UNTIL, null, false],
  ] as const)("keeps the switch turned %s while the save ran", async (_name, before, after, soldOut) => {
    await open([product("tea", { soldOutUntilUtc: before ?? null })]);
    const answer = held();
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
  const summaryOf = () => inCard("tea", (element) => element.props["data-help"] === "catalog.product.open");

  it.each([
    ["an orderable product", "en", {}, "5.00"],
    ["no price", "en", { priceMinor: null }, "No price"],
    ["sold out", "en", { soldOutUntilUtc: "2999-01-01T00:00:00.000Z" }, "5.00 · Sold out today"],
    ["hidden", "en", { visible: false }, "5.00 · Hidden"],
    ["hidden and sold out", "en", { visible: false, soldOutUntilUtc: "2999-01-01T00:00:00.000Z" }, "5.00 · Sold out today · Hidden"],
    ["sold out until a time that has passed", "en", { soldOutUntilUtc: "2000-01-01T00:00:00.000Z" }, "5.00"],
    ["sold out, in Arabic", "ar", { soldOutUntilUtc: "2999-01-01T00:00:00.000Z" }, "5.00 · نفد اليوم"],
    ["hidden with no price, in Arabic", "ar", { priceMinor: null, visible: false }, "بلا سعر · مخفي"],
  ] as const)("shows the name, then one line for %s", async (_name, language, patch, line) => {
    await open([product("tea", { ...listed, ...patch })], language);
    const [name, quiet] = (summaryOf().props.children as unknown[]).map(words);
    // The lesson takes the product's name from the summary's first child.
    expect(name).toBe(language === "en" ? "Tea" : "شاي");
    expect(quiet).toBe(line);
    expect(words(summaryOf())).toBe(`${name}${line}`);
  });

  it.each<[string, Partial<CatalogProduct>, string]>([
    ["no category", { categoryIds: [] }, "Not shown: no category"],
    ["a missing title", { title: { en: "", ar: "" } }, "Needs a title"],
  ])("still marks %s", async (_name, patch, sign) => {
    await open([product("tea", { ...listed, ...patch }), product("cake")]);
    // Saving is what finds a missing title.
    await save("cake");
    expect(words(summaryOf())).toContain(sign);
  });

  it.each([["en", "Product code: demo-tea"], ["ar", "رمز المنتج: demo-tea"]] as const)("keeps the product code inside the opened product (%s)", async (language, line) => {
    await open([product("tea", { ...listed, productCode: "demo-tea" })], language);
    expect(words(inCard("tea", (element) => element.type === "p"))).toBe(line);
  });
});

describe("the delete question", () => {
  const STILL_SEEN = "Guests still see it until you publish. You can’t get it back.";
  const GONE = "You can’t get it back.";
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
    ["ar", "تحذف «لاتيه مثلج»؟", "العملاء هيفضلوا شايفينه لحد ما تنشر. ومش هتقدر ترجّعه."],
  ] as const)("names the product and says guests keep seeing a published one (%s)", async (language, title, body) => {
    await openWith([tea()], { language });
    expect(question("tea")).toEqual({ title, body });
  });

  it.each<[string, Partial<CatalogProduct>, { published?: number; page?: number | null }, string]>([
    ["the page was never published", {}, { page: null }, GONE],
    ["no menu was ever published", {}, { published: 0 }, GONE],
    ["it was hidden in the published menu", { visible: false }, {}, GONE],
    ["it had no category in the published menu", { categoryIds: [] }, {}, GONE],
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

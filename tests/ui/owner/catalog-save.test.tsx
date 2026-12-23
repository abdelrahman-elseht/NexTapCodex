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

import Catalog from "@/apps/owner/screens/catalog/index";
import type { CatalogProduct, Locale } from "@/apps/owner/screens/catalog/catalog-model";

type Element = ReactElement<Record<string, unknown>>;
const OWN = new Set(["CatalogEditor", "ProductCard", "SaveChanges"]);

const product = (id: string, patch: Partial<CatalogProduct> = {}): CatalogProduct =>
  ({ id, productCode: id, title: { en: id, ar: "شاي" }, options: [], priceMinor: 500, visible: true, priceVisible: true, categoryIds: [], ...patch });
let stored: { revision: number; categories: []; products: CatalogProduct[] };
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
const card = (id: string) => draw().find((element) => element.props["data-help-item"] === id)!;
/** The product's card as drawn now: its Save button, the line under it and its price input. */
function view(id: string) {
  const all = draw();
  const at = all.findIndex((element) => element.props["data-help-item"] === id);
  const inside = all.slice(at);
  const button = inside.find((element) => element.props["data-help"] === "catalog.product.save")!;
  const line = inside.find((element) => element.props["aria-live"] === "polite")!;
  const price = inside.find((element) => element.props["data-help"] === "catalog.product.price")!;
  return { button, state: button.props["data-help-state"], label: words(button), line: words(line), price };
}
const press = (element: Element) => { if (!element.props.disabled) (element.props.onClick as () => void)(); };
const type = (element: Element, value: string) => (element.props.onChange as (event: unknown) => void)({ target: { value } });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const pageNotice = () => draw().filter((element) => element.props.role === "status").map(words).join("");
const publishButton = () => draw().find((element) => element.props["data-help"] === "catalog.publish")!;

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
  react.slots.clear(); effectDeps = new Map();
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
    expect(view("tea")).toMatchObject({ state: "failed", line: "Not saved. Nothing was saved: 1 product(s) need a fix first. They are open and marked in red." });
    expect(api.ownerPut).not.toHaveBeenCalled();
    expect(card("cake").props.open).toBe(true);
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
    ["confirmed live (200)", () => Promise.resolve({ referenceStatus: "active" }), "published"],
    ["accepted but pending (202)", () => Promise.resolve({ referenceStatus: "pending" }), "sent"],
    ["refused", () => Promise.reject(new Error("No.")), "failed"],
  ] as const)("is publishing while the request runs and, when %s, ends as %s until the next change", async (_name, answer, outcome) => {
    await open([product("tea")]);
    let release!: () => void;
    api.ownerPost.mockImplementation(() => new Promise<void>((resolve) => { release = resolve; }).then(answer));
    press(publishButton());
    expect(publishButton().props["data-help-state"]).toBe("publishing");
    release();
    await wait(0);
    expect(publishButton().props["data-help-state"]).toBe(outcome);
    type(view("tea").price, "6");
    expect(publishButton().props["data-help-state"]).toBe("idle");
  });

  it("keeps the answer of the publish that went through when a second press is refused", async () => {
    await open([product("tea")]);
    api.ownerPost.mockResolvedValueOnce({ referenceStatus: "active" }).mockRejectedValueOnce(new Error("No."));
    const button = publishButton();
    press(button); press(button);
    await wait(0);
    expect(publishButton().props["data-help-state"]).toBe("published");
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

it("marks the products list, each product's opening row and, with no products, the empty list for lessons", async () => {
  await open([product("tea")]);
  const marks = () => draw().map((element) => element.props["data-help"]).filter(Boolean);
  expect(marks()).toEqual(["catalog.publish", "catalog.list", "catalog.product", "catalog.product.open", "catalog.product.price", "catalog.product.save"]);
  react.slots.clear(); effectDeps = new Map();
  await open([]);
  expect(marks()).toEqual(["catalog.publish", "catalog.empty"]);
});

// Covers the page editor's number boxes typed key by key and pasted (order charges, checkout offers, card price): what
// Done would store, and that text which is not a number is marked at its box and changes nothing. Excludes the rule
// itself (tests/unit/owner-number-text.test.ts) and layout. There is no DOM in these tests: the components run over a
// small stand-in for React's state.
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({
  slots: new Map<string, unknown>(), path: "", index: 0,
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
  useEffect: () => undefined,
}));

import { CardItemEditor } from "@/apps/owner/screens/live-editor/editors/card-item-editor";
import { OrderChargesEditor } from "@/apps/owner/screens/live-editor/editors/order-charges-editor";
import { OrderDealsEditor } from "@/apps/owner/screens/live-editor/editors/order-deals-editor";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { EditorProps } from "@/apps/owner/screens/live-editor/editors/types";

type Element = ReactElement<Record<string, unknown>>;
type Editor = (props: EditorProps & { section: "services" }) => ReactNode;
const OWN = new Set(["CardItemEditor", "OrderChargesEditor", "OrderDealsEditor"]);

let model: ProfileModel;
let editor: Editor;

function draw(): Element[] {
  const found: Element[] = [];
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
  const Under = editor;
  walk(<Under ctx={{ businessId: "b", pageId: "p", locale: "en" } as EditorProps["ctx"]} section="services" model={model} index={0}
    onChange={(next) => { model = next; }} />, "");
  return found;
}
const box = (id: string) => draw().find((element) => element.props.id === id && element.props.onChange)!;
const change = (id: string, value: string) => (box(id).props.onChange as (event: unknown) => void)({ target: { value } });
/** One key at a time into the box, each after what it shows by then. */
const typeIn = (id: string, text: string) => [...text].forEach((key) => change(id, `${box(id).props.value as string}${key}`));
const enter = (id: string, text: string, how: "typed" | "pasted") => { change(id, ""); if (how === "typed") typeIn(id, text); else change(id, text); };
const invalid = (id: string) => box(id).props["aria-invalid"] === true;

beforeEach(() => {
  react.slots.clear();
  model = normalizeProfileModel({ services: [{ id: "s1", title: "Latte", description: "", image: { src: "x.webp", alt: "Latte" }, price: "60.00 EGP" }] }, "ltr");
});

/** The example's lines as they read, without the title. */
const totals = () => draw().filter((element) => element.type === "p" && String(element.props.className).includes("tabular-nums")).map((element) => (element.props.children as unknown[]).join(""));

describe("the order charges example", () => {
  it("shows the totals, and none while a number is wrong", () => {
    editor = OrderChargesEditor as Editor;
    change("charge-tax", "14"); change("charge-onsite-service", "12"); change("charge-delivery-fee", "15");
    const right = ["On-site: total 127.68 EGP", "Delivery: total 129 EGP", "Pickup: total 114 EGP"];
    expect(totals()).toEqual(right);
    change("charge-tax", "140");
    expect(totals()).toEqual([]);
    expect(draw().some((element) => element.props.children === "Fix the number in red to see the totals.")).toBe(true);
    change("charge-tax", "14");
    expect(totals()).toEqual(right);
  });
});

describe.each(["typed", "pasted"] as const)("order charges, %s", (how) => {
  beforeEach(() => { editor = OrderChargesEditor as Editor; });

  it.each([["12,50", 1250], ["12،50", 1250], ["1,250", 125000], ["١٬٢٥٠", 125000], ["1,250.50", 125050], ["١٥", 1500]])("stores a delivery fee of %j", (text, minor) => {
    enter("charge-delivery-fee", text, how);
    expect(model.orderCharges).toEqual({ delivery: { deliveryFeeMinor: minor } });
    expect(invalid("charge-delivery-fee")).toBe(false);
  });

  it("marks text that is not an amount and keeps the letters in the box", () => {
    enter("charge-tax", "14 ج.م", how);
    expect(box("charge-tax").props.value).toBe("14 ج.م");
    expect(invalid("charge-tax")).toBe(true);
  });

  it.each(["charge-tax", "charge-onsite-service", "charge-delivery-fee"])("takes 0 in %s as no charge", (id) => {
    enter(id, "٠", how);
    expect(invalid(id)).toBe(false);
    expect(model.orderCharges).toEqual({});
  });
});

describe.each(["typed", "pasted"] as const)("card price, %s", (how) => {
  beforeEach(() => { editor = CardItemEditor as Editor; });

  it.each([["12,50", "12.50 EGP"], ["1,250", "1250.00 EGP"], ["٣٥٫٥", "35.50 EGP"]])("stores %j", (text, price) => {
    enter("card-price", text, how);
    expect(model.services[0]!.price).toBe(price);
    expect(invalid("card-price")).toBe(false);
  });

  it("never turns unreadable text into no price", () => {
    if (how === "typed") typeIn("card-price", " EGP"); else change("card-price", "abc");
    expect(invalid("card-price")).toBe(true);
    expect(model.services[0]!.price).toBe("60.00 EGP");
  });
});

describe("checkout offers", () => {
  beforeEach(() => {
    editor = OrderDealsEditor as Editor;
    model = { ...model, orderDeals: [{ id: "d1", kind: "order_off", on: true, pct: 10, minSubtotalMinor: 30_000 }] } as ProfileModel;
  });
  const header = () => draw().find((element) => element.type === "button" && "aria-expanded" in element.props)!;
  const open = () => (header().props.onClick as () => void)();

  it.each([["1,250", 125000], ["12,50", 1250], ["٣٠٠", 30000]])("reads a minimum of %j typed key by key", (text, minor) => {
    open();
    enter("deal-d1-min", text, "typed");
    expect(model.orderDeals).toMatchObject([{ minSubtotalMinor: minor }]);
  });

  it("marks a percent with a decimal at its box, and tells Done about it while the card is closed", () => {
    open();
    enter("deal-d1-off", "2.5", "typed");
    expect(box("deal-d1-off").props.value).toBe("2.5");
    expect(invalid("deal-d1-off")).toBe(true);
    open();
    expect(header().props["data-invalid"]).toBe("closed");
  });

  it("does not cut a count of 10 down to 1", () => {
    model = { ...model, orderDeals: [{ id: "d1", kind: "buy_get", on: true, productIds: ["latte"], buy: 2, get: 1 }] } as ProfileModel;
    open();
    enter("deal-d1-buy", "10", "typed");
    expect(box("deal-d1-buy").props.value).toBe("10");
    expect(invalid("deal-d1-buy")).toBe(true);
  });
});

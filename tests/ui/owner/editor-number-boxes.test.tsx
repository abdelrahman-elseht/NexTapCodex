// Covers the page editor's number boxes typed key by key and pasted (delivery price, tax, table service, checkout
// offers, card price): what gets stored, and that text which is not a number is marked at its box and changes nothing. Excludes the rule
// itself (tests/unit/owner-number-text.test.ts) and layout. There is no DOM in these tests: the components run over a
// small stand-in for React's state.
import { useState, type ReactElement, type ReactNode } from "react";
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
  useRef: (initial: unknown) => react.slot(() => ({ current: initial }))[1],
  useContext: () => undefined,
}));

import { CardItemEditor } from "@/apps/owner/screens/live-editor/editors/card-item-editor";
import { OfferCardBody } from "@/apps/owner/screens/live-editor/checkout-offers/offer-card";
import { EMPTY_MENU, shapeOf } from "@/apps/owner/screens/live-editor/checkout-offers/offer-model";
import { dealOf, draftOf, type DealDraft } from "@/apps/owner/screens/live-editor/editors/order-deal-builder";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { EditorProps } from "@/apps/owner/screens/live-editor/editors/types";
import { PriceScreen } from "@/apps/owner/screens/live-editor/ordering/price-screen";

type Element = ReactElement<Record<string, unknown>>;
type Editor = (props: EditorProps & { section: "services" }) => ReactNode;
const OWN = new Set(["CardItemEditor", "PriceScreen", "Card", "OfferCardBody", "Minimum", "NumberBox", "Price"]);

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
const change = (id: string, value: string) => (box(id).props.onChange as (event: unknown) => void)({ target: { value }, currentTarget: { value, selectionStart: null, selectionEnd: null } });
/** One key at a time into the box, each after what it shows by then. */
const typeIn = (id: string, text: string) => [...text].forEach((key) => change(id, `${box(id).props.value as string}${key}`));
const enter = (id: string, text: string, how: "typed" | "pasted") => { change(id, ""); if (how === "typed") typeIn(id, text); else change(id, text); };
const invalid = (id: string) => box(id).props["aria-invalid"] === true;

beforeEach(() => {
  react.slots.clear();
  model = normalizeProfileModel({ services: [{ id: "s1", title: "Latte", description: "", image: { src: "x.webp", alt: "Latte" }, price: "60.00 EGP" }] }, "ltr");
});

const PRICE_BOXES = { delivery: "charge-delivery-fee", tax: "charge-tax", service: "charge-onsite-service" } as const;
/** One of the money screens over the page's charges; every save lands in `model`. */
const priceScreen = (what: keyof typeof PRICE_BOXES): Editor => function Price(props) {
  return <PriceScreen ctx={props.ctx} what={what} on={["delivery", "onsite", "pickup"]} booking={false} model={model} state={{ status: "idle" }}
    save={async (next) => { model = next; return true; }} settle={async () => true} onBack={() => undefined} />;
};
const leaveBox = (id: string) => (box(id).props.onBlur as () => void)();
const marked = (id: string) => box(id).props.error !== undefined;
const charged = { delivery: { taxPercent: 14, deliveryFeeMinor: 1500 }, onsite: { taxPercent: 14, servicePercent: 12 } };

describe.each(["typed", "pasted"] as const)("delivery price, tax and table service, %s", (how) => {
  it.each([["12,50", 1250], ["12،50", 1250], ["1,250", 125000], ["١٬٢٥٠", 125000], ["1,250.50", 125050], ["١٥", 1500]])("stores a delivery price of %j", (text, minor) => {
    editor = priceScreen("delivery");
    enter("charge-delivery-fee", text, how);
    leaveBox("charge-delivery-fee");
    expect(model.orderCharges).toEqual({ delivery: { deliveryFeeMinor: minor } });
    expect(marked("charge-delivery-fee")).toBe(false);
  });

  it("marks text that is not a percent, keeps the letters in the box and saves nothing", () => {
    editor = priceScreen("tax");
    model = { ...model, orderCharges: charged } as ProfileModel;
    enter("charge-tax", "14 ج.م", how);
    leaveBox("charge-tax");
    expect(box("charge-tax").props.value).toBe("14 ج.م");
    expect(marked("charge-tax")).toBe(true);
    expect(model.orderCharges).toEqual(charged);
  });

  it.each([
    ["tax", { delivery: { deliveryFeeMinor: 1500 }, onsite: { servicePercent: 12 } }],
    ["service", { delivery: { taxPercent: 14, deliveryFeeMinor: 1500 }, onsite: { taxPercent: 14 } }],
    ["delivery", { delivery: { taxPercent: 14 }, onsite: { taxPercent: 14, servicePercent: 12 } }],
  ] as const)("takes 0 as no charge on the %s screen and leaves the other charges alone", (what, left) => {
    editor = priceScreen(what);
    model = { ...model, orderCharges: charged } as ProfileModel;
    enter(PRICE_BOXES[what], "٠", how);
    expect(marked(PRICE_BOXES[what])).toBe(false);
    leaveBox(PRICE_BOXES[what]);
    expect(model.orderCharges).toEqual(left);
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

/** The offer card over one saved offer; every change that makes a complete offer lands in `model`, as Save offer would. */
const offerCard: Editor = function Card() {
  const [draft, setDraft] = useState<DealDraft>(() => draftOf(model.orderDeals![0]!));
  return <OfferCardBody shape={shapeOf(draft)} draft={draft} open={() => undefined}
    ctx={{ locale: "en", language: "en", unit: "EGP", nameUnit: "EGP", menu: EMPTY_MENU, deliveryFeeMinor: 0 }}
    edit={(change) => {
      const next = { ...draft, ...change };
      const made = dealOf(next, "en");
      setDraft(next);
      if (typeof made !== "string") model = { ...model, orderDeals: [made] };
    }} />;
};

describe("checkout offers", () => {
  beforeEach(() => {
    editor = offerCard;
    model = { ...model, orderDeals: [{ id: "d1", kind: "order_off", on: true, pct: 10, minSubtotalMinor: 30_000 }] } as ProfileModel;
  });

  it.each([["1,250", 125000], ["12,50", 1250], ["٣٠٠", 30000]])("reads a minimum of %j typed key by key", (text, minor) => {
    enter("offer-min", text, "typed");
    expect(model.orderDeals).toMatchObject([{ minSubtotalMinor: minor }]);
  });

  it("marks a percent with a decimal at its box and keeps what was typed", () => {
    enter("offer-off", "2.5", "typed");
    expect(box("offer-off").props.value).toBe("2.5");
    expect(invalid("offer-off")).toBe(true);
  });

  it("does not cut a count of 10 down to 1", () => {
    model = { ...model, orderDeals: [{ id: "d1", kind: "buy_get", on: true, productIds: ["latte"], buy: 2, get: 1 }] } as ProfileModel;
    enter("offer-buy", "10", "typed");
    expect(box("offer-buy").props.value).toBe("10");
    expect(invalid("offer-buy")).toBe(true);
  });
});

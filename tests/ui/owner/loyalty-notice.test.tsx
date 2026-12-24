// Covers where the Loyalty screen puts what a guest action answered: "Saved." under the part that was saved, not also
// under Remove a guest, and the other way round. Excludes the stamp rules (Worker tests). No DOM: the screen runs over a
// small stand-in for React's state, with the owner API faked.
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({ slots: [] as unknown[], index: 0, effects: [] as (() => void)[], load: true }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const at = react.index++;
    if (react.slots.length <= at) react.slots[at] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [react.slots[at], (next: unknown) => { react.slots[at] = typeof next === "function" ? (next as (previous: unknown) => unknown)(react.slots[at]) : next; }];
  },
  useEffect: (effect: () => void) => { if (react.load) react.effects.push(effect); },
}));

const api = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPost: vi.fn() }));
vi.mock("@/apps/owner/api", async (original) => ({ ...await original<typeof import("@/apps/owner/api")>(), ...api }));
vi.mock("@/apps/owner/plan-features", async (original) => ({ ...await original<typeof import("@/apps/owner/plan-features")>(), usePlanFeatures: () => null }));
vi.mock("@/apps/owner/table-orders", () => ({ useTakesTableOrders: () => false }));

import LoyaltySettings from "@/apps/owner/screens/loyalty";

type Element = ReactElement<Record<string, unknown>>;
const words = (node: unknown): string => typeof node === "string" ? node
  : Array.isArray(node) ? node.map(words).join("")
  : node && typeof node === "object" && "props" in node ? words((node as Element).props.children) : "";
const inside = (node: unknown): Element[] => Array.isArray(node) ? node.flatMap(inside)
  : node && typeof node === "object" && "props" in node ? [node as Element, ...inside((node as Element).props.children)] : [];
function draw(): Element[] {
  react.index = 0;
  const gate = LoyaltySettings({ businessId: "b1", pageId: "p1", locale: "en" }) as Element;
  const editor = gate.props.children as ReactElement<never> & { type: (props: never) => Element };
  return inside(editor.type(editor.props));
}
const find = (test: (element: Element) => boolean) => draw().find(test)!;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const tap = async (test: (element: Element) => boolean) => { (find(test).props.onClick as () => void)(); await settle(); };
const type = (mark: string, value: string) => (find((element) => element.props["data-help"] === mark).props.onChange as (event: unknown) => void)({ target: { value } });
const said = (part: string) => inside(find((element) => element.type === "section" && element.props["aria-label"] === part))
  .filter((element) => element.props.role === "status" || element.props.role === "alert").map(words);

const program = { enabled: true, stampsNeeded: 5, rewardEn: "Coffee", rewardAr: "قهوة", lineEn: "", lineAr: "", lineMode: "default", cooldownMinutes: 0, cashierDailyCap: 50, undoMinutes: 10, groupStamps: "owner", minOrderMinor: 0 };

beforeEach(async () => {
  react.slots = []; react.effects = []; react.load = true;
  api.ownerGet.mockReset().mockImplementation((_business, _page, path: string) => Promise.resolve(path.startsWith("/loyalty/settings")
    ? { program, cashiers: [], phones: [] } : { cards: 1, days: [], cashiers: [], flags: [] }));
  api.ownerPost.mockReset().mockImplementation((_business, _page, path: string) => Promise.resolve(path === "/loyalty/guest-card"
    ? { last3: "123", stamps: 1, stampsNeeded: 5, rewardsReady: 0 } : {}));
  draw();
  react.load = false;
  react.effects.forEach((effect) => effect());
  await settle();
});

describe("what a guest action answered", () => {
  it("shows Saved. under Fix a guest's stamps only", async () => {
    type("loyalty.fix-phone", "01000000123");
    await tap((element) => element.props["data-help"] === "loyalty.fix-find");
    await tap((element) => element.props["aria-label"] === "Add one stamp");
    await tap((element) => typeof element.props.onClick === "function" && words(element) === "Save" && element.props.disabled === false);
    await tap((element) => element.props["data-help"] === "loyalty.fix-confirm");
    expect(said("Fix a guest's stamps")).toEqual(["Saved."]);
    expect(said("Remove a guest")).toEqual([]);
  });

  it("shows Guest removed. under Remove a guest only", async () => {
    type("loyalty.remove-phone", "01000000123");
    await tap((element) => element.props["data-help"] === "loyalty.remove");
    await tap((element) => element.props["data-help"] === "loyalty.remove-confirm");
    expect(said("Remove a guest")).toEqual(["Guest removed."]);
    expect(said("Fix a guest's stamps")).toEqual([]);
  });
});

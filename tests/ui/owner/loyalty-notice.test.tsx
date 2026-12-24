// Covers where the Loyalty screen puts what a guest action answered: "Saved." under the part that was saved, not also
// under Remove a guest, and the other way round; what "Save program" says for a change the guest page shows and for one it
// does not; and the question before turning off the only active manager. Excludes the stamp rules (Worker tests). No DOM: the screen runs over a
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

const api = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPost: vi.fn(), ownerPut: vi.fn(), ownerRequest: vi.fn() }));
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
const manager = (id: string, active = true) => ({ id, name: id, role: "manager", active, lockedUntil: null });
let cashiers: Array<ReturnType<typeof manager>> = [];

const open = async () => {
  react.slots = []; react.effects = []; react.load = true;
  api.ownerGet.mockReset().mockImplementation((_business, _page, path: string) => Promise.resolve(path.startsWith("/loyalty/settings")
    ? { program, cashiers, phones: [] } : { cards: 1, days: [], cashiers: [], flags: [] }));
  api.ownerPost.mockReset().mockImplementation((_business, _page, path: string) => Promise.resolve(path === "/loyalty/guest-card"
    ? { last3: "123", stamps: 1, stampsNeeded: 5, rewardsReady: 0 } : {}));
  api.ownerPut.mockReset().mockResolvedValue({});
  api.ownerRequest.mockReset().mockResolvedValue({});
  draw();
  react.load = false;
  react.effects.forEach((effect) => effect());
  await settle();
};

beforeEach(async () => { cashiers = []; await open(); });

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

const box = (label: string) => find((element) => element.type === "label" && words(element).startsWith(label));
const change = (label: string, value: string) => (inside(box(label).props.children).find((element) => element.props.onChange)!.props.onChange as (event: unknown) => void)({ target: { value } });
const save = () => tap((element) => element.props["data-help"] === "loyalty.save");
const pagesLink = () => inside(find((element) => element.props["aria-label"] === "Program")).filter((element) => words(element) === "Go to Your page" && element.props.to);

describe("what Save program answers", () => {
  const onPage = "Saved. Stamping uses it now. Your page changes when you publish.Go to Your page";

  it("says stamps are off and that customers keep theirs, not that stamping uses it", async () => {
    (find((element) => element.props.type === "checkbox").props.onChange as (event: unknown) => void)({ target: { checked: false } });
    await save();
    expect(said("Program")).toEqual(["Saved. Stamps are off now. Customers keep the stamps they have. Your page changes when you publish.Go to Your page"]);
  });

  it.each<[string, () => void]>([
    ["another number of stamps", () => (find((element) => element.props.id === "loyalty-stampsNeeded").props.onChange as (event: unknown) => void)({ target: { value: "9" } })],
    ["another free item", () => change("Free item (English)", "Cake")],
    ["no line", () => (inside(draw()).filter((element) => element.props.name === "loyalty-line")[2]!.props.onChange as () => void)()],
    ["a stamp for each guest", () => (inside(draw()).filter((element) => element.props.name === "loyalty-group")[1]!.props.onChange as () => void)()],
  ])("says the page waits for Publish after %s, with the way to Your page", async (_name, edit) => {
    edit();
    await save();
    expect(said("Program")).toContain(onPage);
    expect(pagesLink().map((link) => link.props.to)).toEqual(["/owner/businesses/b1/pages/p1/pages"]);
  });

  it("says it works now when the guest page shows nothing of the change", async () => {
    (find((element) => element.props.id === "loyalty-cooldownMinutes").props.onChange as (event: unknown) => void)({ target: { value: "30" } });
    await save();
    expect(said("Program")).toContain("Saved. It works now.");
    expect(pagesLink()).toEqual([]);
  });
});

describe("turning off a manager", () => {
  const question = "This is your only manager. Without one, no PIN can take a phone out of cashier mode.";
  const button = (label: string) => (element: Element) => typeof element.props.onClick === "function" && words(element) === label && !element.props.disabled;
  const load = async (staff: typeof cashiers) => { react.slots = []; react.effects = []; react.load = true; cashiers = staff; await open(); };

  it("asks first for the only active one, and Keep leaves them on", async () => {
    await load([manager("m1"), manager("old", false)]);
    await tap(button("Turn off"));
    expect(said("Cashiers")).toEqual([question]);
    await tap(button("Keep"));
    expect(said("Cashiers")).toEqual([]);
    expect(api.ownerRequest).not.toHaveBeenCalled();
  });

  it("turns them off after Turn off anyway", async () => {
    await load([manager("m1")]);
    await tap(button("Turn off"));
    await tap(button("Turn off anyway"));
    expect(api.ownerRequest).toHaveBeenCalledWith("/owner/businesses/b1/pages/p1/loyalty/cashiers/m1", { method: "PATCH", body: JSON.stringify({ active: false }) });
  });

  it("does not ask while another manager stays on", async () => {
    await load([manager("m1"), manager("m2")]);
    await tap(button("Turn off"));
    expect(api.ownerRequest).toHaveBeenCalledTimes(1);
    expect(said("Cashiers")).not.toContain(question);
  });
});

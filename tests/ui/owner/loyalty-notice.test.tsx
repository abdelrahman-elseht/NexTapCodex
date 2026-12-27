// Covers what the Loyalty screen answers to a press: "Saved" with Undo on the Customers tab, one fix-count per press,
// deleting a card, what a saved stamp rule says about the guest page, a person's page on the Staff tab (the question before
// the only manager goes, "Saved" with Undo) and the locked-cashier box. Excludes the stamp rules (Worker tests). No DOM: each part runs over a small stand-in for React's state, with the
// owner API faked.
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const react = vi.hoisted(() => ({ slots: [] as unknown[], index: 0 }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const at = react.index++;
    if (react.slots.length <= at) react.slots[at] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [react.slots[at], (next: unknown) => { react.slots[at] = typeof next === "function" ? (next as (previous: unknown) => unknown)(react.slots[at]) : next; }];
  },
  useRef: (initial: unknown) => {
    const at = react.index++;
    if (react.slots.length <= at) react.slots[at] = { current: initial };
    return react.slots[at];
  },
  useEffect: () => {},
}));

const api = vi.hoisted(() => ({ ownerGet: vi.fn(), ownerPost: vi.fn(), ownerPut: vi.fn(), ownerRequest: vi.fn() }));
vi.mock("@/apps/owner/api", async (original) => ({ ...await original<typeof import("@/apps/owner/api")>(), ...api }));
vi.mock("@/apps/owner/table-orders", () => ({ useTakesTableOrders: () => false }));

import { OwnerConflictError } from "@/apps/owner/api";
import type { Program } from "@/apps/owner/screens/counter/counter-api";
import type { Saved } from "@/apps/owner/screens/loyalty-parts/bits";
import { Customers } from "@/apps/owner/screens/loyalty-parts/customers";
import { Staff } from "@/apps/owner/screens/loyalty-parts/staff";
import { PersonPage } from "@/apps/owner/screens/loyalty-parts/staff-pages";
import { AskSheet, LockedStaff, PinSheet, type Cashier } from "@/apps/owner/screens/loyalty-parts/staff-shared";
import { useProgramSave } from "@/apps/owner/screens/loyalty-parts/use-program-save";

type Element = ReactElement<Record<string, unknown>>;
const words = (node: unknown): string => typeof node === "string" ? node
  : Array.isArray(node) ? node.map(words).join("")
  : node && typeof node === "object" && "props" in node ? words((node as Element).props.children) : "";
const inside = (node: unknown): Element[] => Array.isArray(node) ? node.flatMap(inside)
  : node && typeof node === "object" && "props" in node ? [node as Element, ...inside((node as Element).props.children)] : [];
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const program: Program = { enabled: true, stampsNeeded: 5, rewardEn: "A free coffee", rewardAr: "قهوة", lineEn: "", lineAr: "", lineMode: "default", cooldownMinutes: 0, cashierDailyCap: 50, undoMinutes: 10, groupStamps: "owner", minOrderMinor: 0 };
const place = { businessId: "b1", pageId: "p1", locale: "en" as const };
const told: Array<Saved | null> = [];
const tell = (saved: Saved | null) => { told.push(saved); };

beforeEach(() => {
  react.slots = []; told.length = 0;
  api.ownerGet.mockReset().mockResolvedValue({ program });
  api.ownerPost.mockReset().mockImplementation((_business, _page, path: string, body: { stamps?: number }) => Promise.resolve(path === "/loyalty/guest-card"
    ? { last3: "123", firstName: "Laila", stamps: 1, stampsNeeded: 5, rewardsReady: 0 } : { after: body.stamps }));
  api.ownerPut.mockReset().mockResolvedValue({});
  api.ownerRequest.mockReset().mockResolvedValue({});
});

describe("a card on the Customers tab", () => {
  const draw = () => {
    react.index = 0;
    return inside(Customers({ ...place, program, summary: null, view: null, openView: () => {}, back: () => {}, drop: () => {}, tell, onCardsChanged: () => {}, turnOn: () => {} }) as Element);
  };
  const find = (test: (element: Element) => boolean) => draw().find(test)!;
  const marked = (mark: string) => find((element) => element.props["data-help"] === mark);
  const button = (label: string) => find((element) => typeof element.props.onClick === "function" && words(element) === label);
  const press = async (element: Element) => { (element.props.onClick as () => void)(); await settle(); };
  const search = async () => {
    (marked("loyalty.fix-phone").props.onChange as (event: unknown) => void)({ target: { value: "01000000123" } });
    (marked("tour.loyalty.fix").props.onSubmit as (event: unknown) => void)({ preventDefault: () => {} });
    await settle();
  };
  const sent = () => api.ownerPost.mock.calls.filter((call) => call[2] === "/loyalty/fix-count").map((call) => call[3]);

  it("saves one press at once, and Undo sends the old number", async () => {
    await search();
    await press(button("+ Add a stamp"));
    expect(sent()).toEqual([{ phone: "01000000123", stamps: 2, from: 1 }]);
    expect(told.at(-1)).toMatchObject({ title: "Saved", line: "Laila now has 2 stamps." });
    told.at(-1)!.action!.run(); await settle();
    expect(sent()[1]).toEqual({ phone: "01000000123", stamps: 1, from: 2 });
    expect(told.at(-1)).toMatchObject({ title: "Undone" });
  });

  it("shows the card as it is now when someone else changed it first", async () => {
    await search();
    api.ownerPost.mockImplementation((_business, _page, path: string) => path === "/loyalty/fix-count"
      ? Promise.reject(new OwnerConflictError("card_changed")) : Promise.resolve({ last3: "123", firstName: "Laila", stamps: 3, stampsNeeded: 5, rewardsReady: 0 }));
    await press(button("+ Add a stamp"));
    expect(words(find((element) => element.props.role === "alert"))).toBe("This card changed just now. Check it, then press again.");
    expect(api.ownerPost.mock.calls.at(-1)![2]).toBe("/loyalty/guest-card");
  });

  it("deletes a card only from the question, and says it is gone", async () => {
    await search();
    await press(marked("loyalty.remove"));
    expect(api.ownerPost.mock.calls.filter((call) => call[2] === "/loyalty/remove-guest")).toEqual([]);
    await press(marked("loyalty.remove-confirm"));
    expect(api.ownerPost.mock.calls.at(-1)!.slice(2)).toEqual(["/loyalty/remove-guest", { phone: "01000000123" }]);
    expect(told.at(-1)).toMatchObject({ title: "Card deleted" });
  });
});

describe("what a saved stamp rule answers", () => {
  const save = async (patch: Partial<Program>) => {
    react.index = 0;
    await useProgramSave({ ...place, tell, onSaved: () => {} }).save(patch);
    return told.at(-1)!;
  };
  const pages = "/owner/businesses/b1/pages/p1/pages";

  it("sends the whole program as it is on the server now, with the one change", async () => {
    api.ownerGet.mockResolvedValue({ program: { ...program, rewardEn: "Cake" } });
    await save({ cooldownMinutes: 30 });
    expect(api.ownerPut.mock.calls[0]!.slice(2)).toEqual(["/loyalty/settings", { ...program, rewardEn: "Cake", cooldownMinutes: 30 }]);
  });

  it("says stamps are off and that customers keep theirs", async () => {
    expect((await save({ enabled: false })).line).toBe("Stamps are off now. Customers keep the stamps they have.");
  });

  it.each<[string, Partial<Program>]>([
    ["another number of stamps", { stampsNeeded: 9 }],
    ["another free item", { rewardEn: "Cake" }],
    ["no line", { lineMode: "off" }],
    ["a stamp for each friend", { groupStamps: "members" }],
  ])("says the page waits for Publish after %s, with the way to Your page", async (_name, patch) => {
    const saved = await save(patch);
    expect(saved.line).toBe("Your page changes when you publish.");
    expect(saved.link!.to).toBe(pages);
  });

  it("says it works now when the guest page shows nothing of the change, and Undo puts the old value back", async () => {
    const saved = await save({ cooldownMinutes: 30 });
    expect(saved).toMatchObject({ title: "Saved", line: "It works now.", link: undefined });
    api.ownerGet.mockResolvedValue({ program: { ...program, cooldownMinutes: 30 } });
    saved.action!.run(); await settle(); await settle();
    expect(api.ownerPut.mock.calls[1]![3]).toEqual(program);
    expect(told.at(-1)).toMatchObject({ title: "Undone" });
  });

  it("writes nothing when the value is already saved", async () => {
    await save({ stampsNeeded: 5 });
    expect(api.ownerPut).not.toHaveBeenCalled();
  });

  it("says it was not saved and offers to try again", async () => {
    api.ownerPut.mockRejectedValueOnce(new OwnerConflictError("loyalty_not_configured"));
    const saved = await save({ cooldownMinutes: 30 });
    expect(saved).toMatchObject({ title: "Not saved", failed: true });
    saved.action!.run(); await settle(); await settle();
    expect(told.at(-1)).toMatchObject({ title: "Saved" });
  });
});

const manager = (id: string, active = true): Cashier => ({ id, name: id, role: "manager", active, lockedUntil: null });
const path = (id: string) => `/owner/businesses/b1/pages/p1/loyalty/cashiers/${id}`;

describe("a person's page on the Staff tab", () => {
  const draw = (all: Cashier[]) => {
    react.index = 0;
    return inside(PersonPage({ ...place, person: all[0]!, all, waiterTables: false, noTables: false, reload: async () => {}, back: () => {}, tell, report: () => {} }) as Element);
  };
  const turnOff = async (all: Cashier[]) => { (draw(all).find((element) => element.props["data-help"] === "loyalty.turn-off")!.props.onClick as () => void)(); await settle(); };
  const sheet = (all: Cashier[]) => draw(all).find((element) => element.type === AskSheet);
  const sent = () => api.ownerRequest.mock.calls.map((call) => [call[0], JSON.parse((call[1] as { body: string }).body)]);

  it("asks before turning off the only active manager, and Keep on leaves them", async () => {
    const all = [manager("m1"), manager("old", false)];
    await turnOff(all);
    expect(sheet(all)!.props).toMatchObject({ title: "Turn off your only manager?", line: "Without a manager, no PIN can take a phone out of cashier mode.", no: "Keep on" });
    (sheet(all)!.props.onClose as () => void)();
    expect(sheet(all)).toBeUndefined();
    expect(api.ownerRequest).not.toHaveBeenCalled();
  });

  it("turns them off after Turn off anyway, and Undo turns them on again", async () => {
    const all = [manager("m1")];
    await turnOff(all);
    (sheet(all)!.props.onYes as () => void)(); await settle();
    expect(sent()).toEqual([[path("m1"), { active: false }]]);
    expect(told.at(-1)).toMatchObject({ title: "Saved", line: "m1 can't sign in now." });
    told.at(-1)!.action!.run(); await settle();
    expect(sent()[1]).toEqual([path("m1"), { active: true }]);
    expect(told.at(-1)).toMatchObject({ title: "Undone" });
  });

  it("does not ask while another manager stays on", async () => {
    await turnOff([manager("m1"), manager("m2")]);
    expect(api.ownerRequest).toHaveBeenCalledTimes(1);
  });

  it("asks before the only manager becomes a cashier", async () => {
    const all = [manager("m1")];
    const job = draw(all).find((element) => typeof element.props.onChange === "function" && element.props.value === "manager")!;
    (job.props.onChange as (role: string) => void)("cashier");
    expect(sheet(all)!.props.title).toBe("Make your only manager a cashier?");
    expect(api.ownerRequest).not.toHaveBeenCalled();
  });
});

describe("a locked cashier", () => {
  const draw = (cashiers: Cashier[]) => {
    react.index = 0;
    return inside(LockedStaff({ ...place, cashiers, timezone: "Africa/Cairo", reload: async () => {}, tell }) as Element);
  };
  const locked = (id: string, until: number): Cashier => ({ id, name: id, role: "cashier", active: true, lockedUntil: new Date(until).toISOString() });

  it("says who is locked and until when, and offers a new PIN", () => {
    const cashiers = [locked("Omar", Date.now() + 600_000), locked("Mona", Date.now() - 1000), manager("m1")];
    const boxes = draw(cashiers).filter((element) => element.props.role === "alert");
    expect(boxes).toHaveLength(1);
    expect(words(boxes[0])).toMatch(/Omar is locked until .*(AM|PM)/);
    const give = draw(cashiers).find((element) => typeof element.props.onClick === "function" && words(element) === "Give a new PIN")!;
    (give.props.onClick as () => void)();
    expect(draw(cashiers).find((element) => element.type === PinSheet)!.props.person).toMatchObject({ id: "Omar" });
  });
});

describe("turning off a cashier phone", () => {
  const draw = () => {
    react.index = 0;
    return inside(Staff({ ...place, settings: { cashiers: [manager("m1")], phones: [{ id: "lock1", label: "Front counter", cashierName: null, createdAt: "2026-12-26T00:00:00.000Z" }] },
      extras: false, reload: async () => {}, view: null, person: null, openView: () => {}, back: () => {}, drop: () => {}, tell }) as Element);
  };
  const press = () => (draw().find((element) => element.props["data-help"] === "loyalty.phone-off")!.props.onClick as () => void)();
  const sheet = () => draw().find((element) => element.type === AskSheet);

  it("asks first, naming the phone, and Keep on sends nothing", () => {
    press();
    expect(sheet()!.props).toMatchObject({ title: "Turn off cashier mode on “Front counter”?", yes: "Turn off", no: "Keep on" });
    (sheet()!.props.onClose as () => void)();
    expect(sheet()).toBeUndefined();
    expect(api.ownerRequest).not.toHaveBeenCalled();
  });

  it("turns it off after Turn off", async () => {
    press();
    (sheet()!.props.onYes as () => void)(); await settle();
    expect(api.ownerRequest.mock.calls.map((call) => [call[0], call[1]])).toEqual([["/owner/businesses/b1/pages/p1/loyalty/counter-phones/lock1", { method: "DELETE" }]]);
    expect(sheet()).toBeUndefined();
  });
});

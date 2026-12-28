import { describe, expect, it } from "vitest";
import { menuWords, offerLine, orderWords, peopleWords, taxPercent } from "@/apps/owner/screens/setup/screens/orders-ready-model";
import {
  asTyped, changeOf, chipCount, firstJob, readTyped, standingEdit, takenJobs, toggleTable, typedKey, writeTyped,
} from "@/apps/owner/screens/setup/screens/people-model";

const store = () => {
  const held = new Map<string, string>();
  return {
    held,
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => { held.set(key, value); },
    removeItem: (key: string) => { held.delete(key); },
  };
};
const karim = { id: "c1", name: "Karim", active: true, role: "cashier" as const, tables: "1-4", lockedUntil: null, updatedAt: "" };
const mona = { id: "c2", name: "Mona", active: true, role: "manager" as const, tables: null, lockedUntil: null, updatedAt: "" };

describe("new setup, your team", () => {
  it("keeps what is typed, and clears the store when nothing is left", () => {
    const kept = store(), key = typedKey("b1", "p1");
    writeTyped(kept, key, { add: { name: "Youssef", role: null, tables: "" }, invite: " " });
    expect(readTyped(kept, key)).toEqual({ add: { name: "Youssef", role: null, tables: "" } });
    writeTyped(kept, key, { edits: {}, invite: "" });
    expect(kept.held.size).toBe(0);
    kept.held.set(key, "{broken");
    expect(readTyped(kept, key)).toEqual({});
  });

  it("drops a typed edit when the person changed elsewhere since", () => {
    const edit = { from: asTyped(karim), typed: { ...asTyped(karim), name: "Karim Adel" } };
    expect(standingEdit(edit, karim)).toEqual(edit.typed);
    expect(standingEdit(edit, { ...karim, tables: "5" })).toBeNull();
  });

  it("sends only what changed, with what puts it back", () => {
    expect(changeOf(karim, asTyped(karim), true)).toBeNull();
    expect(changeOf(karim, { name: "  ", role: "cashier", tables: "" }, true)).toEqual({ send: { tables: null }, before: { tables: "1-4" } });
    // a plan with no waiter tables never sends them
    expect(changeOf(karim, { name: "Karim", role: "manager", tables: "" }, false)).toEqual({ send: { role: "manager" }, before: { role: "cashier" } });
  });

  it("leaves one cashier and one manager on a plan without extra staff", () => {
    expect(takenJobs([karim, mona], false)).toEqual(["cashier", "manager"]);
    expect(takenJobs([karim, mona], true)).toEqual([]);
    expect(firstJob([], false)).toBe("cashier");
    expect(firstJob([karim], false)).toBe("manager");
    expect(firstJob([mona], false)).toBe("cashier");
  });

  it("adds and removes a table as a list the Worker reads", () => {
    expect(toggleTable("1-4", 5)).toBe("1-5");
    expect(toggleTable("1-4", 2)).toBe("1,3-4");
  });

  it("draws eight tables until the café says how many, and always the chosen ones", () => {
    expect(chipCount("", null, 0)).toBe(8);
    expect(chipCount("", null, 1)).toBe(16);
    expect(chipCount("12", null, 0)).toBe(12);
    expect(chipCount("", 5, 0)).toBe(5);
    expect(chipCount("9", 5, 0)).toBe(9);
  });
});

describe("new setup, the last checkpoint's lines", () => {
  it("counts the menu and the team in both languages", () => {
    expect(menuWords(1, 2, "en")).toBe("1 section, 2 items");
    expect(menuWords(3, 6, "ar")).toBe("3 أقسام، 6 أصناف");
    expect(peopleWords(0, 0, "en")).toBe("Just you for now");
    expect(peopleWords(3, 1, "en")).toBe("3 at the café, 1 helper");
    expect(peopleWords(2, 0, "ar")).toBe("شخصان في المقهى");
  });

  it("says how orders come, with the tax only when it is on", () => {
    const ways = { tables: true, delivery: false, pickup: true };
    expect(orderWords(ways, 0, "en")).toBe("Table, pick up");
    expect(orderWords(ways, taxPercent({ onsite: { taxPercent: 14 }, pickup: {} }), "en")).toBe("Table, pick up · tax 14%");
    expect(offerLine(0, "", "en")).toBe("");
    expect(offerLine(2, "8 stamps = a free coffee", "en")).toBe("2 offers · 8 stamps = a free coffee");
  });
});

import { describe, expect, it } from "vitest";
import { readTyped, typedKey, writeTyped } from "@/apps/owner/screens/setup/screens/orders-typed";
import { dayGroups, setDays, sharedClose, sharedKind, weekOfWay, weekWords, withKind, withStop } from "@/apps/owner/screens/setup/screens/ways-model";
import { tableCountOf } from "@/apps/owner/screens/setup/screens/ways-tables";
import { parseOrderTimes, type OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";

const ways = ["onsite", "delivery", "pickup"] as const;
const noHours = { openingHours: [] };
const everyDay = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 540, endMinute: 1020, allDay: false }));
/** The Worker's own check of what the screen stores. */
const accepted = (times: OrderTimes) => () => parseOrderTimes(times);

describe("new setup, order times", () => {
  it("gives every way one kind, and says when they differ", () => {
    expect(sharedKind({}, ways)).toBe("hours");
    const always = withKind({}, ways, "always", noHours);
    expect(sharedKind(always, ways)).toBe("always");
    expect(sharedKind({ delivery: { kind: "always" } }, ways)).toBeNull();
    expect(withKind(always, ways, "hours", noHours)).toEqual({});
    expect(accepted(always)).not.toThrow();
  });

  it("starts every way from the week one of them already chose", () => {
    const week = [{ weekday: 1, startMinute: 600, endMinute: 900, allDay: false }];
    const own = withKind({ delivery: { kind: "own", week } }, ways, "own", noHours);
    for (const way of ways) expect(weekOfWay(own, way)).toEqual(week);
    expect(accepted(own)).not.toThrow();
  });

  it("stops before closing only on the ways that follow the opening hours", () => {
    const made = withStop({ delivery: { kind: "always" }, pickup: { kind: "hours", open: 15, close: 0 } }, ways, 30);
    expect(made).toEqual({ onsite: { kind: "hours", open: 0, close: -30 }, delivery: { kind: "always" }, pickup: { kind: "hours", open: 15, close: -30 } });
    expect(sharedClose(made, ways)).toBe(-30);
    expect(accepted(made)).not.toThrow();
    expect(withStop(made, ways, 0)).toEqual({ delivery: { kind: "always" }, pickup: { kind: "hours", open: 15, close: 0 } });
  });

  it("shows a week from Saturday with the same days together, and changes only the chosen days", () => {
    expect(dayGroups(everyDay, "en").map((group) => group.name)).toEqual(["Every day"]);
    const closedFriday = setDays(everyDay, [5], { open: false, start: "09:00", end: "17:00" });
    expect(closedFriday).toHaveLength(6);
    expect(dayGroups(closedFriday, "en").map((group) => [group.name, group.open])).toEqual([["Saturday to Thursday", true], ["Friday", false]]);
    const late = setDays(closedFriday, [4], { open: true, start: "10:00", end: "23:00" });
    expect(dayGroups(late, "en").map((group) => group.name)).toEqual(["Saturday to Wednesday", "Thursday", "Friday"]);
    expect(late.filter((each) => each.weekday !== 4)).toEqual(closedFriday.filter((each) => each.weekday !== 4));
    expect(weekWords([], "en")).toBe("Closed every day");
  });
});

describe("new setup, numbers typed", () => {
  const memory = () => {
    const held = new Map<string, string>();
    return { getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => { held.set(key, value); }, removeItem: (key: string) => { held.delete(key); }, held };
  };

  it("keeps each box on its own and leaves nothing behind", () => {
    const store = memory();
    const key = typedKey("biz", "page");
    writeTyped(store, key, "delivery", { text: "35", had: [""] });
    writeTyped(store, key, "tables", { text: "9", had: [""] });
    expect(readTyped(store, key, "delivery")).toEqual({ text: "35", had: [""] });
    writeTyped(store, key, "delivery", null);
    expect(readTyped(store, key, "delivery")).toBeNull();
    expect(readTyped(store, key, "tables")?.text).toBe("9");
    writeTyped(store, key, "tables", null);
    expect(store.held.size).toBe(0);
  });

  it("survives a store that holds something else", () => {
    const store = memory();
    store.setItem("k", "not json");
    expect(readTyped(store, "k", "delivery")).toBeNull();
    expect(readTyped(null, "k", "delivery")).toBeNull();
  });

  it("takes a table count from 1 to 500, in Arabic digits too, and empty as any", () => {
    expect(tableCountOf("12")).toBe(12);
    expect(tableCountOf("١٢")).toBe(12);
    expect(tableCountOf("")).toBeNull();
    expect(tableCountOf("0")).toBeUndefined();
    expect(tableCountOf("501")).toBeUndefined();
  });
});

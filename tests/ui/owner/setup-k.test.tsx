import { describe, expect, it } from "vitest";
import { toCatalogPayload, type CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { validateCatalogInputForLanguage } from "@/workers/phase1-foundation/src/domain/catalog-validation";
import { resumeSchema } from "@/workers/phase1-foundation/src/domain/onboarding-progress";
import { SETUP_HAND_MAX, SETUP_MOVED_MAX } from "@/workers/phase1-foundation/src/domain/setup-screens";
import { prepMinutesOf } from "@/workers/phase1-foundation/src/domain/prep-time";
import { addList, readList } from "@/apps/owner/screens/setup/screens/menu-model";
import { confirmTimes, groupNote, groupsOf, moveSection, NO_MEMORY, ownTimes, setGroup, setItem, withHand, withMoved } from "@/apps/owner/screens/setup/screens/times-model";

const empty = (): CatalogDraft => ({ categories: [], products: [], revision: 0 }) as unknown as CatalogDraft;
const menu = () => addList(empty(), readList("Coffee:\nLatte 55\nMocha 70\nCold drinks:\nIced latte 60\nBakery:\nButter croissant 52\nSweets:\nCheesecake 120\nBreakfast:\nShakshuka 140\nCheese plate 160"), "en");
/** The Worker's own check, on what a save really sends. */
const accepted = (draft: CatalogDraft) => () => validateCatalogInputForLanguage(toCatalogPayload(draft) as never, "en");
const rows = (draft: CatalogDraft, memory = NO_MEMORY) => groupsOf(draft, memory);
const of = (draft: CatalogDraft, group: string) => rows(draft).find((row) => row.group === group)!;
const times = (draft: CatalogDraft) => Object.fromEntries(draft.products.map((product) => [product.title.en, prepMinutesOf(product.details)]));

describe("new setup, time to make: the groups", () => {
  it("puts sections into groups by name, each with its starting time", () => {
    expect(rows(menu()).map((row) => [row.group, row.minutes, groupNote(row, "en")])).toEqual([
      ["drinks", 10, "Coffee, Cold drinks"], ["ready", 10, "Bakery, Sweets"], ["kitchen", 20, "Breakfast"],
    ]);
  });

  it("starts big dishes at 25 minutes", () => {
    const draft = addList(empty(), readList("Pizza:\nMargherita 150"), "en");
    expect(rows(draft).map((row) => [row.group, row.minutes])).toEqual([["big", 25]]);
  });

  it("reads the items when a section's name says nothing, and knows pancakes are not cake", () => {
    const draft = addList(empty(), readList("Favourites:\nLatte 55\nCappuccino 60\nPancakes:\nNutella 90\nPizza:\nMargherita 150\nSteaks:\nRibeye 400"), "en");
    expect(rows(draft).map((row) => [row.group, row.sections.map((section) => section.title.en)])).toEqual([
      ["drinks", ["Favourites"]], ["kitchen", ["Pancakes"]], ["big", ["Pizza", "Steaks"]],
    ]);
  });

  it("says what a group is when its section names only repeat its name", () => {
    const draft = addList(empty(), readList("Drinks:\nLemonade 40"), "en");
    expect(groupNote(rows(draft)[0]!, "en")).toBe("Made when ordered");
  });
});

describe("new setup, time to make: what is written", () => {
  it("writes nothing until a time is pressed or the times are called right", () => {
    const draft = menu();
    expect(Object.values(times(draft)).every((time) => time === null)).toBe(true);
    const after = confirmTimes(rows(draft))(draft);
    expect(times(after)).toMatchObject({ Latte: 10, "Iced latte": 10, "Butter croissant": 10, Cheesecake: 10, Shakshuka: 20 });
    expect(accepted(after)).not.toThrow();
    expect(confirmTimes(rows(after))(after)).toBe(after);
  });

  it("gives a group's new time to its items, and again on a newer menu changes nothing", () => {
    const draft = menu();
    const change = setGroup(of(draft, "drinks"), 15);
    const after = change(draft);
    expect(times(after)).toMatchObject({ Latte: 15, "Iced latte": 15, "Butter croissant": null });
    expect(change(after)).toBe(after);
    expect(of(after, "drinks").minutes).toBe(15);
  });

  it("keeps one longer item apart from its group, also when the group's time changes", () => {
    const draft = menu();
    const plate = draft.products.find((product) => product.title.en === "Cheese plate")!;
    const given = setItem(of(draft, "kitchen"), plate.id, 30)(draft);
    expect(times(given)).toMatchObject({ Shakshuka: 20, "Cheese plate": 30 });
    expect(of(given, "kitchen").minutes).toBe(20);
    expect(ownTimes(rows(given)).map((own) => [own.item.title.en, own.minutes])).toEqual([["Cheese plate", 30]]);
    // a group's time that passes it still leaves it alone
    const raised = setGroup(of(given, "kitchen"), 45)(given);
    expect(times(raised)).toMatchObject({ Shakshuka: 45, "Cheese plate": 30 });
    expect(accepted(given)).not.toThrow();
  });

  it("never changes an item timed by hand, also once its group reaches the same time", () => {
    const start = confirmTimes(rows(menu()))(menu());
    const plate = start.products.find((product) => product.title.en === "Cheese plate")!;
    const memory = withHand(NO_MEMORY, plate.id, true);
    const given = setItem(of(start, "kitchen"), plate.id, 25)(start);
    const kitchen = (draft: CatalogDraft) => rows(draft, memory).find((row) => row.group === "kitchen")!;
    const same = setGroup(kitchen(given), 25)(given);
    const later = setGroup(kitchen(same), 30)(same);
    expect(times(later)).toMatchObject({ Shakshuka: 30, "Cheese plate": 25 });
    expect(ownTimes(rows(same, memory)).map((own) => own.item.title.en)).toEqual(["Cheese plate"]);
    // put back with its group, it follows again
    const back = setItem(kitchen(later), plate.id, 30)(later);
    expect(times(setGroup(rows(back, withHand(memory, plate.id, false)).find((row) => row.group === "kitchen")!, 45)(back))).toMatchObject({ Shakshuka: 45, "Cheese plate": 45 });
  });

  it("keeps what was moved and timed by hand small enough to save with the setup", () => {
    let memory = NO_MEMORY;
    for (let index = 0; index < 100; index += 1) memory = withHand(withMoved(memory, `setup-${crypto.randomUUID()}`, "kitchen", 20), crypto.randomUUID(), true);
    expect([memory.moved.length, memory.hand.length]).toEqual([SETUP_MOVED_MAX, SETUP_HAND_MAX]);
    const setup = { at: "times", passed: ["page"], later: [], times: memory };
    expect(resumeSchema.parse({ setup })).toEqual({ setup });
    expect(JSON.stringify(setup).length).toBeLessThan(2500);
  });

  it("moves a section to another group and gives its items that group's time", () => {
    const draft = menu();
    const fresh = confirmTimes(rows(draft))(draft);
    const sweets = fresh.categories.find((section) => section.title.en === "Sweets")!;
    const after = moveSection(of(fresh, "ready"), sweets.id, 20)(fresh);
    const moved = rows(after, withMoved(NO_MEMORY, sweets.id, "kitchen", 20));
    expect(times(after)).toMatchObject({ Cheesecake: 20, "Butter croissant": 10 });
    expect(moved.map((row) => [row.group, row.minutes])).toEqual([["drinks", 10], ["ready", 10], ["kitchen", 20]]);
    expect(ownTimes(moved)).toEqual([]);
  });

  it("takes times saved elsewhere over the time this browser remembers", () => {
    const start = menu();
    const draft = setGroup(of(start, "drinks"), 25)(start);
    expect(rows(draft, { ...NO_MEMORY, at: { drinks: 15 } })[0]!.minutes).toBe(25);
  });
});

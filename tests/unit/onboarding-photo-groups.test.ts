// Covers the photo step's grouping (onboarding/photo-groups.ts): the model's tree is accepted only when it is exactly the section's items (each once, no invented id),
// no level offers more than MAX_OPTIONS choices, a single-child group collapses, the deterministic fallback groups by shared words, and the result is cached per section.
import { beforeEach, describe, expect, it } from "vitest";
import { clearGroupCache, fallbackGroups, groupSection, leaves, MAX_OPTIONS, validateGroups, validateLooks, shortLook, type GroupItem, type PhotoNode } from "../../workers/phase1-foundation/src/onboarding/photo-groups";

const item = (id: string, en: string): GroupItem => ({ id, en, label: en });
const cakes = ["Blueberry San Sebastian", "Kinder San Sebastian", "Lotus San Sebastian", "Muffin Chocolate", "Muffin Vanilla", "Tiramisu", "Honey Cake"].map((name, index) => item(`c${index}`, name));
const widest = (nodes: readonly PhotoNode[]): number => Math.max(nodes.length, ...nodes.map((node) => node.kind === "group" ? widest(node.children) : 0));
const group = (label: string, ...children: unknown[]) => ({ label, labelAr: "ar", children });

beforeEach(() => clearGroupCache());

describe("validating the model's grouping", () => {
  it("accepts a tree that holds every item exactly once and keeps its groups", () => {
    const tree = validateGroups([group("San Sebastian cheesecake", "c0", "c1", "c2"), group("muffin", "c3", "c4"), "c5", "c6"], cakes)!;
    expect(tree.map((node) => node.kind)).toEqual(["group", "group", "item", "item"]);
    expect(leaves({ kind: "group", id: "x", label: "", short: "", children: tree }).sort()).toEqual(cakes.map((entry) => entry.id).sort());
    expect(tree[0]).toMatchObject({ short: "San Sebastian cheesecake", label: expect.stringContaining("ar / San Sebastian cheesecake (Blueberry") });
  });

  it("rejects an invented id, a repeated item, a missing item, an empty group, a group without a label and too deep a tree", () => {
    expect(validateGroups(["c0", "c1", "c2", "c3", "c4", "c5", "nope"], cakes)).toBeNull();
    expect(validateGroups(["c0", "c0", "c1", "c2", "c3", "c4", "c5", "c6"], cakes)).toBeNull();
    expect(validateGroups(["c0", "c1", "c2", "c3", "c4", "c5"], cakes)).toBeNull();
    expect(validateGroups([group("empty"), "c0", "c1", "c2", "c3", "c4", "c5", "c6"], cakes)).toBeNull();
    expect(validateGroups([{ children: ["c0", "c1"] }, "c2", "c3", "c4", "c5", "c6"], cakes)).toBeNull();
    expect(validateGroups("c0", cakes)).toBeNull();
    const deep = group("a", group("b", group("c", group("d", group("e", "c0", "c1")))));
    expect(validateGroups([deep, "c2", "c3", "c4", "c5", "c6"], cakes)).toBeNull();
  });

  it("collapses a group of one into its item and accepts the {groups} wrapper", () => {
    const tree = validateGroups({ groups: [group("only tiramisu", "c5"), group("rest", "c0", "c1", "c2", "c3", "c4", "c6")] }, cakes)!;
    expect(tree[0]).toMatchObject({ kind: "item", id: "c5" });
  });

  it("never leaves more than 6 choices in one question: wide levels are split into buckets, at the top and inside a group", () => {
    const many = Array.from({ length: 30 }, (_, index) => item(`m${index}`, `Dish${String.fromCharCode(97 + index)}`));
    const ids = many.map((entry) => entry.id);
    const flat = validateGroups(ids, many)!;
    expect(widest(flat)).toBeLessThanOrEqual(MAX_OPTIONS);
    expect(flat.flatMap(leaves).sort()).toEqual([...ids].sort());
    const nested = validateGroups([group("everything", ...ids)], many)!;
    expect(widest(nested)).toBeLessThanOrEqual(MAX_OPTIONS);
    expect(nested.flatMap(leaves)).toHaveLength(30);
  });
});

describe("the deterministic fallback grouping", () => {
  it("groups by the words the names share, repeated inside a group, and leaves the rest single", () => {
    const tree = fallbackGroups(cakes);
    const sebastian = tree.find((node) => node.kind === "group" && leaves(node).includes("c0"))!;
    expect(leaves(sebastian).sort()).toEqual(["c0", "c1", "c2"]);
    expect(tree.find((node) => node.kind === "group" && leaves(node).includes("c3"))).toBeDefined();
    expect(tree.filter((node) => node.kind === "item").map((node) => node.id)).toEqual(expect.arrayContaining(["c5", "c6"]));
    expect(tree.flatMap(leaves).sort()).toEqual(cakes.map((entry) => entry.id).sort());
  });

  it("splits a section where every name shares a word on the words that are left, within 6 choices", () => {
    const waffles = ["Blueberry", "Kinder", "Nutella", "Lotus", "Caramel", "Chocolate", "Four Season", "Pistachio", "Strawberry"].map((flavour, index) => item(`w${index}`, `${flavour} Waffle`));
    const tree = fallbackGroups(waffles);
    expect(widest(tree)).toBeLessThanOrEqual(MAX_OPTIONS);
    expect(tree.flatMap(leaves).sort()).toEqual(waffles.map((entry) => entry.id).sort());
  });
});

describe("grouping a section once", () => {
  it("uses the model's valid tree, asks once per section even for many calls, and caches by the items", async () => {
    let calls = 0;
    const vision = { groupMenuItems: async () => { calls += 1; return [group("San Sebastian cheesecake", "c0", "c1", "c2"), group("muffin", "c3", "c4"), "c5", "c6"]; } };
    const first = await groupSection(cakes, vision);
    expect(first).toMatchObject({ source: "model", cached: false });
    const second = await groupSection([...cakes].reverse(), vision);
    expect(second).toMatchObject({ source: "model", cached: true });
    expect(calls).toBe(1);
    await groupSection(cakes.map((entry) => ({ ...entry, en: `${entry.en}!` })), vision);
    expect(calls).toBe(2);
  });

  it("falls back to the shared-words grouping when the model answers something invalid, throws, or is absent", async () => {
    for (const vision of [{ groupMenuItems: async () => ["c0", "invented"] }, { groupMenuItems: async () => { throw new Error("down"); } }, {}, undefined]) {
      clearGroupCache();
      const result = await groupSection(cakes, vision);
      expect(result.source).toBe("fallback");
      expect(result.tree.flatMap(leaves)).toHaveLength(cakes.length);
    }
  });
});

describe("the items' visual descriptions", () => {
  const two = [item("x", "Lotus San Sebastian"), item("y", "Tiramisu")];
  it("accepts exactly one non-empty look per item", () => {
    expect([...validateLooks([{ id: "x", look: "burnt-top cheesecake with Lotus crumbs" }, { id: "y", look: "layered coffee dessert dusted with cocoa" }], two)!.keys()]).toEqual(["x", "y"]);
  });
  it("rejects an invented id, a repeated item, a missing item, an empty look, a look over 160 characters and a non-list", () => {
    const ok = { id: "y", look: "layered dessert" };
    expect(validateLooks([{ id: "x", look: "a" }, ok, { id: "nope", look: "a" }], two)).toBeNull();
    expect(validateLooks([{ id: "x", look: "a" }, { id: "x", look: "b" }], two)).toBeNull();
    expect(validateLooks([{ id: "x", look: "a" }], two)).toBeNull();
    expect(validateLooks([{ id: "x", look: "  " }, ok], two)).toBeNull();
    expect(validateLooks([{ id: "x", look: "w".repeat(161) }, ok], two)).toBeNull();
    expect(validateLooks({ items: [] }, two)).toBeNull();
  });
  it("shortens a long look at a word for the label", () => {
    expect(shortLook("short")).toBe("short");
    expect(shortLook("a very long description of a dish ".repeat(5)).length).toBeLessThanOrEqual(75);
  });
  it("is written once per section, put into the labels d1 reads, and cached with the grouping (changed menu description: asked again)", async () => {
    let calls = 0;
    const vision = { groupMenuItems: async () => ["x", "y"], describeMenuItems: async (list: Array<{ id: string }>) => { calls += 1; return list.map((entry) => ({ id: entry.id, look: `look of ${entry.id}` })); } };
    const first = await groupSection(two, vision);
    expect(first.looks.get("x")).toBe("look of x");
    expect(first.tree.map((node) => node.label)).toEqual(["Lotus San Sebastian (look of x)", "Tiramisu (look of y)"]);
    expect((await groupSection(two, vision)).cached).toBe(true);
    expect(calls).toBe(1);
    await groupSection([{ ...two[0]!, about: "كريمة" }, two[1]!], vision);
    expect(calls).toBe(2);
  });
  it("an unusable answer (or none) leaves the names alone and the tree is still built", async () => {
    const bad = await groupSection(two, { groupMenuItems: async () => ["x", "y"], describeMenuItems: async () => [{ id: "x", look: "only one" }] });
    expect(bad.looks.size).toBe(0);
    expect(bad.tree.map((node) => node.label)).toEqual(["Lotus San Sebastian", "Tiramisu"]);
    clearGroupCache();
    expect((await groupSection(two, { groupMenuItems: async () => ["x", "y"], describeMenuItems: async () => { throw new Error("down"); } })).looks.size).toBe(0);
  });
});

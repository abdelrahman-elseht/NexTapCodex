// Covers the photo step's grouping (onboarding/photo-groups.ts): the model's tree is accepted only when it is exactly the section's items (each once, no invented id),
// no level offers more than MAX_OPTIONS choices, a single-child group collapses; the rules group by the words the names share (English and Arabic, normalised) and the model
// only groups what the rules leave single; the result is frozen per section (memory and an optional store) and the rules alone are a valid tree.
import { beforeEach, describe, expect, it } from "vitest";
import { clearGroupCache, groupSection, leaves, MAX_OPTIONS, ruleGroups, validateGroups, type GroupItem, type GroupStore, type PhotoNode } from "../../workers/phase1-foundation/src/onboarding/photo-groups";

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

const treeOf = (nodes: readonly PhotoNode[]) => nodes.map((node) => node.kind === "group" ? [node.short, leaves(node).sort()] : node.id);

describe("the rules: shared words of the names", () => {
  it("group by the words the names share, repeated inside a group, and leave the rest single", () => {
    const tree = ruleGroups(cakes);
    const sebastian = tree.find((node) => node.kind === "group" && leaves(node).includes("c0"))!;
    expect(sebastian).toMatchObject({ short: "San Sebastian" });
    expect(leaves(sebastian).sort()).toEqual(["c0", "c1", "c2"]);
    expect(tree.find((node) => node.kind === "group" && leaves(node).includes("c3"))).toMatchObject({ short: "Muffin" });
    expect(tree.filter((node) => node.kind === "item").map((node) => node.id)).toEqual(expect.arrayContaining(["c5", "c6"]));
    expect(tree.flatMap(leaves).sort()).toEqual(cakes.map((entry) => entry.id).sort());
  });

  it("never heads a group with a flavour word: Chocolate in a muffin and a brookie does not make them a group", () => {
    const tree = ruleGroups([item("a", "Chocolate Brookies"), item("b", "Molten Chocolate"), item("c", "Muffin Chocolate"), item("d", "Muffin Vanilla")]);
    expect(treeOf(tree)).toEqual([["Muffin", ["c", "d"]], "a", "b"]);
  });

  it("groups Arabic names the same way, ignoring marks, hamza and ta marbuta, a plural s and the English or Arabic side of a bilingual name", () => {
    const arabic = [{ id: "a", ar: "وافل فراولة", label: "a" }, { id: "b", ar: "وافِل بلوبيري", label: "b" }, { id: "c", ar: "الوافل بالنوتيلا", label: "c" }, { id: "d", ar: "تيراميسو", label: "d" }];
    expect(treeOf(ruleGroups(arabic))).toEqual([["وافل", ["a", "b", "c"]], "d"]);
    const mixed = [{ id: "a", en: "Strawberry Waffle", ar: "وافل فراولة", label: "a" }, { id: "b", en: "Lotus Waffles", label: "b" }, { id: "c", ar: "وافل لوتس", label: "c" }, { id: "d", ar: "وافل كراميل", label: "d" }];
    expect(treeOf(ruleGroups(mixed))).toEqual([["وافل", ["a", "c", "d"]], "b"]);
    const english = [{ id: "a", en: "Strawberry Waffle", ar: "وافل فراولة", label: "a" }, { id: "b", en: "Lotus Waffles", label: "b" }, { id: "c", en: "Tiramisu", label: "c" }];
    expect(treeOf(ruleGroups(english))).toEqual([["Waffle", ["a", "b"]], "c"]);
  });

  it("gives the same groups whatever order the items come in", () => {
    const groups = (list: GroupItem[]) => treeOf(ruleGroups(list)).filter(Array.isArray).sort();
    expect(groups([...cakes].reverse())).toEqual(groups(cakes));
  });
});

describe("grouping a section once", () => {
  const sebastian = (nodes: readonly PhotoNode[]) => nodes.find((node) => node.kind === "group" && leaves(node).includes("c0"));

  it("splits a section where every name shares a word on the words that are left, within 6 choices", async () => {
    const waffles = ["Blueberry", "Kinder", "Nutella", "Lotus", "Caramel", "Chocolate", "Four Season", "Pistachio", "Strawberry"].map((flavour, index) => item(`w${index}`, `${flavour} Waffle`));
    const { tree, source } = await groupSection(waffles, undefined);
    expect(source).toBe("rules");
    expect(widest(tree)).toBeLessThanOrEqual(MAX_OPTIONS);
    expect(tree.flatMap(leaves).sort()).toEqual(waffles.map((entry) => entry.id).sort());
  });

  it("asks the model only about the items the rules left single, keeps the rules' groups, and adds the model's groups", async () => {
    const asked: string[][] = [];
    const vision = { groupMenuItems: async (list: Array<{ id: string }>) => { asked.push(list.map((entry) => entry.id)); return [group("layered desserts", "c5", "c6")]; } };
    const { tree, source } = await groupSection(cakes, vision);
    expect(asked).toEqual([["c5", "c6"]]);
    expect(source).toBe("model");
    expect(sebastian(tree)).toMatchObject({ short: "San Sebastian" });
    expect(tree.find((node) => node.kind === "group" && leaves(node).includes("c5"))).toMatchObject({ short: "layered desserts" });
    expect(tree.flatMap(leaves).sort()).toEqual(cakes.map((entry) => entry.id).sort());
  });

  it("freezes the tree per section: asked once for many calls, whatever the order, until the items change", async () => {
    let calls = 0;
    const vision = { groupMenuItems: async () => { calls += 1; return [group("layered desserts", "c5", "c6")]; } };
    const first = await groupSection(cakes, vision);
    expect(first.cached).toBe(false);
    const second = await groupSection([...cakes].reverse(), vision);
    expect(second.cached).toBe(true);
    expect(second.tree).toEqual(first.tree);
    expect(calls).toBe(1);
    await groupSection(cakes.map((entry) => ({ ...entry, en: `${entry.en}!` })), vision);
    expect(calls).toBe(2);
  });

  it("with a store, the model's raw answer is kept: a fresh isolate (empty cache) gives the same tree without asking again", async () => {
    const kept = new Map<string, string>();
    const store: GroupStore = { get: async (key) => kept.get(key) ?? null, put: async (key, value) => { kept.set(key, value); } };
    let calls = 0;
    const first = await groupSection(cakes, { groupMenuItems: async () => { calls += 1; return [group("layered desserts", "c5", "c6")]; } }, store);
    expect(kept.size).toBe(1);
    clearGroupCache();
    const again = await groupSection(cakes, { groupMenuItems: async () => { calls += 1; return [group("something else", "c6", "c5")]; } }, store);
    expect(calls).toBe(1);
    expect(again.tree).toEqual(first.tree);
    kept.set([...kept.keys()][0]!, "not json");
    clearGroupCache();
    expect((await groupSection(cakes, { groupMenuItems: async () => { calls += 1; return [group("layered desserts", "c5", "c6")]; } }, store)).source).toBe("model");
    expect(calls).toBe(2);
  });

  it("the rules alone are a valid tree when the model answers something invalid, throws, is absent, or the store fails", async () => {
    const broken: GroupStore = { get: async () => { throw new Error("kv"); }, put: async () => { throw new Error("kv"); } };
    for (const [vision, store] of [[{ groupMenuItems: async () => ["c5", "invented"] }, undefined], [{ groupMenuItems: async () => { throw new Error("down"); } }, undefined], [{}, undefined], [undefined, undefined], [{ groupMenuItems: async () => [group("layered", "c5", "c6")] }, broken]] as const) {
      clearGroupCache();
      const result = await groupSection(cakes, vision, store);
      expect(result.tree.flatMap(leaves).sort()).toEqual(cakes.map((entry) => entry.id).sort());
      expect(sebastian(result.tree)).toMatchObject({ short: "San Sebastian" });
    }
    clearGroupCache();
    expect((await groupSection(cakes, { groupMenuItems: async () => ["c5", "invented"] })).source).toBe("rules");
  });
});

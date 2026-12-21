// Covers the description fallback's matching (onboarding/photo-tree.ts matchDescription): the option whose own words the description mentions, only when exactly one option has such words in it;
// a level where "none of these" leads only softly still offers the best group's items as candidates; and the second opinion's answer parser (bot/openrouter-parse.ts parsePhotoChoice).
import { describe, expect, it } from "vitest";
import { matchDescription, resolveTree, levelQuestion } from "../../workers/phase1-foundation/src/onboarding/photo-tree";
import type { PhotoNode } from "../../workers/phase1-foundation/src/onboarding/photo-groups";
import { parsePhotoChoice } from "../../workers/phase1-foundation/src/bot/openrouter-parse";
import type { ClosedQuestion } from "../../workers/phase1-foundation/src/bot/models";

const options = [{ id: "a", text: "Nutella Waffle" }, { id: "b", text: "Lotus Waffle" }, { id: "c", text: "Strawberry Waffle" }];

describe("matching a photo's description to 2 or 3 labels", () => {
  it("picks the one option whose own word (not the shared 'waffle') is in the description, also by a plain-words alias", () => {
    expect(matchDescription("A waffle topped with fresh strawberries and cream", options)).toBe("c");
    expect(matchDescription("A waffle with a chocolate hazelnut spread", options)).toBe("a");
    expect(matchDescription("Waffle with biscoff crumbs", options)).toBe("b");
  });

  it("says nothing when no own word is mentioned or when two options' words are", () => {
    expect(matchDescription("A golden waffle on a plate", options)).toBeNull();
    expect(matchDescription("A waffle with strawberries and hazelnut spread", options)).toBeNull();
  });
});

describe("a level where none of these leads", () => {
  const item = (id: string): PhotoNode => ({ kind: "item", id, label: id, short: id });
  const tree: PhotoNode[] = [{ kind: "group", id: "g1", label: "Cakes", short: "Cakes", children: [item("a"), item("b")] }, { kind: "group", id: "g2", label: "Drinks", short: "Drinks", children: [item("c"), item("d")] }];
  const walk = (ranked: Array<[string, number]>) => {
    const question = levelQuestion(tree, "menu item");
    const answer = { questionId: question.id, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) };
    return resolveTree(tree, question, answer, { photo: async (questions) => questions.map((entry) => ({ questionId: entry.id, ranked: [{ optionId: "item:a", confidence: 0.4 }, { optionId: "item:b", confidence: 0.3 }] })) }, "menu item");
  };

  it("under 0.6 goes on into the best real group only to offer its items as candidates (never a suggestion)", async () => {
    const outcome = await walk([["none", 0.5], ["group:g1", 0.4], ["group:g2", 0.05]]);
    expect(outcome).toMatchObject({ kind: "suggest", ids: ["a", "b"] });
    expect(outcome.kind === "suggest" && (outcome.best?.confidence ?? 0) < 0.5).toBe(true);
  });

  it("at 0.6 or more and four times the best real option is a plain rejection with no candidates; under four times it walks on for candidates only (HO_0026, honey cake: none 0.71 against 0.23)", async () => {
    const outcome = await walk([["none", 0.65], ["group:g1", 0.15]]);
    expect(outcome).toMatchObject({ kind: "suggest", ids: [] });
    const honey = await walk([["none", 0.71], ["group:g1", 0.23]]);
    expect(honey).toMatchObject({ kind: "suggest", ids: ["a", "b"], contenders: [] });
    expect(honey.kind === "suggest" && (honey.best?.confidence ?? 0) < 0.5).toBe(true);
    // the clear-lead rule never decides "none of these" (held-out run: it threw away sure levels above): only the fixed gate does
    expect(await walk([["none", 0.8], ["group:g1", 0.1]])).toMatchObject({ kind: "suggest", ids: [] });
    expect(await walk([["none", 0.9], ["group:g1", 0.05]])).toEqual({ kind: "none" });
  });
});

describe("inside a group, \"none\" and \"can't tell which\" (held-out run 2026-12-21: HO_0017, HO_0018, HO_0032)", () => {
  const item = (id: string): PhotoNode => ({ kind: "item", id, label: id, short: id });
  const cakes: PhotoNode = { kind: "group", id: "r1", label: "San Sebastian cheesecakes", short: "a San Sebastian cheesecake", children: [item("kinder"), item("lotus"), item("blueberry")] };
  const waffles: PhotoNode = { kind: "group", id: "m3", label: "Waffles", short: "a waffle", children: [item("kinder-w"), item("nutella-w"), item("lotus-w"),
    { kind: "group", id: "m2", label: "Fruit waffles", short: "a fruit waffle", children: [item("strawberry-w"), item("blueberry-w")] }] };
  const tree: PhotoNode[] = [cakes, waffles, item("honey")];
  const walk = (root: Array<[string, number]>, levels: Record<string, Array<[string, number]>>) => {
    const question = levelQuestion(tree, "menu item");
    const answer = { questionId: question.id, ranked: root.map(([optionId, confidence]) => ({ optionId, confidence })) };
    return resolveTree(tree, question, answer, { photo: async (questions) => questions.map((entry) => ({ questionId: entry.id, ranked: (levels[entry.id] ?? []).map(([optionId, confidence]) => ({ optionId, confidence })) })) }, "menu item");
  };

  it("asks a group's level with \"can't tell which\" and \"a different dish\", the root with \"none of these\" only", () => {
    expect(levelQuestion(tree, "menu item").options.map((option) => option.id)).toEqual(["group:r1", "group:m3", "item:honey", "none"]);
    const inside = levelQuestion(cakes.kind === "group" ? cakes.children : [], "menu item", cakes as Extract<PhotoNode, { kind: "group" }>);
    expect(inside.options.map((option) => option.id)).toEqual(["item:kinder", "item:lotus", "item:blueberry", "cannot_tell", "none"]);
    expect(inside.options.at(-2)!.label).toContain("can't tell which");
  });

  it("\"can't tell which\" keeps the group's items as candidates and is never automatic", async () => {
    const outcome = await walk([["group:r1", 0.95]], { "pick:r1": [["cannot_tell", 0.95], ["item:kinder", 0.03]] });
    expect(outcome).toMatchObject({ kind: "suggest", ids: ["kinder", "lotus", "blueberry"], group: { id: "r1" } });
    expect(outcome.kind === "suggest" && outcome.best).toBeFalsy();
  });

  it("a sure \"none\" under a sure group keeps the group's items as candidates (Basque: none 0.84 under 0.95), and the clear lead never decides it", async () => {
    const decided = await walk([["group:r1", 0.95]], { "pick:r1": [["none", 0.96], ["item:kinder", 0.02]] });
    expect(decided).toMatchObject({ kind: "suggest", ids: ["kinder", "lotus", "blueberry"] });
    const basque = await walk([["group:r1", 0.95]], { "pick:r1": [["none", 0.84], ["item:kinder", 0.07], ["item:lotus", 0.04]] });
    expect(basque).toMatchObject({ kind: "suggest" });
    expect(basque.kind === "suggest" && basque.ids).toEqual(expect.arrayContaining(["kinder", "lotus"]));
    expect(basque.kind === "suggest" && (basque.best?.confidence ?? 0) < 0.5).toBe(true);
  });

  it("a close second group is asked in the same call even when the level decided, and its items are offered (Cappuccino under a sure latte family, eval59 runs 14 and 15)", async () => {
    const asked: string[][] = [];
    const question = levelQuestion(tree, "menu item");
    const answer = { questionId: question.id, ranked: [{ optionId: "group:r1", confidence: 0.75 }, { optionId: "group:m3", confidence: 0.24 }] };
    const levels: Record<string, Array<[string, number]>> = { "pick:r1": [["item:kinder", 0.5], ["item:lotus", 0.4]], "rival:m3": [["item:nutella-w", 0.7], ["item:kinder-w", 0.2]] };
    const outcome = await resolveTree(tree, question, answer, { photo: async (questions) => { asked.push(questions.map((entry) => entry.id)); return questions.map((entry) => ({ questionId: entry.id, ranked: (levels[entry.id] ?? []).map(([optionId, confidence]) => ({ optionId, confidence })) })); } }, "menu item");
    expect(asked).toEqual([["pick:r1", "rival:m3"]]);
    expect(outcome.kind === "suggest" && outcome.rivals).toEqual(["nutella-w", "kinder-w"]);
  });

  it("a rival group's decided item is suggested first when the picked group decides nothing, and never automatic (IMG_0047 run 22: Cheese Cake 0.96 in the rival, none in the group)", async () => {
    const question = levelQuestion(tree, "menu item");
    const answer = { questionId: question.id, ranked: [{ optionId: "group:r1", confidence: 0.8 }, { optionId: "group:m3", confidence: 0.13 }] };
    const ask = (levels: Record<string, Array<[string, number]>>) => ({ photo: async (questions: ClosedQuestion[]) => questions.map((entry) => ({ questionId: entry.id, ranked: (levels[entry.id] ?? []).map(([optionId, confidence]) => ({ optionId, confidence })) })) });
    const sure = await resolveTree(tree, question, answer, ask({ "pick:r1": [["none", 0.9], ["item:kinder", 0.05]], "rival:m3": [["item:nutella-w", 0.96], ["item:kinder-w", 0.02]] }), "menu item");
    expect(sure).toMatchObject({ kind: "suggest", best: { id: "nutella-w", confidence: 0.96 } });
    expect(sure.kind === "suggest" && sure.leaf).toBeFalsy();
    // an unsure rival answer changes nothing: still only offered
    const unsure = await resolveTree(tree, question, answer, ask({ "pick:r1": [["none", 0.9], ["item:kinder", 0.05]], "rival:m3": [["item:nutella-w", 0.6], ["item:kinder-w", 0.35]] }), "menu item");
    expect(unsure.kind === "suggest" && unsure.best).toBeFalsy();
    // the picked group's own decided item wins over the rival
    const own = await resolveTree(tree, question, { ...answer, ranked: [{ optionId: "group:r1", confidence: 0.6 }, { optionId: "group:m3", confidence: 0.3 }] }, ask({ "pick:r1": [["item:kinder", 0.97], ["item:lotus", 0.01]], "rival:m3": [["item:nutella-w", 0.96]] }), "menu item");
    expect(own.kind === "suggest" && own.best?.id).toBe("kinder");
  });

  it("asks the best other group even when \"none\" ranks between, and down to 0.12 (IMG_0032: none between the latte family and Cappuccino's group; IMG_0047 at 0.13)", async () => {
    const asked: string[][] = [];
    const question = levelQuestion(tree, "menu item");
    const answer = { questionId: question.id, ranked: [{ optionId: "group:r1", confidence: 0.5 }, { optionId: "none", confidence: 0.3 }, { optionId: "group:m3", confidence: 0.13 }] };
    await resolveTree(tree, question, answer, { photo: async (questions) => { asked.push(questions.map((entry) => entry.id)); return questions.map((entry) => ({ questionId: entry.id, ranked: [] })); } }, "menu item");
    expect(asked[0]).toEqual(["pick:r1", "rival:m3"]);
  });

  it("\"none\" leading inside a group walks on into the best sub-group to offer its items (HO_0032: none 0.73, fruit waffles 0.25)", async () => {
    const outcome = await walk([["group:m3", 0.64], ["none", 0.36]], { "pick:m3": [["none", 0.73], ["group:m2", 0.25]], "pick:m2": [["item:strawberry-w", 0.6], ["item:blueberry-w", 0.3]] });
    expect(outcome).toMatchObject({ kind: "suggest" });
    expect(outcome.kind === "suggest" && outcome.ids[0]).toBe("strawberry-w");
  });
});

describe("the second opinion's answer", () => {
  it("is the chosen position and the confidence, 0 meaning none of the options", () => {
    expect(parsePhotoChoice({ choice: 2, confidence: 0.9 }, 3)).toEqual({ index: 1, confidence: 0.9 });
    expect(parsePhotoChoice({ choice: 0, confidence: 0.8 }, 3)).toEqual({ index: null, confidence: 0.8 });
  });

  it("is unusable when the choice is outside the list or not a whole number, and a missing confidence counts as none", () => {
    expect(parsePhotoChoice({ choice: 4, confidence: 0.9 }, 3)).toBeNull();
    expect(parsePhotoChoice({ choice: 1.5, confidence: 0.9 }, 3)).toBeNull();
    expect(parsePhotoChoice({ choice: "1" }, 3)).toBeNull();
    expect(parsePhotoChoice(null, 3)).toBeNull();
    expect(parsePhotoChoice({ choice: 1 }, 3)).toEqual({ index: 0, confidence: 0 });
  });
});

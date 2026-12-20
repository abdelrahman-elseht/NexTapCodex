// Covers the shared closed-choice layer (src/bot/item-choice.ts, guardVerdict and per-question gates in models.ts): the
// two-step section-then-item choice with its fallbacks, and the guard's three-way verdict. Model-free; the bot and the
// onboarding reader are covered where they use it.
import { describe, expect, it } from "vitest";
import { gate, guardVerdict, type ClosedAnswer, type ClosedQuestion } from "../../workers/phase1-foundation/src/bot/models";
import { itemQuestion, sectionQuestion } from "../../workers/phase1-foundation/src/bot/questions";
import { UNLISTED_SECTION, planItemChoice, resolveItem } from "../../workers/phase1-foundation/src/bot/item-choice";
import type { MenuMap, SearchItem } from "../../workers/phase1-foundation/src/bot/item-search";

const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
const kit = { section: sectionQuestion, item: itemQuestion };
/** A name the search can tell apart from its neighbours (digits are ignored by the search), e.g. "bakqz". */
const name = (prefix: string, index: number) => `${prefix}${String.fromCharCode(97 + Math.floor(index / 26))}${String.fromCharCode(97 + index % 26)}`;
const items = (prefix: string, count: number, sectionId?: string): SearchItem[] => Array.from({ length: count }, (_, index) => ({
  id: `${prefix}${index}`, title: { en: name(prefix, index) }, priceMinor: 1000, ...(sectionId ? { sectionIds: [sectionId] } : {}) }));
const menu: MenuMap = { sections: [{ id: "hot", title: { en: "Hot" } }, { id: "bakery", title: { en: "Bakery" } }],
  items: [...items("h", 40, "hot"), ...items("b", 40, "bakery"), ...items("x", 2)] };

describe("per-question gate and the guard verdict", () => {
  const options = [{ id: "a", label: "" }, { id: "b", label: "" }];
  const ranked = answer("q", ["a", 0.7], ["b", 0.1]);

  it("honours a question's own gate and keeps the default without one", () => {
    expect(gate({ id: "q", prompt: "", options }, ranked)).toEqual({ decided: false, candidates: ["a"] });
    expect(gate({ id: "q", prompt: "", options, gate: { minConfidence: 0.6, minMargin: 0.5 } }, ranked)).toEqual({ decided: true, optionId: "a" });
    expect(gate({ id: "q", prompt: "", options, gate: { minConfidence: 0.6, minMargin: 0.7 } }, ranked)).toEqual({ decided: false, candidates: ["a"] });
    expect(gate({ id: "q", prompt: "", options, gate: { minConfidence: 0.95, minMargin: 0 } }, answer("q", ["a", 0.9]))).toEqual({ decided: false, candidates: ["a"] });
  });

  it("refuses only when a bad option passes the gate; ok when the ok option passes; anything else is unsure", () => {
    const guard: ClosedQuestion = { id: "guard", prompt: "", options: ["normal", "off_topic", "change_bot", "unclear"].map((id) => ({ id, label: "" })) };
    const verdict = (...entries: Array<[string, number]>) => guardVerdict(guard, answer("guard", ...entries), "normal");
    expect(verdict(["normal", 0.95], ["off_topic", 0.02])).toEqual({ verdict: "ok" });
    expect(verdict(["off_topic", 0.92], ["normal", 0.05])).toEqual({ verdict: "refused", reason: "off_topic" });
    expect(verdict(["normal", 0.82], ["off_topic", 0.1])).toEqual({ verdict: "unsure" }); // "الكرواسون خلص" scored 0.82 live
    expect(verdict(["off_topic", 0.5], ["normal", 0.45])).toEqual({ verdict: "unsure" });
    expect(verdict(["unclear", 0.95])).toEqual({ verdict: "unsure" });
    expect(guardVerdict(guard, undefined, "normal")).toEqual({ verdict: "unsure" });
  });
});

describe("two-step item choice", () => {
  it("stays one question over the nearest items when the menu fits one list or has fewer than two sections", () => {
    const small = planItemChoice({ sections: menu.sections, items: menu.items.slice(0, 10) }, "h 3", kit, { limit: 15, eager: true });
    expect(small.first.map((question) => question.id)).toEqual(["item"]);
    const oneSection = planItemChoice({ sections: [menu.sections[0]!], items: items("h", 30, "hot") }, "", kit, { limit: 15, eager: true });
    expect(oneSection.first.map((question) => question.id)).toEqual(["item"]);
  });

  it("asks the section in the first call, then only that section's items", async () => {
    const plan = planItemChoice(menu, name("b", 31), kit, { limit: 15, eager: true });
    expect(plan.first.map((question) => question.id)).toEqual(["section", "item"]);
    // Two listed sections plus the pseudo-section for the two items in none.
    expect(plan.sectionQ?.options.map((option) => option.id)).toEqual(["section:hot", "section:bakery", `section:${UNLISTED_SECTION}`, "none", "unclear"]);
    const asked: ClosedQuestion[][] = [];
    const choice = await resolveItem(plan, [answer("section", ["section:bakery", 0.93])], async (questions) => {
      asked.push(questions);
      return [answer("item", ["item:b31", 0.95])];
    });
    expect(choice).toEqual({ kind: "item", id: "b31" });
    expect(asked).toHaveLength(1);
    const options = asked[0]![0]!.options.map((option) => option.id);
    expect(options).toHaveLength(15 + 2);
    expect(options[0]).toBe("item:b31");
    expect(options.filter((id) => id.startsWith("item:h"))).toEqual([]);
  });

  it("falls back to the nearest-items answer from the first call when the section does not decide, with no extra call", async () => {
    const plan = planItemChoice(menu, "h 3", kit, { limit: 15, eager: true });
    const never = async () => { throw new Error("no second call expected"); };
    expect(await resolveItem(plan, [answer("section", ["section:hot", 0.6], ["section:bakery", 0.5]), answer("item", ["item:h3", 0.94])], never)).toEqual({ kind: "item", id: "h3" });
    expect(await resolveItem(plan, [answer("section", ["unclear", 0.95]), answer("item", ["item:h3", 0.5], ["item:h4", 0.4])], never))
      .toEqual({ kind: "candidates", ids: ["h3", "h4"], best: { id: "h3", confidence: 0.5 } });
  });

  it("falls back to the nearest items when the chosen section's own question says none, and answers none when no section fits", async () => {
    const plan = planItemChoice(menu, "h 3", kit, { limit: 15, eager: true });
    const flatAnswer = answer("item", ["item:h3", 0.95]);
    expect(await resolveItem(plan, [answer("section", ["section:bakery", 0.95]), flatAnswer], async () => [answer("item", ["none", 0.95])])).toEqual({ kind: "item", id: "h3" });
    expect(await resolveItem(plan, [answer("section", ["none", 0.95]), flatAnswer], async () => { throw new Error("no call expected"); })).toEqual({ kind: "none" });
  });

  it("asks the fallback list only when needed for a voice-style plan (not eager) and returns candidates when the model is down", async () => {
    const plan = planItemChoice(menu, undefined, kit, { limit: 60, eager: false });
    expect(plan.first.map((question) => question.id)).toEqual(["section"]);
    const asked: string[][] = [];
    const choice = await resolveItem(plan, [answer("section", ["unclear", 0.9])], async (questions) => { asked.push(questions.map((question) => question.id)); return [answer("item", ["item:h2", 0.9])]; });
    expect(choice).toEqual({ kind: "item", id: "h2" });
    expect(asked).toEqual([["item"]]);
    expect(await resolveItem(plan, [answer("section", ["section:hot", 0.9])], async () => null)).toEqual({ kind: "candidates", ids: [] });
  });

  it("reaches an item far past the single-list cap through its section, and several stays several", async () => {
    const plan = planItemChoice(menu, undefined, kit, { limit: 60, eager: false });
    const choice = await resolveItem(plan, [answer("section", ["section:bakery", 0.95])], async (questions) => {
      expect(questions[0]!.options.some((option) => option.id === "item:b39")).toBe(true); // the 80th item in menu order
      return [answer("item", ["item:b39", 0.97])];
    });
    expect(choice).toEqual({ kind: "item", id: "b39" });
    expect(await resolveItem(plan, [answer("section", ["section:bakery", 0.95])], async () => [answer("item", ["several", 0.96])])).toEqual({ kind: "several" });
  });

  it("decides the section at 0.5 with a 0.2 lead (its own gate) while the item step keeps 0.85", async () => {
    const plan = planItemChoice(menu, name("b", 5), kit, { limit: 15, eager: true });
    expect(plan.sectionQ?.gate).toEqual({ minConfidence: 0.5, minMargin: 0.2 });
    expect(plan.flat.gate).toBeUndefined();
    const asked: ClosedQuestion[][] = [];
    const ask = async (questions: ClosedQuestion[]) => { asked.push(questions); return [answer("item", ["item:b5", 0.9])]; };
    expect(await resolveItem(plan, [answer("section", ["section:bakery", 0.6], ["section:hot", 0.3])], ask)).toEqual({ kind: "item", id: "b5" });
    expect(asked).toHaveLength(1);
    // Under 0.5, or leading by under 0.2: not decided, so the first call's nearest-items answer is used with no second call.
    for (const sectionAnswer of [answer("section", ["section:bakery", 0.45]), answer("section", ["section:bakery", 0.6], ["section:hot", 0.5])]) {
      expect(await resolveItem(plan, [sectionAnswer, answer("item", ["item:b5", 0.7])], ask)).toMatchObject({ kind: "candidates", best: { id: "b5" } });
    }
    expect(asked).toHaveLength(1);
  });

  it("pads lone candidates to three when none or several tops an undecided item question, but not when none is decided", async () => {
    const plan = planItemChoice({ sections: [], items: items("c", 5) }, name("c", 2), kit, { limit: 15, eager: true });
    const near = (await resolveItem(plan, [answer("item", ["none", 0.55], ["item:c2", 0.3], ["item:c4", 0.1])], async () => null)) as { ids: string[] };
    expect(near.ids).toEqual(["c2", "c4", "c0"]); // the one candidate, the next ranked item, then the question's nearest
    const lone = await resolveItem(plan, [answer("item", ["several", 0.6], ["item:c3", 0.25])], async () => null);
    expect(lone).toMatchObject({ kind: "candidates" });
    expect((lone as { ids: string[] }).ids).toHaveLength(3);
    expect((lone as { ids: string[] }).ids[0]).toBe("c3");
    expect(await resolveItem(plan, [answer("item", ["none", 0.95])], async () => null)).toEqual({ kind: "none" });
    // two real candidates already: left as they are
    expect(await resolveItem(plan, [answer("item", ["item:c1", 0.6], ["item:c2", 0.5])], async () => null)).toMatchObject({ ids: ["c1", "c2"] });
  });

  it("offers at most 40 sections", () => {
    const many: MenuMap = { sections: Array.from({ length: 50 }, (_, index) => ({ id: `s${index}`, title: { en: `S${index}` } })),
      items: Array.from({ length: 100 }, (_, index) => ({ id: `i${index}`, title: { en: `I${index}` }, priceMinor: null, sectionIds: [`s${index % 50}`] })) };
    const plan = planItemChoice(many, "", kit, { limit: 15, eager: true });
    expect(plan.sectionQ?.options.filter((option) => option.id.startsWith("section:"))).toHaveLength(40);
  });
});

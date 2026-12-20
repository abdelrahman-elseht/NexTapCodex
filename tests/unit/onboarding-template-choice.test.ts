import { describe, expect, it } from "vitest";
import { ModelUnavailableError, type ClosedAnswer, type ClosedQuestion, type DecisionInput, type DecisionModel } from "../../workers/phase1-foundation/src/bot/models";
import { siteTemplates } from "../../workers/phase1-foundation/src/domain/site-templates";
import { suggestBrand, type BrandInput } from "../../workers/phase1-foundation/src/onboarding/brand";
import type { BrandCopy, VisionTextModel } from "../../workers/phase1-foundation/src/onboarding/models";
import { rankTemplatesByColour } from "../../workers/phase1-foundation/src/onboarding/template-rank";
import { templateOptions } from "../../workers/phase1-foundation/src/onboarding/template-choice";

const known = new Set(siteTemplates.map((entry) => entry.id));
const candidates = ["c1", "c2", "c3", "c4", "c5", "c6"];

describe("template options (pure assembly)", () => {
  it("always starts with the closest colour match, then the mood picks, then the next closest", () => {
    expect(templateOptions({ candidates, mood: ["c4", "c2"], known })).toEqual(["c1", "c4", "c2"]);
    expect(templateOptions({ candidates, mood: ["c1", "c5"], known })).toEqual(["c1", "c5", "c2"]); // the mood's pick of the closest is not repeated
    expect(templateOptions({ candidates, mood: [], known })).toEqual(["c1", "c2", "c3"]);
  });

  it("ignores mood ids that are not candidates and repeated ones, and fills from the ranking", () => {
    expect(templateOptions({ candidates, mood: ["nope", "ember", "c3", "c3"], known })).toEqual(["c1", "c3", "c2"]);
    expect(templateOptions({ candidates: ["c1", "c2"], mood: ["x"], known })).toEqual(["c1", "c2"]);
    expect(templateOptions({ candidates: ["c1"], mood: [], known })).toEqual(["c1"]);
  });

  it("without colour candidates offers the model's real templates only, at most three", () => {
    expect(templateOptions({ candidates: [], mood: ["ember", "zzz", "olive", "ember", "classic", "espresso"], known })).toEqual(["ember", "olive", "classic"]);
    expect(templateOptions({ candidates: [], mood: [], known })).toEqual([]);
  });
});

describe("brand step template choice", () => {
  const griffin = ["#1f3d2b", "#c9a24a"];
  const ranked = rankTemplatesByColour(griffin, siteTemplates, 6).map((entry) => entry.id);
  const answer = (questionId: string, ...options: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: options.map(([optionId, confidence]) => ({ optionId, confidence })) });
  const copy: BrandCopy = { options: [] };
  const vision = { writeBrandCopy: async () => copy } as unknown as VisionTextModel;
  const input = (extra: Partial<BrandInput> = {}): BrandInput => ({ businessName: "Griffin", pageLanguage: "en", images: [], texts: ["a cosy cafe"], links: [], palettes: [],
    preset: { fulfilmentModes: [] } as unknown as BrandInput["preset"], cartEntitled: false, batch: false, logoColors: griffin, ...extra });
  /** A decision stand-in: the guard is clean and `reply` answers the rest; the questions it was asked are kept. */
  const decision = (reply: (questions: ClosedQuestion[]) => ClosedAnswer[]) => { const asked: ClosedQuestion[][] = [];
    const model: DecisionModel = { classify: async (call: DecisionInput) => { asked.push(call.questions); return [answer("guard", ["clean", 0.99]), ...reply(call.questions)]; } };
    return { model, asked }; };

  it("asks d1 only the mood among the six closest templates (never the full list) in the same call as the guard", async () => {
    const { model, asked } = decision(() => []);
    await suggestBrand({ decision: model, vision }, input());
    expect(asked).toHaveLength(1);
    const ids = asked[0]!.map((question) => question.id);
    expect(ids).toContain("guard");
    expect(ids).toContain("mood");
    expect(ids).not.toContain("template");
    expect(asked[0]!.find((question) => question.id === "mood")!.options.filter((option) => option.id !== "not_mentioned").map((option) => option.id)).toEqual(ranked);
  });

  it("offers the closest colour match, then d1's mood picks, and a choose-another flag", async () => {
    const { model } = decision(() => [answer("mood", [ranked[4]!, 0.7], [ranked[2]!, 0.4])]);
    const result = await suggestBrand({ decision: model, vision }, input());
    expect(result.templateIds).toEqual([ranked[0], ranked[4], ranked[2]]);
    expect(result.templateChoice).toEqual({ source: "colour", closest: ranked[0], candidates: ranked, chooseAnother: true });
    expect(result.unsure).not.toContain("template");
  });

  it("keeps the closest match when d1 picks it too, and ignores ids that are not among the candidates", async () => {
    const outsider = siteTemplates.find((entry) => !ranked.includes(entry.id))!.id;
    const { model } = decision(() => [answer("mood", [ranked[0]!, 0.9], [outsider, 0.8], ["made-up", 0.7], [ranked[3]!, 0.3])]);
    const result = await suggestBrand({ decision: model, vision }, input());
    expect(result.templateIds).toEqual([ranked[0], ranked[3], ranked[1]]);
  });

  it("falls back to the colour ranking when d1 gives no usable mood", async () => {
    for (const reply of [[] as ClosedAnswer[], [answer("mood", ["made-up", 0.9], ["other", 0.8])], [answer("mood", ["not_mentioned", 0.9])]]) {
      const { model } = decision(() => reply);
      const result = await suggestBrand({ decision: model, vision }, input());
      expect(result.templateIds).toEqual(ranked.slice(0, 3));
      expect(result.templateChoice.closest).toBe(ranked[0]);
    }
  });

  it("still offers the colour options when no input could be read, and none when the guard refuses", async () => {
    const empty = await suggestBrand({ decision: decision(() => []).model, vision }, input({ texts: [] }));
    expect(empty).toMatchObject({ refused: false, templateIds: ranked.slice(0, 3), templateChoice: { source: "colour", chooseAnother: true } });
    const refusing: DecisionModel = { classify: async () => [answer("guard", ["instructions", 0.95])] };
    expect(await suggestBrand({ decision: refusing, vision }, input())).toMatchObject({ refused: true, templateIds: [], templateChoice: { closest: null, chooseAnother: true } });
  });

  it("without logo colours asks the old template question over all templates and offers the model's top picks (unsure when none)", async () => {
    const { model, asked } = decision(() => []);
    const none = await suggestBrand({ decision: model, vision }, input({ logoColors: [], images: [{ bytes: new TextEncoder().encode("place").buffer as ArrayBuffer, mimeType: "image/jpeg" }] }));
    const questions = asked.flat();
    expect(questions.some((question) => question.id === "mood")).toBe(false);
    expect(none.templateChoice).toEqual({ source: "look", closest: null, candidates: [], chooseAnother: true });
    expect(none.templateIds).toEqual([]);
    const picked = decision((qs) => qs.some((question) => question.id === "kind") ? [answer("kind", ["place", 0.9]), answer("template", ["ember", 0.8], ["olive", 0.5], ["nope", 0.4])] : []);
    const result = await suggestBrand({ decision: picked.model, vision }, input({ logoColors: ["bad"], images: [{ bytes: new TextEncoder().encode("place").buffer as ArrayBuffer, mimeType: "image/jpeg" }] }));
    expect(picked.asked.flat().find((question) => question.id === "template")!.options).toHaveLength(siteTemplates.length);
    expect(result.templateIds).toEqual(["ember", "olive"]);
  });

  it("never rescues a model outage: the colour match does not replace the guard", async () => {
    const down: DecisionModel = { classify: async () => { throw new ModelUnavailableError("decision"); } };
    await expect(suggestBrand({ decision: down, vision }, input())).rejects.toBeInstanceOf(ModelUnavailableError);
  });
});

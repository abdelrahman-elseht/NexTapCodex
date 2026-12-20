// Covers the AI menu reader's failure handling (onboarding/menu.ts) with stand-in models: a photo too big for d1 is skipped
// alone without marking the model down, and a failed review call leaves only its own rows unmarked.
import { describe, expect, it } from "vitest";
import { readMenu } from "../../workers/phase1-foundation/src/onboarding/menu";
import { ImageTooLargeError, ModelUnavailableError, type ClosedAnswer, type DecisionInput, type DecisionModel } from "../../workers/phase1-foundation/src/bot/models";
import type { VisionTextModel } from "../../workers/phase1-foundation/src/onboarding/models";

const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const photo = (id: string) => ({ id, name: `${id}.jpg`, mimeType: "image/jpeg", bytes: bytes(id) });
const menuPage = [answer("guard", ["clean", 0.98]), answer("kind", ["menu_page", 0.95]), answer("readable", ["yes", 0.92]), answer("prices", ["yes", 0.94])];
const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ nameEn: `Item ${index}`, priceMinor: 1000 + index }));
/** The review says "unclear" for every price, so each row it answered carries a price mark. */
const reviewAnswers = (input: DecisionInput) => input.questions.map((question) => answer(question.id, ["unclear", 0.9]));

describe("menu reader failures", () => {
  it("skips a photo that is too big for d1 without marking the model down for the other photos", async () => {
    const vision: VisionTextModel = { extractMenuRows: async () => rows(2), writeBrandCopy: async () => ({}) };
    const decision: DecisionModel = { classify: async (input) => {
      if (input.image && Buffer.from(input.image.bytes).toString() === "huge") throw new ImageTooLargeError(11_970, 10_000);
      return input.image ? menuPage : reviewAnswers(input);
    } };
    const result = await readMenu({ decision, vision }, { images: [photo("huge"), photo("page")], existingItems: [], sections: [], batch: false });
    expect(result.images.map((entry) => [entry.imageId, entry.status])).toEqual([["huge", "too_large"], ["page", "menu_read"]]);
    expect(result.reviewed).toBe(true);
    expect(result.rows.map((row) => row.unsure)).toEqual([["price"], ["price"]]);
  });

  it.each([[1, "first"], [2, "second"]])("keeps the marks of review calls that succeeded when the %i call fails (%s chunk), and leaves reviewed false", async (failingCall) => {
    const vision: VisionTextModel = { extractMenuRows: async () => rows(60), writeBrandCopy: async () => ({}) };
    let reviewCalls = 0;
    const decision: DecisionModel = { classify: async (input) => {
      if (input.image) return menuPage;
      reviewCalls += 1;
      if (reviewCalls === failingCall) throw new ModelUnavailableError("decision");
      return reviewAnswers(input);
    } };
    const result = await readMenu({ decision, vision }, { images: [photo("page")], existingItems: [], sections: [], batch: false });
    expect(reviewCalls).toBe(2);
    expect(result.reviewed).toBe(false);
    expect(result.rows).toHaveLength(60);
    const marked = (from: number, to: number) => result.rows.slice(from, to).every((row) => row.unsure.join() === "price");
    const unmarked = (from: number, to: number) => result.rows.slice(from, to).every((row) => row.unsure.length === 0);
    if (failingCall === 1) { expect(unmarked(0, 40)).toBe(true); expect(marked(40, 60)).toBe(true); }
    else { expect(marked(0, 40)).toBe(true); expect(unmarked(40, 60)).toBe(true); }
  });
});

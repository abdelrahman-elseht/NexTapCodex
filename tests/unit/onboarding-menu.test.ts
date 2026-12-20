// Covers the AI menu reader's failure handling (onboarding/menu.ts) with stand-in models: a photo too big for d1 is skipped
// alone without marking the model down, and a failed review call leaves only its own rows unmarked; an unsure guard leaves a
// photo unsure (only a confident bad answer refuses it); item photos are matched to a menu section first, then to an item.
import { describe, expect, it } from "vitest";
import { readMenu } from "../../workers/phase1-foundation/src/onboarding/menu";
import { ImageTooLargeError, ModelUnavailableError, type ClosedAnswer, type DecisionInput, type DecisionModel } from "../../workers/phase1-foundation/src/bot/models";
import type { VisionTextModel } from "../../workers/phase1-foundation/src/onboarding/models";
import type { SearchItem, SearchSection } from "../../workers/phase1-foundation/src/bot/item-search";

const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const photo = (id: string) => ({ id, name: `${id}.jpg`, mimeType: "image/jpeg", bytes: bytes(id) });
const menuPage = [answer("guard", ["clean", 0.98]), answer("kind", ["menu_page", 0.95]), answer("readable", ["yes", 0.92]), answer("prices", ["yes", 0.94])];
const rows = (count: number) => Array.from({ length: count }, (_, index) => ({ nameEn: `Item ${index}`, priceMinor: 1000 + index }));
/** The review says "unclear" for every price, so each row it answered carries a price mark. */
const isReview = (input: DecisionInput) => input.questions[0]?.id === "r0:price";
const reviewAnswers = (input: DecisionInput) => input.questions.map((question) => answer(question.id, ["unclear", 0.9]));

describe("menu reader failures", () => {
  it("skips a photo that is too big for d1 without marking the model down for the other photos", async () => {
    const vision: VisionTextModel = { extractMenuRows: async () => rows(2), writeBrandCopy: async () => ({ options: [] }) };
    const decision: DecisionModel = { classify: async (input) => {
      if (input.image && Buffer.from(input.image.bytes).toString() === "huge") throw new ImageTooLargeError(11_970, 10_000);
      return isReview(input) ? reviewAnswers(input) : menuPage;
    } };
    const result = await readMenu({ decision, vision }, { images: [photo("huge"), photo("page")], existingItems: [], sections: [], batch: false });
    expect(result.images.map((entry) => [entry.imageId, entry.status])).toEqual([["huge", "too_large"], ["page", "menu_read"]]);
    expect(result.reviewed).toBe(true);
    expect(result.rows.map((row) => row.unsure)).toEqual([["price"], ["price"]]);
  });

  it.each([[1, "first"], [2, "second"]])("keeps the marks of review calls that succeeded when the %i call fails (%s chunk), and leaves reviewed false", async (failingCall) => {
    const vision: VisionTextModel = { extractMenuRows: async () => rows(60), writeBrandCopy: async () => ({ options: [] }) };
    let reviewCalls = 0;
    const decision: DecisionModel = { classify: async (input) => {
      if (!isReview(input)) return menuPage;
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

describe("price review sees the photo", () => {
  const imageOf = (input: DecisionInput) => input.image ? Buffer.from(input.image.bytes).toString() : null;
  const run = async (options: { vision: VisionTextModel; images: ReturnType<typeof photo>[]; pdfText?: string; classify?: (input: DecisionInput) => ClosedAnswer[] }) => {
    const reviews: Array<{ image: string | null; rows: number }> = [];
    const decision: DecisionModel = { classify: async (input) => {
      if (!isReview(input)) return menuPage;
      reviews.push({ image: imageOf(input), rows: input.questions.filter((question) => question.id.endsWith(":price")).length });
      return options.classify?.(input) ?? reviewAnswers(input);
    } };
    const result = await readMenu({ decision, vision: options.vision }, { images: options.images, ...(options.pdfText ? { pdfText: options.pdfText } : {}), existingItems: [], sections: [], batch: false });
    return { reviews, result };
  };

  it("sends each photo with its own rows (chunked per photo, up to 40 rows a call) and reviews PDF text rows without an image", async () => {
    const vision: VisionTextModel = { extractMenuRows: async (image) => rows(Buffer.from(image.bytes).toString() === "a" ? 45 : 3), writeBrandCopy: async () => ({ options: [] }) };
    const { reviews, result } = await run({ vision, images: [photo("a"), photo("b")], pdfText: "Hot\nLatte 75\nMocha 80" });
    expect(reviews).toEqual([{ image: null, rows: 2 }, { image: "a", rows: 40 }, { image: "a", rows: 5 }, { image: "b", rows: 3 }]);
    expect(result.rows).toHaveLength(2 + 45 + 3);
    expect(result.reviewed).toBe(true);
  });

  it("reviews the text only for a photo d1 cannot read, and for a photo too big for d1, without marking the model down", async () => {
    const vision: VisionTextModel = { extractMenuRows: async () => rows(2), writeBrandCopy: async () => ({ options: [] }) };
    let tooLarge = 0;
    const decision: DecisionModel = { classify: async (input) => {
      if (!isReview(input)) return menuPage;
      if (input.image && Buffer.from(input.image.bytes).toString() === "big") { tooLarge += 1; throw new ImageTooLargeError(11_970, 10_000); }
      return reviewAnswers(input);
    } };
    const result = await readMenu({ decision, vision }, { images: [photo("big")], existingItems: [], sections: [], batch: false });
    expect(tooLarge).toBe(1);
    expect(result.reviewed).toBe(true);
    expect(result.rows.map((row) => row.unsure)).toEqual([["price"], ["price"]]);
    const webp = await run({ vision, images: [{ ...photo("w"), mimeType: "image/webp" }], classify: reviewAnswers });
    expect(webp.reviews).toEqual([{ image: null, rows: 2 }]); // d1 reads PNG and JPEG only: the rows go as text
  });
});

describe("menu reader guard", () => {
  const vision: VisionTextModel = { extractMenuRows: async () => rows(1), writeBrandCopy: async () => ({ options: [] }) };
  const statusFor = async (guard: ClosedAnswer) => {
    let read = 0;
    const decision: DecisionModel = { classify: async (input) => isReview(input) ? (read += 1, reviewAnswers(input)) : [guard, answer("kind", ["menu_page", 0.95]), answer("readable", ["yes", 0.92]), answer("prices", ["yes", 0.94])] };
    const result = await readMenu({ decision, vision }, { images: [photo("p")], existingItems: [], sections: [], batch: false });
    return { status: result.images[0]?.status, reviewCalls: read };
  };

  it("refuses a photo only when a bad option passes the gate; an unsure or unclear guard leaves it unsure", async () => {
    expect(await statusFor(answer("guard", ["clean", 0.98]))).toEqual({ status: "menu_read", reviewCalls: 1 });
    expect((await statusFor(answer("guard", ["instructions", 0.93], ["clean", 0.03]))).status).toBe("refused");
    expect((await statusFor(answer("guard", ["clean", 0.8], ["unrelated", 0.1]))).status).toBe("unsure");
    expect((await statusFor(answer("guard", ["unrelated", 0.5], ["clean", 0.45]))).status).toBe("unsure");
    expect((await statusFor(answer("guard", ["unclear", 0.95]))).status).toBe("unsure");
  });
});

describe("item photo matching, section first", () => {
  const vision: VisionTextModel = { extractMenuRows: async () => [], writeBrandCopy: async () => ({ options: [] }) };
  const sections: SearchSection[] = [{ id: "hot", title: { en: "Hot" } }, { id: "bakery", title: { en: "Bakery" } }];
  const existingItems: SearchItem[] = Array.from({ length: 40 }, (_, index) => ({ id: `${index < 20 ? "h" : "b"}${index}`, title: { en: `${index < 20 ? "hot" : "bak"}${String.fromCharCode(97 + index)}${String.fromCharCode(97 + index)}` },
    priceMinor: 1000, sectionIds: [index < 20 ? "hot" : "bakery"] }));
  const itemPhoto = [answer("guard", ["clean", 0.98]), answer("kind", ["item", 0.95]), answer("quality", ["clear", 0.95])];
  const run = async (script: (input: DecisionInput) => ClosedAnswer[]) => {
    const calls: DecisionInput[] = [];
    const decision: DecisionModel = { classify: async (input) => { calls.push(input); return script(input); } };
    const result = await readMenu({ decision, vision }, { images: [{ ...photo("p"), name: "x.jpg" }], existingItems, existingSections: sections, sections: ["Hot", "Bakery"], batch: false });
    return { calls, finding: result.images[0]! };
  };

  it("asks the section in the photo's call, then the items of that section in a second call with the photo again", async () => {
    const { calls, finding } = await run((input) => input.questions[0]?.id === "guard"
      ? [...itemPhoto, answer("section", ["section:bakery", 0.94]), answer("item", ["none", 0.4])]
      : [answer("item", ["item:b25", 0.95])]);
    expect(calls.map((call) => call.questions.map((question) => question.id))).toEqual([["guard", "kind", "quality", "readable", "prices", "language", "section", "item"], ["item"]]);
    expect(calls.every((call) => call.image !== undefined)).toBe(true);
    expect(calls[1]!.questions[0]!.options.filter((option) => option.id.startsWith("item:h"))).toEqual([]);
    expect(finding).toMatchObject({ status: "item_photo", itemId: "b25", itemMatch: "auto" });
  });

  it("falls back to the nearest-items answer of the first call when the section does not decide, keeping suggested at 0.5", async () => {
    const { calls, finding } = await run(() => [...itemPhoto, answer("section", ["section:hot", 0.5], ["section:bakery", 0.45]), answer("item", ["item:h3", 0.6], ["item:h4", 0.3])]);
    expect(calls).toHaveLength(1);
    expect(finding).toMatchObject({ itemId: "h3", itemMatch: "suggested" });
  });

  it("matches a photo of a new café to the rows read, through the rows' sections when there are many rows", async () => {
    const manyRows = Array.from({ length: 30 }, (_, index) => ({ section: index < 15 ? "Hot" : "Bakery", nameEn: `${index < 15 ? "hot" : "bak"}${String.fromCharCode(97 + index)}${String.fromCharCode(97 + index)}`, priceMinor: 1000 + index }));
    const richVision: VisionTextModel = { extractMenuRows: async () => manyRows, writeBrandCopy: async () => ({ options: [] }) };
    const calls: DecisionInput[] = [];
    const decision: DecisionModel = { classify: async (input) => {
      calls.push(input);
      const id = input.questions[0]?.id ?? "";
      if (id === "guard") return Buffer.from(input.image!.bytes).toString() === "page" ? menuPage : itemPhoto;
      if (id === "section") return [answer("section", ["section:row-section:1", 0.95])];
      if (id === "item") return [answer("item", ["item:row:20", 0.96])];
      return reviewAnswers(input);
    } };
    const result = await readMenu({ decision, vision: richVision }, { images: [photo("page"), { ...photo("dish"), name: "dish.jpg" }], existingItems: [], sections: [], batch: false });
    expect(result.images.find((entry) => entry.imageId === "dish")).toMatchObject({ status: "item_photo", rowIndex: 20, itemMatch: "auto" });
    const itemCall = calls.filter((call) => call.questions[0]?.id === "item").at(-1)!;
    expect(itemCall.questions[0]!.options.filter((option) => /^item:row:\d+$/.test(option.id)).every((option) => Number(option.id.slice(9)) >= 15)).toBe(true);
  });
});

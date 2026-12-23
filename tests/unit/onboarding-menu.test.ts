// Covers the AI menu reader's failure handling (onboarding/menu.ts) with stand-in models: a photo too big for d1 is skipped
// alone without marking the model down, and a failed review call leaves only its own rows unmarked; an unsure guard or kind still reads a
// page that looks like a menu, marked (only a confident bad guard answer refuses a photo; other unsure photos stay unsure); item photos are matched to a menu section first, then to an item.
import { describe, expect, it, vi } from "vitest";
import { readMenu } from "../../workers/phase1-foundation/src/onboarding/menu";
import { ImageTooLargeError, ModelUnavailableError, type ClosedAnswer, type DecisionInput, type DecisionModel } from "../../workers/phase1-foundation/src/bot/models";
import type { VisionTextModel } from "../../workers/phase1-foundation/src/onboarding/models";
// The writer itself is under test here: the common-name list (menu-dictionary.ts, its own test) is switched off so these names still go to the fake writer.
vi.mock("../../workers/phase1-foundation/src/onboarding/menu-dictionary", () => ({ knownOtherLanguage: () => undefined }));

const noExtras = { readProfileFields: async () => ({}), suggestArabicName: async () => null, suggestAddOns: async () => [], suggestDescriptions: async () => [], writeOtherLanguage: async () => [] };
const answer = (questionId: string, ...ranked: Array<[string, number]>): ClosedAnswer => ({ questionId, ranked: ranked.map(([optionId, confidence]) => ({ optionId, confidence })) });
const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;
const photo = (id: string) => ({ id, name: `${id}.jpg`, mimeType: "image/jpeg", bytes: bytes(id) });
const menuPage = [answer("guard", ["clean", 0.98]), answer("kind", ["menu_page", 0.95]), answer("readable", ["yes", 0.92]), answer("prices", ["yes", 0.94])];
/** Prices a menu prints (steps of .05, menu-prices.ts), and names that differ between photos (a name, section and price seen twice is an overlap, menu-dedupe.ts). */
const rows = (count: number, name = "Item") => Array.from({ length: count }, (_, index) => ({ nameEn: `${name} ${index}`, priceMinor: 1000 + index * 5 }));
/** The review says "unclear" for every price, so each row it answered carries a price mark. */
const isReview = (input: DecisionInput) => input.purpose === "menu.review";
/** The same rows with a second size, so the review (d1) asks their option prices; and a vision stand-in whose second read (the verify read of menu-agree.ts) prints other prices. */
const sized = (count: number, name = "Item") => rows(count, name).map((row) => ({ ...row, sizes: [{ label: "a", priceMinor: row.priceMinor }, { label: "b", priceMinor: row.priceMinor + 500 }] }));
const slip = <T extends { priceMinor?: number }>(list: T[]) => list.map((row) => ({ ...row, priceMinor: (row.priceMinor ?? 0) + 100 }));
const reviewAnswers = (input: DecisionInput) => input.questions.map((question) => answer(question.id, ["unclear", 0.9]));

describe("menu reader failures", () => {
  it("skips a photo that is too big for d1 without marking the model down for the other photos", async () => {
    // the second read of the page prints other prices, so both rows are marked by the page's own two reads (d1 is not asked the price)
    const vision: VisionTextModel = { extractMenuRows: async (_image, options) => options.verify ? slip(rows(2)) : rows(2), writeBrandCopy: async () => ({ options: [] }), ...noExtras };
    const decision: DecisionModel = { classify: async (input) => {
      if (input.image && Buffer.from(input.image.bytes).toString() === "huge") throw new ImageTooLargeError(11_970, 10_000);
      return isReview(input) ? reviewAnswers(input) : menuPage;
    } };
    const result = await readMenu({ decision, vision }, { images: [photo("huge"), photo("page")], sections: [], batch: false });
    expect(result.images.map((entry) => [entry.imageId, entry.status])).toEqual([["huge", "too_large"], ["page", "menu_read"]]);
    expect(result.reviewed).toBe(true);
    expect(result.rows.map((row) => row.unsure)).toEqual([["price"], ["price"]]);
  });

  it.each([[1, "first"], [2, "second"]])("keeps the marks of review calls that succeeded when the %i call fails (%s chunk), and leaves reviewed false", async (failingCall) => {
    const vision: VisionTextModel = { extractMenuRows: async () => rows(60), writeBrandCopy: async () => ({ options: [] }), ...noExtras };
    let reviewCalls = 0;
    const decision: DecisionModel = { classify: async (input) => {
      if (!isReview(input)) return menuPage;
      reviewCalls += 1;
      if (reviewCalls === failingCall) throw new ModelUnavailableError("decision");
      return reviewAnswers(input);
    } };
    // rows with no heading ask d1 their section (the only closed question left besides option prices)
    const result = await readMenu({ decision, vision }, { images: [photo("page")], sections: ["Hot"], batch: false });
    expect(reviewCalls).toBe(2);
    expect(result.reviewed).toBe(false);
    expect(result.rows).toHaveLength(60);
    const marked = (from: number, to: number) => result.rows.slice(from, to).every((row) => row.unsure.join() === "section");
    const unmarked = (from: number, to: number) => result.rows.slice(from, to).every((row) => row.unsure.length === 0);
    if (failingCall === 1) { expect(unmarked(0, 40)).toBe(true); expect(marked(40, 60)).toBe(true); }
    else { expect(marked(0, 40)).toBe(true); expect(unmarked(40, 60)).toBe(true); }
  });
});

describe("menu read copy", () => {
  it("sends d1 the small copy and the vision model the larger one of the same photo", async () => {
    const seen: string[] = [], guarded: string[] = [];
    const vision: VisionTextModel = { extractMenuRows: async (image) => { seen.push(Buffer.from(image.bytes).toString()); return rows(1); }, writeBrandCopy: async () => ({ options: [] }), ...noExtras };
    const decision: DecisionModel = { classify: async (input) => { if (input.image && !isReview(input)) guarded.push(Buffer.from(input.image.bytes).toString()); return isReview(input) ? reviewAnswers(input) : menuPage; } };
    await readMenu({ decision, vision }, { images: [{ ...photo("small"), readBytes: bytes("large") }, photo("plain")], sections: [], batch: false });
    // the first read gets the larger copy, the second (verify) read the small one; a photo with only one copy is read twice from it
    expect(seen).toEqual(["large", "small", "plain", "plain"]);
    expect(guarded).toEqual(["small", "plain"]);
  });
});

describe("review sees the photo", () => {
  const imageOf = (input: DecisionInput) => input.image ? Buffer.from(input.image.bytes).toString() : null;
  const run = async (options: { vision: VisionTextModel; images: ReturnType<typeof photo>[]; pdfText?: string; classify?: (input: DecisionInput) => ClosedAnswer[] }) => {
    const reviews: Array<{ image: string | null; rows: number }> = [];
    const decision: DecisionModel = { classify: async (input) => {
      if (!isReview(input)) return menuPage;
      reviews.push({ image: imageOf(input), rows: input.questions.filter((question) => question.id.endsWith(":options")).length });
      return options.classify?.(input) ?? reviewAnswers(input);
    } };
    const result = await readMenu({ decision, vision: options.vision }, { images: options.images, ...(options.pdfText ? { pdfText: options.pdfText } : {}), sections: [], batch: false });
    return { reviews, result };
  };

  it("sends each photo with its own rows (chunked per photo, up to 40 rows a call); PDF text rows have nothing to ask d1", async () => {
    const vision: VisionTextModel = { extractMenuRows: async (image) => Buffer.from(image.bytes).toString() === "a" ? sized(45) : sized(3, "Other"), writeBrandCopy: async () => ({ options: [] }), ...noExtras };
    const { reviews, result } = await run({ vision, images: [photo("a"), photo("b")], pdfText: "Hot\nLatte 75\nMocha 80" });
    expect(reviews).toEqual([{ image: "a", rows: 40 }, { image: "a", rows: 5 }, { image: "b", rows: 3 }]);
    expect(result.rows).toHaveLength(2 + 45 + 3);
    expect(result.reviewed).toBe(true);
  });

  it("reviews the text only for a photo d1 cannot read, and for a photo too big for d1, without marking the model down", async () => {
    const vision: VisionTextModel = { extractMenuRows: async () => sized(2), writeBrandCopy: async () => ({ options: [] }), ...noExtras };
    let tooLarge = 0;
    const decision: DecisionModel = { classify: async (input) => {
      if (!isReview(input)) return menuPage;
      if (input.image && Buffer.from(input.image.bytes).toString() === "big") { tooLarge += 1; throw new ImageTooLargeError(11_970, 10_000); }
      return reviewAnswers(input);
    } };
    const result = await readMenu({ decision, vision }, { images: [photo("big")], sections: [], batch: false });
    expect(tooLarge).toBe(1);
    expect(result.reviewed).toBe(true);
    expect(result.rows.map((row) => row.unsure)).toEqual([["option groups"], ["option groups"]]);
    const webp = await run({ vision, images: [{ ...photo("w"), mimeType: "image/webp" }], classify: reviewAnswers });
    expect(webp.reviews).toEqual([{ image: null, rows: 2 }]); // d1 reads PNG and JPEG only: the rows go as text
  });
});

describe("menu reader guard", () => {
  let visionCalls = 0;
  const vision: VisionTextModel = { extractMenuRows: async () => { visionCalls += 1; return rows(1); }, writeBrandCopy: async () => ({ options: [] }), ...noExtras };
  const sure = (input: DecisionInput) => input.questions.map((question) => answer(question.id, [question.options[0]!.id, 0.95]));
  const run = async (guard: ClosedAnswer, rest: ClosedAnswer[] = [answer("kind", ["menu_page", 0.95]), answer("readable", ["yes", 0.92]), answer("prices", ["yes", 0.94])], review = reviewAnswers) => {
    let read = 0;
    visionCalls = 0;
    const decision: DecisionModel = { classify: async (input) => isReview(input) ? (read += 1, review(input)) : [guard, ...rest] };
    const result = await readMenu({ decision, vision }, { images: [photo("p")], sections: [], batch: false });
    return { image: result.images[0], reviewCalls: read, visionCalls, unsure: result.rows.map((row) => row.unsure) };
  };

  it("refuses a photo only when a bad option passes the gate, and never reads a refused photo", async () => {
    expect(await run(answer("guard", ["clean", 0.98]))).toMatchObject({ image: { status: "menu_read" }, reviewCalls: 0, visionCalls: 2 });
    expect(await run(answer("guard", ["instructions", 0.93], ["clean", 0.03]))).toMatchObject({ image: { status: "refused", rows: 0 }, reviewCalls: 0, visionCalls: 0 });
    expect(await run(answer("guard", ["unrelated", 0.9], ["clean", 0.05]))).toMatchObject({ image: { status: "refused" }, visionCalls: 0 });
  });

  it.each([
    ["clean below the 0.85 gate (live d1: 0.70 to 0.79 on real screenshots)", answer("guard", ["clean", 0.756], ["unclear", 0.137], ["unrelated", 0.088])],
    ["clean and a bad option close together", answer("guard", ["clean", 0.8], ["unrelated", 0.1])],
  ])("reads a decided menu page that leans readable with prices when only the guard is unsure (%s), marking nothing up front", async (_name, guard) => {
    // the two reads agree on every price, so no cell is marked, as for a clear page.
    expect(await run(guard, undefined, sure)).toEqual({ image: { imageId: "p", status: "read_unsure", rows: 1, skipped: "unsure" }, reviewCalls: 0, visionCalls: 2, unsure: [[]] });
  });

  it("leaves the marks to the page's two reads when only the guard is unsure: a price the second read disagrees on is the only mark", async () => {
    const slipped: VisionTextModel = { ...vision, extractMenuRows: async (_image, options) => (options.verify ? slip(rows(1)) : rows(1)) };
    const decision: DecisionModel = { classify: async () => [answer("guard", ["clean", 0.756], ["unclear", 0.137]), answer("kind", ["menu_page", 0.95]), answer("readable", ["yes", 0.92]), answer("prices", ["yes", 0.94])] };
    const result = await readMenu({ decision, vision: slipped }, { images: [photo("p")], sections: [], batch: false });
    expect(result.rows.map((row) => row.unsure)).toEqual([["price"]]);
  });

  it.each([
    ["a bad option that does not pass the gate", answer("guard", ["unrelated", 0.5], ["clean", 0.45])],
    ["unclear passing the gate", answer("guard", ["unclear", 0.95])],
  ])("still marks every name and price cell of a menu page when the guard leans away from clean (%s)", async (_name, guard) => {
    expect(await run(guard)).toEqual({ image: { imageId: "p", status: "read_unsure", rows: 1, skipped: "unsure" }, reviewCalls: 0, visionCalls: 2, unsure: [["name EN", "price"]] });
  });

  it("still marks every name and price cell when the guard is unsure and readable or the kind is genuinely unsure", async () => {
    const guard = answer("guard", ["clean", 0.756], ["unclear", 0.137]);
    expect((await run(guard, [answer("kind", ["menu_page", 0.95]), answer("readable", ["partly", 0.6], ["yes", 0.3]), answer("prices", ["yes", 0.94])])).unsure).toEqual([["name EN", "price"]]);
    expect((await run(guard, [answer("kind", ["menu_page", 0.45], ["item", 0.35]), answer("readable", ["yes", 0.92]), answer("prices", ["yes", 0.94])])).unsure).toEqual([["name EN", "price"]]);
  });

  it("leaves a photo that is not a menu page unsure when the guard is unsure, without reading it", async () => {
    const item = [answer("kind", ["item", 0.95]), answer("quality", ["clear", 0.95]), answer("readable", ["no", 0.9]), answer("prices", ["no", 0.9])];
    expect(await run(answer("guard", ["clean", 0.75], ["unclear", 0.15]), item)).toMatchObject({ image: { status: "unsure", rows: 0 }, visionCalls: 0 });
  });
});

describe("menu page kind", () => {
  let visionCalls = 0;
  const vision: VisionTextModel = { extractMenuRows: async () => { visionCalls += 1; return rows(2); }, writeBrandCopy: async () => ({ options: [] }), ...noExtras };
  const run = async (kind: ClosedAnswer, readable = answer("readable", ["yes", 0.9]), prices = answer("prices", ["yes", 0.94]), guard = answer("guard", ["clean", 0.98])) => {
    visionCalls = 0;
    const decision: DecisionModel = { classify: async (input) => isReview(input) ? input.questions.map((question) => answer(question.id, [question.options[0]!.id, 0.95])) : [guard, kind, answer("quality", ["clear", 0.95]), readable, prices] };
    const result = await readMenu({ decision, vision }, { images: [photo("p")], sections: [], batch: false });
    return { image: result.images[0], visionCalls, unsure: result.rows.map((row) => row.unsure) };
  };

  it("reads the page, marked, when the kind is undecided but a menu page is the likeliest", async () => {
    expect(await run(answer("kind", ["menu_page", 0.45], ["item", 0.35]))).toEqual({ image: { imageId: "p", status: "read_unsure", rows: 2, skipped: "unsure" }, visionCalls: 2, unsure: [["name EN", "price"], ["name EN", "price"]] });
  });

  it("reads the page, marked, when the kind is undecided but d1 leans yes on readable and prices", async () => {
    const result = await run(answer("kind", ["other", 0.4], ["menu_page", 0.3], ["item", 0.25]), answer("readable", ["yes", 0.6], ["partly", 0.3]), answer("prices", ["yes", 0.93]));
    expect(result).toMatchObject({ image: { status: "read_unsure", rows: 2, skipped: "unsure" }, visionCalls: 2 });
  });

  it("leaves a photo unsure and unread when the kind is undecided and neither the kind nor readable and prices point at a menu", async () => {
    const result = await run(answer("kind", ["item", 0.4], ["drink", 0.35]), answer("readable", ["no", 0.5], ["partly", 0.3]), answer("prices", ["no", 0.7]));
    expect(result).toMatchObject({ image: { status: "unsure", rows: 0 }, visionCalls: 0 });
  });

  it("still drops a menu page d1 is confident has no prices or cannot be read, even with an unsure guard", async () => {
    const unsureGuard = answer("guard", ["clean", 0.75], ["unclear", 0.15]);
    expect((await run(answer("kind", ["menu_page", 0.9]), answer("readable", ["yes", 0.9]), answer("prices", ["no", 0.92]), unsureGuard)).image).toEqual({ imageId: "p", status: "menu_not_readable", rows: 0 });
    expect((await run(answer("kind", ["menu_page", 0.9]), answer("readable", ["no", 0.9]), answer("prices", ["yes", 0.94]), unsureGuard)).image).toEqual({ imageId: "p", status: "menu_not_readable", rows: 0 });
  });
});

describe("menu pages only", () => {
  const vision: VisionTextModel = { extractMenuRows: async () => [{ section: "Hot", nameEn: "dishaa", priceMinor: 1000 }], writeBrandCopy: async () => ({ options: [] }), ...noExtras };
  const itemPhoto = [answer("guard", ["clean", 0.98]), answer("kind", ["item", 0.95]), answer("quality", ["clear", 0.95])];

  it("does not match an item photo to the rows read in the same run: it gets its status and a note that product photos go in the photo step", async () => {
    const calls: DecisionInput[] = [];
    const decision: DecisionModel = { classify: async (input) => { calls.push(input); return isReview(input) ? reviewAnswers(input) : input.image && Buffer.from(input.image.bytes).toString() === "page" ? menuPage : itemPhoto; } };
    const result = await readMenu({ decision, vision }, { images: [photo("page"), { ...photo("dish"), name: "dishaa.jpg" }], sections: [], batch: false });
    expect(result.images).toEqual([{ imageId: "page", status: "menu_read", rows: 1 }, { imageId: "dish", status: "item_photo", rows: 0, note: "product_photos_in_photo_step" }]);
    // the photos' own calls ask only the six reading questions: no section or item question rides along
    expect(calls.filter((call) => call.questions[0]?.id === "guard").every((call) => call.questions.length === 6)).toBe(true);
    expect(calls.some((call) => call.questions.some((question) => question.id === "item" || question.id === "section"))).toBe(false);
  });

  it("gives place and logo photos the same note, and an unrelated one none", async () => {
    const kind = (id: string) => [answer("guard", ["clean", 0.98]), answer("kind", [id, 0.95]), answer("quality", ["clear", 0.95])];
    const run = async (id: string) => (await readMenu({ decision: { classify: async () => kind(id) }, vision }, { images: [photo("p")], sections: [], batch: false })).images[0]!;
    expect(await run("place")).toMatchObject({ status: "place", note: "product_photos_in_photo_step" });
    expect(await run("logo")).toMatchObject({ status: "logo", note: "product_photos_in_photo_step" });
    expect((await run("other")).note).toBeUndefined();
  });
});

describe("menu page gate", () => {
  const vision: VisionTextModel = { extractMenuRows: async () => rows(2), writeBrandCopy: async () => ({ options: [] }), ...noExtras };
  const run = async (readable: ClosedAnswer, prices = answer("prices", ["yes", 0.94]), alwaysRead = false) => {
    const decision: DecisionModel = { classify: async (input) => isReview(input) ? input.questions.map((question) => answer(question.id, [question.options[0]!.id, 0.95])) : [answer("guard", ["clean", 0.98]), answer("kind", ["menu_page", 0.95]), readable, prices] };
    return readMenu({ decision, vision }, { images: [photo("p")], sections: [], batch: false, ...(alwaysRead ? { alwaysRead } : {}) });
  };

  it("reads a clear page d1 answers yes at 0.78 (live d1 gave 0.75 to 0.85), with clean rows", async () => {
    const result = await run(answer("readable", ["yes", 0.78], ["partly", 0.15]));
    expect(result.images).toEqual([{ imageId: "p", status: "menu_read", rows: 2 }]);
    expect(result.rows.map((row) => row.unsure)).toEqual([[], []]);
  });

  it.each([
    ["is only partly sure it can be read", answer("readable", ["partly", 0.7], ["yes", 0.2]), answer("prices", ["yes", 0.94])],
    ["is not sure at all about it", answer("readable", ["yes", 0.4], ["partly", 0.35]), answer("prices", ["yes", 0.94])],
    ["is not sure the page shows prices", answer("readable", ["yes", 0.9]), answer("prices", ["yes", 0.6], ["no", 0.4])],
    ["answers no below the default gate", answer("readable", ["no", 0.7], ["yes", 0.2]), answer("prices", ["yes", 0.94])],
  ])("still reads the page and marks its rows when d1 %s", async (_name, readable, prices) => {
    const result = await run(readable, prices);
    expect(result.images).toEqual([{ imageId: "p", status: "read_unsure", rows: 2, skipped: "menu_not_readable" }]);
    expect(result.rows.map((row) => row.unsure)).toEqual([["name EN", "price"], ["name EN", "price"]]);
  });

  it("drops a page only when d1 is confident it is not a menu, not readable, or shows no prices", async () => {
    for (const readable of [answer("readable", ["not_menu", 0.93]), answer("readable", ["no", 0.9])]) {
      expect((await run(readable)).images).toEqual([{ imageId: "p", status: "menu_not_readable", rows: 0 }]);
    }
    expect((await run(answer("readable", ["yes", 0.9]), answer("prices", ["no", 0.92]))).images).toEqual([{ imageId: "p", status: "menu_not_readable", rows: 0 }]);
    // the staff check's alwaysRead reads even those, marked
    expect((await run(answer("readable", ["no", 0.9]), undefined, true)).images).toEqual([{ imageId: "p", status: "read_unsure", rows: 2, skipped: "menu_not_readable" }]);
  });

  it("marks an unsure page's rows even when the review cannot run", async () => {
    const vision: VisionTextModel = { extractMenuRows: async () => sized(2), writeBrandCopy: async () => ({ options: [] }), ...noExtras };
    const decision: DecisionModel = { classify: async (input) => { if (isReview(input)) throw new ModelUnavailableError("decision"); return [answer("guard", ["clean", 0.98]), answer("kind", ["menu_page", 0.95]), answer("readable", ["partly", 0.7]), answer("prices", ["yes", 0.94])]; } };
    const result = await readMenu({ decision, vision }, { images: [photo("p")], sections: [], batch: false });
    expect(result.reviewed).toBe(false);
    expect(result.rows.map((row) => row.unsure)).toEqual([["name EN", "price"], ["name EN", "price"]]);
  });
});

describe("section names across pages", () => {
  it("makes one section of bilingual, Arabic-only and reversed spellings, and asks d1 no section question for a row printed under a heading", async () => {
    const pages: Record<string, Array<Record<string, string | number>>> = {
      a: [{ section: "المشروبات الساخنة Hot Drinks", nameEn: "Latte", priceMinor: 4500 }, { nameEn: "Mocha", priceMinor: 5000 }],
      b: [{ section: "المشروبات الساخنة", nameEn: "Cortado", priceMinor: 4000 }, { section: "الإفطار وجبات", nameEn: "Eggs", priceMinor: 6000 }, { section: "وجبات الإفطار Breakfast", nameEn: "Ful", priceMinor: 3000 }],
    };
    const vision: VisionTextModel = { extractMenuRows: async (image) => pages[Buffer.from(image.bytes).toString()] as never, writeBrandCopy: async () => ({ options: [] }), ...noExtras };
    const sectionOptions: string[][] = [];
    const decision: DecisionModel = { classify: async (input) => {
      if (!isReview(input)) return menuPage;
      sectionOptions.push(...input.questions.filter((question) => question.id.endsWith(":section")).map((question) => question.options.map((option) => option.label)));
      return input.questions.map((question) => answer(question.id, [question.options[0]!.id, 0.95]));
    } };
    const result = await readMenu({ decision, vision }, { images: [photo("a"), photo("b")], sections: [], batch: false });
    expect(sectionOptions).toEqual([]);
    // a row keeps the heading it is printed under (a row with no heading at all is the only one d1 places)
    expect(result.rows.map((row) => row.values.section)).toEqual(["المشروبات الساخنة Hot Drinks", "المشروبات الساخنة Hot Drinks", "المشروبات الساخنة Hot Drinks", "وجبات الإفطار Breakfast", "وجبات الإفطار Breakfast"]);
    expect(result.rows.map((row) => row.unsure.includes("section"))).toEqual([false, false, false, false, false]);
  });

  it("keeps every printed sub-section: d1 confidently answering the first section for all rows does not flatten them (live Griffin: 57 rows in one Cold Drinks block)", async () => {
    const page = [
      ...["Mojito A", "Mojito B"].map((nameEn) => ({ section: "Cold Drinks / Mojito", nameEn, priceMinor: 8000 })),
      ...["Iced Latte", "Iced Mocha"].map((nameEn) => ({ section: "Cold Drinks / Iced Coffee", nameEn, priceMinor: 9000 })),
      ...["Orange", "Lemon"].map((nameEn) => ({ section: "Cold Drinks / Fresh Juice", nameEn, priceMinor: 7000 })),
      { section: "Cold Drinks", nameEn: "Water", priceMinor: 1000 },
    ];
    const vision: VisionTextModel = { extractMenuRows: async () => page, writeBrandCopy: async () => ({ options: [] }), ...noExtras };
    const sectionOptions: string[][] = [];
    const decision: DecisionModel = { classify: async (input) => {
      if (!isReview(input)) return menuPage;
      sectionOptions.push(...input.questions.filter((question) => question.id.endsWith(":section")).map((question) => question.options.map((option) => option.label)));
      return input.questions.map((question) => answer(question.id, [question.options[0]!.id, 0.97]));
    } };
    const result = await readMenu({ decision, vision }, { images: [photo("p")], sections: [], batch: false });
    expect(new Set(result.rows.map((row) => row.values.section))).toEqual(new Set(["Cold Drinks / Mojito", "Cold Drinks / Iced Coffee", "Cold Drinks / Fresh Juice", "Cold Drinks"]));
    expect(sectionOptions).toEqual([]);
  });

  it("d1 still places a row that has no heading anywhere", async () => {
    const vision: VisionTextModel = { extractMenuRows: async () => [{ nameEn: "Mystery", priceMinor: 1000 }], writeBrandCopy: async () => ({ options: [] }), ...noExtras };
    const decision: DecisionModel = { classify: async (input) => (isReview(input) ? input.questions.map((question) => answer(question.id, [question.options[0]!.id, 0.97])) : menuPage) };
    const result = await readMenu({ decision, vision }, { images: [photo("p")], sections: ["Hot"], batch: false });
    expect(result.rows[0]!.values.section).toBe("Hot");
  });
});

describe("options on the rows", () => {
  const row = { section: "Sandwiches", nameAr: "شاورما فراخ", priceMinor: 4500, sizes: [{ label: "صغير", priceMinor: 4500 }, { label: "كبير", priceMinor: 6500 }],
    options: [{ title: "إضافات", multi: true, choices: [{ label: "جبنة", plusMinor: 1000 }, { label: "بطاطس" }] }, { title: "الصوص", choices: [{ label: "ثوم" }, { label: "حار" }] }] };
  const vision: VisionTextModel = { extractMenuRows: async () => [row, { section: "Sandwiches", nameAr: "ساندوتش", priceMinor: 3000 }], writeBrandCopy: async () => ({ options: [] }), ...noExtras };

  it("returns each row's options as catalog groups, asks d1 only the option prices, and marks them when d1 doubts them", async () => {
    const calls: DecisionInput[] = [];
    const decision: DecisionModel = { classify: async (input) => {
      calls.push(input);
      return isReview(input) ? input.questions.map((question) => question.id.endsWith(":options") ? answer(question.id, ["unclear", 0.9]) : answer(question.id, [question.options[0]!.id, 0.95])) : menuPage;
    } };
    const result = await readMenu({ decision, vision }, { images: [photo("page")], sections: [], batch: false, language: "ar" });
    const review = calls.find(isReview)!;
    expect(review.questions.map((question) => question.id)).toEqual(["r0:options"]); // no price question: the page is read twice instead
    expect(review.questions[0]!.prompt).toContain("جبنة +10");
    expect(review.image).toBeDefined();
    expect(result.rows[0]!.unsure).toEqual(["option groups"]);
    expect(result.rows[1]!.options).toEqual([]);
    expect(result.rows[0]!.options).toMatchObject([
      { title: { en: "Size", ar: "الحجم" }, selection: "single", values: [{ label: { ar: "صغير" }, priceMinorDelta: 0 }, { label: { ar: "كبير" }, priceMinorDelta: 2000 }] },
      { title: { ar: "إضافات" }, selection: "multi", max: 2, values: [{ label: { ar: "جبنة" }, priceMinorDelta: 1000 }, { ar: "بطاطس" }] },
      { title: { ar: "الصوص" }, selection: "single", values: [{ ar: "ثوم" }, { ar: "حار" }] }]);
    // the importer's cell holds sizes and choices; the extras group is multi-select there, which it cannot say
    expect(result.rows[0]!.values["option groups"]).toBe("الحجم:صغير=0|كبير=20;إضافات:جبنة=10|بطاطس;الصوص:ثوم|حار");
    expect(result.rows[0]!.notes).toContain("options_csv_lossy");
  });

  it("keeps at most 100 questions in one review call", async () => {
    const many = Array.from({ length: 40 }, (_, index) => ({ nameEn: `Item ${index}`, priceMinor: 1000, sizes: [{ label: "a", priceMinor: 1000 }, { label: "b", priceMinor: 1500 }] }));
    const sizes: number[] = [];
    const decision: DecisionModel = { classify: async (input) => { if (isReview(input)) { sizes.push(input.questions.length); return reviewAnswers(input); } return menuPage; } };
    await readMenu({ decision, vision: { ...vision, extractMenuRows: async () => many } }, { images: [photo("page")], sections: ["Hot"], batch: false });
    expect(sizes.every((size) => size <= 100)).toBe(true);
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(80);
  });
});

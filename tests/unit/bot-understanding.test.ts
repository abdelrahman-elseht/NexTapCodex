// Covers the bot's model-free pieces: the confidence gate, numbers in Arabic and English, item search and the closed
// value lists (src/bot). Excludes the conversation (tests/integration/phase1-telegram-bot-commands.test.ts).
import { describe, expect, it } from "vitest";
import { gate, type ClosedQuestion } from "../../workers/phase1-foundation/src/bot/models";
import { numbersIn, onePriceMinor } from "../../workers/phase1-foundation/src/bot/numbers";
import { exactMatches, nearestItems, normaliseName } from "../../workers/phase1-foundation/src/bot/item-search";
import { priceAroundQuestion, newItemPriceQuestion, percentQuestion, itemQuestion } from "../../workers/phase1-foundation/src/bot/questions";

const question: ClosedQuestion = { id: "q", prompt: "", options: [{ id: "a", label: "" }, { id: "b", label: "" }, { id: "c", label: "" }] };
const menu = [
  { id: "latte", title: { en: "Latte", ar: "لاتيه" }, priceMinor: 7500 },
  { id: "big-latte", title: { en: "Spanish latte", ar: "لاتيه إسباني" }, priceMinor: 9000 },
  { id: "mocha", title: { en: "Iced mocha", ar: "موكا مثلجة" }, priceMinor: 8000 },
  { id: "croissant", title: { en: "Croissant", ar: "كرواسون" }, priceMinor: 4000 },
];

describe("confidence gate", () => {
  it("decides only at 0.85 or more with a 0.2 lead, and never returns an option the question lacks", () => {
    expect(gate(question, { questionId: "q", ranked: [{ optionId: "a", confidence: 0.9 }, { optionId: "b", confidence: 0.05 }] })).toEqual({ decided: true, optionId: "a" });
    expect(gate(question, { questionId: "q", ranked: [{ optionId: "a", confidence: 0.86 }, { optionId: "b", confidence: 0.7 }] }))
      .toEqual({ decided: false, candidates: ["a", "b"] });
    expect(gate(question, { questionId: "q", ranked: [{ optionId: "a", confidence: 0.6 }] })).toEqual({ decided: false, candidates: ["a"] });
    expect(gate(question, { questionId: "q", ranked: [{ optionId: "invented", confidence: 0.99 }] })).toEqual({ decided: false, candidates: [] });
    expect(gate(question, undefined)).toEqual({ decided: false, candidates: [] });
  });
});

describe("numbers", () => {
  it("reads Arabic-Indic and western digits, percents and one price in piastres", () => {
    expect(numbersIn("خصم ٢٠٪ على اللاتيه")).toEqual([{ value: 20, percent: true }]);
    expect(onePriceMinor("سعر اللاتيه بقى ٨٥ جنيه")).toBe(8500);
    expect(onePriceMinor("latte 85.5")).toBe(8550);
    expect(onePriceMinor("من 75 لـ 85")).toBeNull();
    expect(onePriceMinor("اللاتيه خلص")).toBeNull();
  });
});

describe("item search", () => {
  it("normalises Arabic spelling and finds one exact item, preferring the longer name", () => {
    expect(normaliseName("الموكا المثلّجة")).toBe("الموكا المثلجه");
    expect(exactMatches("اللاتيه خلص", menu).map((item) => item.id)).toEqual(["latte"]);
    expect(exactMatches("اللاتيه الإسباني خلص", menu).map((item) => item.id)).toEqual(["big-latte"]);
    expect(exactMatches("iced mocha is sold out", menu).map((item) => item.id)).toEqual(["mocha"]);
    expect(exactMatches("الكابتشينو خلص", menu)).toEqual([]);
  });

  it("ranks the nearest items for the model, typos included, and keeps menu order for the rest", () => {
    expect(nearestItems("الموكه خلصت", menu, 2).map((item) => item.id)).toEqual(["mocha", "latte"]);
    expect(nearestItems("كرواسان", menu, 1).map((item) => item.id)).toEqual(["croissant"]);
    expect(nearestItems("", menu).map((item) => item.id)).toEqual(["latte", "big-latte", "mocha", "croissant"]);
  });
});

describe("closed value lists", () => {
  it("offers prices around the current one in 5-pound steps, new-item prices and percents, each with another number", () => {
    const around = priceAroundQuestion(7500);
    expect(around.options[0]?.id).toBe("3500");
    expect(around.options.at(-2)?.id).toBe("15000");
    expect(around.options.at(-1)?.id).toBe("other");
    expect(newItemPriceQuestion().options.some((option) => option.id === "200000")).toBe(true);
    expect(percentQuestion().options.map((option) => option.id).slice(0, 3)).toEqual(["5", "10", "15"]);
    expect(itemQuestion(menu.slice(0, 2)).options.map((option) => option.id)).toEqual(["item:latte", "item:big-latte", "none", "several"]);
  });
});

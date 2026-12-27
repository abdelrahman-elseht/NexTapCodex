// Covers how long staff-facing order text is cut: at a word with "…" (apps/owner/clip-words.ts and its copy in public/pager-sw.js),
// and the lock screen notification for a long item name and for a scanned line that is not on the menu.
// Excludes the server limits (tests/integration/phase1-order-scan-pricing.test.ts) and the order card layout (tests/ui/owner/order-text.test.tsx).
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { clipWords } from "../../apps/owner/clip-words";

const swSource = readFileSync(new URL("../../apps/owner/public/pager-sw.js", import.meta.url), "utf8");
const longName = "Iced Vanilla Oat Cloud Latte with Extra Caramel Drizzle, Toasted Almond";

function loadWorker(language = "en-GB") {
  const handlers: Record<string, (event: Record<string, unknown>) => void> = {};
  const shown: Array<{ title: string; body: string }> = [];
  const self = {
    addEventListener: (name: string, handler: (event: Record<string, unknown>) => void) => { handlers[name] = handler; },
    location: { origin: "https://owner.nextap.example" }, navigator: { language },
    registration: { showNotification: async (title: string, options?: { body?: string }) => { shown.push({ title, body: options?.body ?? "" }); } },
    clients: { matchAll: async () => [], openWindow: async () => undefined },
  };
  const context: Record<string, unknown> = { self, caches: {}, fetch, Request, Response, URL, TextEncoder, btoa, Date, JSON, String, Array, Number, Promise, Set, MessageChannel, setTimeout, clearTimeout };
  runInNewContext(swSource, context);
  return {
    shown, clip: context.clipWords as (value: string, max: number) => string,
    push: async (payload: unknown) => {
      let work: Promise<unknown> = Promise.resolve();
      handlers.push!({ data: { json: () => payload }, waitUntil: (promise: Promise<unknown>) => { work = promise; } });
      await work;
    },
  };
}

const cases: Array<[string, number, string]> = [
  ["Latte", 80, "Latte"],
  [longName, 80, longName],
  [longName, 40, "Iced Vanilla Oat Cloud Latte with Extra…"],
  ["Oat milk, Extra shot, Vanilla syrup", 20, "Oat milk, Extra…"],
  ["Supercalifragilisticexpialidocious", 10, "Supercali…"],
  ["لاتيه الشوفان بالكراميل والمكسرات المحمصة", 24, "لاتيه الشوفان بالكراميل…"],
  ["Tea 😀😀😀😀😀😀", 8, "Tea…"],
];

describe("cutting order text at a word", () => {
  it.each(cases)("clipWords(%j, %i) gives %j", (value, max, expected) => {
    expect(clipWords(value, max)).toBe(expected);
    expect(Array.from(clipWords(value, max)).length).toBeLessThanOrEqual(max);
  });

  it("is the same function in the service worker", () => {
    const { clip } = loadWorker();
    for (const [value, max, expected] of cases) expect(clip(value, max)).toBe(expected);
  });
});

describe("pager notification text", () => {
  it("shows an 80-letter item name whole, one line per item", async () => {
    const sw = loadWorker();
    const name = clipWords(longName, 80);
    await sw.push({ table: "4", items: [{ q: 1, n: name }, { q: 2, n: "Tea" }] });
    expect(sw.shown[0]!.body).toBe(`1 × ${longName}\n2 × Tea`);
  });

  it("says how many items did not fit, in the phone's language, and nothing when all did", async () => {
    for (const [language, truncated, last] of [["en-GB", 12, "+12 more items"], ["en-GB", 1, "+1 more item"], ["ar-EG", 12, "المزيد من الأصناف: 12"], ["en-GB", 0, "1 × Tea"]] as const) {
      const sw = loadWorker(language);
      await sw.push({ table: "4", items: [{ q: 1, n: "Tea" }], ...(truncated ? { truncated } : {}) });
      expect(sw.shown[0]!.body.split("\n").at(-1)).toBe(last);
    }
  });

  it("cuts a long option list at a word with an ellipsis", async () => {
    const sw = loadWorker();
    const options = Array.from({ length: 8 }, (_, at) => `Group ${at}: Choice number ${at}`);
    await sw.push({ table: "4", items: [{ q: 1, n: "Latte", o: options }] });
    const line = sw.shown[0]!.body;
    expect(line.endsWith("…)")).toBe(true);
    expect(line).not.toMatch(/Choice numb…/);
  });

  it("says a scanned line is not on the menu, in English and Arabic", async () => {
    const english = loadWorker("en-GB");
    await english.push({ table: "4", items: [{ q: 1, n: "Pizza", x: "not_on_menu" }, { q: 1, n: "Old cake", x: "gone" }] });
    expect(english.shown[0]!.body).toBe("1 × Pizza ⚠ Not on the menu\n1 × Old cake ⚠ No longer on the menu");
    const arabic = loadWorker("ar-EG");
    await arabic.push({ table: "4", items: [{ q: 1, n: "بيتزا", x: "not_on_menu" }] });
    expect(arabic.shown[0]!.body).toBe("1 × بيتزا ⚠ ليس في القائمة");
  });
});

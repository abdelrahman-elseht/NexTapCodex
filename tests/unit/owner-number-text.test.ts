// The one number rule of the owner app's boxes (apps/owner/number-text.ts): what a box holds while typing and what the
// text is read as, typed key by key and pasted. Excludes each box's own range and message.
import { describe, expect, it } from "vitest";
import { parseDefaultReady } from "@/apps/owner/counter-ring/default-ready-choice";
import { plainBox, plainDigits, readDecimal, readHundredths, readWhole } from "@/apps/owner/number-text";
import { minutes } from "@/apps/owner/screens/live-editor/editors/order-times-model";
import { wholeIn } from "@/apps/owner/screens/loyalty";
import { minorFromTyped } from "@/apps/owner/screens/loyalty-minimum";

/** What the box holds after typing `text` one key at a time (the box keeps plainDigits of its own value plus the key). */
const typed = (text: string) => [...text].reduce((box, key) => plainDigits(box + key), "");
const both = (text: string) => [typed(text), plainDigits(text)];

describe("money and percent boxes", () => {
  it.each([
    ["12,50", 1250], ["12،50", 1250], ["12.50", 1250], ["١٢٫٥٠", 1250], ["۱۲٫۵", 1250], ["١٢،٥٠", 1250], ["12,5", 1250],
    ["1,250", 125000], ["1٬250", 125000], ["١٬٢٥٠", 125000], ["١،٢٥٠", 125000], ["1,250.50", 125050], ["١٬٢٥٠٫٥٠", 125050],
    ["1,250,000", 125000000], ["1250", 125000], ["0.29", 29], [".5", 50], ["12.", 1200], [" 12 ", 1200], ["\u200f١٢", 1200], ["0", 0],
  ])("reads %j as %i hundredths, typed or pasted", (text, expected) => {
    for (const box of both(text)) expect(readHundredths(box)).toBe(expected);
  });

  it.each(["12,", "1,2500", "1250,500", "0,250", "1.250,50", "12,500.999", "1.001", "12..5", "1 250", "-5", "150 ج.م", "abc", "1e2", ".", "12٬50", "90071992547409.92"])(
    "does not turn %j into a number, or into an empty box", (text) => {
      for (const box of both(text)) {
        expect(box).not.toBe("");
        expect(readHundredths(box)).toBeUndefined();
      }
    });

  it("reads an empty box as empty", () => expect([readHundredths(""), readHundredths("  ")]).toEqual([null, null]));
});

describe("whole-number boxes", () => {
  it.each([["10", 10], ["١٠", 10], ["۱۰", 10], ["08", 8], ["1,000", 1000]])("reads %j as %i", (text, expected) => {
    for (const box of both(text)) expect(readWhole(box)).toBe(expected);
  });

  it.each(["2.5", "٢٫٥", "2,5", "2.", "ten", "-1"])("never reads %j as a different number", (text) => {
    for (const box of both(text)) expect(readWhole(box)).toBeUndefined();
  });
});

describe("free number boxes", () => {
  it("keeps decimals and a minus sign", () => {
    expect(["-2.125", "1,250", "12,5", ""].map((text) => readDecimal(typed(text)))).toEqual([-2.125, 1250, 12.5, null]);
    expect(["-", "1-2", "x"].map(readDecimal)).toEqual([undefined, undefined, undefined]);
  });
});

describe("the other amount and count boxes use the same rule", () => {
  it.each([["1,250", 125000], ["١٬٢٥٠", 125000], ["12,50", 1250], ["۱۵۰", 15000], ["", 0]])("loyalty's minimum order reads %j", (text, minor) => {
    for (const box of both(text)) expect(minorFromTyped(box)).toBe(minor);
  });
  it("reads Persian and Arabic digits in whole-number boxes, and refuses a decimal", () => {
    for (const read of [parseDefaultReady, (text: string) => wholeIn(text, [1, 240]), minutes]) {
      expect([typed("١٥"), typed("۱۵"), typed("1.5")].map(read)).toEqual([15, 15, null]);
    }
  });
});

describe("a box rewritten while it is typed in", () => {
  const box = (value: string, caret: number) => {
    const input = { value, selectionStart: caret as number | null, selectionEnd: caret as number | null,
      setSelectionRange(start: number | null, end: number | null) { this.selectionStart = start; this.selectionEnd = end; } };
    return input;
  };

  it.each([["٤٥", 2, "45", 2], ["1٤5", 2, "145", 2], ["12٫5", 3, "12.5", 3], ["۱۲", 1, "12", 1], ["١٬٢٥٠", 2, "1,250", 2], ["\u200f٤٥", 2, "45", 1]])(
    "turns %j with the cursor at %i into %j, cursor at %i", (typed, caret, plain, after) => {
      const input = box(typed, caret);
      expect(plainBox(input)).toBe(plain);
      expect([input.value, input.selectionStart, input.selectionEnd]).toEqual([plain, after, after]);
    });

  it("leaves a plain box and its cursor alone", () => {
    const input = box("12.50", 1);
    expect(plainBox(input)).toBe("12.50");
    expect(input.selectionStart).toBe(1);
  });
});

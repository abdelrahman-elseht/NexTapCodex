// Covers comparing the two reads of a menu page (onboarding/menu-agree.ts): only a row whose prices differ from every same-named row of the second read is marked; rows the
// second read lacks, or a missing second read, mark nothing; the same name in another section is matched by its own section first.
import { describe, expect, it } from "vitest";
import { priceDisagreements } from "../../workers/phase1-foundation/src/onboarding/menu-agree";
import type { RawMenuRow } from "../../workers/phase1-foundation/src/onboarding/models";

const row = (nameEn: string, priceMinor: number, extra: Partial<RawMenuRow> = {}): RawMenuRow => ({ nameEn, priceMinor, ...extra });

describe("two reads of a page", () => {
  it("marks only the rows whose prices differ", () => {
    const first = [row("Extra Mozzarella", 2199), row("Latte", 6000), row("Mocha", 8000)];
    const second = [row("Mocha", 8000), row("Latte", 6000), row("Extra Mozzarella", 2499)];
    expect(priceDisagreements(first, second)).toEqual([true, false, false]);
  });

  it("marks nothing when the second read is missing or has no row of that name", () => {
    expect(priceDisagreements([row("Latte", 6000)], null)).toEqual([false]);
    expect(priceDisagreements([row("Latte", 6000)], [row("Mocha", 8000)])).toEqual([false]);
  });

  it("matches the same name by its section first, so three Strawberries are judged each", () => {
    const first = [row("Strawberry", 8999, { section: "Juice" }), row("Strawberry", 9999, { section: "Smoothies" }), row("Strawberry", 11999, { section: "Milk Shake" })];
    const second = [row("Strawberry", 9999, { section: "Smoothies" }), row("Strawberry", 8999, { section: "Juice" }), row("Strawberry", 11499, { section: "Milk Shake" })];
    expect(priceDisagreements(first, second)).toEqual([false, false, true]);
  });

  it("falls back to any row of that name when the section was written differently, and matches by either language's name", () => {
    expect(priceDisagreements([row("Latte", 6000, { section: "BREAK Fast" })], [row("Latte", 6000, { section: "Breakfast" })])).toEqual([false]);
    expect(priceDisagreements([{ nameAr: "لاتيه", priceMinor: 6000 }], [{ nameAr: "لاتيه", nameEn: "Latte", priceMinor: 7000 }])).toEqual([true]);
  });

  it("compares the size prices and the amounts choices add too", () => {
    const sizes = (a: number, b: number) => [{ label: "S", priceMinor: a }, { label: "D", priceMinor: b }];
    expect(priceDisagreements([row("Turkish", 4999, { sizes: sizes(4999, 6499) })], [row("Turkish", 4999, { sizes: sizes(4999, 6999) })])).toEqual([true]);
    expect(priceDisagreements([row("Turkish", 4999, { sizes: sizes(4999, 6499) })], [row("Turkish", 4999, { sizes: sizes(4999, 6499) })])).toEqual([false]);
    const extras = (plusMinor: number) => [{ title: "Extras", multi: true, choices: [{ label: "Cheese", plusMinor }] }];
    expect(priceDisagreements([row("Sandwich", 5000, { options: extras(1000) })], [row("Sandwich", 5000, { options: extras(1500) })])).toEqual([true]);
  });
});

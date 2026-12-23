// The owner app's Arabic calls the people who visit the cafe العملاء / العميل (CODEBOOK.md). Onboarding is not covered.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const OWNER = "apps/owner";
const SKIP = new Set(["node_modules", "onboarding", "pictures"]);
// «ضيف» alone is also the everyday verb "add", so the singular noun is matched by its article or the word before it.
const OTHER_WORDS = /زباين|زبائن|زبون|ضيوف|(?<![ء-ي])[وف]?(?:ال|بال|كال|لل|ل)ضيف(?![ء-ي])|(?:أختام|حذف|طلب|رقم|هاتف|موبايل|بطاقة|صفحة|رسالة|كل) ضيف(?![ء-ي])|ضيف جديد/;
/** A Help topic's search words may hold the old words, so someone who types them still finds the topic. */
const SEARCH_WORDS = /\bwords: \{[^}\n]*\}/g;

const sources = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
  if (entry.isDirectory()) return SKIP.has(entry.name) ? [] : sources(join(folder, entry.name));
  return /\.(tsx?|js|json|html|webmanifest)$/.test(entry.name) ? [join(folder, entry.name)] : [];
});

describe("owner app Arabic", () => {
  it("calls the cafe's visitors العملاء, never الزباين or الضيوف", () => {
    const files = sources(OWNER);
    expect(files.length).toBeGreaterThan(50);
    const found = files.flatMap((file) => readFileSync(file, "utf8").replace(SEARCH_WORDS, "").split("\n")
      .filter((line) => OTHER_WORDS.test(line)).map((line) => `${file}: ${line.trim()}`));
    expect(found).toEqual([]);
  });
});

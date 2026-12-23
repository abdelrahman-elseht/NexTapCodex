// Covers the tolerant answer reader (bot/openrouter-tolerant.ts) with the real answer that lost four rows live: one object holding two "section" and two "rows" keys.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseAnswer } from "../../workers/phase1-foundation/src/bot/openrouter-tolerant";
import { parseMenuRows } from "../../workers/phase1-foundation/src/bot/openrouter-parse";

const raw = readFileSync(new URL("../fixtures/griffin-menu-duplicate-rows-answer.txt", import.meta.url), "utf8");

describe("parseAnswer", () => {
  it("is JSON.parse for an ordinary answer, and null for text that is not JSON", () => {
    const ordinary = '{"sections":[{"section":{"en":"Hot"},"rows":[["Latte",60]]},{"section":{"en":"Cold"},"rows":[["Mojito",80]]}]}';
    expect(parseAnswer(ordinary)).toEqual(JSON.parse(ordinary));
    expect(parseAnswer("not json")).toBeNull();
    expect(parseAnswer('{"rows":[["a",1]],"x":"has \\"rows\\" in a string"}')).toEqual({ rows: [["a", 1]], x: 'has "rows" in a string' });
  });

  it("shows the live answer lost its first group to JSON.parse, and keeps both groups with the tolerant reader", () => {
    type Answer = { sections: Array<{ section: { en: string }; rows: unknown[] }> };
    expect((JSON.parse(raw) as Answer).sections.map((group) => [group.section.en, group.rows.length])).toEqual([["CLUB Sandwiches", 5]]); // the 4 Breakfast rows are gone
    expect((parseAnswer(raw) as Answer).sections.map((group) => [group.section.en, group.rows.length])).toEqual([["BREAK Fast", 4], ["CLUB Sandwiches", 5]]);
  });

  it("gives parseMenuRows the rows of every group, with their own sections", () => {
    const rows = parseMenuRows(parseAnswer(raw));
    const sectionOf = (name: string) => rows.find((row) => row.nameEn === name)?.section;
    expect(sectionOf("CHEESY OMELETTE")).toBe("BREAK Fast");
    expect(sectionOf("CROQUE MADAME")).toBe("CLUB Sandwiches");
    expect(rows).toHaveLength(9);
    expect(parseMenuRows(JSON.parse(raw))).toHaveLength(5);
  });

  it("gives a repeated group that has no heading of its own the heading before it, and leaves other repeated keys as JSON.parse does", () => {
    const merged = '{"sections":[{"section":{"en":"A"},"rows":[["x",1]],"rows":[["y",2]],"section":{"en":"B"},"rows":[["z",3]]}]}';
    const sections = (parseAnswer(merged) as { sections: Array<{ section: { en: string }; rows: unknown[][] }> }).sections;
    expect(sections.map((group) => [group.section.en, group.rows[0]![0]])).toEqual([["A", "x"], ["A", "y"], ["B", "z"]]);
    expect(parseAnswer('{"a":1,"a":2}')).toEqual({ a: 2 });
  });
});

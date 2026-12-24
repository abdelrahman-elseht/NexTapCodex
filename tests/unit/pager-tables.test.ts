// Owns the pager table rules (lists, ranges, sections and which phones ring); excludes storage and delivery.
import { describe, expect, it } from "vitest";
import { canonicalTableNumber, clipStoredTables, formatTableList, pagerRecipients, parseTableList, ringsTable, sectionsOf, sectionSummary, tableNumberWithin } from "../../workers/phase1-foundation/src/domain/pager-tables";

describe("pager tables", () => {
  it("reads owner lists in English or Arabic digits", () => {
    expect(parseTableList("1-3, 8 5", 10)).toEqual({ ok: true, tables: [1, 2, 3, 5, 8] });
    expect(parseTableList("١–٣، 7", null)).toEqual({ ok: true, tables: [1, 2, 3, 7] });
    expect(parseTableList("11", 10)).toEqual({ ok: false, error: "out_of_range" });
    expect(parseTableList("5-2", 10)).toEqual({ ok: false, error: "invalid" });
    expect(parseTableList("0", 10)).toEqual({ ok: false, error: "invalid" });
    expect(parseTableList("  ", 10)).toEqual({ ok: false, error: "empty" });
  });
  it("writes compact ranges", () => {
    expect(formatTableList([5, 1, 2, 3, 9, 10])).toBe("1-3,5,9-10");
  });
  it("gives one form per guest table", () => {
    for (const typed of ["5", "05", " 0005 ", "٥", "٠٥", "۵"]) expect(canonicalTableNumber(typed), typed).toBe("5");
    expect(canonicalTableNumber("0")).toBe("0");
    expect(canonicalTableNumber("A3")).toBe("A3");
  });

  it("checks a guest's table against the count", () => {
    expect(tableNumberWithin("7", 10)).toBe(7);
    expect(tableNumberWithin("11", 10)).toBeNull();
    expect(tableNumberWithin("A3", 10)).toBeNull();
    expect(tableNumberWithin("A3", null)).toBeNull();
    expect(tableNumberWithin("0", null)).toBeNull();
  });
  it("trims sections to a lower count and gives an emptied section every table", () => {
    expect(clipStoredTables("1-5,9", 4)).toBe("1-4");
    expect(clipStoredTables("9-12", 8)).toBeNull();
    expect(clipStoredTables(null, 8)).toBeNull();
  });
  it("picks the section first, every phone when no section has the table", () => {
    const rows = [{ id: "a", tables: "1-5" }, { id: "b", tables: "6-10" }, { id: "c", tables: null }];
    expect(pagerRecipients(rows, 3)).toEqual({ first: [rows[0], rows[2]], fallback: [rows[1]] });
    expect(pagerRecipients(rows.slice(0, 2), 20)).toEqual({ first: rows.slice(0, 2), fallback: [] });
    expect(pagerRecipients(rows, null)).toEqual({ first: rows, fallback: [] });
  });
  it("lists uncovered and shared tables for the owner", () => {
    expect(sectionSummary(["1-5", "5-7"], 9)).toEqual({ uncovered: [8, 9], shared: [5], split: true });
    expect(sectionSummary([null, null], 9)).toEqual({ uncovered: [], shared: [], split: false });
    expect(sectionSummary(["1-5", null], 9)).toEqual({ uncovered: [], shared: [], split: true });
  });
});

describe("the waiting orders a phone is given", () => {
  it("are those of the tables whose alert rings it first", () => {
    for (const sections of [["1-3", "7-9"], ["1-3", null], ["2", "2-4", "8"], [null, null]]) {
      const phones = sections.map((tables) => ({ tables }));
      for (const phone of phones) {
        for (const table of ["1", "2", "4", "8", "12", "D:abc", "P:abc", "A3"]) {
          const rung = pagerRecipients(phones, tableNumberWithin(table, null)).first.includes(phone);
          expect(ringsTable(table, sectionsOf(phones, phone.tables)), `${JSON.stringify(sections)} ${phone.tables} ${table}`).toBe(rung);
        }
      }
    }
  });
});

// Owns the pager's table rules: the owner's table count, each connected phone's tables (its waiter section), and which
// phones an order for a table rings. Pure; storage lives in pager-subscriptions.ts and delivery in pager-push.ts.
// The owner app imports the parsing and summary helpers so its screen and the Worker agree.

/** Highest table count an owner can set. */
export const maxTableCount = 500;

export type TableListResult = { ok: true; tables: number[] } | { ok: false; error: "invalid" | "out_of_range" | "empty" };

/** Reads an owner's list such as "1-5, 8 10" (Arabic-Indic digits and an en dash are accepted). */
export function parseTableList(text: string, tableCount: number | null): TableListResult {
  const normal = text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[–—،]/g, (c) => (c === "،" ? "," : "-"));
  const parts = normal.split(/[\s,]+/).filter(Boolean);
  if (!parts.length) return { ok: false, error: "empty" };
  const found = new Set<number>();
  const limit = tableCount ?? maxTableCount;
  for (const part of parts) {
    const match = /^(\d{1,4})(?:-(\d{1,4}))?$/.exec(part);
    if (!match) return { ok: false, error: "invalid" };
    const from = Number(match[1]);
    const to = match[2] ? Number(match[2]) : from;
    if (from < 1 || to < from) return { ok: false, error: "invalid" };
    if (to > limit) return { ok: false, error: "out_of_range" };
    for (let n = from; n <= to; n++) found.add(n);
  }
  return { ok: true, tables: [...found].sort((a, b) => a - b) };
}

/** Writes sorted table numbers as compact ranges: [1,2,3,5] becomes "1-3,5". */
export function formatTableList(tables: readonly number[]): string {
  const sorted = [...new Set(tables)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i]!;
    let end = start;
    while (sorted[i + 1] === end + 1) end = sorted[++i]!;
    parts.push(end === start ? String(start) : `${start}-${end}`);
  }
  return parts.join(",");
}

/** Expands a stored range string; an unreadable value counts as no tables. */
export function storedTables(value: string | null): number[] | null {
  if (value === null) return null;
  const parsed = parseTableList(value, null);
  return parsed.ok ? parsed.tables : [];
}

/** A guest's table text as one form per table, so limits, repeats and sections see one table: Arabic-Indic digits become
 * 0-9 and a number loses its leading zeros ("٠٥", "05" and "5" are table 5). Other text (such as "A3") is kept. */
export function canonicalTableNumber(text: string): string {
  const ascii = text.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
  return /^\d+$/.test(ascii) ? String(Number(ascii)) : ascii;
}

/** A guest's table number as a whole number within the owner's count, or null when it is outside. Without a count any
 * table text the guest route accepts is fine and the number is only used to pick phones. */
export function tableNumberWithin(tableNumber: string, tableCount: number | null): number | null {
  if (!/^\d{1,4}$/.test(tableNumber)) return null;
  const value = Number(tableNumber);
  if (value < 1) return null;
  if (tableCount !== null && value > tableCount) return null;
  return value;
}

/** Keeps a section within a lowered table count. A section left with no table becomes every table again, so that phone
 * never goes quiet without the owner noticing. */
export function clipStoredTables(value: string | null, tableCount: number): string | null {
  const tables = storedTables(value);
  if (tables === null) return null;
  const kept = tables.filter((n) => n <= tableCount);
  return kept.length ? formatTableList(kept) : null;
}

export type PagerTarget = { tables: string | null };

/** Splits connected phones for one order: first the phones whose section has the table plus the phones that take
 * every table; the rest are the fallback, rung when no first phone can be reached. When no phone covers the table,
 * every phone is first, so an order is never missed. */
export function pagerRecipients<T extends PagerTarget>(rows: readonly T[], table: number | null): { first: T[]; fallback: T[] } {
  if (table === null) return { first: [...rows], fallback: [] };
  const first = rows.filter((row) => row.tables === null || (storedTables(row.tables) ?? []).includes(table));
  if (!first.length) return { first: [...rows], fallback: [] };
  return { first, fallback: rows.filter((row) => !first.includes(row)) };
}

/** One phone's section and what the page's phones cover between them: `mine` null is every table, `covered` null means some
 * phone takes every table. */
export type Sections = { mine: number[] | null; covered: number[] | null };

/** The sections for the phone whose saved tables are `mine`, among the phones an order can ring. */
export function sectionsOf(phones: ReadonlyArray<PagerTarget>, mine: string | null): Sections {
  const own = storedTables(mine);
  if (own === null) return { mine: null, covered: null };
  const lists = phones.map((phone) => storedTables(phone.tables));
  return { mine: own, covered: lists.includes(null) ? null : [...new Set([...own, ...lists.flatMap((list) => list ?? [])])] };
}

/** Whether pagerRecipients rings this phone first for an order of this table: its own tables, delivery, pickup and lettered
 * tables (they ring every phone), and a table no phone covers. */
export function ringsTable(table: string, { mine, covered }: Sections): boolean {
  const value = tableNumberWithin(table, null);
  return mine === null || value === null || mine.includes(value) || (covered !== null && !covered.includes(value));
}

/** For the owner screen: tables no section covers (they ring every phone) and tables in more than one section. */
export function sectionSummary(sections: ReadonlyArray<string | null>, tableCount: number | null): { uncovered: number[]; shared: number[]; split: boolean } {
  const lists = sections.map(storedTables);
  const split = lists.some((list) => list !== null);
  if (!split) return { uncovered: [], shared: [], split };
  const everyTable = lists.some((list) => list === null);
  const counts = new Map<number, number>();
  for (const list of lists) for (const n of list ?? []) counts.set(n, (counts.get(n) ?? 0) + 1);
  const shared = [...counts].filter(([, count]) => count > 1).map(([n]) => n).sort((a, b) => a - b);
  const uncovered: number[] = [];
  if (tableCount !== null && !everyTable) for (let n = 1; n <= tableCount; n++) if (!counts.has(n)) uncovered.push(n);
  return { uncovered, shared, split };
}

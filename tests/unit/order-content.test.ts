// Owns the sealing of a waiting order's kept contents (domain/order-content.ts): it opens only for the page and order it was
// sealed for, with the same secret and while the hour's key is there, and an order goes on without it when there is no
// secret. The real object, its clock and its rows are phase1-order-contents.test.ts.
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { migrateOrderBook, type OrderSql } from "../../workers/phase1-foundation/src/domain/order-book";
import { KeptContents } from "../../workers/phase1-foundation/src/domain/order-content";

const secret = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
const push = new TextEncoder().encode(JSON.stringify({ name: "Sara Magdy" }));
const hour = 3_600_000, start = Date.UTC(2026, 11, 24, 10);

async function book(): Promise<OrderSql> {
  const file = new DatabaseSync(":memory:");
  const sql: OrderSql = {
    all: async <T>(query: string, ...args: unknown[]) => file.prepare(query).all(...(args as never[])) as T[],
    run: async (query: string, ...args: unknown[]) => Number(file.prepare(query).run(...(args as never[])).changes),
  };
  await migrateOrderBook(sql);
  return sql;
}

afterEach(() => { vi.restoreAllMocks(); });

describe("kept order contents", () => {
  it("open for that page's order alone, sealed afresh each time", async () => {
    const sql = await book(), kept = new KeptContents(sql, "p", secret);
    const sealed = (await kept.seal("o", push, start))!;
    expect(await kept.open("o", sealed)).toEqual({ name: "Sara Magdy" });
    expect(await kept.seal("o", push, start)).not.toBe(sealed);
    expect(sealed).not.toContain("Sara");
    for (const other of [new KeptContents(sql, "other", secret), new KeptContents(sql, "p", "x".repeat(43)), new KeptContents(sql, "p", undefined)]) {
      expect(await other.open("o", sealed)).toBeNull();
    }
    expect(await kept.open("other", sealed)).toBeNull();
  });

  it("do not open once the nightly run has dropped their hour's key, and it writes nothing when there is none to drop", async () => {
    const sql = await book(), kept = new KeptContents(sql, "p", secret);
    const sealed = (await kept.seal("o", push, start))!;
    const writes = vi.spyOn(sql, "run");
    await kept.dropOldKeys(start + hour);
    expect([writes.mock.calls.length, await kept.open("o", sealed)]).toEqual([0, { name: "Sara Magdy" }]);
    await kept.dropOldKeys(start + 2 * hour);
    expect([writes.mock.calls.length, await kept.open("o", sealed)]).toEqual([1, null]);
    await kept.dropOldKeys(start + 3 * hour);
    expect(writes.mock.calls.length).toBe(1);
  });

  it("lose only the hour before when the nightly run finds the newer key still wanted", async () => {
    const sql = await book(), kept = new KeptContents(sql, "p", secret);
    const older = (await kept.seal("a", push, start))!, newer = (await kept.seal("b", push, start + hour))!;
    await kept.dropOldKeys(start + 2 * hour);
    expect([await kept.open("a", older), await kept.open("b", newer)]).toEqual([null, { name: "Sara Magdy" }]);
  });

  it("are not kept without the secret, said in one line that names nothing of the order", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const sql = await book();
    for (const bad of [undefined, "short"]) expect(await new KeptContents(sql, "p", bad).seal("o", push, start)).toBeNull();
    expect(warn.mock.calls).toEqual([["order_contents_not_kept", "no_secret"], ["order_contents_not_kept", "no_secret"]]);
  });
});

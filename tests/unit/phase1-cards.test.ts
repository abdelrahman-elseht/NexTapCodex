import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { describe, expect, it } from "vitest";
import { assignCard, changeCardState, resolveCard } from "../../workers/phase1-foundation/src/domain/cards";

class FakeD1 {
  readonly statements: Array<{ sql: string; values: unknown[] }> = [];
  firstRows: unknown[] = [];
  batchChanges = [1, 1, 1];

  prepare(sql: string): D1PreparedStatement {
    const entry = { sql, values: [] as unknown[] };
    this.statements.push(entry);
    const statement = {
      bind: (...values: unknown[]) => { entry.values = values; return statement; },
      first: async () => this.firstRows.shift() ?? null,
      all: async () => ({ results: [] }),
      run: async () => ({ success: true, meta: { changes: 1 } }),
      raw: async () => [],
    };
    return statement as unknown as D1PreparedStatement;
  }

  async batch(statements: D1PreparedStatement[]) {
    return statements.map((_statement, index) => ({ success: true, meta: { changes: this.batchChanges[index] ?? 1 } }));
  }
}

const card = {
  cardId: "card_opaque_1",
  businessId: "biz_opaque_1",
  state: "inactive" as const,
  assignedPageId: null,
  revision: 2,
};

describe("card assignment and history service", () => {
  it("activates an eligible card and batches its append-only history with the revision update", async () => {
    const db = new FakeD1();
    db.firstRows = [card, { id: "page_opaque_1" }];

    const result = await assignCard(db as unknown as D1Database, {
      actorId: "staff_opaque_1", businessId: "biz_opaque_1", cardId: card.cardId,
      pageId: "page_opaque_1", expectedRevision: 2, reason: "Initial setup",
    });

    expect(result).toEqual({ cardId: card.cardId, state: "active", assignedPageId: "page_opaque_1", revision: 3 });
    expect(db.statements[0]?.sql).toContain("b.business_id = ?");
    expect(db.statements[1]?.sql).toContain("published_publication_id");
    expect(db.statements[2]?.sql).toContain("revision = revision + 1");
    expect(db.statements[2]?.sql).toContain("last_operation_id = ?");
    expect(db.statements[3]?.sql).toContain("INSERT INTO card_assignment_history");
    expect(db.statements[3]?.sql).toContain("reason");
    expect(db.statements[3]?.values).toContain("Initial setup");
    expect(db.statements[3]?.sql).toContain("WHERE EXISTS");
    expect(db.statements[4]?.sql).toContain("INSERT INTO audit_events");
    expect(db.statements[2]?.values[3]).toBe(db.statements[3]?.values.at(-1));
  });

  it("conditions history on this mutation's CAS marker when equal outcome already exists", async () => {
    const db = new FakeD1();
    db.firstRows = [card, { id: "page_opaque_1" }];
    db.batchChanges = [0, 0, 0];

    await expect(assignCard(db as unknown as D1Database, {
      actorId: "staff_opaque_1", businessId: "biz_opaque_1", cardId: card.cardId,
      pageId: "page_opaque_1", expectedRevision: 2, reason: "Concurrent assignment",
    })).rejects.toThrow("Card revision conflict");

    expect(db.statements[3]?.sql).toContain("last_operation_id = ?");
    expect(db.statements[3]?.values.at(-1)).toBe(db.statements[2]?.values[3]);
    expect(db.statements[3]?.sql).not.toContain("revision = ?");
    expect(db.statements[4]?.sql).toContain("INSERT INTO audit_events");
  });

  it("rejects a retry with the losing revision and denies cards from another business", async () => {
    const stale = new FakeD1();
    stale.firstRows = [{ ...card, state: "active", assignedPageId: "page_opaque_1", revision: 3 }];
    await expect(assignCard(stale as unknown as D1Database, {
      actorId: "staff_opaque_1", businessId: "biz_opaque_1", cardId: card.cardId,
      pageId: "page_opaque_1", expectedRevision: 2, reason: "Retry",
    })).rejects.toThrow("Card revision conflict");
    expect(stale.statements).toHaveLength(1);

    const crossBusiness = new FakeD1();
    await expect(changeCardState(crossBusiness as unknown as D1Database, {
      actorId: "staff_opaque_1", businessId: "other_business", cardId: card.cardId,
      state: "disabled", expectedRevision: 2, reason: "Cross business attempt",
    })).rejects.toThrow("Card not found in business scope");
    expect(crossBusiness.statements[0]?.sql).toContain("b.business_id = ?");
    expect(crossBusiness.statements).toHaveLength(1);
  });

  it("rejects stale revisions before writing history", async () => {
    const db = new FakeD1();
    db.firstRows = [{ ...card, revision: 9 }];

    await expect(changeCardState(db as unknown as D1Database, {
      actorId: "staff_opaque_1", businessId: "biz_opaque_1", cardId: card.cardId,
      state: "disabled", expectedRevision: 2, reason: "Lost card",
    })).rejects.toThrow("Card revision conflict");
    expect(db.statements).toHaveLength(1);
  });

  it("resolves only an active, published, available D1 assignment", async () => {
    const db = new FakeD1();
    db.firstRows = [
      { pageId: "page_opaque_1", businessId: "biz_opaque_1" },
      { pageId: "page_opaque_1", businessId: "biz_opaque_1", slug: "northside" },
    ];
    await expect(resolveCard(db as unknown as D1Database, "opaque-token"))
      .resolves.toEqual({ pageId: "page_opaque_1", businessId: "biz_opaque_1", slug: "northside" });
    expect(db.statements[0]?.sql).toContain("c.state = 'active'");
    expect(db.statements[1]?.sql).toContain("page_publications");
    expect(db.statements[1]?.values).toEqual(["page_opaque_1", "biz_opaque_1"]);
  });

  it("returns no assignment for unknown or inactive tokens", async () => {
    const db = new FakeD1();
    await expect(resolveCard(db as unknown as D1Database, "opaque-token")).resolves.toBeNull();
    expect(db.statements).toHaveLength(1);
  });
});

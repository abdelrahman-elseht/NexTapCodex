import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import { describe, expect, it } from "vitest";
import { createManufacturingBatch, exportManufacturingBatch } from "../../workers/phase1-foundation/src/domain/manufacturing";

class FakeD1 {
  readonly statements: Array<{ sql: string; values: unknown[] }> = [];
  readonly batchStatements: Array<D1PreparedStatement[]> = [];
  firstRows: unknown[] = [];
  allRows: unknown[] = [];

  prepare(sql: string): D1PreparedStatement {
    const entry = { sql, values: [] as unknown[] };
    this.statements.push(entry);
    const statement = {
      bind: (...values: unknown[]) => { entry.values = values; return statement; },
      first: async () => this.firstRows.shift() ?? null,
      all: async () => ({ results: this.allRows }),
      run: async () => ({ success: true, meta: { changes: 1 } }),
      raw: async () => [],
    };
    return statement as unknown as D1PreparedStatement;
  }

  async batch(statements: D1PreparedStatement[]) {
    this.batchStatements.push(statements);
    return statements.map(() => ({ success: true, meta: { changes: 1 } }));
  }
}

describe("manufacturing batch service", () => {
  it("creates an unassigned batch within quantity bounds and records an idempotency receipt", async () => {
    const db = new FakeD1();
    const result = await createManufacturingBatch(db as unknown as D1Database, {
      actorId: "staff_opaque_1", businessId: "biz_opaque_1", quantity: 2, idempotencyKey: "request-opaque-1",
    });

    expect(result.batchCode).toMatch(/^BATCH-[A-F0-9]{32}$/);
    expect(result.quantity).toBe(2);
    expect(result.replayed).toBe(false);
    const statements = db.batchStatements[0] ?? [];
    expect(statements).toHaveLength(4);
    expect(db.statements[0]?.sql).toContain("FROM operation_receipts");
    expect(db.statements[1]?.sql).toContain("operation_receipts");
    expect(db.statements[2]?.sql).toContain("INSERT INTO card_batches");
    expect(db.statements[2]?.sql).toContain("status = 'active'");
    expect(db.statements[3]?.sql).toContain("'inactive', NULL");
    expect(db.statements[4]?.sql).toContain("'inactive', NULL");
  });

  it("rejects out-of-range quantities without touching D1", async () => {
    const db = new FakeD1();
    await expect(createManufacturingBatch(db as unknown as D1Database, {
      actorId: "staff_opaque_1", businessId: "biz_opaque_1", quantity: 1001, idempotencyKey: "key",
    })).rejects.toThrow("1 to 1000");
    expect(db.statements).toHaveLength(0);
  });

  it("replays the recorded batch when the idempotency key and request match", async () => {
    const db = new FakeD1();
    const fingerprint = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(
      JSON.stringify({ businessId: "biz_opaque_1", quantity: 2 }),
    ));
    const requestHash = Array.from(new Uint8Array(fingerprint), (byte) => byte.toString(16).padStart(2, "0")).join("");
    db.firstRows = [{ requestHash, responseJson: JSON.stringify({ batchId: "batch_opaque_1", batchCode: "BATCH-STABLE", quantity: 2 }) }];

    await expect(createManufacturingBatch(db as unknown as D1Database, {
      actorId: "staff_opaque_1", businessId: "biz_opaque_1", quantity: 2, idempotencyKey: "request-opaque-1",
    })).resolves.toEqual({ batchId: "batch_opaque_1", batchCode: "BATCH-STABLE", quantity: 2, replayed: true });
    expect(db.batchStatements).toHaveLength(0);
  });

  it("exports stored serial/token pairs as CSV, manifest, instructions, and per-card QR SVGs", async () => {
    const db = new FakeD1();
    db.firstRows = [{ id: "batch_opaque_1", businessId: "biz_opaque_1", batchCode: "BATCH-TEST", quantity: 1 }];
    db.allRows = [{ id: "card_opaque_1", token: "secret-token", serial: "BATCH-TEST-0001", state: "inactive", assignedPageId: null }];
    const exported = await exportManufacturingBatch(db as unknown as D1Database, {
      businessId: "biz_opaque_1", batchId: "batch_opaque_1", publicBaseUrl: "https://nextap.example",
      renderQrSvg: (url) => `<svg xmlns="http://www.w3.org/2000/svg"><text>${url}</text></svg>`,
    });

    expect(exported.files.map((file) => file.path)).toEqual([
      "manifest.json", "nfc.csv", "print-instructions.txt", "qr/BATCH-TEST-0001.svg",
    ]);
    expect(exported.files[1]?.body).toContain('"BATCH-TEST-0001","secret-token","https://nextap.example/c/secret-token"');
    expect(exported.files[3]?.body).toContain("/c/secret-token");
  });

  it("rejects a cross-business batch and unsafe non-HTTPS export origin", async () => {
    const missing = new FakeD1();
    await expect(exportManufacturingBatch(missing as unknown as D1Database, {
      businessId: "biz_other", batchId: "batch_opaque_1", publicBaseUrl: "https://nextap.example", renderQrSvg: () => "<svg></svg>",
    })).rejects.toThrow("not found in business scope");

    const unsafe = new FakeD1();
    await expect(exportManufacturingBatch(unsafe as unknown as D1Database, {
      businessId: "biz_opaque_1", batchId: "batch_opaque_1", publicBaseUrl: "http://nextap.example", renderQrSvg: () => "<svg></svg>",
    })).rejects.toThrow("HTTPS");
    expect(unsafe.statements).toHaveLength(0);
  });
});

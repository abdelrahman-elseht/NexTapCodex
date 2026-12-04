import { describe, expect, it, vi } from "vitest";
import type { D1Database, R2Bucket } from "@cloudflare/workers-types";
import { inspectBackupSchemaCoverage, verifyR2Object } from "../../workers/phase1-foundation/src/domain/operations";

describe("operations integrity helpers", () => {
  it("checks exact R2 bytes and reports missing or corrupt artifacts", async () => {
    const bytes = new TextEncoder().encode("verified artifact");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
    const bucket = {
      get: vi.fn(async (key: string) => key === "good" ? { arrayBuffer: async () => bytes.buffer } : null),
    } as unknown as R2Bucket;

    await expect(verifyR2Object(bucket, "good", { sha256, byteLength: bytes.length }))
      .resolves.toMatchObject({ exists: true, matches: true, actualByteLength: bytes.length });
    await expect(verifyR2Object(bucket, "good", { sha256, byteLength: bytes.length + 1 }))
      .resolves.toMatchObject({ exists: true, matches: false });
    await expect(verifyR2Object(bucket, "missing", { sha256, byteLength: bytes.length }))
      .resolves.toMatchObject({ exists: false, matches: false });
  });

  it("compares backup coverage with all live application tables", async () => {
    const db = {
      prepare: vi.fn(() => ({ all: async () => ({ success: true, results: [{ name: "businesses" }, { name: "media_assets" }] }) })),
    } as unknown as D1Database;
    await expect(inspectBackupSchemaCoverage(db, ["businesses", "legacy_table"])).resolves.toEqual({
      missingFromBackupAllowlist: ["media_assets"],
      unknownInBackupAllowlist: ["legacy_table"],
    });
  });
});

import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { BACKUP_RUN_TITLE, describeBackup, latestBackupRun } from "../../scripts/release/backup-check.mjs";

const now = Date.parse("2026-12-15T06:00:00Z");
const run = (id: number, at: string, extra: Record<string, unknown> = {}) =>
  ({ id, created_at: at, display_title: BACKUP_RUN_TITLE, conclusion: "success", ...extra });

describe("daily backup check", () => {
  it("picks the newest successful backup run inside the window", () => {
    const runs = [run(1, "2026-12-14T01:00:00Z"), run(2, "2026-12-15T01:00:00Z"), run(3, "2026-12-15T02:00:00Z", { conclusion: "failure" }),
      run(4, "2026-12-15T03:00:00Z", { display_title: "Staging deploy" })];
    expect(latestBackupRun(runs, now, 30)?.id).toBe(2);
  });

  it("finds nothing when last night's run is missing, failed or too old", () => {
    expect(latestBackupRun([run(1, "2026-12-13T01:00:00Z")], now, 30)).toBeNull();
    expect(latestBackupRun([run(2, "2026-12-15T01:00:00Z", { conclusion: "failure" })], now, 30)).toBeNull();
    expect(latestBackupRun([], now, 30)).toBeNull();
  });

  it("accepts a gzipped export with tables and refuses an empty or broken one", () => {
    const facts = describeBackup(gzipSync("CREATE TABLE a (x);\nCREATE TABLE b (y);\nINSERT INTO a VALUES (1);"));
    expect(facts.tables).toBe(2);
    expect(() => describeBackup(Buffer.alloc(0))).toThrow("backup_empty");
    expect(() => describeBackup(Buffer.from("not gzip"))).toThrow("backup_not_gzip");
    expect(() => describeBackup(gzipSync("-- nothing"))).toThrow("backup_has_no_tables");
  });
});

import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { PlatformProxy } from "wrangler";
import type { D1Database } from "@cloudflare/workers-types";
import { assignCard, changeCardState, resolveCard } from "../../workers/phase1-foundation/src/domain/cards";

let platform: PlatformProxy<{ DB: D1Database }>;
let db: D1Database;

async function applyMigration(path: string): Promise<void> {
  const sql = await readFile(path, "utf8");
  for (const statement of sql.split(";").map((part) => part.trim()).filter(Boolean)) {
    await db.prepare(statement).run();
  }
}

async function rowCount(table: "card_assignment_history" | "audit_events"): Promise<number> {
  const result = await db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).first<{ count: number }>();
  return result?.count ?? 0;
}

describe("card mutation services against isolated migration-backed D1", () => {
  beforeAll(async () => {
    platform = await getPlatformProxy({ persist: false, remoteBindings: false });
    db = platform.env.DB;
    for (const migration of [
      "0001_local_phase1_foundation.sql",
      "0002_local_phase1_domain_contracts.sql",
      "0003_local_business_revision.sql",
      "0004_local_publication_manifest_integrity.sql",
    ]) {
      await applyMigration(`infra/cloudflare/d1/migrations/${migration}`);
    }

    await db.batch([
      db.prepare("INSERT INTO businesses (id,name,status,created_at,updated_at) VALUES ('card-biz','Card business','active','2026-01-01','2026-01-01')"),
      db.prepare(`INSERT INTO business_pages (id,business_id,page_kind,title,slug,language,template_id,created_at,updated_at)
        VALUES ('card-page-a','card-biz','main','Page A','page-a','en','profile-default','2026-01-01','2026-01-01')`),
      db.prepare(`INSERT INTO business_pages (id,business_id,parent_page_id,page_kind,title,slug,language,template_id,created_at,updated_at)
        VALUES ('card-page-b','card-biz','card-page-a','branch','Page B','page-b','en','profile-default','2026-01-01','2026-01-01')`),
      db.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
        VALUES ('pub-a','card-page-a','card-biz',1,'{}','{}','a.html','${"a".repeat(64)}',0,'2026-01-01','2026-01-01')`),
      db.prepare(`INSERT INTO page_publications (id,page_id,business_id,version,snapshot_json,manifest_json,html_key,html_sha256,html_bytes,verified_at,created_at)
        VALUES ('pub-b','card-page-b','card-biz',1,'{}','{}','b.html','${"b".repeat(64)}',0,'2026-01-01','2026-01-01')`),
      db.prepare("UPDATE business_pages SET published_publication_id='pub-a' WHERE id='card-page-a'"),
      db.prepare("UPDATE business_pages SET published_publication_id='pub-b' WHERE id='card-page-b'"),
      db.prepare("INSERT INTO slug_registry (slug,page_id,kind,created_at) VALUES ('page-a','card-page-a','canonical','2026-01-01')"),
      db.prepare("INSERT INTO slug_registry (slug,page_id,kind,created_at) VALUES ('old-page-a','card-page-a','alias','2026-01-02')"),
      db.prepare("INSERT INTO card_batches (id,business_id,batch_code,quantity,created_by,created_at) VALUES ('card-batch','card-biz','BATCH-1',1,'inventory-user','2026-01-01')"),
      db.prepare("INSERT INTO cards (id,batch_id,token,serial,state,created_at,updated_at) VALUES ('card-1','card-batch','permanent-token-1','SERIAL-1','inactive','2026-01-01','2026-01-01')"),
      db.prepare("INSERT INTO staff_identities (subject,role,active,created_at,updated_at) VALUES ('inventory-user','inventory',1,'2026-01-01','2026-01-01')"),
    ]);
  });

  afterAll(async () => { await platform?.dispose(); });

  it("fences stale assignments, preserves audit integrity, and resolves the latest active assignment", async () => {
    const first = await assignCard(db, { actorId: "inventory-user", businessId: "card-biz", cardId: "card-1",
      pageId: "card-page-a", expectedRevision: 1, reason: "Initial assignment" });
    expect(first).toEqual({ cardId: "card-1", state: "active", assignedPageId: "card-page-a", revision: 2 });
    expect(await resolveCard(db, "permanent-token-1")).toEqual({ pageId: "card-page-a", businessId: "card-biz", slug: "page-a" });

    const [winner, stale] = await Promise.allSettled([
      assignCard(db, { actorId: "inventory-user", businessId: "card-biz", cardId: "card-1",
        pageId: "card-page-b", expectedRevision: 2, reason: "Move to branch" }),
      assignCard(db, { actorId: "inventory-user", businessId: "card-biz", cardId: "card-1",
        pageId: "card-page-a", expectedRevision: 2, reason: "Competing stale assignment" }),
    ]);
    expect([winner, stale].filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect([winner, stale].filter((result) => result.status === "rejected")).toHaveLength(1);
    const rejectedResult = [winner, stale].find((result): result is PromiseRejectedResult => result.status === "rejected");
    expect(rejectedResult?.reason).toMatchObject({ message: "Card revision conflict" });
    const winningResult = [winner, stale].find(
      (result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof assignCard>>> => result.status === "fulfilled",
    )!.value;
    const winningReason = winningResult.assignedPageId === "card-page-b" ? "Move to branch" : "Competing stale assignment";
    const winnerCard = await db.prepare("SELECT state, assigned_page_id AS pageId, revision, token FROM cards WHERE id='card-1'")
      .first<{ state: string; pageId: string; revision: number; token: string }>();
    expect(winnerCard).toMatchObject({ state: "active", pageId: winningResult.assignedPageId, revision: 3, token: "permanent-token-1" });
    expect(await rowCount("card_assignment_history")).toBe(2);
    expect(await rowCount("audit_events")).toBe(2);
    const histories = await db.prepare("SELECT operation, reason FROM card_assignment_history WHERE card_id='card-1' ORDER BY created_at, rowid")
      .all<{ operation: string; reason: string }>();
    expect(histories.results?.map(({ operation, reason }) => ({ operation, reason }))).toEqual([
      { operation: "assigned", reason: "Initial assignment" },
      { operation: "reassigned", reason: winningReason },
    ]);
    const auditMetadata = await db.prepare("SELECT metadata_json AS metadata FROM audit_events WHERE entity_id='card-1' ORDER BY rowid")
      .all<{ metadata: string }>();
    expect(auditMetadata.results?.map((row) => JSON.parse(row.metadata))).toEqual([
      { reason: "Initial assignment" }, { reason: winningReason },
    ]);
    const winningSlug = winningResult.assignedPageId === "card-page-b" ? "page-b" : "page-a";
    expect(await resolveCard(db, "permanent-token-1")).toEqual({ pageId: winningResult.assignedPageId, businessId: "card-biz", slug: winningSlug });
    expect(await db.prepare("SELECT page_id FROM slug_registry WHERE slug='old-page-a' AND kind='alias'").first())
      .toBeTruthy();

    const deactivated = await changeCardState(db, { actorId: "inventory-user", businessId: "card-biz", cardId: "card-1",
      state: "inactive", expectedRevision: 3, reason: "Card returned to inventory" });
    expect(deactivated).toEqual({ cardId: "card-1", state: "inactive", assignedPageId: null, revision: 4 });
    expect(await resolveCard(db, "permanent-token-1")).toBeNull();
    const inactiveReload = await db.prepare("SELECT state, assigned_page_id AS pageId, revision, token FROM cards WHERE id='card-1'")
      .first<{ state: string; pageId: string | null; revision: number; token: string }>();
    expect(inactiveReload).toEqual({ state: "inactive", pageId: null, revision: 4, token: "permanent-token-1" });

    const reassigned = await assignCard(db, { actorId: "inventory-user", businessId: "card-biz", cardId: "card-1",
      pageId: "card-page-b", expectedRevision: 4, reason: "Reassigned after deactivation" });
    expect(reassigned).toEqual({ cardId: "card-1", state: "active", assignedPageId: "card-page-b", revision: 5 });
    expect(await resolveCard(db, "permanent-token-1")).toEqual({ pageId: "card-page-b", businessId: "card-biz", slug: "page-b" });
    const finalReload = await db.prepare("SELECT state, assigned_page_id AS pageId, revision, token FROM cards WHERE id='card-1'")
      .first<{ state: string; pageId: string | null; revision: number; token: string }>();
    expect(finalReload).toEqual({ state: "active", pageId: "card-page-b", revision: 5, token: "permanent-token-1" });
    expect(await rowCount("card_assignment_history")).toBe(4);
    expect(await rowCount("audit_events")).toBe(4);
    const history = await db.prepare("SELECT operation, previous_page_id AS previousPage, next_page_id AS nextPage, reason FROM card_assignment_history WHERE card_id='card-1' ORDER BY rowid")
      .all<{ operation: string; previousPage: string | null; nextPage: string | null; reason: string }>();
    expect(history.results).toEqual([
      { operation: "assigned", previousPage: null, nextPage: "card-page-a", reason: "Initial assignment" },
      { operation: "reassigned", previousPage: "card-page-a", nextPage: winningResult.assignedPageId, reason: winningReason },
      { operation: "deactivated", previousPage: winningResult.assignedPageId, nextPage: null, reason: "Card returned to inventory" },
      { operation: "assigned", previousPage: null, nextPage: "card-page-b", reason: "Reassigned after deactivation" },
    ]);
  });
});

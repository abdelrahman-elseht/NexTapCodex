import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import type { PlatformProxy } from "wrangler";
import type { D1Database } from "@cloudflare/workers-types";
import { applyScheduleEffectsToSnapshot, applyScheduleTransition } from "../../workers/phase1-foundation/src/domain/schedule-effects";
import { claimDueScheduleWork } from "../../workers/phase1-foundation/src/domain/schedules";
import { northsideProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

let platform: PlatformProxy<{ DB: D1Database }>;
let db: D1Database;

async function applyMigration(path: string): Promise<void> {
  const sql = await readFile(path, "utf8");
  for (const statement of sql.replace(/^\s*--.*$/gm, "").split(";").map((part) => part.trim()).filter(Boolean)) {
    await db.prepare(statement).run();
  }
}

describe("scheduled availability effects against local D1", () => {
  beforeAll(async () => {
    platform = await getPlatformProxy({ persist: false, remoteBindings: false });
    db = platform.env.DB;
    await applyMigration("infra/cloudflare/d1/migrations/0001_local_phase1_foundation.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0002_local_phase1_domain_contracts.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0003_local_business_revision.sql");
    await applyMigration("infra/cloudflare/d1/migrations/0021_schedule_work_claimed_at.sql");
    await db.prepare(`INSERT INTO businesses (id,name,status,created_at,updated_at)
      VALUES ('effect-business','Effect business','active','2026-01-01','2026-01-01')`).run();
    await db.prepare(`INSERT INTO business_pages (id,business_id,page_kind,title,slug,language,template_id,created_at,updated_at)
      VALUES ('effect-page','effect-business','main','Effect page','effect-page','en','profile-default','2026-01-01','2026-01-01')`).run();
  });

  afterAll(async () => { await platform?.dispose(); });

  it("applies schedules and annotates eligible products without hiding the rest of the catalog", () => {
    const snapshot = applyScheduleEffectsToSnapshot({
      profile: { ...northsideProfile, language: "en", openingHours: [], openStatus: "Open" },
      catalog: { pageId: "effect-page", revision: 4, categories: [], products: [
        { id: "coffee", productCode: "coffee", title: { en: "Coffee" }, options: [], position: 0,
          statusLabels: {}, imageAssetId: null, categoryIds: [], priceMinor: 1000 },
        { id: "tea", productCode: "tea", title: { en: "Tea" }, options: [], position: 1,
          statusLabels: {}, imageAssetId: null, categoryIds: [], priceMinor: 1000 },
      ] },
      effects: [
        { kind: "weekly_hours", generation: 2, timezone: "Africa/Cairo", endsAtUtc: "2026-01-01T00:00:00Z", payload: [
          { weekday: 1, startMinute: 1320, endMinute: 120, allDay: false },
          { weekday: 2, startMinute: 0, endMinute: 0, allDay: true },
        ] },
        { kind: "availability_override", generation: 3, timezone: "Africa/Cairo", endsAtUtc: "2026-01-01T00:00:00Z", payload: { state: "closed" } },
        { kind: "announcement", generation: 5, timezone: "Africa/Cairo", endsAtUtc: "2026-01-01T00:00:00Z", payload: { en: "Holiday hours", ar: "ساعات العطلة" } },
        { kind: "offer", generation: 8, timezone: "Africa/Cairo", endsAtUtc: "2026-08-01T10:00:00Z", payload: { productIds: ["tea"], discount: { type: "percent", value: 20 } } },
        { kind: "offer", generation: 9, timezone: "Africa/Cairo", endsAtUtc: "2026-08-01T10:00:00Z", payload: { productIds: ["coffee"], discount: { type: "fixed", value: 250 } } },
      ],
    });
    expect(snapshot.profile.openingHours).toEqual([
      { day: "Monday", hours: "22:00–02:00 (+1 day)" },
      { day: "Tuesday", hours: "All day" },
    ]);
    expect(snapshot.profile.openStatus).toBe("Closed");
    expect(snapshot.profile.update).toEqual({ label: "UPDATE", age: "Scheduled", message: "Holiday hours", i18n: { ar: { message: "ساعات العطلة" } } });
    expect(snapshot.catalog?.products.map((product) => product.id)).toEqual(["coffee", "tea"]);
    expect(snapshot.catalog?.products.map((product) => product.offer?.priceMinorAfter)).toEqual([750, 800]);
  });

  it("keeps hidden prices out of the offer annotation", () => {
    const snapshot = applyScheduleEffectsToSnapshot({ profile: northsideProfile, catalog: { pageId: "p", revision: 1, categories: [], products: [
      { id: "hidden", productCode: "h", title: {}, options: [], position: 0, statusLabels: {}, imageAssetId: null, categoryIds: [] },
    ] }, effects: [{ kind: "offer", generation: 1, timezone: "UTC", endsAtUtc: "end", payload: { productIds: ["hidden"], discount: { type: "percent", value: 10 }, badge: "hot" } }] });
    expect(snapshot.catalog?.products[0]?.offer).toEqual({ discount: { type: "percent", value: 10 }, badge: "hot", stickerText: { en: "HOT DEAL", ar: "عرض ساخن" }, endsAtUtc: "end" });
  });

  it("formats the published weekly schedule and announcement in Arabic", () => {
    const snapshot = applyScheduleEffectsToSnapshot({
      profile: { ...northsideProfile, language: "ar", openingHours: [], openStatus: "مفتوح" }, catalog: null,
      effects: [
        { kind: "weekly_hours", generation: 1, timezone: "Africa/Cairo", endsAtUtc: "2026-01-01T00:00:00Z", payload: [
          { weekday: 5, startMinute: 540, endMinute: 1020, allDay: false },
        ] },
        { kind: "announcement", generation: 1, timezone: "Africa/Cairo", endsAtUtc: "2026-01-01T00:00:00Z", payload: { en: "Closed", ar: "مغلق" } },
      ],
    });
    expect(snapshot.profile.openingHours).toEqual([{ day: "الجمعة", hours: "09:00–17:00" }]);
    expect(snapshot.profile.update?.message).toBe("مغلق");
  });

  it("reads the editors' announcement shape and falls back to the other language", () => {
    const announce = (language: "en" | "ar", payload: unknown) => applyScheduleEffectsToSnapshot({
      profile: { ...northsideProfile, language }, catalog: null,
      effects: [{ kind: "announcement", generation: 1, timezone: "UTC", endsAtUtc: "", payload }],
    }).profile.update?.message;
    expect(announce("en", { message: { en: "Holiday hours", ar: "ساعات العطلة" } })).toBe("Holiday hours");
    expect(announce("ar", { message: { en: "Holiday hours", ar: "ساعات العطلة" } })).toBe("ساعات العطلة");
    expect(announce("ar", { message: { en: "Only English", ar: "  " } })).toBe("Only English");
    expect(() => announce("en", { message: { en: "", ar: "" } })).toThrow("invalid_announcement");
  });

  async function addOverride(id: string, generation: number, transition: string, dueAt: string): Promise<void> {
    await db.prepare(`INSERT INTO page_schedules
      (id,page_id,schedule_kind,revision,generation,state,timezone,all_day,draft_json,published_json,created_at,updated_at)
      VALUES (?, 'effect-page','availability_override',1,?,'scheduled','Africa/Cairo',0,'{"state":"closed"}','{"state":"closed"}',?,?)`)
      .bind(id, generation, dueAt, dueAt).run();
    await db.prepare(`INSERT INTO page_schedule_work
      (id,schedule_id,page_id,generation,transition,due_at_utc,operation_id,state,attempts,created_at)
      VALUES (?,?,'effect-page',?,?,? ,?,'claimed',1,?)`)
      .bind(`${id}-work`, id, generation, transition, dueAt, `${id}-operation`, dueAt).run();
  }

  it("applies the current override and safely replays after an interrupted completion", async () => {
    await addOverride("effect-current", 2, "start", "2026-06-01T09:00:00.000Z");
    const input = { scheduleId: "effect-current", generation: 2, transition: "start", completedAt: "2026-06-01T09:00:01.000Z" };
    await applyScheduleTransition(db, input);
    await applyScheduleTransition(db, { ...input, completedAt: "2026-06-01T09:00:02.000Z" });
    const page = await db.prepare("SELECT availability_state FROM business_pages WHERE id = 'effect-page'")
      .first<{ availability_state: string }>();
    expect(page?.availability_state).toBe("unavailable");
  });

  it("rejects stale generations without changing page state", async () => {
    await addOverride("effect-stale", 3, "start", "2026-06-01T09:00:00.000Z");
    await db.prepare("UPDATE page_schedules SET generation = 4 WHERE id = 'effect-stale'").run();
    await expect(applyScheduleTransition(db, { scheduleId: "effect-stale", generation: 3,
      transition: "start", completedAt: "2026-06-01T09:00:01.000Z" }))
      .rejects.toThrow("stale_schedule_generation");
    const page = await db.prepare("SELECT availability_state FROM business_pages WHERE id = 'effect-page'")
      .first<{ availability_state: string }>();
    expect(page?.availability_state).toBe("unavailable");
  });

  it("fails unsupported schedule kinds so claimed work remains eligible for retry", async () => {
    await db.prepare(`INSERT INTO page_schedules
      (id,page_id,schedule_kind,revision,generation,state,timezone,all_day,draft_json,published_json,created_at,updated_at)
      VALUES ('effect-announcement','effect-page','announcement',1,1,'scheduled','UTC',0,'{"en":"Notice","ar":"إعلان"}','{"en":"Notice","ar":"إعلان"}','2026-06-01','2026-06-01')`).run();
    await db.prepare(`INSERT INTO page_schedule_work
      (id,schedule_id,page_id,generation,transition,due_at_utc,operation_id,state,attempts,created_at)
      VALUES ('effect-announcement-work','effect-announcement','effect-page',1,'start','2026-06-01T09:00:00Z','effect-announcement-op','claimed',1,'2026-06-01')`).run();
    await expect(applyScheduleTransition(db, { scheduleId: "effect-announcement", generation: 1,
      transition: "start", completedAt: "2026-06-01T09:00:01Z" }))
      .rejects.toThrow("unsupported_schedule_effect");
    const work = await db.prepare("SELECT state FROM page_schedule_work WHERE id = 'effect-announcement-work'")
      .first<{ state: string }>();
    expect(work?.state).toBe("claimed");
  });

  it("honors a half-open UTC due boundary when the ordinary work claimer selects transitions", async () => {
    await addOverride("effect-boundary", 5, "start", "2026-06-02T10:00:00.000Z");
    await db.prepare("UPDATE page_schedule_work SET state = 'pending' WHERE id = 'effect-boundary-work'").run();
    // Earlier cases leave rows claimed with no claim time, which the claimer treats as stale; count only this row.
    const boundary = (items: Array<{ id: string }>) => items.filter((item) => item.id === "effect-boundary-work");
    expect(boundary(await claimDueScheduleWork(db, { nowUtc: "2026-06-02T09:59:59.999Z", limit: 10 }))).toHaveLength(0);
    expect(boundary(await claimDueScheduleWork(db, { nowUtc: "2026-06-02T10:00:00.000Z", limit: 10 }))).toHaveLength(1);
  });
});

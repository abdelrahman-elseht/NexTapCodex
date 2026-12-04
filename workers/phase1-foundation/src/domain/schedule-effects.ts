import type { D1Database } from "@cloudflare/workers-types";
import type { PublishedCatalog } from "./catalog";
import type { ScheduleKind } from "./schedules";
import type { BusinessProfileViewModel } from "../profile-ui/profile-renderer";

export interface ScheduleSnapshotEffect {
  kind: ScheduleKind;
  generation: number;
  payload: unknown;
  timezone: string;
}

export function applyScheduleEffectsToSnapshot(input: {
  profile: BusinessProfileViewModel;
  catalog: PublishedCatalog | null;
  effects: ScheduleSnapshotEffect[];
}): { profile: BusinessProfileViewModel; catalog: PublishedCatalog | null } {
  let profile = { ...input.profile };
  let catalog = input.catalog;
  const eligibleProductIds = new Set<string>();
  let hasActiveOffer = false;
  for (const effect of input.effects) {
    if (!Number.isInteger(effect.generation) || effect.generation < 1) throw new Error("invalid_schedule_generation");
    if (effect.kind === "weekly_hours") profile = { ...profile, openingHours: weeklyOpeningHours(effect.payload, profile.language) };
    if (effect.kind === "availability_override") profile = { ...profile, openStatus: overrideStatus(effect.payload, profile.language) };
    if (effect.kind === "announcement") profile = { ...profile, update: announcementUpdate(effect.payload, profile.language) };
    if (effect.kind === "offer") {
      hasActiveOffer = true;
      for (const id of offerProductIds(effect.payload)) eligibleProductIds.add(id);
    }
  }
  if (catalog && hasActiveOffer) catalog = { ...catalog, products: catalog.products.filter((product) => eligibleProductIds.has(product.id)) };
  return { profile, catalog };
}

function weeklyOpeningHours(payload: unknown, language: BusinessProfileViewModel["language"]): BusinessProfileViewModel["openingHours"] {
  if (!Array.isArray(payload)) throw new Error("invalid_weekly_hours");
  const days = language === "ar"
    ? ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]
    : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return payload.map((interval) => {
    if (!interval || typeof interval !== "object" || Array.isArray(interval)) throw new Error("invalid_weekly_hours");
    const record = interval as Record<string, unknown>;
    const weekday = record.weekday;
    const start = record.startMinute;
    const end = record.endMinute;
    if (!Number.isInteger(weekday) || Number(weekday) < 0 || Number(weekday) > 6 || typeof record.allDay !== "boolean") {
      throw new Error("invalid_weekly_hours");
    }
    const hours = record.allDay ? (language === "ar" ? "طوال اليوم" : "All day")
      : `${formatMinute(start)}–${formatMinute(end)}${Number(end) < Number(start) ? (language === "ar" ? " (+١)" : " (+1 day)") : ""}`;
    return { day: days[Number(weekday)]!, hours };
  });
}

function formatMinute(value: unknown): string {
  if (!Number.isInteger(value) || Number(value) < 0 || Number(value) >= 1440) throw new Error("invalid_weekly_hours");
  const minutes = Number(value);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function overrideStatus(payload: unknown, language: BusinessProfileViewModel["language"]): string {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("invalid_availability_override");
  const state = (payload as Record<string, unknown>).state;
  if (state !== "open" && state !== "closed") throw new Error("invalid_availability_override");
  return language === "ar" ? (state === "open" ? "مفتوح" : "مغلق") : state === "open" ? "Open" : "Closed";
}

function announcementUpdate(payload: unknown, language: BusinessProfileViewModel["language"]): NonNullable<BusinessProfileViewModel["update"]> {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("invalid_announcement");
  const message = (payload as Record<string, unknown>)[language];
  if (typeof message !== "string" || !message.trim()) throw new Error("invalid_announcement");
  return { label: "UPDATE", age: "Scheduled", message };
}

function offerProductIds(payload: unknown): string[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("invalid_offer");
  const productIds = (payload as Record<string, unknown>).productIds;
  if (!Array.isArray(productIds) || productIds.some((id) => typeof id !== "string")) throw new Error("invalid_offer_products");
  return productIds;
}

/** Applies the effect for a claimed schedule transition.
 *
 * Effects are fenced by the schedule generation and are safe to replay after a
 * storage boundary retry. At present only page availability has a canonical
 * persisted/publication contract. Other schedule kinds fail explicitly so the
 * caller keeps their work retryable.
 */
export async function applyScheduleTransition(
  db: D1Database,
  input: { scheduleId: string; generation: number; transition: string; completedAt: string },
): Promise<void> {
  const row = await db.prepare(`SELECT s.page_id, s.schedule_kind, s.published_json
    FROM page_schedules s JOIN page_schedule_work w ON w.schedule_id = s.id AND w.page_id = s.page_id
      AND w.generation = s.generation
    WHERE s.id = ? AND s.generation = ? AND s.state = 'scheduled'
      AND w.generation = ? AND w.transition = ? AND w.state = 'claimed'`)
    .bind(input.scheduleId, input.generation, input.generation, input.transition)
    .first<{ page_id: string; schedule_kind: string; published_json: string | null }>();
  if (!row) throw new Error("stale_schedule_generation");
  if (row.schedule_kind !== "availability_override") throw new Error("unsupported_schedule_effect");

  if (!row.published_json || !["start", "end"].includes(input.transition)) throw new Error("unsupported_schedule_transition");
  let published: unknown;
  try {
    published = JSON.parse(row.published_json);
  } catch {
    throw new Error("invalid_published_schedule");
  }
  if (!published || typeof published !== "object" || Array.isArray(published) ||
      !["open", "closed"].includes(String((published as Record<string, unknown>).state))) {
    throw new Error("invalid_published_schedule");
  }
  const nextAvailability = input.transition === "end" ? "available"
    : (published as Record<string, unknown>).state === "open" ? "available" : "unavailable";

  const update = await db.prepare(`UPDATE business_pages SET availability_state = ?, updated_at = ?
    WHERE id = ? AND availability_state != 'takedown' AND availability_state != ? AND EXISTS
      (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = 'scheduled' AND published_json IS NOT NULL)
      AND EXISTS (SELECT 1 FROM page_schedule_work WHERE schedule_id = ? AND generation = ? AND transition = ? AND state = 'claimed')`)
    .bind(nextAvailability, input.completedAt, row.page_id, nextAvailability, input.scheduleId, input.generation,
      input.scheduleId, input.generation, input.transition)
    .run();
  if (update.meta.changes === 1) {
    const audit = await db.prepare(`INSERT INTO audit_events
      (id, actor_id, operation, business_id, entity_type, entity_id, outcome, metadata_json, created_at)
      SELECT ?, 'system:scheduler', 'schedule.transition', bp.business_id, 'page', bp.id, 'succeeded', ?, ?
      FROM business_pages bp WHERE bp.id = ? AND bp.availability_state = ? AND EXISTS
        (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = 'scheduled')`)
      .bind(crypto.randomUUID(), JSON.stringify({ scheduleId: input.scheduleId, generation: input.generation,
        transition: input.transition }), input.completedAt, row.page_id, nextAvailability,
        input.scheduleId, input.generation).run();
    if (audit.meta.changes !== 1) throw new Error("schedule_effect_conflict");
    return;
  }

  const replay = await db.prepare(`SELECT 1 AS applied FROM business_pages bp WHERE bp.id = ?
    AND bp.availability_state = ? AND EXISTS (SELECT 1 FROM page_schedules WHERE id = ? AND generation = ? AND state = 'scheduled')
    AND EXISTS (SELECT 1 FROM page_schedule_work WHERE schedule_id = ? AND generation = ? AND transition = ? AND state = 'claimed')`)
    .bind(row.page_id, nextAvailability, input.scheduleId, input.generation,
      input.scheduleId, input.generation, input.transition)
    .first<{ applied: number }>();
  if (!replay) throw new Error("schedule_effect_conflict");
}

// Owns where the report's night ideas are kept: one KV value (LOOKUP_CACHE) for each page with its last 14 café days, so opening
// the report page costs one read whatever day it shows. It expires 15 days after the last night that wrote it. A day with no good
// idea is kept as an empty list, so it is not asked about again. Everything is checked when it is read: a part that is not what
// this file writes is left out. Excludes making the ideas (report-ideas.ts).
import type { KVNamespace } from "@cloudflare/workers-types";
import { shiftDay } from "../domain/cafe-day";
import { REPORT_DAYS, type ReportArea, type ReportIdea } from "../domain/report-page";

const TTL_S = 15 * 24 * 60 * 60, TEXT_MAX = 600, IDEAS_MAX = 3;
export type KeptIdeas = Record<string, ReportIdea[]>;
const keyOf = (pageId: string) => `report-ideas:v1:${pageId}`;

const record = (value: unknown): Record<string, unknown> | null => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= TEXT_MAX;
const AREAS: readonly ReportArea[] = ["sales", "lost", "late", "hours"];

function actionOf(value: unknown): ReportIdea["action"] | null {
  const { kind, items, id } = record(value) ?? {};
  if (kind === "add_phone" || kind === "none") return { kind };
  if (kind === "item") return text(id) ? { kind, id } : null;
  return kind === "offer" && Array.isArray(items) && items.length <= 2 && items.every(text) ? { kind, items } : null;
}
function ideaOf(value: unknown): ReportIdea | null {
  const { area, en, ar, why, action } = record(value) ?? {}, reason = record(why), does = actionOf(action), known = AREAS.find((each) => each === area);
  return known && does && text(en) && text(ar) && text(reason?.en) && text(reason.ar) ? { area: known, en, ar, why: { en: reason.en, ar: reason.ar }, action: does } : null;
}

/** The kept ideas of each day; throws when KV cannot be read. */
export async function readIdeas(kv: KVNamespace, pageId: string): Promise<KeptIdeas> {
  const stored = await kv.get(keyOf(pageId));
  let days: Record<string, unknown> | null;
  try { days = record(record(stored ? JSON.parse(stored) : null)?.days); } catch { days = null; }
  return Object.fromEntries(Object.entries(days ?? {}).flatMap(([day, list]) => /^\d{4}-\d\d-\d\d$/.test(day) && Array.isArray(list) ? [[day, list.slice(0, IDEAS_MAX).flatMap((each) => ideaOf(each) ?? [])]] : []));
}

/** Adds a day to what is kept now, and drops the days the page cannot open any more. */
export async function keepIdeas(kv: KVNamespace, pageId: string, day: string, ideas: readonly ReportIdea[]): Promise<void> {
  const oldest = shiftDay(day, 1 - REPORT_DAYS), kept = Object.entries(await readIdeas(kv, pageId)).filter(([each]) => each >= oldest);
  await kv.put(keyOf(pageId), JSON.stringify({ days: { ...Object.fromEntries(kept), [day]: ideas } }), { expirationTtl: TTL_S });
}

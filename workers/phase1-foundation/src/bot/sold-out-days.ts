// Owns which items were sold out on a café day and the day before it, from what is saved already: the rows still in
// catalog_sold_out, and for a day that has ended the last page published in it, which holds what was sold out then (every mark,
// from the app, a cashier or the bot, publishes the page; an old one's copy is in R2, domain/publication-archive.ts).
// A mark whose publish failed, and whose row is gone, left nothing behind: that item is not listed. Read only.
import type { Env } from "../env";
import { shiftDay } from "../domain/cafe-day";
import { soldOutResetAt, zonedTime } from "../domain/catalog-sold-out";
import { DomainError } from "../domain/errors";
import { readArchivedSnapshot } from "../domain/publication-archive";

type Products = { catalog?: { products?: Array<{ id: string; soldOutUntilUtc?: string }> } };

/** When an item marked on that day turns itself off: the mark of that day and no other. */
function endOf(day: string, timeZone: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return soldOutResetAt(new Date(zonedTime(year, month, date, 12, timeZone)), timeZone);
}

async function soldOutUntil(env: Pick<Env, "DB" | "PRIVATE_MEDIA">, pageId: string, until: string, now: Date): Promise<Set<string>> {
  const rows = await env.DB.prepare("SELECT product_id AS id FROM catalog_sold_out WHERE page_id=? AND until_utc=?").bind(pageId, until).all<{ id: string }>();
  const ids = new Set((rows.results ?? []).map((row) => row.id));
  // until then the rows are whole; after it, a new mark or a clear drops them
  if (until > now.toISOString()) return ids;
  const last = await env.DB.prepare(`SELECT json_extract(snapshot_json,'$.archived') IS NOT NULL AS archived,
      CASE WHEN json_extract(snapshot_json,'$.archived') IS NOT NULL THEN snapshot_json
        ELSE (SELECT json_group_array(json_extract(value,'$.id')) FROM json_each(snapshot_json,'$.catalog.products') WHERE json_extract(value,'$.soldOutUntilUtc')=?) END AS json
    FROM page_publications WHERE id=(SELECT id FROM page_publications WHERE page_id=? AND created_at<? ORDER BY version DESC LIMIT 1)`)
    .bind(until, pageId, until).first<{ archived: number; json: string }>();
  if (!last) return ids;
  for (const id of last.archived ? await archivedIds(env, last.json, until) : JSON.parse(last.json) as string[]) ids.add(id);
  return ids;
}

/** A copy that is gone or damaged shows nothing; it never holds the report back. */
async function archivedIds(env: Pick<Env, "PRIVATE_MEDIA">, marker: string, until: string): Promise<string[]> {
  try {
    const { catalog } = JSON.parse(await readArchivedSnapshot(env, marker)) as Products;
    return (catalog?.products ?? []).filter((product) => product.soldOutUntilUtc === until).map((product) => product.id);
  } catch (error) { if (error instanceof DomainError) return []; throw error; }
}

/** Ids of the items sold out on `day` and on the day before it. `read`: what was read already, for a caller that asks about two days in a row. */
export async function soldOutTwoDays(env: Pick<Env, "DB" | "PRIVATE_MEDIA">, pageId: string, day: string, timeZone: string, now: Date, read = new Map<string, Promise<Set<string>>>()): Promise<Set<string>> {
  const on = (date: string) => { let ids = read.get(date); if (!ids) read.set(date, ids = soldOutUntil(env, pageId, endOf(date, timeZone), now)); return ids; };
  const last = await on(day);
  if (!last.size) return last;
  const before = await on(shiftDay(day, -1));
  return new Set([...last].filter((id) => before.has(id)));
}

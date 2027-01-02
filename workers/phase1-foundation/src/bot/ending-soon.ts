// Owns what of a page's published offers and special menus has its last day tomorrow (or on a day asked for) on the café's clock, one line each: the
// checkout offers and menu times of the live page, and the item and meal offers running now (page_schedules). Left out: what
// lasts a day or less, has not started, is off, or that guests do not see. Read only, one query. Excludes the message (alerts.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { shiftDay, weekdayOf } from "../domain/cafe-day";
import { dayIn } from "../domain/order-book";
import { dealLabel, resolveDealItems, type OrderDeal } from "../domain/order-deals";
import { PRICING_PATHS, pricingSource, type PricingSource } from "../domain/order-pricing";
import { isSpecial } from "../domain/special-menu-days";
import { alertText as words } from "./alert-texts";
import type { ExtendKind } from "./extend";
import { minuteNow } from "./hours-page";
import { dealLine, plainName, withoutConditions } from "./offer-words";
import { reportText } from "./texts";

const DAY_MS = 86_400_000;
/** Its line in the message, and what its button needs: the last day it is saved with, which may be after the last one it runs on. `name`
 * is Arabic, `en` the same in English where the page has it. `line` says "tomorrow", so only the default day may show it. */
export interface Ending { line: string; kind: ExtendKind; id: string; to: string; name: string; en: string }
type Saved = { id: string; payload: { productIds?: string[]; title?: string; titleAr?: string }; starts: string | null; ends: string };

/** Its last day is `day` and it ran before that: first and last are days it really runs on. */
function lastRunIs(last: string, { from, to, days }: Pick<OrderDeal, "from" | "to" | "days">): boolean {
  if (!to || to < last) return false;
  const runs = (date: string) => !days || days.includes(weekdayOf(date));
  const next = (date: string, by: 1 | -1) => { let day = date; for (let tried = 0; tried < 7 && !runs(day); tried += 1) day = shiftDay(day, by); return day; };
  return next(to, -1) === last && (!from || next(from, 1) < last);
}

/** `hours`: [start, end); the day's own end when there are none, or when they are the whole day. */
function lastDay(hours: readonly [number, number] | undefined): string {
  if (!hours || hours[0] === hours[1]) return words.lastDay;
  return words.lastDayUntil(hours[1], hours[1] < hours[0]);
}

const arabic = (value: PricingSource["products"][number]["title"]) => typeof value === "string" ? value.trim() : value?.ar?.trim() || value?.en?.trim() || "";
const english = (value: PricingSource["products"][number]["title"]) => (typeof value === "string" ? "" : value?.en?.trim()) || arabic(value);

export async function endingTomorrow(db: D1Database, pageId: string, timeZone: string, now: Date, day = shiftDay(dayIn(now.getTime(), timeZone), 1)): Promise<Ending[]> {
  const page = await db.prepare(`SELECT json_extract(pp.snapshot_json,${PRICING_PATHS.map((path) => `'${path}'`).join(",")}) AS pricing,
      json_extract(pp.snapshot_json,'$.scheduleEffects') AS shown,
      (SELECT json_group_array(json_object('id',s.id,'payload',json(s.published_json),'starts',s.starts_at_utc,'ends',s.ends_at_utc)) FROM page_schedules s
        WHERE s.page_id=p.id AND s.state='active' AND s.schedule_kind='offer' AND s.published_json IS NOT NULL AND s.ends_at_utc IS NOT NULL) AS offers
    FROM business_pages p JOIN page_publications pp ON pp.id=p.published_publication_id WHERE p.id=? AND p.deleted_at IS NULL`)
    .bind(pageId).first<{ pricing: string | null; shown: string | null; offers: string }>();
  const source = pricingSource(page?.pricing);
  if (!page || !source) return [];
  const names = new Map(source.products.map((product) => [product.id, arabic(product.title)])), enNames = new Map(source.products.map((product) => [product.id, english(product.title)]));

  const deals = resolveDealItems(source.deals, source.products).filter((deal) => deal.on && lastRunIs(day, deal)).map((deal) => {
    const name = dealLine(withoutConditions(deal), (minor) => reportText.money(minor, source.currency), names);
    return { line: words.line(name, lastDay(deal.hours)), kind: "deal" as const, id: deal.id, to: deal.to!, name, en: plainName(dealLabel(deal, "en")) };
  });

  // the end guests were given; a page published before these were recorded shows what runs
  const shown = page.shown ? new Map((JSON.parse(page.shown) as Array<{ id: string; endsAtUtc: string }>).map((effect) => [effect.id, effect.endsAtUtc])) : null;
  const sections = new Set(source.categories.map((category) => category.id));
  const seen = new Set(source.products.filter((product) => product.visible !== false && (product.categoryIds ?? []).some((id) => sections.has(id))).map((product) => product.id));
  const offers = (JSON.parse(page.offers) as Saved[]).flatMap(({ id, payload, starts, ends }) => {
    const end = Date.parse(shown ? shown.get(id) ?? "" : ends), start = starts ? Date.parse(starts) : 0, items = (payload.productIds ?? []).filter((item) => seen.has(item));
    // one that ends at midnight ends with the day before
    const last = Number.isNaN(end) ? null : dayIn(end - 1, timeZone);
    if (last !== day || end <= now.getTime() || start > now.getTime() || end - start <= DAY_MS || dayIn(start, timeZone) === last || !items.length) return [];
    const minute = minuteNow(new Date(end), timeZone), name = plainName(payload.titleAr || payload.title || items.slice(0, 2).map((item) => names.get(item)).join("، "));
    const en = plainName(payload.title || payload.titleAr || items.slice(0, 2).map((item) => enNames.get(item)).join(", "));
    return [{ line: words.line(words.offer(name), minute ? words.endsAt(minute) : words.lastDay), kind: "offer" as const, id, to: last, name, en }];
  });

  const menus = (source.menuTimes ?? []).filter((time) => isSpecial(time) && lastRunIs(day, time))
    .map((time) => { const name = plainName(time.name.ar ?? time.name.en ?? ""); return { line: words.line(words.menu(name), lastDay([...time.hours].sort((one, other) => one[0] - other[0]).at(-1))), kind: "menu" as const, id: time.id, to: time.to!, name, en: plainName(time.name.en ?? time.name.ar ?? "") }; });
  return [...deals, ...offers, ...menus];
}

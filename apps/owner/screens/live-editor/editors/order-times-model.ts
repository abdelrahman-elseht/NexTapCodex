// Owns the pure part of "Order types and times": a type's choice as the window's form holds it, and what the form's
// choices come to on a real day of the cafe (the line under each type, the days a buffer empties, whether publishing would
// start blocking orders). Everything is worked out by the Worker's own compile step (domain/order-times.ts) and the guest's
// hours logic, so there is no second reading of the hours here. Excludes what is drawn (order-types-form.tsx), loading and
// saving (order-modes-editor.tsx).
import "@/workers/phase1-foundation/src/domain/order-rule";
import { compileOrderPlan, type OrderTimeChoice, type OrderTimes, type OwnInterval } from "@/workers/phase1-foundation/src/domain/order-times";
import type { OwnerOrderModes } from "@/workers/phase1-foundation/src/domain/order-modes";
import type { OrderPlan, OrderType } from "@/workers/phase1-foundation/src/domain/order-rule";
import type { BusinessProfileViewModel } from "@/workers/phase1-foundation/src/profile-ui/profile-view-model";
import { openingScheduleData } from "@/workers/phase1-foundation/src/profile-ui/site/opening-schedule";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { rowsFrom, weekOf } from "./hours-model";

export type OrderMode = OwnerOrderModes["orderModes"][number];
export const ORDER_MODES: OrderMode[] = ["onsite", "delivery", "pickup"];
export const PLAN_TYPE: Record<OrderMode, OrderType> = { onsite: "dine_in", delivery: "delivery", pickup: "pickup" };
export const MAX_BUFFER = 120;

export function modeName(locale: Locale, mode: OrderMode, booking: boolean): string {
  if (mode === "onsite") return pick(locale, "Table ordering", "الطلب داخل المكان");
  if (mode === "delivery") return pick(locale, "Delivery", "التوصيل");
  return booking ? pick(locale, "Booking", "الحجز") : pick(locale, "Pickup", "الاستلام");
}

export type TimesKind = OrderTimeChoice["kind"];
export type Side = "before" | "after";
/** One type's times while the window is open. The minutes are what is typed; the side says which way, in words. */
export type TypeTimes = { kind: TimesKind; start: string; startSide: Side; stop: string; stopSide: Side; week: OwnInterval[] | null };

export function typeTimes(choice: OrderTimeChoice | undefined): TypeTimes {
  const open = choice?.kind === "hours" ? choice.open : 0;
  const close = choice?.kind === "hours" ? choice.close : 0;
  return { kind: choice?.kind ?? "hours", start: String(Math.abs(open)), startSide: open < 0 ? "before" : "after",
    stop: String(Math.abs(close)), stopSide: close > 0 ? "after" : "before", week: choice?.kind === "own" ? choice.week : null };
}

/** The typed minutes as a number from 0 to 120, Arabic digits included; null when they are not one. Empty is 0. */
export function minutes(text: string): number | null {
  const latin = text.trim().replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 0xf));
  if (!/^\d{0,3}$/.test(latin)) return null;
  return Number(latin) <= MAX_BUFFER ? Number(latin) : null;
}

/** What is stored for a type's form; null while a number is not valid. */
export function choiceFrom(times: TypeTimes): OrderTimeChoice | null {
  if (times.kind === "always") return { kind: "always" };
  if (times.kind === "own") return { kind: "own", week: times.week ?? [] };
  const start = minutes(times.start), stop = minutes(times.stop);
  if (start === null || stop === null) return null;
  return { kind: "hours", open: start && times.startSide === "before" ? -start : start, close: stop && times.stopSide === "before" ? -stop : stop };
}

/** The week a type's own times start from: the opening hours, as the hours editor shows them. */
export function weekFromHours(hours: OwnerOrderModes["hours"]): OwnInterval[] {
  return weekOf(rowsFrom({ ...hours, language: "en" } as unknown as ProfileModel));
}

/** The times to store: the stored ones, with each shown type's form over them. A type that follows the hours with no
 *  buffer is left out (the default). Null while a number is not valid. */
export function timesToSave(stored: OrderTimes, forms: Partial<Record<OrderMode, TypeTimes>>): OrderTimes | null {
  const out: OrderTimes = { ...stored };
  for (const mode of ORDER_MODES) {
    const form = forms[mode];
    if (!form) continue;
    const choice = choiceFrom(form);
    if (!choice) return null;
    if (choice.kind === "hours" && !choice.open && !choice.close) delete out[mode];
    else out[mode] = choice;
  }
  return out;
}

const asProfile = (source: Pick<OwnerOrderModes, "hours" | "timezone">, orderTimes: OrderTimes) =>
  ({ ...source.hours, pageTimeZone: source.timezone, orderTimes }) as unknown as BusinessProfileViewModel;

/** The plan publishing would make of these times, the days each type's buffers leave empty (0 Sunday), and whether the
 *  cafe has any opening hours at all. */
export function preview(source: Pick<OwnerOrderModes, "hours" | "timezone">, orderTimes: OrderTimes, now: Date) {
  const profile = asProfile(source, orderTimes);
  return { ...compileOrderPlan(profile, { now, on: true }), hasHours: openingScheduleData(profile, now) !== null };
}

const DAY = 1440;
const openStatus = () => (globalThis as unknown as { SiteOpenStatus: {
  localNow(ms: number, tz: string): { y: number; m: number; d: number; wd: number };
  state(data: { tz: string; w: unknown[]; x: unknown[] }, ms: number): { open: boolean };
} }).SiteOpenStatus;

export const WEEKDAY_NAMES: Record<Locale, string[]> = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  ar: ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
};

function clock(locale: Locale, minute: number): string {
  const m = ((minute % DAY) + DAY) % DAY, hour = Math.floor(m / 60);
  return `${hour % 12 || 12}:${String(m % 60).padStart(2, "0")} ${hour < 12 ? pick(locale, "AM", "ص") : pick(locale, "PM", "م")}`;
}

/** Whether the type takes orders at this moment by its times alone (a "Stop orders" is not counted here). */
export function openAt(plan: OrderPlan, mode: OrderMode, now: Date): boolean {
  const type = plan.m[PLAN_TYPE[mode]];
  return !type || openStatus().state({ tz: plan.tz, w: type.w, x: type.x }, now.getTime()).open;
}

/** "Delivery today: 9:30 AM to 10:30 PM", for the first day from today that has a time. */
export function dayLine(locale: Locale, name: string, plan: OrderPlan, mode: OrderMode, now: Date): string {
  const type = plan.m[PLAN_TYPE[mode]];
  const today = openStatus().localNow(now.getTime(), plan.tz);
  let special = false;
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const date = new Date(Date.UTC(today.y, today.m - 1, today.d + ahead)).toISOString().slice(0, 10);
    const weekday = (today.wd + ahead) % 7;
    const dated = type?.x.find((entry) => entry[0] <= date && date <= entry[1]);
    const windows: Array<[number, number]> = !type ? [[0, DAY]] : dated ? dated[2]
      : type.w.filter((row) => row[0] === weekday).map((row) => [row[1], row[2]]);
    if (ahead === 0) special = Boolean(dated) && !windows.length;
    if (!windows.length) continue;
    const spans = [...windows].sort((a, b) => a[0] - b[0]).map(([start, end]) =>
      start === 0 && end === DAY ? pick(locale, "all day", "طول اليوم")
        : `${clock(locale, start)} ${pick(locale, "to", "إلى")} ${clock(locale, end)}`).join(pick(locale, " and ", " و"));
    if (!ahead) return `${name} ${pick(locale, "today", "النهارده")}: ${spans}`;
    const day = `${pick(locale, "", "يوم ")}${WEEKDAY_NAMES[locale][weekday]}: ${spans}`;
    return special ? `${pick(locale, "Closed today (special date)", "مقفول النهارده (يوم خاص)")}. ${day}`
      : `${name}: ${pick(locale, "closed today", "مقفول النهارده")}. ${day}`;
  }
  return special ? pick(locale, "Closed today (special date)", "مقفول النهارده (يوم خاص)")
    : `${name}: ${pick(locale, "no time open in the next week", "مفيش أي ميعاد مفتوح الأسبوع الجاي")}`;
}

/** Whether the owner's next Publish would start blocking some order by time: the plan has the cart, the live page does
 *  not follow times yet, and an offered type has times that close it. False with no hours and nothing else set. */
export function publishStartsTimes(data: OwnerOrderModes, now: Date): boolean {
  if (!data.ordering || data.followsTimes) return false;
  const { plan } = preview(data, data.orderTimes, now);
  return data.orderModes.some((mode) => (mode !== "onsite" || data.liveOrders) && Boolean(plan.o || plan.m[PLAN_TYPE[mode]]));
}

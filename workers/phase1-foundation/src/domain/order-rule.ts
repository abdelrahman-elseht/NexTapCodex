// The typed import of the ordering times rule for the Worker and the owner app. The rule is the guest page's own script,
// public/profile-assets/site/order-times.js, on open-status.js's hours logic; its shapes are described at the top of that
// file. This module only loads both scripts and names the types: no hours logic here.
import "../../public/profile-assets/site/open-status.js";
import "../../public/profile-assets/site/order-times.js";
import type { OpeningScheduleData } from "../profile-ui/site/opening-schedule";

export type OrderType = "dine_in" | "delivery" | "pickup";

export interface OrderPlan {
  on: 1;
  tz: string;
  m: Partial<Record<OrderType, { w: OpeningScheduleData["w"]; x: OpeningScheduleData["x"]; own?: 1 }>>;
  /** The live open or closed schedule: open, end in ms since epoch, end as café time "YYYY-MM-DDTHH:MM". */
  o?: [0 | 1, number, string];
}

export type OrderStops = Partial<Record<OrderType, { from: number; until: number | null }>>;

export interface OrderRuleResult {
  ok: boolean;
  why: "hours" | "stopped" | "pickup" | null;
  state: { open: boolean; at: number | null; wd?: number };
  from: number | null;
  last: number | null;
}

type OrderRule = (plan: OrderPlan | null | undefined, stops: OrderStops | null | undefined, mode: OrderType, nowMs: number, pickupWall?: string) => OrderRuleResult;

export const siteOrderRule = (globalThis as unknown as { SiteOrderRule: OrderRule }).SiteOrderRule;
/** open-status.js words(): a rule answer's `state` as the guest reads it, `detail` being "opens 9:00 AM" or "until 5:00 PM". */
export const siteHoursWords = (globalThis as unknown as { SiteOpenStatus: { words(state: OrderRuleResult["state"], language: "en" | "ar"): { detail: string } } }).SiteOpenStatus.words;
/** open-status.js state(): open or closed at ms, `at` the closing or next opening minute from the start of the café's today (null: none within a week),
 *  `row` the weekday whose hours count now. */
export const siteOpenState = (globalThis as unknown as { SiteOpenStatus: { state(data: Pick<OpeningScheduleData, "tz" | "w" | "x">, ms: number): { open: boolean; at: number | null; wd: number; row: number } } }).SiteOpenStatus.state;

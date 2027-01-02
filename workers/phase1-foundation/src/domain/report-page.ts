// Owns the shape of the report page that opens inside Telegram: what POST /telegram/report answers and the page draws.
// Every figure comes from the Sales page's read or the bot's own sums, so the page, Sales and the bot always agree.
// Excludes who may ask (routes/telegram-report.ts), the sums (bot/report-page.ts) and the drawing (apps/owner/report/).
import type { AdviceAnswer } from "./order-advice";
import type { Money } from "./order-day-summary";
import type { SalesDay } from "./order-sales";

/** How many café days can be opened one by one, today included. */
export const REPORT_DAYS = 14;

/** An order confirmed after more than the café's late minutes. No name, no phone number. */
export type LateOrder = { at: number; hour: number; seconds: number; table: string; mode?: "delivery" | "pickup"; total?: number; currency?: string };
/** A lost order: cancelled, or never answered on a day before today. No name, no phone number. */
export type LostOrder = { at: number; hour: number; reason: "cancelled" | "unanswered"; total?: number; currency?: string };
/** The part of the report an idea belongs to. */
export type ReportArea = "sales" | "lost" | "late" | "hours";
/** One idea of the night: the model words only `en` and `ar`, code checks them, writes `why` from the day's figures and picks where the button leads. */
export type ReportIdea = { area: ReportArea; en: string; ar: string; why: { en: string; ar: string };
  action: { kind: "add_phone" } | { kind: "offer"; items: string[] } | { kind: "item"; id: string } | { kind: "none" } };
/** `late`: late orders of each local hour; `lost`: cancelled and never answered orders of each local hour (today's still
 *  waiting ones are not lost); `list`: the late orders, the longest wait first, at most 20. */
export type TimesDay = { day: string; late: Record<string, number>; lost: Record<string, number>; list: LateOrder[];
  /** Gifts used on the day's confirmed orders, and the money they took off. Absent when none. */
  gifts?: { orders: number; offMinor: number; currency: string };
  /** The lost orders, oldest first, at most 20. Absent in an answer of an older server. */
  lostList?: LostOrder[]; };
/** What the coming day holds: today's date before noon, tomorrow's from noon on. `booked`: orders guests asked for on that day and nobody
 *  has made yet, `first` the local hour of the earliest. `ending`: checkout offers, item offers and special menus whose last day it is. */
export type NextDay = { day: string; booked: { orders: number; money: Money; first: number } | null; ending: Array<{ kind: "offer" | "menu"; en: string; ar: string }> };
export type Quiet = { by: "hours" | "orders"; open: number; quiet: number[] };
export type DayTotals = { orders: number; money: Money };
/** The same weekday a week before; of today both are counted up to `hour`. */
export type WeekBefore = { now: DayTotals; was: DayTotals; hour: number | null };

export type ReportPageAnswer = {
  businessId: string; pageId: string;
  cafe: { en: string; ar: string };
  sales: { today: string; hour: number; since: string | null; days: SalesDay[]; menu: Array<[id: string, en: string, ar: string, hidden?: 1]> };
  /** Without any guest's name or phone number. */
  advice: AdviceAnswer;
  /** `minutes`: the café's own late setting. `days`: the kept days of the last 30, oldest first. */
  times: { minutes: number; days: TimesDay[] };
  /** Hours with no order, as the bot answers them: one entry for each of the last REPORT_DAYS days, and the two longer ranges. */
  quiet: { days: Record<string, Quiet>; "7": Quiet; "30": Quiet };
  week: Record<string, WeekBefore | null>;
  next: NextDay;
  /** Menu item ids sold out on that day and the day before it: today and yesterday only. */
  soldOut: Record<string, string[]>;
  /** The night's ideas by café day, at most one for each area; a day without them shows the ready-made advice. */
  ideas?: Record<string, ReportIdea[]>;
  failed?: string[];
};

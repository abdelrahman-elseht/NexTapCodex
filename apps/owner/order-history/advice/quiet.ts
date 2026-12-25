// Suggestion: the two hours of one week day that sell much less than the same hours on other days, over the last 4 weeks,
// from the daily totals. Only days the café is open count: a week day with sales in 3 of those 4 weeks.
import { addDays, SLOT_HOURS, WEEK, weekdayOf } from "../sales";
import { hour } from "../sales-copy";
import { money } from "../sales-money";
import { adviceCopy } from "./copy";
import type { Suggestion } from "./types";

const WEEKS = 4, OPEN_WEEKS = 3;
/** A slot is quiet under this share of what the other days bring in it. */
const QUIET = 0.6;
const WEEKS_A_MONTH = 30 / 7;

const quiet: Suggestion = ({ data, currency, locale, age }) => {
  const t = adviceCopy[locale], need = WEEKS * 7;
  if (age < need) return { kind: "wait", id: "quiet", title: t.quietTitle, when: t.inWeeks(Math.ceil((need - age) / 7)) };
  const from = addDays(data.today, -need);
  const days = data.days.filter((day) => day.day >= from && day.day < data.today);
  const week = WEEK.map((weekday) => {
    const found = days.filter((day) => weekdayOf(day.day) === weekday);
    const slots = new Array<number>(24 / SLOT_HOURS).fill(0);
    for (const day of found) for (const [at, minor] of Object.entries(day.sales?.hours[currency] ?? {})) slots[Math.floor(Number(at) / SLOT_HOURS)]! += minor / WEEKS;
    return { weekday, open: found.filter((day) => (day.sales?.total[currency] ?? 0) > 0).length >= OPEN_WEEKS, slots };
  }).filter((each) => each.open);
  if (week.length < 4) return null;
  let worst: { weekday: number; slot: number; gap: number } | null = null;
  for (const each of week) for (let slot = 0; slot < 24 / SLOT_HOURS; slot += 1) {
    const others = week.filter((other) => other !== each).reduce((sum, other) => sum + other.slots[slot]!, 0) / (week.length - 1);
    const gap = others - each.slots[slot]!;
    if (each.slots[slot]! < others * QUIET && gap > (worst?.gap ?? 0)) worst = { weekday: each.weekday, slot, gap };
  }
  if (!worst) return null;
  const start = worst.slot * SLOT_HOURS;
  // whole money, never rounded up
  const amount = Math.floor(worst.gap * WEEKS_A_MONTH / 100) * 100;
  return { kind: "do", id: "quiet", tone: "watch", sign: -1, tip: t.quietTip, amount, unit: t.quietUnit, title: t.quietName(worst.weekday, hour(start, locale), hour(start + SLOT_HOURS, locale)),
    line: t.quietLine(worst.weekday, hour(start, locale), hour(start + SLOT_HOURS, locale), money(amount, currency, locale)), button: t.dayOffer(worst.weekday),
    go: "offers", start: { kind: "day", weekday: worst.weekday, from: start, to: start + SLOT_HOURS } };
};
export default quiet;

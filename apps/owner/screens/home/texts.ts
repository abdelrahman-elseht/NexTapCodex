// Owns the words Home says that carry a number, in English and formal Arabic with its plural forms. Excludes what is shown
// (status.tsx, today.tsx, tiles.tsx).
import { arCount } from "@/apps/shared/plural";
import type { HomeSummary } from "@/workers/phase1-foundation/src/domain/owner-home";

export type Locale = "en" | "ar";
export type { HomeSummary };

export function ordersText(count: number, locale: Locale): string {
  if (locale === "en") return count === 1 ? "1 order" : `${count} orders`;
  if (count === 0) return "لا طلبات";
  if (count === 1) return "طلب واحد";
  if (count === 2) return "طلبان";
  return count % 100 >= 3 && count % 100 <= 10 ? `${count} طلبات` : `${count} طلبًا`;
}

/** "Today · 23 orders · 2 waiting"; nothing about waiting when none does. `money` false: the count is already the big line. */
export function todayLine(today: NonNullable<HomeSummary["today"]>, money: boolean, locale: Locale): string {
  const en = locale === "en";
  return [
    en ? "Today" : "اليوم",
    money ? ordersText(today.orders, locale) : null,
    today.waiting ? (en ? `${today.waiting} waiting` : `${today.waiting} في الانتظار`) : null,
  ].filter(Boolean).join(" · ");
}

export const soldOutFact = (count: number, locale: Locale) => locale === "en" ? `${count} sold out` : `${count} غير متاح`;
export const signupsFact = (count: number, locale: Locale) => locale === "en" ? `${count} new today` : `${count} جديد اليوم`;

/** When the next planned change starts, in the café's days: "1 today", "2 tomorrow", "1 on 3 Jan"; Arabic names what it counts ("تغيير واحد في 8 يناير"),
 *  for a bare number before "يوم" reads as a count of days. */
export function plannedFact(planned: NonNullable<HomeSummary["planned"]>, locale: Locale): string {
  const en = locale === "en", { day, count, today } = planned;
  const changes = arCount(count, ["تغيير واحد", "تغييران", "تغييرات", "تغييرًا"]);
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  if (day === today) return en ? `${count} today` : `${changes} اليوم`;
  if (day === tomorrow) return en ? `${count} tomorrow` : `${changes} غدًا`;
  const date = new Intl.DateTimeFormat(en ? "en-GB" : "ar-EG-u-nu-latn", { day: "numeric", month: "short", timeZone: "UTC" }).format(Date.parse(`${day}T00:00:00Z`));
  return en ? `${count} on ${date}` : `${changes} في ${date}`;
}

// Owns how special menus are written for owners, in English and Arabic: what each is for, its days, and what guests get on a day. Pure.
import type { MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { isWholeDay, type DayMenus } from "@/workers/phase1-foundation/src/domain/special-menu-days";
import type { Locale } from "../catalog-model";
import type { MenuStart } from "./menu-form";
import { andWords, datesWords, daysWords, hoursWords, listWords, say, timeName } from "./words";

const STARTS: Record<MenuStart, [en: string, ar: string]> = { weekend: ["The weekend", "الويكند"], days: ["Days of the week", "أيام في الأسبوع"], ramadan: ["Ramadan", "رمضان"], last_ten: ["Last ten days of Ramadan", "العشر الأواخر"],
  fitr: ["Eid al-Fitr", "عيد الفطر"], adha: ["Eid al-Adha", "عيد الأضحى"], christmas: ["Christmas", "الكريسماس"], dates: ["Other dates", "تاريخ آخر"] };
export const startWords = (start: MenuStart, locale: Locale): string => say(locale, ...STARTS[start]);

/** "Fri 8 Jan", "الجمعة 8 يناير". */
export const dayWords = (date: string, locale: Locale): string =>
  new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { weekday: locale === "ar" ? "long" : "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(date)).replace("،", "").replace(",", "");
export const spanWords = ({ from, to }: { from: string; to: string }, locale: Locale): string => from === to ? dayWords(from, locale)
  : say(locale, `${dayWords(from, "en")} to ${dayWords(to, "en")}`, `من ${dayWords(from, "ar")} إلى ${dayWords(to, "ar")}`);

/** Its days, or its dates with the week days it keeps to. */
export const whenWords = (time: Pick<MenuTime, "days" | "from" | "to">, locale: Locale): string =>
  listWords([...(time.from || time.to ? [datesWords(time.from, time.to, locale)] : []), ...(time.days || !(time.from || time.to) ? [daysWords(time.days, locale)] : [])], locale);
export const modeWords = (only: boolean, locale: Locale): string => only ? say(locale, "Only this menu", "هذه القائمة فقط") : say(locale, "Added to the usual menu", "إضافة إلى القائمة المعتادة");

/** "Ramadan menu", "Usual menu, plus Iftar (5:45 PM to 8:00 PM)". */
export function runsWords({ alone, usual, added }: DayMenus, locale: Locale): string {
  const named = (menus: readonly MenuTime[]) => menus.map((time) => isWholeDay(time) ? timeName(time, locale) : `${timeName(time, locale)} (${hoursWords(time, locale)})`);
  const main = andWords([...named(alone), ...(usual ? [say(locale, "Usual menu", "القائمة المعتادة")] : [])], locale);
  return added.length ? `${main}${say(locale, ", plus ", "، ومعها ")}${andWords(named(added), locale)}` : main;
}

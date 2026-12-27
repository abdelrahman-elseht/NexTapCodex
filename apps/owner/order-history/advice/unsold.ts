// Suggestion: menu items with no sale in 30 days, to look at. When an item was added is not saved, so a new one can be in the
// list, and nothing hides or deletes them from here. No amount.
import { addDays, neverSold, summarise, type SalesData } from "../sales";
import { adviceCopy } from "./copy";
import type { Suggestion } from "./types";

const DAYS = 30;

/** The names of the menu items with no sale in the last 30 days, today counted: what sold this morning did sell. */
export function unsoldNames(data: SalesData, locale: "en" | "ar"): string[] {
  const from = addDays(data.today, -DAYS), days = data.days.filter((day) => day.day >= from);
  return days.some((day) => day.confirmed > 0) ? neverSold(data.menu, summarise(days, data.today), locale) : [];
}

const unsold: Suggestion = ({ data, locale, age }) => {
  const t = adviceCopy[locale];
  if (age < DAYS) return { kind: "wait", id: "unsold", title: t.unsoldTitle, when: t.inWeeks(Math.ceil((DAYS - age) / 7)) };
  const names = unsoldNames(data, locale);
  if (!names.length) return null;
  return { kind: "do", id: "unsold", tone: "watch", sign: 0, tip: t.unsoldTip, amount: 0, unit: "", title: t.unsoldName(names.length), line: t.unsoldLine(names.length), button: t.seeThem, go: "unsold" };
};
export default unsold;

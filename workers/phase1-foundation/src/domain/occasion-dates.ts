// Owns when an occasion with its own menu is next: Ramadan, its last ten days and the two Eids on the Umm al-Qura calendar, and a fixed
// date such as Christmas. A proposal only: the moon decides, so whoever asks confirms or moves it. Pure; shared by the owner app and the bot.

const DAY_MS = 86_400_000;
/** The month of the Hijri year and its first and last day; a month of 29 days ends a day earlier. */
const HIJRI = { ramadan: [9, 1, 30], last_ten: [9, 21, 30], fitr: [10, 1, 3], adha: [12, 10, 13] } as const;
export type HijriOccasion = keyof typeof HIJRI;
export type DateSpan = { from: string; to: string };

/** The next time of it, or the rest of the one that is on; null where the calendar is missing. */
export function nextOccasion(occasion: HijriOccasion, today: string): DateSpan | null {
  const [month, first, last] = HIJRI[occasion];
  try {
    const calendar = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { timeZone: "UTC", month: "numeric", day: "numeric" });
    if (calendar.resolvedOptions().calendar !== "islamic-umalqura") return null;
    let from = "", to = "";
    for (let day = 0; day < 420; day += 1) {
      const date = new Date(Date.parse(today) + day * DAY_MS), parts = calendar.formatToParts(date);
      const part = (type: "month" | "day") => Number.parseInt(parts.find((one) => one.type === type)!.value, 10);
      if (part("month") === month && part("day") >= first && part("day") <= last) { to = date.toISOString().slice(0, 10); from ||= to; }
      else if (from) break;
    }
    return from ? { from, to } : null;
  } catch { return null; }
}

/** The next time this day of the year comes, today included. */
export function nextYearly(month: number, day: number, today: string): string {
  const inYear = (year: number) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`, year = Number(today.slice(0, 4));
  return inYear(year) >= today ? inYear(year) : inYear(year + 1);
}

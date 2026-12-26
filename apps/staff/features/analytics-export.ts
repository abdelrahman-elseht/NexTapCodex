/** The staff tap report's names, day columns and CSV. Days are the page's own local days (domain/taps.ts). */
import { quoteCsvCell } from "@/workers/phase1-foundation/src/routes/csv";

/** One local day's taps; `key` is "action:<id>" or "product:<id>". */
export interface TapDay { day: string; counts: Array<{ key: string; count: number }> }
/** What the page's tracking options say of its buttons and menu items (only the parts that name them). */
export interface TapNameOptions {
  groups: Array<{ options: Array<{ id: string; kind: string; label: { en: string; ar: string }; title?: { en: string; ar: string } }> }>;
}
export interface TapColumn { key: string; name: string }
type Locale = "en" | "ar";

/** The buttons and items tapped in these days, most tapped first, under the names the owner's report uses. */
export function tapColumns(days: TapDay[], options: TapNameOptions | null, locale: Locale): TapColumn[] {
  const names = new Map<string, string>();
  for (const group of options?.groups ?? []) for (const option of group.options) {
    const words = option.title ?? option.label;
    names.set(`${option.kind === "product" ? "product" : "action"}:${option.id}`, words[locale] || words.en || words.ar);
  }
  const totals = new Map<string, number>();
  for (const day of days) for (const { key, count } of day.counts) totals.set(key, (totals.get(key) ?? 0) + count);
  // With the names read, a key without one has left the page. Without them nothing may be called deleted.
  const unnamed = (key: string) => {
    const [en, ar] = key.startsWith("product:")
      ? options ? ["Deleted or hidden item", "صنف محذوف أو مخفي"] : ["Item (name not loaded)", "صنف (تعذر تحميل اسمه)"]
      : options ? ["Removed button", "زر محذوف"] : ["Button (name not loaded)", "زر (تعذر تحميل اسمه)"];
    return locale === "ar" ? ar! : en!;
  };
  return [...totals].sort((a, b) => b[1] - a[1]).map(([key]) => ({ key, name: names.get(key) || unnamed(key) }));
}

/** A day per row and a column per button or item, as the screen lists them. The leading mark lets Excel read Arabic. */
export function buildAnalyticsCsv(days: TapDay[], columns: TapColumn[], locale: Locale): string {
  const lines = [[locale === "ar" ? "اليوم" : "Day", ...columns.map((column) => column.name)], ...days.map((day) => {
    const counts = new Map(day.counts.map(({ key, count }) => [key, count]));
    return [day.day, ...columns.map((column) => String(counts.get(column.key) ?? 0))];
  })];
  return `\uFEFF${lines.map((line) => line.map(quoteCsvCell).join(",")).join("\r\n")}\r\n`;
}

/** Shows a calendar day (YYYY-MM-DD) as a readable date, without shifting it to the viewer's time zone. */
export function formatDay(day: string, locale: Locale): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime())) return day;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

/** The last `days` days ending today in the page's time zone (the default one unless a page set another), for the date inputs. */
export function lastDaysRange(now: Date, days = 7, timeZone = "Africa/Cairo"): { from: string; through: string } {
  const through = now.toLocaleDateString("en-CA", { timeZone });
  const from = new Date(Date.parse(`${through}T00:00:00Z`) - (days - 1) * 864e5).toISOString().slice(0, 10);
  return { from, through };
}

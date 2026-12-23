/** Local staff analytics export formatting; provider-backed page-view data is outside this module. */
export interface DailyActionRow {
  utcDay: string;
  whatsapp: number;
  phone: number;
  directions: number;
}

export function buildAnalyticsCsv(rows: DailyActionRow[]): string {
  const header = ["UTC day", "WhatsApp", "Phone", "Directions"];
  const lines = [header, ...rows.map((row) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.utcDay)) {
      throw new TypeError("Analytics rows must contain a UTC calendar day.");
    }
    const date = new Date(`${row.utcDay}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== row.utcDay) {
      throw new TypeError("Analytics rows must contain a UTC calendar day.");
    }
    const counts = [row.whatsapp, row.phone, row.directions];
    if (counts.some((count) => !Number.isSafeInteger(count) || count < 0)) {
      throw new TypeError("Analytics counts must be non-negative safe integers.");
    }
    return [row.utcDay, ...counts];
  })];
  return lines.map((line) => line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\r\n") + "\r\n";
}

/** Shows a stored UTC calendar day (YYYY-MM-DD) as a readable date, without shifting it to the viewer's time zone. */
export function formatUtcDay(utcDay: string, locale: "en" | "ar"): string {
  const date = new Date(`${utcDay}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(utcDay) || !Number.isFinite(date.getTime())) return utcDay;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

/** The last `days` UTC days ending today, as inclusive YYYY-MM-DD bounds for the date inputs. */
export function lastDaysRange(now: Date, days = 7): { from: string; through: string } {
  const through = now.toISOString().slice(0, 10);
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1))).toISOString().slice(0, 10);
  return { from, through };
}

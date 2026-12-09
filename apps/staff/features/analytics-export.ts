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

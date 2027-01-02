// Owns the once-a-minute run of what the bot sends without being asked: the due daily reports and alerts, oldest first, one
// after another, a café's alerts together. One query when nothing is due. When all are sent, the ideas of the reports that went out are
// made (report-ideas.ts). Excludes what each one sends (daily-report.ts, alerts.ts).
import type { Env } from "../env";
import { tellAlerts } from "./alerts";
import { sendDueReport } from "./daily-report";
import { dueNotices } from "./notices";
import { makeReportIdeas, type SentReport } from "./report-ideas";
import type { TelegramClient } from "./telegram-api";

export const NOTICES_PER_RUN = 20;

/** How many messages were sent. `ideasMs`: how long one café's ideas may take. */
export async function runDueNotices(env: Env, now: Date, telegram: TelegramClient, ideasMs?: number): Promise<number> {
  const alerted = new Set<string>(), reports: SentReport[] = [];
  let sent = 0;
  for (const notice of await dueNotices(env.DB, now, NOTICES_PER_RUN)) {
    const { businessId, kind } = notice;
    if (kind !== "daily_report" && alerted.has(businessId)) continue;
    try {
      if (kind === "daily_report") {
        const report = await sendDueReport(env, notice, now, telegram);
        if (report) { sent += 1; reports.push(report); }
        continue;
      }
      alerted.add(businessId);
      if (await tellAlerts(env, notice, now, telegram)) sent += 1;
    } catch { console.error(JSON.stringify({ code: "telegram_notice_failed", kind, businessId })); }
  }
  if (reports.length) await makeReportIdeas(env, reports, now, ideasMs);
  return sent;
}

// Owns the once-a-minute run of what the bot sends without being asked: the due daily reports and alerts, oldest first, one
// after another, a café's alerts together. One query when nothing is due. Excludes what each one sends (daily-report.ts, alerts.ts).
import type { Env } from "../env";
import { tellAlerts } from "./alerts";
import { sendDueReport } from "./daily-report";
import { dueNotices } from "./notices";
import type { TelegramClient } from "./telegram-api";

export const NOTICES_PER_RUN = 20;

/** How many messages were sent. */
export async function runDueNotices(env: Env, now: Date, telegram: TelegramClient): Promise<number> {
  const alerted = new Set<string>();
  let sent = 0;
  for (const notice of await dueNotices(env.DB, now, NOTICES_PER_RUN)) {
    const { businessId, kind } = notice;
    if (kind !== "daily_report" && alerted.has(businessId)) continue;
    try {
      if (kind === "daily_report") { if (await sendDueReport(env, notice, now, telegram)) sent += 1; continue; }
      alerted.add(businessId);
      if (await tellAlerts(env, notice, now, telegram)) sent += 1;
    } catch { console.error(JSON.stringify({ code: "telegram_notice_failed", kind, businessId })); }
  }
  return sent;
}

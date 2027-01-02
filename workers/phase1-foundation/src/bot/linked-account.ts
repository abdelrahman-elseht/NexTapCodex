// Owns what the bot knows and says about the Telegram account behind a link: its name as Telegram gives it now, for the owner
// app to show who is really connected (never stored, never logged), the one line to a person whose link was taken away, and
// the one to a newly linked person about the report that will come by itself.
// Excludes the link itself (links.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { operatingPageCondition } from "../domain/operating-pages";
import { allowedBotPerson } from "./notice-send";
import { noticeText } from "./notice-texts";
import { readNotice } from "./notices";
import type { TelegramAccount, TelegramClient } from "./telegram-api";
import { botText } from "./texts";

const ACCOUNT_WAIT_MS = 3_000;

/** null when Telegram does not say in time, or at all. */
export async function linkedAccount(telegram: TelegramClient, chatId: string, waitMs = ACCOUNT_WAIT_MS): Promise<TelegramAccount | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitMs); });
  try { return await Promise.race([telegram.getChat?.(chatId) ?? null, late]); } catch { return null; } finally { clearTimeout(timer); }
}

/** The daily report's hour and days, as saved by the link; null when none will come to this person (off, the plan, no `page:edit`, a page
 *  that takes no orders).
 *  Never throws: the link is made, and its answer matters more. */
export async function reportPromise(db: D1Database, telegramUserId: string): Promise<string | null> {
  try {
    const person = await allowedBotPerson(db, telegramUserId), report = person && await readNotice(db, person.businessId, "daily_report");
    if (!report?.enabled || !report.dueAt) return null;
    const sells = await db.prepare(`SELECT 1 FROM business_pages p WHERE p.id=? AND ${operatingPageCondition("p")}`).bind(person!.pageId).first();
    return sells ? noticeText.promise(report) : null;
  } catch { return null; }
}

/** Never throws: the link is already closed, whether or not the message arrives. */
export async function tellUnlinked(telegram: TelegramClient, chatId: string): Promise<void> {
  try { await telegram.sendMessage(chatId, botText.unlinkedFromApp); } catch (error) {
    console.error(JSON.stringify({ event: "telegram.unlinked_notice_failed", errorName: error instanceof Error ? error.name : "unknown" }));
  }
}

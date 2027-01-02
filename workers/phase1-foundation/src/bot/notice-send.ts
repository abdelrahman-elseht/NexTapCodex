// Owns what every message the bot sends without being asked shares: whether the linked person may get it now, and a send that
// does not wait for ever. Used by daily-report.ts and order-waiting.ts; the report page (routes/telegram-report.ts) asks the same.
import type { D1Database } from "@cloudflare/workers-types";
import { planHasProFeature } from "../domain/entitlements";
import { botMay, findBotPerson, type BotPerson } from "./links";

const SEND_TIMEOUT_MS = 20_000;

/** The person behind a Telegram account, while the link is active, the plan has the bot and they may still edit the page;
 *  with `businessId`, only when they are linked to that business. */
export async function allowedBotPerson(db: D1Database, telegramUserId: string, businessId?: string): Promise<BotPerson | null> {
  const found = await findBotPerson(db, telegramUserId);
  if (found.status !== "active" || (businessId !== undefined && found.person.businessId !== businessId)) return null;
  const plan = await db.prepare("SELECT plan_tier,plan_pro FROM businesses WHERE id=?").bind(found.person.businessId).first<{ plan_tier: string | null; plan_pro: number }>();
  return planHasProFeature(plan?.plan_tier, plan?.plan_pro ?? 0, "telegramBot") && await botMay(db, found.person, "page:edit") ? found.person : null;
}
export const noticePerson = (db: D1Database, telegramUserId: string, businessId: string) => allowedBotPerson(db, telegramUserId, businessId);

/** A send with no answer in time counts as unknown, and nothing else waits for it. */
export async function inTime(send: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([send, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("telegram_send_timeout")), SEND_TIMEOUT_MS); })]);
  } finally { clearTimeout(timer); }
}

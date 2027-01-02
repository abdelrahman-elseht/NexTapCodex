// Owns the message that tells the linked person which orders nobody confirmed for 5 minutes, and who may get it. The page's order
// book object chose the orders and marked them told (order-book-waiting-alert.ts), so this runs once for them: a message
// refused, or with no clear answer, is not sent again. Nothing of who ordered is in it or in a log, and no model is used.
import type { Env } from "../env";
import type { WaitingOrderLine, WaitingOrders } from "../domain/order-book-waiting";
import { minuteNow } from "./hours-page";
import { inTime, noticePerson } from "./notice-send";
import { readNotice } from "./notices";
import { plainName } from "./offer-words";
import { waitingText as words } from "./order-waiting-texts";
import { TelegramRefusedError, telegramClient } from "./telegram-api";

/** "ترابيزة 5 · 8:40 م · 150 جنيه": the order book has no order number, and staff know an order by its table and time. */
const line = (order: WaitingOrderLine, timeZone: string) => [
  order.kind === "dine_in" ? words.table(plainName(order.table)) : words[order.kind],
  words.clock(minuteNow(new Date(order.at), timeZone)), ...(order.total ? [words.money(order.total.minor, order.total.currency)] : []),
].join(" · ");

export const waitingMessage = ({ count, first }: WaitingOrders, timeZone: string): string =>
  [words.title(count), ...first.map((order) => `• ${line(order, timeZone)}`), ...(count > first.length ? [words.more(count - first.length)] : [])].join("\n");

/** True when it was sent. One read when the page has no linked person, two when they turned this off. */
export async function tellOrdersWaiting(env: Partial<Env>, pageId: string, waiting: WaitingOrders, timeZone: string): Promise<boolean> {
  const db = env.DB;
  if (!db) return false;
  const link = await db.prepare(`SELECT l.business_id AS businessId, l.telegram_user_id AS userId FROM business_pages p
    JOIN telegram_bot_links l ON l.business_id=p.business_id AND l.page_id=p.id WHERE p.id=?`).bind(pageId).first<{ businessId: string; userId: string }>();
  if (!link || (await readNotice(db, link.businessId, "order_waiting"))?.enabled === false) return false;
  const person = await noticePerson(db, link.userId, link.businessId);
  if (!person || person.pageId !== pageId) return false;
  try { await inTime(telegramClient(env).sendMessage(person.chatId, waitingMessage(waiting, timeZone))); } catch (error) {
    console.error(JSON.stringify({ code: "order_waiting_not_sent", reason: error instanceof TelegramRefusedError ? "refused" : "unknown", businessId: link.businessId }));
    return false;
  }
  return true;
}

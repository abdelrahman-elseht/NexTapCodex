// Owns the phones' side of a booked order's reminder (domain/order-book-later.ts): when it is time to start, the page's staff phones get
// a "start" notification (domain/pager-push.ts), and again every few minutes until someone presses "Start making". The object's alarm
// (order-book-object.ts) calls it and tells the open screens itself; a phone that can't be reached changes nothing there.
import type { Env } from "./env";
import type { Reminder } from "./domain/order-book-later";
import { sendPager } from "./domain/pager-push";

export async function remindStaff(env: Partial<Env>, pageId: string, reminders: readonly Reminder[]): Promise<void> {
  if (!env.DB || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return;
  try {
    const page = await env.DB.prepare("SELECT business_id AS businessId FROM business_pages WHERE id=?").bind(pageId).first<{ businessId: string }>();
    if (!page) return;
    const credentials = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT };
    for (const { id, order, due, start } of reminders) {
      await sendPager(env.DB, pageId, { kind: "start", businessId: page.businessId, pageId, orderId: id, later: { due, start },
        ...(order.kind === "dine_in" ? {} : { mode: order.kind }), ...(order.who?.name ? { customerName: order.who.name } : {}),
        items: (order.sale?.items ?? []).map((item) => ({ name: item.n, quantity: item.q })) }, credentials);
    }
  } catch (error) {
    // the name only: an error's message can quote what it was sent. The screens were told, and the next reminder tries again.
    console.error(JSON.stringify({ code: "order_reminder_failed", error: error instanceof Error ? error.name : "unknown" }));
  }
}

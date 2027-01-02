// Owns when the order book object (order-book-object.ts) tells the linked owner of orders nobody confirmed for 5 minutes: it
// brings the object's one alarm forward for the first such order, and on the alarm marks them told and hands the message over.
// An order costs nothing here while an earlier one's alarm is still to come; a confirm never does. Nothing here fails or delays
// an order or the object's other work, and without a bot token on the object's Worker it does nothing at all.
// Which orders: domain/order-book-waiting.ts. The D1 checks and the words: bot/order-waiting.ts.
import { tellOrdersWaiting } from "./bot/order-waiting";
import type { Env } from "./env";
import { nextNightlyRun, type OrderBook, type OrderSql } from "./domain/order-book";
import { fullRunAt, keepFullRun } from "./domain/order-book-later";
import { keepWaitingTold, nextWaiting, waitingDue, waitingTold, waitingTooLong } from "./domain/order-book-waiting";

const failed = (step: string, error: unknown) => console.warn(JSON.stringify({ code: "order_waiting_alert_failed", step, error: error instanceof Error ? error.name : "unknown" }));

export class WaitingAlert {
  private readonly on: boolean;
  /** An alarm no later than any new order's own time is set. */
  private set = false;
  /** When the owner was last told; null: not read yet. */
  private told: number | null = null;

  constructor(private readonly ctx: DurableObjectState, private readonly sql: OrderSql, private readonly env: Partial<Env>) {
    this.on = Boolean(env.TELEGRAM_BOT_TOKEN);
  }

  private async lastTold(): Promise<number> { return this.told ??= await waitingTold(this.sql); }

  /** An order came, its row written and the nightly alarm set. The time of the nightly work is kept when this alarm comes first. */
  async came(book: OrderBook): Promise<void> {
    if (!this.on || this.set) return;
    try {
      const now = Date.now(), due = waitingDue(now, await this.lastTold()), alarm = await this.ctx.storage.getAlarm();
      if (alarm === null || alarm > due) {
        if (await fullRunAt(this.sql) === null) await keepFullRun(this.sql, alarm ?? nextNightlyRun(now, await book.timeZone()));
        await this.ctx.storage.setAlarm(due);
      }
      this.set = true;
    } catch (error) { failed("set", error); }
  }

  /** The object's alarm, whatever it came for. Told is written before anything is sent, so no order is told of twice. */
  async run(book: OrderBook, now: number): Promise<void> {
    this.set = false;
    if (!this.on) return;
    try {
      const waiting = await waitingTooLong(this.sql, await this.lastTold(), now);
      if (!waiting.count) return;
      await keepWaitingTold(this.sql, now);
      this.told = now;
      const zone = await book.timeZone();
      // not awaited: a slow Telegram never holds the next alarm
      this.ctx.waitUntil(tellOrdersWaiting(this.env, book.pageId, waiting, zone).catch((error: unknown) => failed("send", error)));
    } catch (error) {
      this.told = now;   // no new try before the gap is over, so a lasting fault does not wake the object again and again
      failed("run", error);
    }
  }

  /** When the alarm must come for this, as it is about to be set; null when no order waits. */
  async next(): Promise<number | null> {
    if (!this.on) return null;
    try {
      const at = await nextWaiting(this.sql, await this.lastTold(), Date.now());
      this.set = at !== null;
      return at;
    } catch (error) { this.set = false; failed("next", error); return null; }
  }
}

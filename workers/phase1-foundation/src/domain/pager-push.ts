// Owns ephemeral pager payload formatting, subscription cache, and concurrent Web Push delivery.
import type { D1Database } from "@cloudflare/workers-types";
import { encryptPush, vapidAuthorization } from "./pager-crypto";
import { pagerRecipients } from "./pager-tables";
export type PagerItem = { name: string; quantity: number; options?: string[] };
// businessId/pageId (sent as `b`/`p`) let a notification tap open the owner app on that page; the app checks the owner's access.
export type PagerMessage = { kind?: "pager" | "test"; businessId?: string; pageId?: string; tableNumber?: string; customerName?: string; note?: string; items?: PagerItem[] };
const pageRef = (message: PagerMessage) => message.businessId && message.pageId ? { b: message.businessId, p: message.pageId } : {};
export function formatPagerPayload(message: PagerMessage): Uint8Array {
  const items = [...(message.items ?? [])];
  const base = { v: 1, kind: message.kind ?? "pager", ...pageRef(message), ...(message.kind === "test" ? {} : { table: message.tableNumber ?? "", ...(message.customerName ? { name: message.customerName } : {}), items: [] as Array<{ n: string; q: number; o?: string[] }> }), ...(message.note ? { note: message.note } : {}) };
  if (message.kind === "test") return new TextEncoder().encode(JSON.stringify({ v: 1, kind: "test", ...pageRef(message), note: "Test ring / اختبار الرنين" }));
  for (let count = items.length; count >= 0; count--) {
    const visible = items.slice(0, count).map((i) => ({ n: i.name, q: i.quantity, ...(i.options?.length ? { o: i.options } : {}) }));
    const remain = items.length - count;
    if (remain && visible.length) { const last = visible[visible.length - 1]!; visible[visible.length - 1] = { n: `${last.n} +${remain} more items`, q: last.q, ...(last.o ? { o: last.o } : {}) }; }
    const candidate = { ...base, items: visible, ...(remain ? { truncated: remain } : {}) };
    const encoded = new TextEncoder().encode(JSON.stringify(candidate));
    if (encoded.length <= 3993) return encoded;
  }
  return new TextEncoder().encode(JSON.stringify({ v: 1, kind: "pager", ...pageRef(message), table: message.tableNumber, ...(message.customerName ? { name: message.customerName } : {}), items: [], ...(message.note ? { note: message.note } : {}) }));
}
type Subscription = { id: string; endpoint: string; p256dh: string; auth: string; tables: string | null };
const cache = new Map<string, { expires: number; rows: Subscription[] }>();
/** Rings the page's phones. `table` picks the waiter section (see pager-tables.ts); a test ring passes null and rings
 * every phone. When no phone of the section takes the ring, the other phones are rung so the order is not missed. */
export async function sendPager(db: D1Database, pageId: string, message: PagerMessage, credentials: { publicKey: string; privateKey: string; subject: string }, fetcher: typeof fetch = fetch, table: number | null = null): Promise<{ delivered: number; failed: number }> {
  let entry = cache.get(pageId);
  if (!entry || entry.expires <= Date.now()) {
    const result = await db.prepare("SELECT id,endpoint,p256dh,auth,tables FROM pager_push_subscriptions WHERE page_id=? ORDER BY id").bind(pageId).all<Subscription>();
    entry = { rows: result.results ?? [], expires: Date.now() + 60_000 }; cache.set(pageId, entry);
  }
  if (!entry.rows.length) return { delivered: 0, failed: 0 };
  const payload = formatPagerPayload(message);
  const { first, fallback } = pagerRecipients(entry.rows, table);
  const tally = await deliver(db, pageId, entry, first, payload, credentials, fetcher);
  if (tally.delivered || !fallback.length) return tally;
  const backup = await deliver(db, pageId, entry, fallback, payload, credentials, fetcher);
  return { delivered: backup.delivered, failed: tally.failed + backup.failed };
}

async function deliver(db: D1Database, pageId: string, entry: { rows: Subscription[] }, rows: Subscription[], payload: Uint8Array,
  credentials: { publicKey: string; privateKey: string; subject: string }, fetcher: typeof fetch): Promise<{ delivered: number; failed: number }> {
  const settled = await Promise.allSettled(rows.map(async (row) => {
    const body = await encryptPush(payload, row.p256dh, row.auth);
    const authorization = await vapidAuthorization(row.endpoint, credentials.publicKey, credentials.privateKey, credentials.subject);
    return fetcher(row.endpoint, { method: "POST", body: body.buffer as ArrayBuffer, signal: AbortSignal.timeout(3000), headers: { TTL: "300", Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Authorization: authorization } });
  }));
  let delivered = 0;
  for (const [i, result] of settled.entries()) {
    if (result.status === "fulfilled" && result.value.status >= 200 && result.value.status < 300) delivered++;
    else if (result.status === "fulfilled" && (result.value.status === 404 || result.value.status === 410)) {
      const row = rows[i]!; await db.prepare("DELETE FROM pager_push_subscriptions WHERE page_id=? AND id=?").bind(pageId, row.id).run();
      entry.rows = entry.rows.filter((r) => r.id !== row.id);
    }
  }
  return { delivered, failed: settled.length - delivered };
}
export function pagerPublicKeyCacheBust(pageId?: string): void { if (pageId) cache.delete(pageId); else cache.clear(); }

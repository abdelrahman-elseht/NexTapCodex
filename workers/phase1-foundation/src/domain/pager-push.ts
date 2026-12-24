// Owns ephemeral pager payload formatting, subscription cache, and concurrent Web Push delivery: how long the push service keeps
// an alert, the next phone when one is gone, and one log line for each alert a push service did not take.
import type { D1Database } from "@cloudflare/workers-types";
import { encryptPush, vapidAuthorization } from "./pager-crypto";
import { pagerRecipients } from "./pager-tables";
import { tierHasFeature } from "./entitlements";
// A priced order (domain/order-pricing.ts) gives each line its price for the quantity (`p`, in minor units) or, for a line
// the page no longer offers, why (`x`: gone, sold_out, option or not_on_menu); unpriced orders (an old guest page) carry neither.
export type PagerItem = { name: string; quantity: number; options?: string[]; minor?: number; problem?: "gone" | "sold_out" | "option" | "not_on_menu" };
/** A priced order's totals in minor units, sent as `pr` {s, sv, tx, df, t, c}: subtotal before offers, service, tax, delivery
 * fee, total after every offer, and the currency. The offers (`of`) then carry their amounts in `om`, in the same order. */
export type PagerPrices = { subtotalMinor: number; serviceMinor: number; taxMinor: number; deliveryFeeMinor: number; totalMinor: number; currency: string };
// businessId/pageId (sent as `b`/`p`) let a notification tap open the owner app on that page; the app checks the owner's access.
// orderId (`o`) lets staff mark the order done or fake; flagged (`f`) marks a phone staff ignored before or that kept hitting the limits.
// mode (`m`: "delivery" or "pickup"; absent for a table order), phone (`ph`, the guest's WhatsApp number), details (`ad`,
// the address or pickup time; for delivery the street and area), building (`bu`, the delivery form's building / floor /
// apartment line), instructions (`di`, delivery instructions, kept apart from the address) and stamp (`s`: the
// order can be stamped with one tap) come with delivery and pickup orders. counterQuiet (`q`): the owner set counter mode
// to ring only for table orders, so an open counter app does not ring for this one (a normal notification still comes).
// groupStamps (`g`): a group order whose stamp also stamps that many other guests' cards (the owner chose "members");
// staff see the count only, never their names.
// offers (`of`): the checkout offers on the order, one line each (on a priced order the server's own, with amounts `om`).
// repeat (`r`): the same items came from the same table (or number) in the last 10 minutes ("Possible repeat"; never blocked).
// at: when the server sent the order's first ring (ms; a later ring of the same order keeps it), so the order screen shows the order's time, not when a late push reached the phone.
// kind "cancel": the guest cancelled waiting order `o` of table `table` (or a delivery or pickup order, `m`).
// readyInMinutes (`ri`): the guest's countdown after a confirm (the longest item time plus the owner's minutes), so staff see the same one.
export type PagerMessage = { kind?: "pager" | "test" | "cancel"; businessId?: string; pageId?: string; orderId?: string; flagged?: boolean; tableNumber?: string; customerName?: string; note?: string; offers?: string[]; offerMinors?: number[]; prices?: PagerPrices; items?: PagerItem[];
  mode?: "delivery" | "pickup"; phone?: string; details?: string; building?: string; instructions?: string; stamp?: boolean; stampByPhone?: boolean; counterQuiet?: boolean; repeat?: boolean; groupStamps?: number; readyInMinutes?: number; at?: number };
const pageRef = (message: PagerMessage) => message.businessId && message.pageId ? { b: message.businessId, p: message.pageId } : {};
const orderRef = (message: PagerMessage) => ({ ...(message.orderId ? { o: message.orderId } : {}), ...(message.flagged ? { f: 1 } : {}),
  ...(message.mode ? { m: message.mode } : {}), ...(message.phone ? { ph: message.phone } : {}), ...(message.details ? { ad: message.details } : {}),
  ...(message.building ? { bu: message.building } : {}), ...(message.instructions ? { di: message.instructions } : {}), ...(message.stamp ? { s: 1 } : {}), ...(message.stampByPhone ? { l: 1 } : {}), ...(message.counterQuiet ? { q: 1 } : {}),
  ...(message.repeat ? { r: 1 } : {}), ...(message.groupStamps ? { g: message.groupStamps } : {}), ...(message.readyInMinutes ? { ri: message.readyInMinutes } : {}), ...(message.offers?.length ? { of: message.offers } : {}),
  ...(message.offers?.length && message.offerMinors?.length === message.offers.length ? { om: message.offerMinors } : {}),
  ...(message.prices ? { pr: { s: message.prices.subtotalMinor, ...(message.prices.serviceMinor ? { sv: message.prices.serviceMinor } : {}),
    ...(message.prices.taxMinor ? { tx: message.prices.taxMinor } : {}), ...(message.prices.deliveryFeeMinor ? { df: message.prices.deliveryFeeMinor } : {}),
    t: message.prices.totalMinor, c: message.prices.currency } } : {}) });
/** The push's JSON. An order over `maxBytes` loses its last lines and says how many (`truncated`); domain/order-content.ts
 * passes no limit, to keep the whole order. */
export function formatPagerPayload(message: PagerMessage, maxBytes = 3993): Uint8Array {
  const items = [...(message.items ?? [])];
  const base = { v: 1, kind: message.kind ?? "pager", ...pageRef(message), ...orderRef(message), ...(message.kind === "test" ? {} : { at: message.at ?? Date.now(), table: message.tableNumber ?? "", ...(message.customerName ? { name: message.customerName } : {}), items: [] as Array<{ n: string; q: number; o?: string[]; p?: number; x?: string }> }), ...(message.note ? { note: message.note } : {}) };
  if (message.kind === "cancel") return new TextEncoder().encode(JSON.stringify({ v: 1, kind: "cancel", ...pageRef(message), ...(message.orderId ? { o: message.orderId } : {}),
    ...(message.mode ? { m: message.mode } : { table: message.tableNumber ?? "" }) }));
  if (message.kind === "test") return new TextEncoder().encode(JSON.stringify({ v: 1, kind: "test", ...pageRef(message), note: "Test ring / اختبار الرنين" }));
  for (let count = items.length; count >= 0; count--) {
    const visible = items.slice(0, count).map((i) => ({ n: i.name, q: i.quantity, ...(i.options?.length ? { o: i.options } : {}),
      ...(i.minor !== undefined ? { p: i.minor } : {}), ...(i.problem ? { x: i.problem } : {}) }));
    const remain = items.length - count;
    // the totals stay whole when lines are cut: the last line shown names how many more there are
    if (remain && visible.length) { const last = visible[visible.length - 1]!; visible[visible.length - 1] = { ...last, n: `${last.n} +${remain} more items` }; }
    const candidate = { ...base, items: visible, ...(remain ? { truncated: remain } : {}) };
    const encoded = new TextEncoder().encode(JSON.stringify(candidate));
    if (encoded.length <= maxBytes) return encoded;
  }
  return new TextEncoder().encode(JSON.stringify({ v: 1, kind: "pager", ...pageRef(message), ...orderRef(message), at: message.at ?? Date.now(), table: message.tableNumber, ...(message.customerName ? { name: message.customerName } : {}), items: [], ...(message.note ? { note: message.note } : {}) }));
}
type Subscription = { id: string; endpoint: string; p256dh: string; auth: string; tables: string | null; createdAt?: string; planTier?: string | null; counterLockId?: string | null };
type Credentials = { publicKey: string; privateKey: string; subject: string };
/** One device's ready-to-send push. A retry reuses the same encrypted body and VAPID header, so it costs no crypto CPU. */
type Attempt = ({ row: Subscription; body: Uint8Array; authorization: string } | { row: Subscription; body: null; authorization: null }) & { again?: true };
type Round = { delivered: number; failed: number; retry: Array<{ attempt: Attempt; waitMs: number }> };
/** Runs work after the response (the Worker's waitUntil). Without it, retries finish before sendPager returns. */
export type PagerBackground = (work: Promise<unknown>) => void;
const cache = new Map<string, { expires: number; rows: Subscription[] }>();
export const pagerRetryDelayMs = 300;
/** A 429 asking to wait longer than this is not retried: the ring would come too late to help. */
export const pagerRetryAfterCapMs = 3000;
/** How long (seconds) a push service keeps an alert for a phone it cannot reach right now: an order or its cancel notice 30
 * minutes, so a phone that was asleep or out of signal still gets it (with the order's own time); a test ring 5. */
export const orderAlertTtl = 1800, testAlertTtl = 300;
/** Below tier 4 one phone rings: when it is gone the next is tried at once, at most this many phones in one ring. */
const PHONES_IN_TURN = 5;
/** Rings the page's phones. `table` picks the waiter section (see pager-tables.ts); a test ring passes null and rings
 * every phone. When no phone of the section takes the ring, the other phones are rung so the order is not missed.
 * A device that failed for a temporary reason (timeout, network, 408, 429, 5xx) is tried once more, and only that device.
 * When some phone already took the ring, those retries run in `background` so the guest is not kept waiting. */
export async function sendPager(db: D1Database, pageId: string, message: PagerMessage, credentials: Credentials, fetcher: typeof fetch = fetch,
  table: number | null = null, background?: PagerBackground): Promise<{ delivered: number; failed: number }> {
  const gone = new Set<string>();
  let failed = 0;
  for (let turn = 1; ; turn += 1) {
    const before = gone.size;
    const result = await ringPhones(db, pageId, message, credentials, fetcher, table, gone, background);
    failed += result.failed;
    // at tier 4 every phone was already rung; below it the one that rang was gone, so the next one has not been tried
    if (result.delivered || gone.size === before || result.staffExtras || turn >= PHONES_IN_TURN) return { delivered: result.delivered, failed };
  }
}

/** One ring of the page's phones; `gone` gets the ones the push service says no longer exist. */
async function ringPhones(db: D1Database, pageId: string, message: PagerMessage, credentials: Credentials, fetcher: typeof fetch,
  table: number | null, gone: Set<string>, background?: PagerBackground): Promise<{ delivered: number; failed: number; staffExtras: boolean }> {
  let entry = cache.get(pageId);
  if (!entry || entry.expires <= Date.now()) {
    const result = await db.prepare(`SELECT s.id,s.endpoint,s.p256dh,s.auth,s.tables,s.created_at AS createdAt,s.counter_lock_id AS counterLockId,
      (SELECT b.plan_tier FROM business_pages p JOIN businesses b ON b.id=p.business_id WHERE p.id=s.page_id) AS planTier
      FROM pager_push_subscriptions s LEFT JOIN counter_locks l ON l.id=s.counter_lock_id
      WHERE s.page_id=? AND (s.counter_lock_id IS NULL OR l.revoked_at IS NULL) ORDER BY s.id`).bind(pageId).all<Subscription>();
    entry = { rows: phonesForTier((result.results ?? []).filter((row) => !gone.has(row.id))), expires: Date.now() + 60_000 }; cache.set(pageId, entry);
  }
  if (!entry.rows.length) return { delivered: 0, failed: 0, staffExtras: false };
  const staffExtras = tierHasFeature(entry.rows[0]!.planTier, "staffExtras");
  const done = (round: { delivered: number; failed: number }) => ({ ...round, staffExtras });
  const payload = formatPagerPayload(message);
  const { first, fallback } = pagerRecipients(entry.rows, table);
  const ttl = String(message.kind === "test" ? testAlertTtl : orderAlertTtl);
  const send = (attempts: Attempt[]) => deliver(db, pageId, attempts, fetcher, ttl, gone);
  const firstRound = await send(await prepare(first, payload, credentials));
  if (firstRound.delivered) return done(await settle(firstRound, firstRound.retry, send, background));
  if (!fallback.length) return done(finish(firstRound, await retryNow(firstRound.retry, send)));
  // Nobody in the section took it: ring the other phones and give the section's temporary failures their one retry together.
  const [backup, sectionRetry] = await Promise.all([prepare(fallback, payload, credentials).then(send), retryNow(firstRound.retry, send)]);
  const sofar = { delivered: sectionRetry.delivered + backup.delivered, failed: firstRound.failed - sectionRetry.delivered + backup.failed, retry: backup.retry };
  if (sofar.delivered) return done(await settle(sofar, backup.retry, send, background));
  return done(finish(sofar, await retryNow(backup.retry, send)));
}

/** Below tier 4 (no staff extras) one phone rings for every order, with no waiter section: the cashier phone (tier 3's one
 *  counter phone, owner Dec 16) when there is one, else the first phone connected. A café that moved down keeps its other
 *  phones and sections saved until the owner chooses what to keep (domain/staff-plan-keep.ts); until then they ring again
 *  if it moves back up, and a phone removed by that choice must be connected again. */
export function phonesForTier<T extends { tables: string | null; createdAt?: string; planTier?: string | null; counterLockId?: string | null }>(rows: readonly T[]): T[] {
  if (!rows.length || tierHasFeature(rows[0]!.planTier, "staffExtras")) return [...rows];
  const counter = rows.filter((row) => row.counterLockId);
  const first = (counter.length ? counter : rows).reduce((oldest, row) => ((row.createdAt ?? "") < (oldest.createdAt ?? "") ? row : oldest));
  return [{ ...first, tables: null }];
}

async function prepare(rows: Subscription[], payload: Uint8Array, credentials: Credentials): Promise<Attempt[]> {
  // A subscription whose keys cannot be used counts as a failed device and is not retried (as before).
  return Promise.all(rows.map(async (row): Promise<Attempt> => {
    try {
      return { row, body: await encryptPush(payload, row.p256dh, row.auth),
        authorization: await vapidAuthorization(row.endpoint, credentials.publicKey, credentials.privateKey, credentials.subject) };
    } catch { return { row, body: null, authorization: null }; }
  }));
}

/** The one line for an alert a push service did not take: its host, its answer and whose phone. Never the endpoint, a key or
 * anything about the order; an accepted alert logs nothing. */
function sayNotTaken(row: Subscription, status: number | string): void {
  let host = "unknown";
  try { host = new URL(row.endpoint).host; } catch { /* a saved address that is no address */ }
  console.warn("pager_push_failed", host, status, row.counterLockId ? "counter" : "owner");
}

/** Sends one round. 404/410 remove the subscription and drop the page's kept phone list, so the next ring reads it again.
 * Returns which devices are worth one more try, and after how long. */
async function deliver(db: D1Database, pageId: string, attempts: Attempt[], fetcher: typeof fetch, ttl: string, gone: Set<string>): Promise<Round> {
  const settled = await Promise.allSettled(attempts.map(({ row, body, authorization }) => body === null ? Promise.reject(new Error("unusable_keys")) : fetcher(row.endpoint, { method: "POST", body: body.buffer as ArrayBuffer,
    signal: AbortSignal.timeout(3000), headers: { TTL: ttl, Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Authorization: authorization } })));
  let delivered = 0; const retry: Round["retry"] = [];
  for (const [i, result] of settled.entries()) {
    const attempt = attempts[i]!;
    let waitMs: number | null = null;
    if (result.status === "rejected") {
      if (attempt.body !== null) waitMs = pagerRetryDelayMs;
    } else {
      const status = result.value.status;
      if (status >= 200 && status < 300) { delivered++; continue; }
      if (status === 404 || status === 410) {
        gone.add(attempt.row.id);
        cache.delete(pageId);
        // a row that cannot be removed now is removed by a later ring: it must not undo what another phone accepted
        try { await db.prepare("DELETE FROM pager_push_subscriptions WHERE page_id=? AND id=?").bind(pageId, attempt.row.id).run(); } catch { /* still 404/410 next time */ }
      } else if (status === 408 || status >= 500) waitMs = pagerRetryDelayMs;
      else if (status === 429) waitMs = retryAfterMs(result.value.headers.get("Retry-After"));
    }
    // logged once per phone: at the try that is its last
    if (waitMs !== null && !attempt.again) retry.push({ attempt: { ...attempt, again: true }, waitMs });
    else sayNotTaken(attempt.row, result.status === "fulfilled" ? result.value.status : attempt.body === null ? "unusable_keys" : (result.reason as Error)?.name === "TimeoutError" ? "timeout" : "network");
  }
  return { delivered, failed: attempts.length - delivered, retry };
}

/** Retry-After in seconds or as a date, floored at the normal delay. null when it asks to wait past the cap or cannot be read. */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (header === null || header.trim() === "") return pagerRetryDelayMs;
  const seconds = /^\d+$/.test(header.trim()) ? Number(header.trim()) * 1000 : Date.parse(header) - now;
  if (!Number.isFinite(seconds)) return null;
  return seconds > pagerRetryAfterCapMs ? null : Math.max(pagerRetryDelayMs, seconds);
}

async function retryNow(retry: Round["retry"], send: (attempts: Attempt[]) => Promise<Round>): Promise<{ delivered: number }> {
  if (!retry.length) return { delivered: 0 };
  const groups = new Map<number, Attempt[]>();
  for (const { attempt, waitMs } of retry) groups.set(waitMs, [...(groups.get(waitMs) ?? []), attempt]);
  const rounds = await Promise.all([...groups].map(([waitMs, attempts]) => new Promise((r) => setTimeout(r, waitMs)).then(() => send(attempts))));
  return { delivered: rounds.reduce((n, r) => n + r.delivered, 0) };
}

const finish = (round: Round, retried: { delivered: number }) => ({ delivered: round.delivered + retried.delivered, failed: round.failed - retried.delivered });

/** Some phone already rang: the answer is "sent" now. Retries go after the response; they are counted as failed here
 * because the guest's answer cannot wait for them. With no background runner, they finish first and are counted. */
async function settle(round: Round, retry: Round["retry"], send: (attempts: Attempt[]) => Promise<Round>, background?: PagerBackground) {
  if (!retry.length) return { delivered: round.delivered, failed: round.failed };
  if (!background) return finish(round, await retryNow(retry, send));
  background(retryNow(retry, send).catch((error: unknown) => console.warn("pager_retry_failed", error instanceof Error ? error.name : "unknown")));
  return { delivered: round.delivered, failed: round.failed };
}
/** The Worker's waitUntil when this request has one (local test requests have none, so retries finish inline). */
export function pagerBackground(executionCtx: () => { waitUntil(work: Promise<unknown>): void }): PagerBackground | undefined {
  try { const ctx = executionCtx(); return (work) => ctx.waitUntil(work); } catch { return undefined; }
}
export function pagerPublicKeyCacheBust(pageId?: string): void { if (pageId) cache.delete(pageId); else cache.clear(); }

// Owns ephemeral pager payload formatting, subscription cache, and concurrent Web Push delivery.
import type { D1Database } from "@cloudflare/workers-types";
import { encryptPush, vapidAuthorization } from "./pager-crypto";
import { pagerRecipients } from "./pager-tables";
import { tierHasFeature } from "./entitlements";
import type { CardStanding } from "./loyalty-standing";
// A priced order (domain/order-pricing.ts) gives each line its price for the quantity (`p`, in minor units) or, for a line
// the page no longer offers, why (`x`: gone, sold_out, off_time, option or not_on_menu); unpriced orders (an old guest page) carry neither. `d: 1`: the line is at an offer price.
export type PagerItem = { name: string; quantity: number; options?: string[]; minor?: number; problem?: "gone" | "sold_out" | "off_time" | "option" | "not_on_menu" | "unchecked"; offer?: boolean };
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
// at: when the server sent the ring (ms), so the order screen shows the order's time, not when a late push reached the phone.
// kind "cancel": the guest cancelled waiting order `o` of table `table` (or a delivery or pickup order, `m`).
// readyInMinutes (`ri`): the guest's countdown after a confirm (the longest item time plus the owner's minutes), so staff see the same one.
// later (`lt`, `ls`): a booked order's due time and when to start on it (ms). kind "start": it is time to start on booked order `o` (order-book-object.ts).
export type PagerMessage = { kind?: "pager" | "test" | "cancel" | "start"; later?: { due: number; start: number }; businessId?: string; pageId?: string; orderId?: string; flagged?: boolean; tableNumber?: string; customerName?: string; note?: string; offers?: string[]; offerMinors?: number[]; prices?: PagerPrices; items?: PagerItem[];
  mode?: "delivery" | "pickup"; phone?: string; details?: string; building?: string; instructions?: string; stamp?: boolean; stampByPhone?: boolean; counterQuiet?: boolean; repeat?: boolean; groupStamps?: number; readyInMinutes?: number;
  /** How the customer's loyalty card stood before this order, sent as `lc` [stamps, needed, ready, taken], and the name of its ready gift as `lg` [en, ar],
   * left out of an order too long to carry it whole. */
  card?: CardStanding;
  /** The guest's loyalty gift, sent as `gf`: 1, it is on the order (the first of the offers); 2, the guest asked for it and it could not be used. */
  gift?: "used" | "missed" };
const pageRef = (message: PagerMessage) => message.businessId && message.pageId ? { b: message.businessId, p: message.pageId } : {};
const orderRef = (message: PagerMessage) => ({ ...(message.orderId ? { o: message.orderId } : {}), ...(message.flagged ? { f: 1 } : {}),
  ...(message.mode ? { m: message.mode } : {}), ...(message.phone ? { ph: message.phone } : {}), ...(message.details ? { ad: message.details } : {}),
  ...(message.building ? { bu: message.building } : {}), ...(message.instructions ? { di: message.instructions } : {}), ...(message.stamp ? { s: 1 } : {}), ...(message.card ? { lc: [message.card.stamps, message.card.needed, message.card.ready, message.card.taken], ...(message.card.gift ? { lg: [message.card.gift.en, message.card.gift.ar] } : {}) } : {}), ...(message.gift ? { gf: message.gift === "used" ? 1 : 2 } : {}), ...(message.stampByPhone ? { l: 1 } : {}), ...(message.counterQuiet ? { q: 1 } : {}),
  ...(message.later ? { lt: message.later.due, ls: message.later.start } : {}), ...(message.repeat ? { r: 1 } : {}), ...(message.groupStamps ? { g: message.groupStamps } : {}), ...(message.readyInMinutes ? { ri: message.readyInMinutes } : {}), ...(message.offers?.length ? { of: message.offers } : {}),
  ...(message.offers?.length && message.offerMinors?.length === message.offers.length ? { om: message.offerMinors } : {}),
  ...(message.prices ? { pr: { s: message.prices.subtotalMinor, ...(message.prices.serviceMinor ? { sv: message.prices.serviceMinor } : {}),
    ...(message.prices.taxMinor ? { tx: message.prices.taxMinor } : {}), ...(message.prices.deliveryFeeMinor ? { df: message.prices.deliveryFeeMinor } : {}),
    t: message.prices.totalMinor, c: message.prices.currency } } : {}) });
export function formatPagerPayload(message: PagerMessage): Uint8Array {
  const items = [...(message.items ?? [])];
  const base = { v: 1, kind: message.kind ?? "pager", ...pageRef(message), ...orderRef(message), ...(message.kind === "test" ? {} : { at: Date.now(), table: message.tableNumber ?? "", ...(message.customerName ? { name: message.customerName } : {}), items: [] as Array<{ n: string; q: number; o?: string[]; p?: number; x?: string; d?: 1 }> }), ...(message.note ? { note: message.note } : {}) };
  if (message.kind === "cancel") return new TextEncoder().encode(JSON.stringify({ v: 1, kind: "cancel", ...pageRef(message), ...(message.orderId ? { o: message.orderId } : {}),
    ...(message.mode ? { m: message.mode } : { table: message.tableNumber ?? "" }) }));
  if (message.kind === "start") return new TextEncoder().encode(JSON.stringify({ v: 1, kind: "start", ...pageRef(message), ...(message.orderId ? { o: message.orderId } : {}), ...(message.mode ? { m: message.mode } : {}),
    ...(message.customerName ? { name: message.customerName } : {}), ...(message.later ? { lt: message.later.due, ls: message.later.start } : {}), n: items.reduce((sum, item) => sum + item.quantity, 0) }));
  if (message.kind === "test") return new TextEncoder().encode(JSON.stringify({ v: 1, kind: "test", ...pageRef(message), note: "Test ring / اختبار الرنين" }));
  for (let count = items.length; count >= 0; count--) {
    const visible = items.slice(0, count).map((i) => ({ n: i.name, q: i.quantity, ...(i.options?.length ? { o: i.options } : {}),
      ...(i.minor !== undefined ? { p: i.minor } : {}), ...(i.problem ? { x: i.problem } : {}), ...(i.offer ? { d: 1 as const } : {}) }));
    const remain = items.length - count;
    // the totals stay whole when lines are cut: `truncated` counts the lines left out, and each screen says it in its own language
    const candidate = { ...base, items: visible, ...(remain ? { truncated: remain } : {}) };
    const encoded = new TextEncoder().encode(JSON.stringify(candidate));
    if (encoded.length <= 3993) return encoded;
    // the gift's name goes before any line of the order does: without it the payload is what it was before it was carried
    if (message.card?.gift) { const { stamps, needed, ready, taken } = message.card; return formatPagerPayload({ ...message, card: { stamps, needed, ready, taken } }); }
  }
  return new TextEncoder().encode(JSON.stringify({ v: 1, kind: "pager", ...pageRef(message), ...orderRef(message), at: Date.now(), table: message.tableNumber, ...(message.customerName ? { name: message.customerName } : {}), items: [], ...(message.note ? { note: message.note } : {}) }));
}
type Subscription = { id: string; endpoint: string; p256dh: string; auth: string; tables: string | null; createdAt?: string; planTier?: string | null; counterLockId?: string | null };
type Credentials = { publicKey: string; privateKey: string; subject: string };
/** One device's ready-to-send push. A retry reuses the same encrypted body and VAPID header, so it costs no crypto CPU. */
type Attempt = { row: Subscription; body: Uint8Array; authorization: string } | { row: Subscription; body: null; authorization: null };
type Round = { delivered: number; failed: number; retry: Array<{ attempt: Attempt; waitMs: number }> };
/** Runs work after the response (the Worker's waitUntil). Without it, retries finish before sendPager returns. */
export type PagerBackground = (work: Promise<unknown>) => void;
const cache = new Map<string, { expires: number; rows: Subscription[]; silent: Subscription[] }>();
export const pagerRetryDelayMs = 300;
/** A 429 asking to wait longer than this is not retried: the ring would come too late to help. */
export const pagerRetryAfterCapMs = 3000;
/** The page's connected phones, without those of a revoked counter sign-in. `page`: the SQL that names the page id. */
const phonesSql = (page: string) => `SELECT s.id,s.endpoint,s.p256dh,s.auth,s.tables,s.created_at AS createdAt,s.counter_lock_id AS counterLockId,
      (SELECT b.plan_tier FROM business_pages p JOIN businesses b ON b.id=p.business_id WHERE p.id=s.page_id) AS planTier
      FROM pager_push_subscriptions s LEFT JOIN counter_locks l ON l.id=s.counter_lock_id
      WHERE s.page_id=${page} AND (s.counter_lock_id IS NULL OR l.revoked_at IS NULL) ORDER BY s.id`;
/** Lists cleared so far (pagerPublicKeyCacheBust). A list asked for before a clear may still show what was removed, so it
 * serves only who asked for it and is not held. */
let busts = 0;
function phoneList(pageId: string, all: Subscription[], asked: number) {
  const rows = phonesForTier(all);
  const entry = { rows, silent: all.filter((one) => !rows.some((row) => row.id === one.id)), expires: Date.now() + 60_000 };
  if (asked === busts) cache.set(pageId, entry);
  return entry;
}
/** The page's connected phones, kept 60 s: `rows` the plan rings, `silent` the others. */
export async function pagerPhones(db: D1Database, pageId: string) {
  const entry = cache.get(pageId);
  if (entry && entry.expires > Date.now()) return entry;
  const asked = busts;
  const result = await db.prepare(phonesSql("?")).bind(pageId).all<Subscription>();
  return phoneList(pageId, result.results ?? [], asked);
}
export const holdsPagerPhones = (pageId: string): boolean => (cache.get(pageId)?.expires ?? 0) > Date.now();
/** The same list read by the page's slug, to go in one D1 batch with the read that names the page (order-page-read.ts).
 * `hold` keeps what the batch answered for `statement`, for pagerPhones to serve. */
export function pagerPhonesBySlug(db: D1Database, slug: string) {
  const asked = busts;
  return { statement: db.prepare(phonesSql("(SELECT page_id FROM slug_registry WHERE slug=?)")).bind(slug),
    hold: (pageId: string, rows: unknown[]): void => { phoneList(pageId, rows as Subscription[], asked); } };
}
/** Rings the page's phones. `table` picks the waiter section (see pager-tables.ts); a test ring passes null and rings
 * every phone. When no phone of the section takes the ring, the other phones are rung so the order is not missed.
 * A device that failed for a temporary reason (timeout, network, 408, 429, 5xx) is tried once more, and only that device.
 * When some phone already took the ring, those retries run in `background` so the guest is not kept waiting. */
export async function sendPager(db: D1Database, pageId: string, message: PagerMessage, credentials: Credentials, fetcher: typeof fetch = fetch,
  table: number | null = null, background?: PagerBackground): Promise<{ delivered: number; failed: number }> {
  const entry = await pagerPhones(db, pageId);
  if (!entry.rows.length) return { delivered: 0, failed: 0 };
  const payload = formatPagerPayload(message);
  const { first, fallback } = pagerRecipients(entry.rows, table);
  const send = (attempts: Attempt[]) => deliver(db, pageId, entry, attempts, fetcher);
  const firstRound = await send(await prepare(first, payload, credentials));
  if (firstRound.delivered) return settle(firstRound, firstRound.retry, send, background);
  if (!fallback.length) return finish(firstRound, await retryNow(firstRound.retry, send));
  // Nobody in the section took it: ring the other phones and give the section's temporary failures their one retry together.
  const [backup, sectionRetry] = await Promise.all([prepare(fallback, payload, credentials).then(send), retryNow(firstRound.retry, send)]);
  const sofar = { delivered: sectionRetry.delivered + backup.delivered, failed: firstRound.failed - sectionRetry.delivered + backup.failed, retry: backup.retry };
  if (sofar.delivered) return settle(sofar, backup.retry, send, background);
  return finish(sofar, await retryNow(backup.retry, send));
}

/** Below tier 3 (no staff extras) one phone rings for every order, with no waiter section: the cashier phone (tier 2's one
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

/** Sends one round. 404/410 remove the subscription, as before. Returns which devices are worth one more try, and after how long. */
async function deliver(db: D1Database, pageId: string, entry: { rows: Subscription[] }, attempts: Attempt[], fetcher: typeof fetch): Promise<Round> {
  const sent: Array<{ host: string; status: number; ms: number }> = [];
  const settled = await Promise.allSettled(attempts.map(async ({ row, body, authorization }) => {
    if (body === null) throw new Error("unusable_keys");
    const from = Date.now(), note = (status: number) => { sent.push({ host: new URL(row.endpoint).host, status, ms: Date.now() - from }); };
    try {
      const response = await fetcher(row.endpoint, { method: "POST", body: body.buffer as ArrayBuffer, signal: AbortSignal.timeout(3000),
        headers: { TTL: "300", Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Authorization: authorization } });
      note(response.status);
      return response;
    } catch (error) { note(0); throw error; }
  }));
  // How each push service answered and how long it took (status 0: no answer), to trace a late ring. Never an endpoint or a name.
  if (sent.length) console.log(JSON.stringify({ event: "push_round", sent }));
  let delivered = 0; const retry: Round["retry"] = [];
  for (const [i, result] of settled.entries()) {
    const attempt = attempts[i]!;
    if (result.status === "rejected") { if (attempt.body !== null) retry.push({ attempt, waitMs: pagerRetryDelayMs }); continue; }
    const status = result.value.status;
    if (status >= 200 && status < 300) delivered++;
    else if (status === 404 || status === 410) {
      await db.prepare("DELETE FROM pager_push_subscriptions WHERE page_id=? AND id=?").bind(pageId, attempt.row.id).run();
      entry.rows = entry.rows.filter((r) => r.id !== attempt.row.id);
    } else if (status === 408 || status >= 500) retry.push({ attempt, waitMs: pagerRetryDelayMs });
    else if (status === 429) { const waitMs = retryAfterMs(result.value.headers.get("Retry-After")); if (waitMs !== null) retry.push({ attempt, waitMs }); }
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
export function pagerPublicKeyCacheBust(pageId?: string): void { busts += 1; if (pageId) cache.delete(pageId); else cache.clear(); }

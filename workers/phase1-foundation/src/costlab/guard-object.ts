// Cost lab only (Dec 13, measurement build, not for production): the guest order guard and the order's loyalty claim
// kept in one Durable Object per page instead of D1. Same rules as domain/pager-order-guard.ts. One table whose integer
// key is the order time (ms * 1000 + a counter), so every window is a range scan on the key and only the order id needs a
// second index: insert 2 written rows, a state change 1, a delete 2.
import { DurableObject } from "cloudflare:workers";
import { addressFlagWindowMs, flagAfterBlocked, flagAfterIgnored, flagWindowMs, repeatWindowMs, waitingWindowMs, type ClosedBefore, type GuardResult, type MarkResult } from "../domain/pager-order-guard";

export type LabClaim = { phoneKey: string; last3: string; firstName: string | null };
export type GuardInput = { table: string; device: string; address: string | null; newDevice: boolean; repeatKey: string | null; orderId: string;
  tableWaitingMax: number; deviceGapMs: number; now: number; claim?: LabClaim | null; summary?: string | null };
type Row = { k: number; id: string; table_key: string; device_key: string; state: string; created_at: number; repeat_key: string | null; ip_key: string | null };

const blockedLogGapMs = 60_000;

export class OrderGuardObject extends DurableObject {
  private seq = 0;
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: never) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS g (k INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, table_key TEXT NOT NULL, device_key TEXT NOT NULL,
      state TEXT NOT NULL, created_at INTEGER NOT NULL, repeat_key TEXT, ip_key TEXT, closed_by TEXT, guest_cancelled INTEGER NOT NULL DEFAULT 0,
      c_phone_key TEXT, c_last3 TEXT, c_first TEXT, c_stamped TEXT, closed_at INTEGER, s TEXT)`);
  }

  private key(now: number): number {
    this.seq = (this.seq + 1) % 1000;
    return now * 1000 + this.seq;
  }

  private one<T>(query: string, ...args: unknown[]): T | null {
    const rows = this.sql.exec(query, ...args).toArray() as unknown as T[];
    return rows[0] ?? null;
  }

  guard(input: GuardInput): GuardResult {
    const now = input.now;
    if (this.one("SELECT 1 AS x FROM g WHERE id=?", input.orderId)) return { ok: false, reason: "known" };
    // one range scan over the last day answers every rule
    const rows = this.sql.exec("SELECT k,id,table_key,device_key,state,created_at,repeat_key,ip_key FROM g WHERE k>?", (now - flagWindowMs) * 1000).toArray() as unknown as Row[];
    let lastDevice: number | null = null, tableWaiting = 0, oldestWaiting: number | null = null, ignored = 0, blocked = 0, repeats = 0, addressIgnored = 0, addressBlocked = 0, lastBlocked = 0;
    const deviceSince = now - input.deviceGapMs, waitingSince = now - waitingWindowMs, addressSince = now - addressFlagWindowMs, repeatSince = now - repeatWindowMs;
    for (const r of rows) {
      const mine = r.device_key === input.device;
      if (mine && r.state !== "blocked" && r.created_at > deviceSince) lastDevice = Math.max(lastDevice ?? 0, r.created_at);
      if (r.table_key === input.table && r.state === "waiting" && r.created_at > waitingSince) {
        tableWaiting++; oldestWaiting = oldestWaiting == null ? r.created_at : Math.min(oldestWaiting, r.created_at);
      }
      if (mine && r.state === "ignored") ignored++;
      if (mine && r.state === "blocked") { blocked++; lastBlocked = Math.max(lastBlocked, r.created_at); }
      if (input.repeatKey && r.table_key === input.table && r.repeat_key === input.repeatKey && r.state !== "blocked" && r.created_at > repeatSince) repeats++;
      if (input.newDevice && input.address && r.ip_key === input.address && r.created_at > addressSince) {
        if (r.state === "ignored") addressIgnored++;
        if (r.state === "blocked") addressBlocked++;
      }
    }
    if (lastDevice == null && tableWaiting < input.tableWaitingMax) {
      const c = input.claim ?? null;
      this.sql.exec(`INSERT INTO g (k,id,table_key,device_key,state,created_at,repeat_key,ip_key,c_phone_key,c_last3,c_first,s) VALUES (?,?,?,?,'waiting',?,?,?,?,?,?,?)`,
        this.key(now), input.orderId, input.table, input.device, now, input.repeatKey, input.address, c?.phoneKey ?? null, c?.last3 ?? null, c?.firstName ?? null, input.summary ?? null);
      const flagged = ignored >= flagAfterIgnored || blocked >= flagAfterBlocked || addressIgnored >= flagAfterIgnored || addressBlocked >= flagAfterBlocked;
      return { ok: true, orderId: input.orderId, flagged, repeat: repeats > 0 };
    }
    if (lastBlocked <= now - blockedLogGapMs) {
      this.sql.exec(`INSERT INTO g (k,id,table_key,device_key,state,created_at,ip_key) VALUES (?,?,?,?,'blocked',?,?)`,
        this.key(now), crypto.randomUUID(), input.table, input.device, now, input.address);
    }
    if (lastDevice != null) return { ok: false, reason: "device", retryAfterSeconds: Math.max(1, Math.ceil((lastDevice + input.deviceGapMs - now) / 1000)) };
    const oldest = oldestWaiting ?? now;
    return { ok: false, reason: "table", retryAfterSeconds: Math.max(1, Math.ceil((oldest + waitingWindowMs - now) / 1000)) };
  }

  takeScanned(input: { table: string; device: string; orderId: string; now: number }): boolean {
    if (this.one("SELECT 1 AS x FROM g WHERE id=?", input.orderId)) return false;
    this.sql.exec("INSERT INTO g (k,id,table_key,device_key,state,created_at) VALUES (?,?,?,?,'waiting',?)", this.key(input.now), input.orderId, input.table, input.device, input.now);
    return true;
  }

  release(orderId: string): void {
    this.sql.exec("DELETE FROM g WHERE id=? AND state='waiting' AND c_stamped IS NULL", orderId);
  }

  mark(orderId: string, action: "done" | "ignore", by: string): MarkResult {
    if (action === "ignore") {
      const changed = this.sql.exec("UPDATE g SET state='ignored' WHERE id=? AND state IN ('waiting','done','ignored') AND guest_cancelled=0", orderId).rowsWritten;
      return changed > 0 ? { ok: true } : { ok: false };
    }
    const changed = this.sql.exec("UPDATE g SET state='done',closed_by=?,closed_at=? WHERE id=? AND state IN ('waiting','ignored')", by.slice(0, 40), Date.now(), orderId).rowsWritten;
    if (changed > 0) return { ok: true };
    const row = this.one<{ state: string; closed_by: string | null; guest_cancelled: number }>("SELECT state,closed_by,guest_cancelled FROM g WHERE id=?", orderId);
    if (row?.state !== "done") return { ok: false };
    const already: ClosedBefore = { by: row.closed_by ?? "", guestCancelled: Number(row.guest_cancelled) === 1 };
    return { ok: true, already };
  }

  state(orderId: string): "waiting" | "confirmed" | "cancelled" | null {
    const row = this.one<{ state: string; guest_cancelled: number }>("SELECT state,guest_cancelled FROM g WHERE id=?", orderId);
    if (!row || row.state === "blocked") return null;
    if (row.state !== "done") return "waiting";
    return Number(row.guest_cancelled) === 1 ? "cancelled" : "confirmed";
  }

  cancel(orderId: string): { table: string } | null {
    const row = this.one<{ table_key: string }>("SELECT table_key FROM g WHERE id=? AND state='waiting'", orderId);
    if (!row) return null;
    this.sql.exec("UPDATE g SET state='done',guest_cancelled=1 WHERE id=? AND state='waiting'", orderId);
    return { table: row.table_key };
  }

  /** The stamp takes the order's claim and closes the order in one write; handBack undoes both if the stamp is refused. */
  takeClaim(orderId: string, sinceMs: number, at: string, by: string): { claim: LabClaim; prevState: string } | "known" | null {
    const row = this.one<{ state: string; c_phone_key: string | null; c_last3: string | null; c_first: string | null; c_stamped: string | null; created_at: number }>(
      "SELECT state,c_phone_key,c_last3,c_first,c_stamped,created_at FROM g WHERE id=?", orderId);
    if (!row?.c_phone_key || row.created_at < sinceMs) return null;
    if (row.c_stamped) return "known";
    this.sql.exec(`UPDATE g SET c_stamped=?, state=CASE WHEN state='waiting' THEN 'done' ELSE state END,
      closed_by=CASE WHEN state='waiting' THEN ? ELSE closed_by END, closed_at=CASE WHEN state='waiting' THEN ? ELSE closed_at END WHERE id=?`,
      at, by.slice(0, 40), Date.parse(at), orderId);
    return { claim: { phoneKey: row.c_phone_key, last3: row.c_last3 ?? "000", firstName: row.c_first }, prevState: row.state };
  }

  handBack(orderId: string, at: string, prevState: string): void {
    this.sql.exec("UPDATE g SET c_stamped=NULL, state=?, closed_by=CASE WHEN ?='waiting' THEN NULL ELSE closed_by END WHERE id=? AND c_stamped=?", prevState, prevState, orderId, at);
  }

  keepStamped(orderId: string, at: string): void {
    this.sql.exec("UPDATE g SET c_stamped=? WHERE id=? AND c_stamped IS NULL", at, orderId);
  }

  /** The owner's day in one row: everything the order rows already hold, summed once a night (one D1 write per page a
   * day). Hours are UTC here; the real rollup would use the page's time zone. */
  rollup(fromMs: number, toMs: number): Record<string, unknown> {
    const rows = this.sql.exec("SELECT table_key,state,created_at,closed_at,c_phone_key,s FROM g WHERE k>=? AND k<? AND state!='blocked'", fromMs * 1000, toMs * 1000)
      .toArray() as unknown as Array<{ table_key: string; state: string; created_at: number; closed_at: number | null; c_phone_key: string | null; s: string | null }>;
    const byHour = new Array<number>(24).fill(0); const items = new Map<string, number>(); const pairs = new Map<string, number>();
    const tables = new Map<string, number>(); const modes: Record<string, number> = {}; const offers: Record<string, number> = {};
    const waits: number[] = []; const phones = new Set<string>(); let ignored = 0, named = 0;
    for (const r of rows) {
      byHour[new Date(r.created_at).getUTCHours()]!++;
      tables.set(r.table_key, (tables.get(r.table_key) ?? 0) + 1);
      if (r.state === "ignored") ignored++;
      if (r.closed_at) waits.push(r.closed_at - r.created_at);
      if (r.c_phone_key) phones.add(r.c_phone_key);
      const s = r.s ? JSON.parse(r.s) as { m?: string; n?: string; i?: Array<[string, number]>; o?: string[] } : {};
      modes[s.m ?? "dine_in"] = (modes[s.m ?? "dine_in"] ?? 0) + 1;
      if (s.n) named++;
      for (const o of s.o ?? []) offers[o] = (offers[o] ?? 0) + 1;
      const names = (s.i ?? []).map(([n, q]) => { items.set(n, (items.get(n) ?? 0) + q); return n; }).sort();
      for (let a = 0; a < names.length; a++) for (let b = a + 1; b < names.length; b++) { const key = `${names[a]}+${names[b]}`; pairs.set(key, (pairs.get(key) ?? 0) + 1); }
    }
    waits.sort((a, b) => a - b);
    const top = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
    return { orders: rows.length, ignored, named, guests: phones.size, byHour, modes, offers, tables: top(tables, 50),
      items: top(items, 50), combos: top(pairs, 20), medianConfirmMs: waits[Math.floor(waits.length / 2)] ?? null };
  }

  /** Removes rows older than `beforeMs` by key range (no time index needed). */
  prune(beforeMs: number): number {
    return this.sql.exec("DELETE FROM g WHERE k<?", beforeMs * 1000).rowsWritten;
  }
}

// Owns pager retry coverage: one more try only for devices that failed for a temporary reason; excludes routes and payload format.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pagerBackground, pagerPublicKeyCacheBust, phonesForTier, retryAfterMs, sendPager } from "../../workers/phase1-foundation/src/domain/pager-push";

const receiverPublic = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const credentials = { publicKey: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", subject: "mailto:pager@example.test" };
const message = { tableNumber: "4", customerName: "Ahmed", items: [{ name: "Tea", quantity: 1 }] };
type Row = { id: string; endpoint: string; p256dh: string; auth: string; tables: string | null; planTier: string };
const row = (id: string, tables: string | null = null, p256dh = receiverPublic): Row => ({ id, endpoint: `https://push.example.test/${id}`, p256dh, auth: "BTBZMqHH6r4Tts7J_aSIgg", tables, planTier: "T3" });
function fakeDb(rows: Row[]) {
  const deleted: string[] = [];
  const db = { prepare: (sql: string) => ({ bind: (...args: unknown[]) => ({
    all: async () => ({ results: rows }),
    run: async () => { if (sql.startsWith("DELETE")) deleted.push(String(args[1])); return {}; } }) }) };
  return { db: db as never, deleted };
}
/** Each device answers from its own list in order; "timeout" rejects like AbortSignal.timeout does. */
function pushService(plan: Record<string, Array<number | "timeout" | { status: number; retryAfter: string }>>) {
  const calls: Array<{ id: string; body: Uint8Array; authorization: string }> = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const id = String(input).split("/").pop()!;
    calls.push({ id, body: new Uint8Array(init!.body as ArrayBuffer), authorization: String((init!.headers as Record<string, string>).Authorization) });
    const answers = plan[id]!; const answer = answers[Math.min(calls.filter((c) => c.id === id).length - 1, answers.length - 1)]!;
    if (answer === "timeout") throw new DOMException("timeout", "TimeoutError");
    if (typeof answer === "object") return new Response(null, { status: answer.status, headers: { "Retry-After": answer.retryAfter } });
    return new Response(null, { status: answer });
  });
  const count = (id: string) => calls.filter((c) => c.id === id).length;
  return { fetcher: fetcher as unknown as typeof fetch, calls, count };
}
let page = 0;
const send = (rows: Row[], service: ReturnType<typeof pushService>, table: number | null = null, background?: (work: Promise<unknown>) => void) => {
  const { db, deleted } = fakeDb(rows);
  return { result: sendPager(db, `page-${++page}`, message, credentials, service.fetcher, table, background), deleted };
};

describe("pager retry", () => {
  beforeEach(() => pagerPublicKeyCacheBust());

  it("logs one line a push round: each push service's host, status and time, never an endpoint, key or name", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await send([row("d1"), row("d2")], pushService({ d1: [201], d2: ["timeout", 410] })).result;
    const lines = log.mock.calls.map(([line]) => JSON.parse(String(line)) as { event: string; sent: Array<Record<string, unknown>> });
    log.mockRestore();
    expect(lines.map((line) => [line.event, line.sent.map((one) => [one.host, one.status]).sort()])).toEqual([
      ["push_round", [["push.example.test", 0], ["push.example.test", 201]]],
      ["push_round", [["push.example.test", 410]]],
    ]);
    expect(lines.flatMap((line) => line.sent.map((one) => Object.keys(one).sort().join()))).toEqual(["host,ms,status", "host,ms,status", "host,ms,status"]);
    expect(JSON.stringify(lines)).not.toMatch(/d1|d2|Ahmed|BTBZ|BCVx/);
  });

  it.each([[[503, 201]], [["timeout", 201]], [[500, 201]], [[408, 201]], [[{ status: 429, retryAfter: "0" }, 201]]] as const)(
    "retries a device once after %j and reports it sent", async (answers) => {
      const service = pushService({ d1: [...answers] });
      expect(await send([row("d1")], service).result).toEqual({ delivered: 1, failed: 0 });
      expect(service.count("d1")).toBe(2);
    });

  it("tries a device at most twice when it keeps failing, and reports it failed", async () => {
    const service = pushService({ d1: [500] });
    expect(await send([row("d1")], service).result).toEqual({ delivered: 0, failed: 1 });
    expect(service.count("d1")).toBe(2);
  });

  it.each([400, 401, 403, 413, { status: 429, retryAfter: "60" }] as const)("does not retry a permanent failure (%j)", async (answer) => {
    const service = pushService({ d1: [answer, 201] });
    expect(await send([row("d1")], service).result).toEqual({ delivered: 0, failed: 1 });
    expect(service.count("d1")).toBe(1);
  });

  it.each([404, 410])("removes an expired device (%i) without retrying it", async (status) => {
    const service = pushService({ d1: [status, 201] });
    const sent = send([row("d1")], service);
    expect(await sent.result).toEqual({ delivered: 0, failed: 1 });
    expect(service.count("d1")).toBe(1); expect(sent.deleted).toEqual(["d1"]);
  });

  it("retries only the device that failed, with the same encrypted push and no new signing", async () => {
    const service = pushService({ ok: [201], bad: [503, 201], gone: [410] });
    expect(await send([row("ok"), row("bad"), row("gone")], service).result).toEqual({ delivered: 2, failed: 1 });
    expect(service.calls.map((c) => c.id)).toEqual(["ok", "bad", "gone", "bad"]);
    const [first, retry] = service.calls.filter((c) => c.id === "bad");
    expect(retry!.body).toEqual(first!.body); expect(retry!.authorization).toBe(first!.authorization);
  });

  it("answers sent as soon as one phone took it and leaves the retry to run after the response", async () => {
    const service = pushService({ ok: [201], bad: ["timeout", 201] });
    const later: Promise<unknown>[] = [];
    expect(await send([row("ok"), row("bad")], service, null, (work) => later.push(work)).result).toEqual({ delivered: 1, failed: 1 });
    expect(later).toHaveLength(1); expect(service.count("bad")).toBe(1);
    await Promise.all(later);
    expect(service.count("bad")).toBe(2);
  });

  it("waits for the retry before answering when no phone has taken the order yet", async () => {
    const service = pushService({ only: [503, 201] });
    const later: Promise<unknown>[] = [];
    expect(await send([row("only")], service, null, (work) => later.push(work)).result).toEqual({ delivered: 1, failed: 0 });
    expect(later).toHaveLength(0);
  });

  it("rings the other phones while the section's phone gets its retry, and retries each device only once", async () => {
    const service = pushService({ waiter: [503, 503], other: [503, 201] });
    expect(await send([row("waiter", "1-3"), row("other", "4-5")], service, 2).result).toEqual({ delivered: 1, failed: 1 });
    expect(service.count("waiter")).toBe(2); expect(service.count("other")).toBe(2);
  });

  it("does not retry a device whose keys cannot be used", async () => {
    const service = pushService({ broken: [201], ok: [201] });
    expect(await send([row("broken", null, "not-a-key"), row("ok")], service).result).toEqual({ delivered: 1, failed: 1 });
    expect(service.count("broken")).toBe(0);
  });

  it("reads Retry-After in seconds or as a date, and skips waits past the cap", () => {
    const now = Date.parse("2026-12-12T00:00:00Z");
    expect(retryAfterMs(null, now)).toBe(300); expect(retryAfterMs("0", now)).toBe(300); expect(retryAfterMs("2", now)).toBe(2000);
    expect(retryAfterMs("4", now)).toBeNull(); expect(retryAfterMs("soon", now)).toBeNull();
    expect(retryAfterMs("Sat, 12 Dec 2026 00:00:01 GMT", now)).toBe(1000);
  });

  it("uses the Worker's waitUntil when the request has one, and finishes inline when it has none", () => {
    const waitUntil = vi.fn();
    pagerBackground(() => ({ waitUntil }))!(Promise.resolve());
    expect(waitUntil).toHaveBeenCalledOnce();
    expect(pagerBackground(() => { throw new Error("This context has no ExecutionContext"); })).toBeUndefined();
  });
});

describe("phones that ring below tier 3", () => {
  it("rings only the first phone connected, for every table, until the café is on tier 3 again", () => {
    const rows = [
      { id: "b", tables: "1-4", createdAt: "2026-12-14T10:00:00Z", planTier: "T2" },
      { id: "a", tables: "5-8", createdAt: "2026-12-14T09:00:00Z", planTier: "T2" },
    ];
    expect(phonesForTier(rows)).toEqual([{ id: "a", tables: null, createdAt: "2026-12-14T09:00:00Z", planTier: "T2" }]);
    expect(rows[1]!.tables).toBe("5-8");
    const tier3 = rows.map((row) => ({ ...row, planTier: "T3" }));
    expect(phonesForTier(tier3)).toEqual(tier3);
    expect(phonesForTier([])).toEqual([]);
  });

  it("below tier 3, rings the cashier phone when there is one, even if the owner's phone was connected first (owner, Dec 16)", () => {
    const rows = [
      { id: "owner", tables: null, createdAt: "2026-12-14T08:00:00Z", planTier: "T2", counterLockId: null },
      { id: "cashier", tables: "1-4", createdAt: "2026-12-14T09:00:00Z", planTier: "T2", counterLockId: "lock-1" },
    ];
    expect(phonesForTier(rows).map((phone) => [phone.id, phone.tables])).toEqual([["cashier", null]]);
  });
});

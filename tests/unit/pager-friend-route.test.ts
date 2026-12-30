// The friend's connection route before it reaches the order book (routes/pager-friend.ts): what it asks, what it refuses, and the
// switch. The connection itself is tests/integration/phase1-order-book-runtime.test.ts, in the real runtime.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import router from "../../workers/phase1-foundation/src/routes/pager-friend";
import type { Env } from "../../workers/phase1-foundation/src/env";

// what only the phone has, and a code of it: its id is the start of the hash (group-cart.js)
const proof = "0123456789abcdef".repeat(2), id = createHash("sha256").update(Buffer.from(proof, "hex")).digest("hex").slice(0, 8);
const code = `${id}1798372800000`, second = `${id}1798372800001`, another = `${id === "0a1b2c3d" ? "1" : "0"}a1b2c3d1798372800000`;
function cafe({ off = false, limited = false, book = true, planTier = "T2" } = {}) {
  const keys: string[] = [], reads: string[] = [], opened: { url: string; codes: string | null }[] = [];
  const env = {
    ...(off ? { FRIEND_STAMPS: "off" } : {}),
    PAGER_ORDER_IP_LIMITER: { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: !limited }; } },
    DB: { prepare: (sql: string) => ({ bind: () => ({ first: async () => { reads.push(sql); return { pageId: "page-1", page_id: "page-1", id: "page-1", planTier }; } }) }) },
    ...(book ? { ORDER_BOOK: { idFromName: (name: string) => name, get: () => ({ fetch: async (url: string, init: { headers: Record<string, string> }) => {
      opened.push({ url, codes: init.headers["Sec-WebSocket-Protocol"] ?? null }); return new Response("open"); } }) } } : {}),
  } as unknown as Env;
  const ask = async (codes = `${code}, ${proof}`) => (await router.request("/api/pager/cafe/friend", { headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": codes, "CF-Connecting-IP": "192.0.2.1" } }, env)).status;
  return { ask, keys, reads, opened };
}

describe("the friend's connection route", () => {
  it("costs one limiter ask under its own name and one database read, and passes on only the page and the ids", async () => {
    const page = cafe();
    expect(await page.ask(`${code},  ${second},${proof}`)).toBe(200);
    expect(page.keys).toEqual(["friend:192.0.2.1:cafe"]);   // orders count under "<address>:<page>", so friends never use those up
    expect(page.reads).toHaveLength(1);
    expect(page.opened).toEqual([{ url: "https://order-book/friend?page=page-1", codes: `${code}, ${second}` }]);   // what only the phone has goes no further
  });
  it("asks nothing for a code another phone made, or with nothing to show that this one did", async () => {
    for (const codes of [`${another}, ${proof}`, `${code}, ${another}, ${proof}`, code, `${code}, ${second}`, proof, `${code}, ${proof.slice(1)}`, `${proof}, ${code}`]) {
      const page = cafe();
      expect(await page.ask(codes), codes).toBe(400);
      expect([page.keys, page.reads, page.opened]).toEqual([[], [], []]);
    }
  });
  it("is part of group orders: a plan without them is refused after the same one read, and nothing is opened", async () => {
    const page = cafe({ planTier: "T1" });
    expect(await page.ask()).toBe(403);
    expect(page.reads).toHaveLength(1);
    expect(page.opened).toEqual([]);
  });
  it("asks nothing for odd ids, when switched off, or with no order book, and no database when limited", async () => {
    for (const [options, codes, status] of [[{}, `01012345678, ${proof}`, 400], [{}, "", 400], [{ off: true }, undefined, 501], [{ book: false }, undefined, 501], [{ limited: true }, undefined, 429]] as const) {
      const page = cafe(options);
      expect(await page.ask(codes)).toBe(status);
      expect([page.reads, page.opened]).toEqual([[], []]);
    }
  });
});

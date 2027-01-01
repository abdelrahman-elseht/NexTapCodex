// Staff's order taps over their open connection (order-book-staff-calls.ts), in the real Workers runtime: each answers exactly
// what the same request answers, tells the guest the same, and passes the same sign-in checks on every tap. The app's side,
// and when it sends the request instead, is owner-line.test.ts.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asCashier, asOwner, FENCES, PAGES, SESSION_DIGEST, SLUG, startCafe, type Cafe } from "../fixtures/cafe-worker";

let cafe: Cafe;
beforeAll(async () => { cafe = await startCafe(); }, 60_000);
afterAll(async () => { await cafe?.miniflare.dispose(); });
const fences = "?g=1&s=1&a=1&m=1&pg=0";
const till = () => cafe.connect(`${PAGES}/counter/live`, asCashier);
const owners = () => cafe.connect(`${PAGES}/pager/live${fences}`, asOwner);
/** What a request answers, as a call's answer reads. */
const asked = async (path: string, body: unknown, headers: Record<string, string>) => {
  const answer = await cafe.post(path, body, { ...headers, ...FENCES }), text = await answer.text();
  return { status: answer.status, body: text ? JSON.parse(text) as unknown : null };
};
/** Two orders alike differ only in their ids, codes and times. */
const alike = (value: unknown) => JSON.parse(JSON.stringify(value ?? null).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "id").replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "time")
  .replace(/"(created_at|createdAt|made|at|link|token|url|cardUrl|cardToken|last3|by)":("[^"]*"|\d+)/g, (_, name: string, held: string) => name === "by" ? `"by":${held}` : `"${name}":0`)) as unknown;

describe("staff taps over the live connection", () => {
  it("says that it takes taps", async () => {
    const line = await till();
    expect(await line.find((one) => one.type === "hello")).toEqual({ type: "hello", cashierPhone: true, calls: true, open: [] });
    line.socket.close();
  });

  for (const role of ["cashier", "owner"] as const) {
    it(`answers each tap of the ${role} as its request does, and tells the guest`, async () => {
      const line = await (role === "cashier" ? till() : owners()), headers = role === "cashier" ? asCashier : asOwner, more = role === "cashier" ? { "x-nextap-cashier": "1" } : FENCES;
      const orders = `${PAGES}/${role === "cashier" ? "counter" : "pager"}/orders`, stamps = `${PAGES}/${role === "cashier" ? "counter" : "loyalty"}/orders`;
      const table = role === "cashier" ? 10 : 20, group = (n: number) => ({ phone: `010${n}2345678`.slice(0, 11), members: [`011${n}2345678`.slice(0, 11), `012${n}2345678`.slice(0, 11)] });
      const both = async (n: number, extra: (n: number) => Record<string, unknown> = () => ({})) => [await cafe.order(String(table + n), extra(table + n)), await cafe.order(String(table + n + 1), extra(table + n + 1))] as const;
      const same = async (path: (id: string) => string, body: Record<string, unknown>, ids: readonly [{ id: string }, { id: string }]) => {
        const mine = await line.call(path(ids[0].id), body, more), theirs = await asked(path(ids[1].id), body.idempotencyKey ? { ...body, idempotencyKey: `${body.idempotencyKey as string}b` } : body, { ...headers, ...more });
        expect(alike({ status: mine?.status, body: mine?.body })).toEqual(alike(theirs));
        return mine!;
      };
      const one = await both(0);
      const guest = await cafe.connect(`/api/pager/${SLUG}/live`, { "Sec-WebSocket-Protocol": one[0].id, cookie: one[0].cookie });
      await same((id) => `${orders}/${id}`, { action: "check" }, one);
      await same((id) => `${orders}/${id}`, { action: "ready" }, one); // 409: not confirmed yet
      expect((await same((id) => `${orders}/${id}`, { action: "done" }, one)).status).toBe(204);
      expect(await guest.find((said) => said.state === "confirmed")).toBeTruthy();
      expect((await same((id) => `${orders}/${id}`, { action: "done" }, one)).body).toMatchObject({ already: {} });
      // the guest's page is open here, and not for the other order
      expect((await line.call(`${orders}/${one[0].id}`, { action: "ready" }, more))!.body).toMatchObject({ ready: true, open: true });
      expect(await guest.find((said) => said.ready !== undefined)).toBeTruthy();
      expect((await same((id) => `${orders}/${id}/cancel`, {}, one)).body).toMatchObject({ cancelled: true });
      expect(await guest.find((said) => said.state === "cancelled")).toMatchObject({ by: "staff" });
      guest.socket.close();
      expect((await same((id) => `${orders}/${id}`, { action: "ignore" }, await both(2))).status).toBe(204);
      // Confirm with the guest's stamp, one stamp taken back, and a stamp by its own button
      const stamped = await both(4, (n) => ({ phone: group(n).phone }));
      expect((await same((id) => `${orders}/${id}`, { action: "done", stamp: {} }, stamped)).body).toMatchObject({ stamp: { ok: true } });
      const later = await both(6, (n) => ({ phone: group(n).phone }));
      expect((await same((id) => `${stamps}/${id}/stamp`, { idempotencyKey: `key-${role}-0001` }, later)).status).toBe(201);
      line.socket.close();
    });
  }

  it("takes only its own page's order taps, from the role that opened it", async () => {
    const order = await cafe.order("40"), id = order.id;
    for (const path of [`${PAGES}/pager/orders/${id}`, `${PAGES.replace("line-page", "other-page")}/counter/orders/${id}`, `${PAGES}/loyalty/cashiers`, `/owner/discovery`, `${PAGES}/counter/orders/${id}/../../x`]) {
      const line = await till();
      line.socket.send(`call ${JSON.stringify({ n: 1, path, headers: {}, body: "{\"action\":\"done\"}" })}`);
      expect(await line.closed(), path).toBe(1008);
      // nothing answers the tap; a waiting order rung as the screen connects is not an answer
      expect(line.heard.filter((one) => one.type !== "hello" && one.type !== "ring")).toEqual([]);
    }
    const others = await owners();
    others.socket.send(`call ${JSON.stringify({ n: 1, path: `${PAGES}/counter/orders/${id}`, headers: {}, body: "{\"action\":\"done\"}" })}`);
    expect(await others.closed()).toBe(1008);
    // another business's address with this page in it: the route's own check refuses it
    const line = await till();
    expect((await line.call(`${PAGES.replace("line-business", "other-business")}/counter/orders/${id}`, { action: "done" }))?.status).toBe(423);
    expect((await line.call(`${PAGES}/counter/orders/${id}`, { action: "check" }))?.body).toMatchObject({ order: { state: "waiting" } });
    line.socket.close();
  });

  it("asks the sign-in again on every tap: a cashier turned off, a phone taken out of cashier mode, a session signed out", async () => {
    const { id } = await cafe.order("41"), tap = `${PAGES}/counter/orders/${id}`, line = await till(), owner = await owners();
    const cashier = { "x-nextap-cashier": "1" };
    await cafe.db.prepare("UPDATE counter_cashiers SET active=0").run();
    expect(await line.call(tap, { action: "done" }, cashier)).toMatchObject({ status: 401, body: { error: "cashier_sign_in_required" } });
    await cafe.db.prepare("UPDATE counter_cashiers SET active=1").run();
    await cafe.db.prepare("UPDATE counter_locks SET revoked_at='now'").run();
    expect(await line.call(tap, { action: "done" }, cashier)).toMatchObject({ status: 403, body: { error: "counter_required" } });
    await cafe.db.prepare("UPDATE counter_locks SET revoked_at=NULL").run();
    expect(await owner.call(`${PAGES}/pager/orders/${id}`, { action: "done" }, { ...FENCES, "x-owner-grant-revision": "9" })).toMatchObject({ status: 403, body: { error: "stale_revision" } });
    await cafe.db.prepare("UPDATE owner_sessions SET revoked_at='now' WHERE token_digest=?").bind(SESSION_DIGEST).run();
    expect(await line.call(tap, { action: "done" }, cashier)).toMatchObject({ status: 401, body: { error: "unauthorized", signedOut: true } });
    expect(await owner.call(`${PAGES}/pager/orders/${id}`, { action: "done" })).toMatchObject({ status: 401 });
    await cafe.db.prepare("UPDATE owner_sessions SET revoked_at=NULL").run();
    expect(await line.call(tap, { action: "check" }, cashier)).toMatchObject({ status: 200, body: { order: { state: "waiting" } } });
    line.socket.close(); owner.socket.close();
  });
});

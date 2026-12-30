// Owns the customer's gift PIN (domain/loyalty-pin*.ts, routes/loyalty-pin.ts) on real D1: who may set the first PIN, unlocking, the
// wrong-try limits, the emailed reset code and its caps, and the manager's and owner's clear. Excludes the screens (none yet).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { pruneLoyaltyEvents } from "../../workers/phase1-foundation/src/domain/loyalty";
import { EMAIL_CAP, reserveEmail } from "../../workers/phase1-foundation/src/domain/loyalty-pin-email";
import { GiftShop, json, PHONE, type Json } from "../fixtures/loyalty-gift-shop";

const PIN = "2580", OTHER_PHONE = "01198765432", MAIL = "Sara@Example.test";

describe("the customer's gift PIN", () => {
  let shop: GiftShop, send: ReturnType<typeof vi.fn<(message: { to: string; text: string }) => Promise<unknown>>>, cashiers: { mona: string; omar: string };
  beforeAll(async () => {
    shop = await GiftShop.open("phase1-loyalty-pin");
    await shop.program(); await shop.signIn();
    const id = async (name: string) => (await shop.DB.prepare("SELECT id FROM counter_cashiers WHERE name=?").bind(name).first<string>("id"))!;
    cashiers = { mona: await id("Mona"), omar: await id("Omar") };
  });
  afterAll(async () => shop?.close());
  beforeEach(async () => {
    await shop.reset();
    await shop.DB.batch([shop.DB.prepare("DELETE FROM loyalty_pin_tries"), shop.DB.prepare("DELETE FROM loyalty_email_days")]);
    await shop.program();
    send = vi.fn(async () => ({ messageId: "sent" }));
    shop.env.EMAIL = { send };
    shop.env.LOYALTY_EMAIL_FROM = "pins@nextap.example";
    await shop.counter("/sign-in", { cashierId: cashiers.mona, pin: "1234" });
  });
  afterEach(() => vi.useRealTimers());

  const pin = async (call: string, body: Json, at = "a"): Promise<Json> => {
    const answer = await shop.guest(`loyalty/pin/branch-${at}/${call}`, body);
    return { status: answer.status, ...await json(answer) };
  };
  /** A table order with the number: what the guest's browser holds after it. */
  const order = async (phone = PHONE) => {
    const device = crypto.randomUUID(), sent = await json(await shop.send({ phone }, { device }));
    return { orderId: sent.orderId as string, token: sent.cardToken as string, device };
  };
  /** The order stamped by staff, and what its guest's phone is then told. */
  const stampedOrder = async (phone = PHONE) => {
    const sent = await order(phone);
    await shop.confirm(sent.orderId);
    const told = await json(await shop.guest("pager/branch-a/status", { orderId: sent.orderId }, sent.device));
    return { ...sent, code: told.code as string };
  };
  /** A card with one stamp and a PIN set with its order's token. */
  const withPin = async (email?: string, phone = PHONE) => {
    await shop.stamps(1, phone);
    const { token } = await order(phone);
    expect(await pin("set", { token, pin: PIN, ...(email ? { email } : {}) })).toEqual({ status: 200, saved: true });
    return token;
  };
  const unlock = (value = PIN, phone = PHONE) => pin("unlock", { phone, pin: value });
  const at = (ms: number) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(ms); };
  const mailed = () => /^\d{6}$/m.exec(send.mock.calls.at(-1)![0].text)![0];
  const forgot = (email = MAIL, phone = PHONE) => pin("forgot", { phone, email });
  const SENT = { status: 200, sent: true, resendAfterSeconds: 60, validMinutes: 10 };
  const redeem = async (token: string, used = 0) => {
    const answer = await shop.counter("/redeem-token", { token, expectedRewardsRedeemed: used, idempotencyKey: `redeem-${crypto.randomUUID()}` });
    return { status: answer.status, ...await json(answer) };
  };

  describe("the first PIN", () => {
    it("is 4 to 6 digits, not all one digit or a run; Arabic digits are the same PIN", async () => {
      await shop.stamps(1);
      const { token } = await order();
      for (const weak of ["0000", "111111", "1234", "4321", "456789", "9876"]) expect(await pin("set", { token, pin: weak })).toMatchObject({ status: 422, error: "weak_pin" });
      for (const bad of ["123", "1234567", "12a4", ""]) expect(await pin("set", { token, pin: bad })).toMatchObject({ status: 422, error: "invalid_pin" });
      expect(await pin("set", { token, pin: PIN, email: "not an address" })).toMatchObject({ status: 422, error: "invalid_email" });
      expect(await pin("set", { token, pin: "٢٥٨٠", email: MAIL })).toEqual({ status: 200, saved: true });
      expect(await unlock("2580")).toMatchObject({ status: 200, state: "card" });
      const row = await shop.DB.prepare("SELECT * FROM loyalty_pins").first<Json>();
      expect(JSON.stringify(row)).not.toMatch(/2580|sara|example/i);
      expect(send).not.toHaveBeenCalled();
    });

    it("with no gift ready, the order's token is enough, once; the card must exist", async () => {
      const early = await order(OTHER_PHONE);
      expect(await pin("set", { token: early.token, pin: PIN })).toMatchObject({ status: 404, error: "card_not_found" });
      const token = await withPin();
      expect(await pin("set", { token, pin: "1357" })).toMatchObject({ status: 409, error: "pin_exists" });
      expect(await unlock("1357")).toMatchObject({ error: "wrong_pin" });
    });

    it("with a gift ready, refuses the token and the code in staff's WhatsApp link", async () => {
      const { token } = await order();
      await shop.stamps(3);
      const link = await shop.link();
      for (const proof of [{ token }, { token: link }, { code: link.slice(0, 44) }, { token, code: link.slice(0, 44) }]) {
        expect(await pin("set", { ...proof, pin: PIN })).toMatchObject({ status: 403, error: "ask_manager" });
      }
      expect(await shop.DB.prepare("SELECT COUNT(*) AS n FROM loyalty_pins").first("n")).toBe(0);
    });

    it("with a gift ready, takes the code of the order that completed the card", async () => {
      await shop.stamps(2);
      const { code, token } = await stampedOrder();
      expect(code).toHaveLength(44);
      expect(await pin("set", { token, code, pin: PIN })).toEqual({ status: 200, saved: true });
    });

    it("does not take an order's code when a gift was ready before that order, or once staff undid its stamp", async () => {
      await shop.stamps(5);
      const second = await stampedOrder();
      expect(await pin("set", { code: second.code, pin: PIN })).toMatchObject({ error: "ask_manager" });
      await shop.reset(); await shop.program(); await shop.stamps(2);
      const first = await stampedOrder();
      await shop.DB.prepare("UPDATE loyalty_events SET undone_at='now' WHERE id=(SELECT id FROM loyalty_events ORDER BY created_at DESC, rowid DESC LIMIT 1)").run();
      expect(await pin("set", { code: first.code, pin: PIN })).toMatchObject({ error: "ask_manager" });
    });

    it("another card's code does not count for this card's token", async () => {
      await shop.stamps(2, OTHER_PHONE);
      const other = await stampedOrder(OTHER_PHONE);
      const { token } = await order();
      await shop.stamps(3);
      expect(await pin("set", { token, code: other.code, pin: PIN })).toMatchObject({ error: "ask_manager" });
    });

    it("another business's token and code open nothing here, and its page knows no PIN of this one", async () => {
      await shop.DB.batch([
        shop.DB.prepare("INSERT OR IGNORE INTO businesses (id,name,plan_tier,plan_pro,created_at,updated_at) VALUES ('other-business','Other','T3',1,'now','now')"),
        shop.DB.prepare("INSERT OR IGNORE INTO business_pages (id,business_id,title,slug,page_kind,created_at,updated_at) VALUES ('other-page','other-business','Other','other-page','main','now','now')"),
        shop.DB.prepare("INSERT OR IGNORE INTO slug_registry(slug,page_id,kind,created_at) VALUES ('branch-other','other-page','canonical','now')"),
        shop.DB.prepare("INSERT INTO loyalty_programs (business_id,enabled,stamps_needed,updated_at) VALUES ('other-business',1,3,'now')"),
      ]);
      const token = await withPin();
      await shop.stamps(2);
      const code = await shop.code();
      expect(await pin("set", { token, code, pin: PIN }, "other")).toEqual({ status: 404, state: "none" });
      expect(await pin("unlock", { token, pin: PIN }, "other")).toEqual({ status: 404, state: "none" });
      expect(await pin("unlock", { phone: PHONE, pin: PIN }, "other")).toEqual({ status: 403, error: "wrong_pin" });
    });
  });

  describe("unlocking", () => {
    it("opens the card from any browser by number or token, with a view token and, with a gift ready, a code the counter takes", async () => {
      const token = await withPin();
      expect(await unlock()).toEqual({ status: 200, state: "card", stamps: 1, stampsNeeded: 3, rewardsReady: 0, rewardEn: "A free latte", rewardAr: "لاتيه مجاني", token: expect.any(String) });
      await shop.stamps(2);
      const opened = await pin("unlock", { token, pin: PIN });
      expect(opened).toMatchObject({ status: 200, rewardsReady: 1, code: expect.any(String) });
      expect(await redeem(opened.token)).toMatchObject({ status: 404, error: "card_code_invalid" });
      expect(await redeem(opened.code)).toMatchObject({ status: 200, card: { rewardsReady: 0, rewardsRedeemed: 1 } });
      expect(await unlock()).not.toHaveProperty("code");
    });

    it("gives the cart what the gift does when asked, and no code while an order holds the gift", async () => {
      await shop.program({ gift: { kind: "deal", deal: { kind: "buy_get", productIds: ["latte-a"], buy: 0, get: 1 } } });
      await withPin();
      await shop.stamps(2);
      const opened = await pin("unlock", { phone: PHONE, pin: PIN, gift: 1 });
      expect(opened).toMatchObject({ rewardsReady: 1, gift: { deal: { productIds: ["latte-a"] } } });
      expect((await shop.send({ gift: opened.code, expectTotalMinor: 8800 })).status).toBe(202);
      const held = await unlock();
      expect(held).toMatchObject({ rewardsReady: 1, held: true });
      expect(held).not.toHaveProperty("code");
    });

    it("answers a wrong PIN, an unknown number and a card with no PIN alike, try after try and into the lock", async () => {
      await withPin();
      await shop.stamps(1, OTHER_PHONE);
      const run = async (phone: string) => {
        const answers: Json[] = [];
        for (let n = 0; n < 6; n += 1) answers.push(await unlock("9999", phone));
        return answers.map(({ lockedUntil, ...answer }): Json => ({ ...answer, locked: Boolean(lockedUntil) }));
      };
      const wrong = await run(PHONE);
      expect(wrong.map((answer) => answer.status)).toEqual([403, 403, 403, 403, 403, 429]);
      expect(await run(OTHER_PHONE)).toEqual(wrong);
      expect(await run("01000000000")).toEqual(wrong);
    });

    it("locks for 15 minutes after 5 wrong tries, and for 24 hours after 10 in a day; a right PIN clears only the short count", async () => {
      await withPin();
      const start = Date.now();
      at(start);
      for (let n = 0; n < 4; n += 1) expect(await unlock("9999")).toMatchObject({ error: "wrong_pin" });
      expect((await unlock()).status).toBe(200);
      for (let n = 0; n < 5; n += 1) expect(await unlock("9999")).toMatchObject({ error: "wrong_pin" });
      // locked: the right PIN too, and changing it
      expect(await unlock()).toMatchObject({ status: 429, error: "pin_locked", lockedUntil: new Date(start + 15 * 60_000).toISOString() });
      expect(await pin("change", { phone: PHONE, pin: PIN, newPin: "1357" })).toMatchObject({ error: "pin_locked" });
      at(start + 16 * 60_000);
      expect((await unlock()).status).toBe(200);
      // the tenth wrong try of the day
      expect(await unlock("9999")).toMatchObject({ error: "wrong_pin" });
      at(start + 3 * 3_600_000);
      expect(await unlock()).toMatchObject({ error: "pin_locked", lockedUntil: new Date(start + 16 * 60_000 + 86_400_000).toISOString() });
      at(start + 16 * 60_000 + 86_400_000 + 1000);
      expect((await unlock()).status).toBe(200);
    });

    it("cannot be guessed past the limit with tries sent at once", async () => {
      await withPin();
      const answers = await Promise.all(Array.from({ length: 30 }, (_, n) => unlock(String(3000 + n))));
      expect(answers.filter((answer) => answer.error === "wrong_pin")).toHaveLength(5);
      expect(answers.filter((answer) => answer.error === "pin_locked")).toHaveLength(25);
    });

    it("refuses another site, a big or unreadable body, and answers loyalty off and an unknown page as the card call does", async () => {
      await withPin();
      const raw = async (body: string, headers: Record<string, string> = {}, slug = "branch-a") => {
        const { default: app } = await import("../../workers/phase1-foundation/src/index");
        const answer = await app.request(`/api/loyalty/pin/${slug}/unlock`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body }, shop.env);
        expect(answer.headers.get("cache-control")).toBe("private, no-store");
        return { status: answer.status, ...await json(answer) };
      };
      const body = JSON.stringify({ phone: PHONE, pin: PIN });
      expect(await raw(body, { "sec-fetch-site": "cross-site" })).toMatchObject({ status: 403 });
      expect(await raw("{" + " ".repeat(2000))).toMatchObject({ status: 400 });
      expect(await raw("nope")).toMatchObject({ status: 400 });
      expect(await raw(JSON.stringify({ pin: PIN }))).toMatchObject({ status: 400 });
      expect(await raw(body, {}, "no-such-page")).toEqual({ status: 404, state: "none" });
      await shop.program({ enabled: false });
      expect(await raw(body)).toEqual({ status: 200, state: "off" });
    });
  });

  it("changing the PIN or the address needs the current PIN", async () => {
    const token = await withPin();
    expect(await pin("change", { phone: PHONE, pin: "9999", newPin: "1357" })).toMatchObject({ error: "wrong_pin" });
    expect(await pin("change", { phone: PHONE, pin: "9999", email: MAIL })).toMatchObject({ error: "wrong_pin" });
    expect(await pin("change", { token, pin: PIN, newPin: "1111" })).toMatchObject({ error: "weak_pin" });
    expect(await pin("change", { token, pin: PIN, newPin: "1357", email: MAIL })).toEqual({ status: 200, saved: true });
    expect(await unlock(PIN)).toMatchObject({ error: "wrong_pin" });
    await forgot(MAIL.toUpperCase());
    expect(send).toHaveBeenCalledTimes(1);
    const code = mailed();
    // removing the address drops the waiting code too
    expect(await pin("change", { token, pin: "1357", email: null })).toEqual({ status: 200, saved: true });
    expect(await pin("reset", { phone: PHONE, code, pin: PIN })).toMatchObject({ error: "reset_invalid" });
  });

  describe("forgot", () => {
    it("answers email_unavailable to everyone while the binding or the sender is missing", async () => {
      await withPin(MAIL);
      delete shop.env.LOYALTY_EMAIL_FROM;
      const matched = await forgot(), other = await forgot("no@example.test"), unknown = await forgot(MAIL, "01000000000");
      expect(matched).toEqual({ status: 503, error: "email_unavailable" });
      expect([other, unknown]).toEqual([matched, matched]);
      shop.env.LOYALTY_EMAIL_FROM = "pins@nextap.example"; delete shop.env.EMAIL;
      expect(await forgot()).toEqual(matched);
    });

    it("sends only to the card's own address, with the same answer either way", async () => {
      await withPin(MAIL);
      expect(await forgot("no@example.test")).toEqual(SENT);
      expect(await forgot(MAIL, "01000000000")).toEqual(SENT);
      expect(send).not.toHaveBeenCalled();
      expect(await forgot()).toEqual(SENT);
      expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ to: "Sara@example.test", from: "pins@nextap.example", subject: expect.stringContaining("Gift") }));
      expect(await shop.DB.prepare("SELECT code_digest FROM loyalty_pin_tries WHERE code_digest IS NOT NULL").first("code_digest")).toMatch(/^[0-9a-f]{64}$/);
    });

    it("sends at most one a minute and three a day for a card", async () => {
      await withPin(MAIL);
      const start = Date.now();
      at(start);
      expect(await forgot()).toEqual(SENT);
      expect(await forgot()).toEqual(SENT);
      expect(send).toHaveBeenCalledTimes(1);
      for (const minute of [2, 4, 6]) { at(start + minute * 60_000); await forgot(); }
      expect(send).toHaveBeenCalledTimes(3);
      at(start + 86_400_000 + 1000);
      await forgot();
      expect(send).toHaveBeenCalledTimes(4);
    });

    it("sets a new PIN with the emailed code, once", async () => {
      await withPin(MAIL);
      await forgot();
      const code = mailed(), wrong = code === "000000" ? "000001" : "000000";
      expect(await pin("reset", { phone: PHONE, code: wrong, pin: "1357" })).toEqual({ status: 403, error: "reset_invalid" });
      expect(await pin("reset", { phone: "01000000000", code, pin: "1357" })).toEqual({ status: 403, error: "reset_invalid" });
      expect(await pin("reset", { phone: PHONE, code, pin: "1111" })).toMatchObject({ error: "weak_pin" });
      expect(await pin("reset", { phone: PHONE, code, pin: "1357" })).toEqual({ status: 200, saved: true });
      expect(await pin("reset", { phone: PHONE, code, pin: "2468" })).toMatchObject({ error: "reset_invalid" });
      expect((await unlock("1357")).status).toBe(200);
    });

    it("the code stops after 10 minutes, and its wrong tries lock the card", async () => {
      await withPin(MAIL);
      const start = Date.now();
      at(start);
      await forgot();
      at(start + 10 * 60_000 + 1);
      expect(await pin("reset", { phone: PHONE, code: mailed(), pin: "1357" })).toMatchObject({ error: "reset_invalid" });
      await forgot();
      const code = mailed();
      for (let n = 0; n < 4; n += 1) await pin("reset", { phone: PHONE, code: code === "000000" ? "000001" : "000000", pin: "1357" });
      // the fifth try since the last right one: the card waits, the right code and the right PIN too
      expect(await pin("reset", { phone: PHONE, code, pin: "1357" })).toMatchObject({ error: "pin_locked" });
      expect(await unlock()).toMatchObject({ error: "pin_locked" });
    });

    it("takes no code after its own five tries", async () => {
      await withPin(MAIL);
      await forgot();
      const code = mailed();
      // as after five tries, with the card's own lock over
      await shop.DB.prepare("UPDATE loyalty_pin_tries SET code_tries=5").run();
      expect(await pin("reset", { phone: PHONE, code, pin: "1357" })).toMatchObject({ error: "reset_invalid" });
    });

    it("a failed send changes no answer and logs no address", async () => {
      await withPin(MAIL);
      send.mockRejectedValueOnce(Object.assign(new Error(`quota for ${MAIL}`), { code: "E_DAILY_LIMIT_EXCEEDED" }));
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      expect(await forgot()).toEqual(SENT);
      expect(logged.mock.calls).toEqual([["loyalty_pin_email_failed", "E_DAILY_LIMIT_EXCEEDED"]]);
      logged.mockRestore();
    });

    it("never passes the cap with sends at once, and at the cap tells everyone the manager can reset", async () => {
      const phones = [PHONE, OTHER_PHONE, "01012121212"];
      for (const phone of phones) await withPin(MAIL, phone);
      await shop.DB.prepare("INSERT INTO loyalty_email_days (day,sent) VALUES (?,?)").bind(new Date().toISOString().slice(0, 10), EMAIL_CAP - 1).run();
      const answers = await Promise.all(phones.map((phone) => forgot(MAIL, phone)));
      expect(answers.every((answer) => answer.status === 200 || answer.error === "email_limit")).toBe(true);
      expect(send).toHaveBeenCalledTimes(1);
      expect(await shop.DB.prepare("SELECT SUM(sent) AS n FROM loyalty_email_days").first("n")).toBe(EMAIL_CAP);
      const matched = await forgot(MAIL), other = await forgot("no@example.test");
      expect(matched).toEqual({ status: 429, error: "email_limit" });
      expect(other).toEqual(matched);
    });

    it("counts the cap over any 31 days, across a month's end", async () => {
      const day = (text: string) => new Date(`${text}T12:00:00Z`);
      await shop.DB.prepare("INSERT INTO loyalty_email_days (day,sent) VALUES ('2027-01-25',?)").bind(EMAIL_CAP).run();
      expect(await reserveEmail(shop.DB, day("2027-02-01"))).toBe(false);
      expect(await reserveEmail(shop.DB, day("2027-02-25"))).toBe(false);
      expect(await reserveEmail(shop.DB, day("2027-02-26"))).toBe(true);
    });
  });

  describe("a manager's reset", () => {
    const asManager = () => shop.counter("/sign-in", { cashierId: cashiers.omar, pin: "9876" });
    const clear = async (phone = PHONE) => { const answer = await shop.counter("/pin-reset", { phone }); return { status: answer.status, ...await json(answer) }; };

    it("is refused to a cashier and to a phone with nobody signed in", async () => {
      await withPin(MAIL);
      expect(await clear()).toEqual({ status: 403, error: "manager_required" });
      await shop.counter("/sign-out", {});
      expect((await clear()).status).toBe(401);
      expect((await unlock()).status).toBe(200);
    });

    it("clears the PIN, address and lock, is recorded by name, and lets a token set the next one for 15 minutes even with a gift", async () => {
      const token = await withPin(MAIL);
      await shop.stamps(2);
      for (let n = 0; n < 5; n += 1) await unlock("9999");
      await asManager();
      expect(await clear("01000000000")).toMatchObject({ status: 404, error: "card_not_found" });
      const start = Date.now();
      at(start);
      expect(await clear()).toEqual({ status: 200, cleared: true, setWithinMinutes: 15 });
      expect(await unlock()).toMatchObject({ error: "wrong_pin" });
      await forgot();
      expect(send).not.toHaveBeenCalled();
      expect(await shop.DB.prepare("SELECT cleared_by,pin_hash,email_key FROM loyalty_pins").first()).toEqual({ cleared_by: "Omar", pin_hash: null, email_key: null });
      const audit = await shop.DB.prepare("SELECT actor_id,metadata_json FROM audit_events WHERE operation='loyalty_pin_cleared' ORDER BY created_at DESC LIMIT 1").first<Json>();
      expect(audit!.actor_id).toBe(cashiers.omar);
      expect(JSON.parse(audit!.metadata_json)).toEqual({ phone_last3: "678", by: "Omar", role: "manager", token_enough_minutes: 15 });
      // staff's link code is still not enough
      const link = await shop.link();
      expect(await pin("set", { code: link.slice(0, 44), pin: PIN })).toMatchObject({ error: "ask_manager" });
      at(start + 16 * 60_000);
      expect(await pin("set", { token, pin: PIN })).toMatchObject({ error: "ask_manager" });
      at(start + 14 * 60_000);
      expect(await pin("set", { token, pin: PIN })).toEqual({ status: 200, saved: true });
    });

    it("can be done by the owner", async () => {
      await withPin();
      // the owner's own phone is not the counter phone
      const answer = await shop.staff("branch-a/loyalty/pin-reset", { phone: PHONE });
      expect(await json(answer)).toEqual({ cleared: true, setWithinMinutes: 15 });
      expect(await shop.DB.prepare("SELECT cleared_by FROM loyalty_pins").first("cleared_by")).toBe("Owner");
      const locked = await shop.staff("branch-a/loyalty/pin-reset", { phone: PHONE }, "POST", true);
      expect(locked.status).toBe(423);
    });
  });

  it("goes with the card, and old tries go with the daily cleanup", async () => {
    await withPin();
    await unlock("9999");
    expect((await shop.staff("branch-a/loyalty/remove-guest", { phone: PHONE })).status).toBe(200);
    const count = async (table: string) => shop.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first("n");
    expect([await count("loyalty_pins"), await count("loyalty_pin_tries")]).toEqual([0, 0]);
    await unlock("9999");
    await shop.DB.prepare("INSERT INTO loyalty_email_days (day,sent) VALUES ('2020-01-01',1)").run();
    const later = new Date(Date.now() + 2 * 86_400_000);
    later.setUTCHours(3);
    await pruneLoyaltyEvents(shop.DB, later);
    expect([await count("loyalty_pin_tries"), await count("loyalty_email_days")]).toEqual([0, 0]);
  });
});

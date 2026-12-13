// Owns cashier mode's HTTP side: the gate that keeps a locked phone to discovery and cashier routes, the cookie, and the
// cashier routes (state, sign in/out, look up, stamp, undo, free item, rename, order stamp, card link, the free-item code
// a guest shows (lookup-token, redeem-token), leave cashier mode). Rules live in
// domain/counter.ts and domain/loyalty.ts. The owner's settings routes are in owner-loyalty.ts.
import { Hono } from "hono";
import type { MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { checkPin, findLock, linkStaffPhonePush, listCashiers, revokeLock, signInCashier } from "../domain/counter";
import { upsertPagerSubscription } from "../domain/pager-subscriptions";
import { pagerPublicKeyCacheBust } from "../domain/pager-push";
import { subscriptionInput } from "./owner-pager";
import { cardTokenKey, cardTokenValid, counterTokenHash, loyaltyCardSecret, loyaltyPhoneSecret, normalizePhone, phoneKey } from "../domain/loyalty-keys";
import { getProgram, lookupCard, redeemReward, renameCard, stampCard, undoStamp } from "../domain/loyalty";
import { DomainError } from "../domain/errors";
import { authenticateOwner } from "../security/identity";
import { input, type OwnerContext } from "./owner-route-helpers";
import { markPagerOrder } from "../domain/pager-order-guard";
import { claimOrderByPhone, stampOrder } from "../domain/loyalty-guest";
import { cardLink, orderStampAnswer } from "./owner-loyalty";
import { getLateMinutes } from "../domain/late-order-settings";

type App = { Bindings: Env; Variables: AppVariables };
export const COUNTER_COOKIE = "nextap_counter";
const counter = "/owner/businesses/:businessId/pages/:pageId/counter";
const router = new Hono<App>();

export function setCounterCookie(context: OwnerContext, token: string) {
  setCookie(context, COUNTER_COOKIE, token, { httpOnly: true, secure: true, sameSite: "Strict", path: "/owner", maxAge: 365 * 86_400 });
}

/**
 * Runs before every /owner route. A phone whose cookie matches an active lock reaches only discovery, /owner/counter and
 * its own page's cashier routes; anything else answers 423 counter_locked. A cookie that matches no active lock (the
 * owner turned cashier mode off from another phone) is dropped and the phone is a normal owner phone again.
 */
export const counterGate: MiddlewareHandler<App> = async (context, next) => {
  const token = getCookie(context, COUNTER_COOKIE);
  if (!token) return next();
  const lock = /^[A-Za-z0-9_-]{20,100}$/.test(token) ? await findLock(context.env.DB, await counterTokenHash(token)) : null;
  if (!lock) {
    deleteCookie(context, COUNTER_COOKIE, { path: "/owner", secure: true });
    return next();
  }
  const path = context.req.path;
  const own = `/owner/businesses/${lock.businessId}/pages/${lock.pageId}/counter/`;
  if (path !== "/owner/discovery" && path !== "/owner/counter" && !path.startsWith(own)) return context.json({ error: "counter_locked" }, 423);
  context.set("counterLock", lock);
  return next();
};

/** A cashier route needs this phone's lock for this page, made by the same signed-in identity, still a member. */
async function requireCounter(context: OwnerContext, needsCashier: boolean): Promise<Response | null> {
  const lock = context.get("counterLock");
  const actor = context.get("ownerActor");
  if (!lock || !actor) return context.json({ error: "counter_required" }, 403);
  if (lock.businessId !== context.req.param("businessId") || lock.pageId !== context.req.param("pageId") || lock.identityId !== actor.identityId) {
    return context.json({ error: "forbidden" }, 403);
  }
  const member = await context.env.DB.prepare(`SELECT 1 AS ok FROM owner_memberships m JOIN owner_service_settings s ON s.business_id=m.business_id AND s.enabled=1
    WHERE m.identity_id=? AND m.business_id=? AND m.active=1`).bind(actor.identityId, lock.businessId).first();
  if (!member) return context.json({ error: "forbidden" }, 403);
  if (needsCashier && !lock.cashierId) return context.json({ error: "cashier_sign_in_required" }, 401);
  return null;
}

async function cardKey(context: OwnerContext, rawPhone: string): Promise<{ key: string; last3: string }> {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new DomainError("invalid_phone", 422);
  return { key: await phoneKey(loyaltyPhoneSecret(context.env), context.req.param("businessId") ?? "", phone), last3: phone.slice(-3) };
}

/** The card a scanned free-item code names: the guest's signed card token, checked against this phone's business. A token
 * signed for another business, or with an older key, is refused like an unknown card. */
async function tokenCardKey(context: OwnerContext, token: string): Promise<string> {
  const businessId = context.get("counterLock")!.businessId;
  const key = cardTokenKey(token);
  if (!key || !await cardTokenValid(loyaltyCardSecret(context.env), businessId, token)) throw new DomainError("card_code_invalid", 404);
  return key;
}

const phone = z.string().min(1).max(40);
const cardCode = z.string().regex(/^[A-Za-z0-9_-]{64}$/);
const firstName = z.string().trim().min(1).max(40).regex(/^[^\p{Cc}]+$/u);
const key = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const pin = z.string().min(4).max(12);
const actorOf = (context: OwnerContext) => {
  const lock = context.get("counterLock")!;
  return { businessId: lock.businessId, pageId: lock.pageId, cashierId: lock.cashierId!, cashierName: lock.cashierName! };
};

// A cashier phone confirms a guest order of its own page or marks it fake (domain/pager-order-guard.ts), like
// routes/owner-pager.ts; a confirm is named after the signed-in cashier (or the phone's label).
router.post(counter + "/orders/:orderId", async (context) => {
  const denied = await requireCounter(context, false);
  if (denied) return denied;
  const body = await input(context, z.object({ action: z.enum(["done", "ignore"]) }).strict());
  const orderId = context.req.param("orderId") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return context.notFound();
  const lock = context.get("counterLock")!;
  const result = await markPagerOrder(context.env.DB, lock.pageId, orderId, body.action, lock.cashierName ?? lock.label ?? "");
  if (!result.ok) return context.notFound();
  return "already" in result ? context.json({ already: result.already }) : context.body(null, 204);
});

// One-tap stamp from an order card: the order's own phone number (domain/loyalty-guest.ts), by the signed-in cashier.
// It also marks the order done.
router.post(counter + "/orders/:orderId/stamp", async (context) => {
  const denied = await requireCounter(context, true);
  if (denied) return denied;
  // A table order has no number: the cashier types the guest's WhatsApp number (`phone`) and the order's name goes on a
  // new card (domain/loyalty-guest.ts claimOrderByPhone).
  const body = await input(context, z.object({ idempotencyKey: key, phone: phone.optional(), firstName: firstName.optional() }).strict());
  const orderId = context.req.param("orderId") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return context.notFound();
  if (body.phone) {
    const card = await cardKey(context, body.phone);
    const lock = context.get("counterLock")!;
    await claimOrderByPhone(context.env.DB, { orderId, businessId: lock.businessId, pageId: lock.pageId, key: card.key, last3: card.last3,
      firstName: body.firstName?.split(/\s+/)[0]?.slice(0, 40) ?? null }, new Date());
  }
  return context.json(await orderStampAnswer(context, await stampOrder(context.env.DB, loyaltyCardSecret(context.env), actorOf(context), orderId, body.idempotencyKey, new Date())), 201);
});

// The guest's card token (signed, nothing stored), for a private link to their card.
router.post(counter + "/card-link", async (context) => {
  const denied = await requireCounter(context, true);
  if (denied) return denied;
  const body = await input(context, z.object({ phone }).strict());
  return context.json(await cardLink(context, body.phone), 201);
});

// Tells the owner app whether this phone is in cashier mode, and where.
router.get("/owner/counter", authenticateOwner, async (context) => {
  context.header("cache-control", "private, no-store");
  const lock = context.get("counterLock");
  if (!lock) return context.json({ locked: false });
  // Locked by another account signed in on this phone: only that account (or the owner, from another phone) can end it.
  if (lock.identityId !== context.get("ownerActor")?.identityId) return context.json({ locked: true, otherAccount: true });
  return context.json({ locked: true, businessId: lock.businessId, pageId: lock.pageId, label: lock.label });
});

router.get(counter + "/state", async (context) => {
  const denied = await requireCounter(context, false);
  if (denied) return denied;
  const lock = context.get("counterLock")!;
  const [program, cashiers, page] = await Promise.all([getProgram(context.env.DB, lock.businessId), listCashiers(context.env.DB, lock.businessId, true),
    context.env.DB.prepare("SELECT title FROM business_pages WHERE id=?").bind(lock.pageId).first<{ title: string }>()]);
  return context.json({ program, label: lock.label, pageTitle: page?.title ?? "",
    cashiers: cashiers.map(({ id, name, role, tables }) => ({ id, name, role, tables })),
    signedIn: lock.cashierId ? { id: lock.cashierId, name: lock.cashierName, tables: lock.cashierTables ?? null } : null, lockedUntil: lock.lockedUntil,
    vapidPublicKey: context.env.VAPID_PUBLIC_KEY ?? null });
});

// The staff phone's order notifications: saved for this page, for the signed-in waiter's tables (every table for a
// cashier). Called after each sign-in, so the next waiter on the same phone gets their own tables.
router.post(counter + "/pager-device", async (context) => {
  const denied = await requireCounter(context, true);
  if (denied) return denied;
  const body = await input(context, subscriptionInput);
  const lock = context.get("counterLock")!;
  const now = new Date().toISOString();
  const saved = await upsertPagerSubscription(context.env.DB, { pageId: lock.pageId, endpoint: body.endpoint, p256dh: body.keys.p256dh, auth: body.keys.auth, now });
  await linkStaffPhonePush(context.env.DB, lock, saved.id, now);
  pagerPublicKeyCacheBust(lock.pageId);
  return context.json({ id: saved.id, tables: lock.cashierTables ?? null });
});

// How long an incoming order may wait before the cashier screen marks it Late (the owner's setting, domain/late-order.ts).
router.get(counter + "/late-orders", async (context) => {
  const denied = await requireCounter(context, false);
  if (denied) return denied;
  context.header("cache-control", "private, no-store");
  return context.json({ minutes: await getLateMinutes(context.env.DB, context.get("counterLock")!.businessId) });
});

router.post(counter + "/sign-in", async (context) => {
  const denied = await requireCounter(context, false);
  if (denied) return denied;
  const body = await input(context, z.object({ cashierId: z.string().min(1).max(64), pin }).strict());
  const lock = context.get("counterLock")!;
  const cashier = await checkPin(context.env.DB, lock, body.cashierId, body.pin, new Date());
  await signInCashier(context.env.DB, lock.id, cashier.id, new Date().toISOString());
  return context.json({ signedIn: { id: cashier.id, name: cashier.name } });
});

router.post(counter + "/sign-out", async (context) => {
  const denied = await requireCounter(context, false);
  if (denied) return denied;
  await signInCashier(context.env.DB, context.get("counterLock")!.id, null, new Date().toISOString());
  return context.json({ signedIn: null });
});

router.post(counter + "/lookup", async (context) => {
  const denied = await requireCounter(context, true);
  if (denied) return denied;
  const body = await input(context, z.object({ phone }).strict());
  const card = await cardKey(context, body.phone);
  const result = await lookupCard(context.env.DB, context.req.param("businessId") ?? "", card.key, new Date());
  return context.json({ card: result.card, last3: card.last3 });
});

router.post(counter + "/stamp", async (context) => {
  const denied = await requireCounter(context, true);
  if (denied) return denied;
  const body = await input(context, z.object({ phone, firstName: firstName.optional(), idempotencyKey: key }).strict());
  const card = await cardKey(context, body.phone);
  const result = await stampCard(context.env.DB, actorOf(context), { key: card.key, last3: card.last3, idempotencyKey: body.idempotencyKey,
    ...(body.firstName ? { firstName: body.firstName } : {}) }, new Date());
  return context.json({ card: result.card, eventId: result.eventId }, result.replayed ? 200 : 201);
});

router.post(counter + "/undo", async (context) => {
  const denied = await requireCounter(context, true);
  if (denied) return denied;
  const body = await input(context, z.object({ phone, eventId: z.string().uuid() }).strict());
  const card = await cardKey(context, body.phone);
  return context.json({ card: await undoStamp(context.env.DB, context.req.param("businessId") ?? "", card.key, body.eventId, new Date()) });
});

router.post(counter + "/redeem", async (context) => {
  const denied = await requireCounter(context, true);
  if (denied) return denied;
  const body = await input(context, z.object({ phone, expectedRewardsRedeemed: z.number().int().min(0).max(1_000_000), idempotencyKey: key }).strict());
  const card = await cardKey(context, body.phone);
  return context.json({ card: await redeemReward(context.env.DB, actorOf(context), { key: card.key, expectedRewardsRedeemed: body.expectedRewardsRedeemed,
    idempotencyKey: body.idempotencyKey }, new Date()) });
});

// The free-item code from the guest's page (profile-ui/site/free-item-page.ts), scanned by the cashier: the same answer
// as /lookup. The card must exist; the code holds no phone number, so last3 comes from the card.
router.post(counter + "/lookup-token", async (context) => {
  const denied = await requireCounter(context, true);
  if (denied) return denied;
  const body = await input(context, z.object({ token: cardCode }).strict());
  const key = await tokenCardKey(context, body.token);
  const result = await lookupCard(context.env.DB, context.req.param("businessId") ?? "", key, new Date());
  if (!result.card) throw new DomainError("card_not_found", 404);
  return context.json({ card: result.card, last3: result.card.last3 });
});

// Gives the free item for a scanned code, with /redeem's rules: a screenshot shown again after the item was given is
// refused (already_redeemed, or not_enough_stamps once no free item is left).
router.post(counter + "/redeem-token", async (context) => {
  const denied = await requireCounter(context, true);
  if (denied) return denied;
  const body = await input(context, z.object({ token: cardCode, expectedRewardsRedeemed: z.number().int().min(0).max(1_000_000), idempotencyKey: key }).strict());
  const cardKeyHex = await tokenCardKey(context, body.token);
  return context.json({ card: await redeemReward(context.env.DB, actorOf(context), { key: cardKeyHex, expectedRewardsRedeemed: body.expectedRewardsRedeemed,
    idempotencyKey: body.idempotencyKey }, new Date()) });
});

// The guest asked to change (or drop, with null) the first name on their card.
router.post(counter + "/name", async (context) => {
  const denied = await requireCounter(context, true);
  if (denied) return denied;
  const body = await input(context, z.object({ phone, firstName: firstName.nullable() }).strict());
  const card = await cardKey(context, body.phone);
  if (!await renameCard(context.env.DB, context.req.param("businessId") ?? "", card.key, body.firstName, new Date())) return context.json({ error: "card_not_found" }, 404);
  return context.json({ firstName: body.firstName });
});

// Leaves cashier mode: a manager's PIN, then the lock ends and the cookie goes.
router.post(counter + "/unlock", async (context) => {
  const denied = await requireCounter(context, false);
  if (denied) return denied;
  const body = await input(context, z.object({ cashierId: z.string().min(1).max(64), pin }).strict());
  const lock = context.get("counterLock")!;
  await checkPin(context.env.DB, lock, body.cashierId, body.pin, new Date(), true);
  await revokeLock(context.env.DB, lock.businessId, lock.id, new Date().toISOString());
  deleteCookie(context, COUNTER_COOKIE, { path: "/owner", secure: true });
  return context.json({ locked: false });
});

export default router;

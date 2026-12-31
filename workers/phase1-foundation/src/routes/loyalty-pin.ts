// Owns the HTTP side of the customer's gift PIN (domain/loyalty-pin.ts): the guest page's calls under /api/loyalty/pin/<slug>
// (set, change, unlock, forgot, reset, and use: the answer to a cashier's request, domain/loyalty-gift-ask.ts) and the manager's or
// owner's clear of a card's PIN. No number, address, PIN or code is
// logged or answered back. Mounted in src/index.ts after domain.ts, whose /owner gates (counterGate, sign-in) these staff routes use.
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { DomainError } from "../domain/errors";
import { signedManager } from "../domain/counter";
import { tierHasFeature } from "../domain/entitlements";
import { answerAsk } from "../domain/loyalty-gift-ask";
import { guestCard, isCardToken } from "../domain/loyalty-guest";
import { asciiDigits, cardToken, cardTokenKey, cardTokenValid, loyaltyCardSecret, loyaltyPhoneSecret, normalizePhone, normalizePin, phoneKey, type CardTokenPurpose } from "../domain/loyalty-keys";
import { changePin, clearPin, emailKeyOf, MANAGER_ALLOW_MINUTES, newResetCode, pinCard, pinHash, RESET_CODE_MINUTES, RESET_RESEND_SECONDS, resetPin, setFirstPin, tryPin, weakPin } from "../domain/loyalty-pin";
import { emailCapReached, mailSetup, renderPinResetEmail, reserveEmail, sendPinResetEmail } from "../domain/loyalty-pin-email";
import { cardCode, isWinCode, NO_STAMP, usedMark, winCodeParts, winCodeSigned } from "../domain/loyalty-win";
import { orderBook } from "../domain/order-book";
import { deviceKey } from "../domain/pager-order-guard";
import { pagerBackground } from "../domain/pager-push";
import { canonicalOwnerEmail } from "../security/identity";
import { isCrossSiteWrite } from "../security/request-guards";
import { requireCounter } from "./owner-counter";
import { authorizeBranch } from "./owner-pager";
import { guestPhone } from "./pager";
import { input, requireBusinessOwner, type OwnerContext } from "./owner-route-helpers";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();
const BODY_MAX_BYTES = 1024;
/** Any card token opens its card here; only an order's (loyalty-keys.ts) may set its first PIN. */
const ANY_TOKEN: readonly CardTokenPurpose[] = ["card", "view", "order"];

const phone = z.string().min(1).max(40), token = z.string().refine(isCardToken), pinText = z.string().max(12), address = z.string().max(320);
/** The customer says which card: their number, or the card token this browser holds. */
const who = { phone: phone.optional(), token: token.optional() };
const one = (body: { phone?: string | undefined; token?: string | undefined }) => (body.phone === undefined) !== (body.token === undefined);

/** A new PIN as typed (Arabic digits too): 4 to 6 digits, not an easy one. */
function newPin(raw: string): string {
  const pin = normalizePin(raw);
  if (!pin) throw new DomainError("invalid_pin", 422);
  if (weakPin(pin)) throw new DomainError("weak_pin", 422);
  return pin;
}
/** The current PIN as typed: only its shape is checked. */
function typedPin(raw: string): string {
  const pin = normalizePin(raw);
  if (!pin) throw new DomainError("invalid_pin", 422);
  return pin;
}
function typedAddress(raw: string): string {
  const email = canonicalOwnerEmail(raw.trim());
  if (!email) throw new DomainError("invalid_email", 422);
  return email;
}

type Shop = { businessId: string; pageId: string; name: string; planTier: string | null; enabled: number | null; needed: number | null };
type Guest<T> = { body: T; shop: Shop & { needed: number }; slug: string; phoneSecret: string; cardSecret: string };

/** What every guest call checks first, in routes/pager.ts's card call's way: same origin, size, shape, the per-address limit, then
 * that the page's business has loyalty on. Returns the answer when the call stops here. */
async function guest<T>(c: Context<App>, schema: z.ZodType<T>): Promise<Guest<T> | Response> {
  c.header("cache-control", "private, no-store");
  if (isCrossSiteWrite(c.req.raw)) return c.json({ error: "cross_site_request" }, 403);
  if (Number(c.req.header("Content-Length") ?? 0) > BODY_MAX_BYTES) return c.json({ error: "invalid_request" }, 400);
  const raw = await c.req.text();
  if (new TextEncoder().encode(raw).length > BODY_MAX_BYTES) return c.json({ error: "invalid_request" }, 400);
  let json: unknown = null;
  try { json = JSON.parse(raw); } catch { return c.json({ error: "invalid_request" }, 400); }
  const parsed = schema.safeParse(json), slug = c.req.param("slug") ?? "";
  if (!parsed.success || slug.length > 120) return c.json({ error: "invalid_request" }, 400);
  const ip = c.req.header("CF-Connecting-IP") ?? "unknown";
  if (c.env.PAGER_IP_LIMITER && !(await c.env.PAGER_IP_LIMITER.limit({ key: `pin:${ip}` })).success) return c.json({ error: "rate_limited", retryAfterSeconds: 60 }, 429, { "Retry-After": "60" });
  let phoneSecret: string, cardSecret: string;
  try { phoneSecret = loyaltyPhoneSecret(c.env); cardSecret = loyaltyCardSecret(c.env); } catch { return c.json({ error: "loyalty_not_configured" }, 503); }
  const shop = await c.env.DB.prepare(`SELECT bp.business_id AS businessId,bp.id AS pageId,b.name,b.plan_tier AS planTier,p.enabled,p.stamps_needed AS needed
    FROM slug_registry s JOIN business_pages bp ON bp.id=s.page_id JOIN businesses b ON b.id=bp.business_id
    LEFT JOIN loyalty_programs p ON p.business_id=bp.business_id WHERE s.slug=? LIMIT 1`).bind(slug).first<Shop>();
  if (!shop) return c.json({ state: "none" }, 404);
  if (shop.enabled !== 1 || !shop.needed || !tierHasFeature(shop.planTier, "loyalty")) return c.json({ state: "off" });
  return { body: parsed.data, shop: { ...shop, needed: shop.needed }, slug, phoneSecret, cardSecret };
}

/** The keyed phone hash the call names; null for a token that is not this business's. */
async function cardKey(call: Guest<unknown>, by: { phone?: string | undefined; token?: string | undefined }): Promise<string | null> {
  if (by.token !== undefined) return await cardTokenValid(call.cardSecret, call.shop.businessId, by.token, ANY_TOKEN) ? cardTokenKey(by.token) : null;
  const number = normalizePhone(by.phone!);
  if (!number) throw new DomainError("invalid_phone", 422);
  return phoneKey(call.phoneSecret, call.shop.businessId, number);
}

// The first PIN of a card: with the card token an order gave this browser, or its one-time code (domain/loyalty-pin.ts setFirstPin).
// The token in staff's card link is not enough, not even after a manager's clear.
router.post("/api/loyalty/pin/:slug/set", async (c) => {
  const call = await guest(c, z.object({ token: token.optional(), code: z.string().refine(isWinCode).optional(), pin: pinText, email: address.optional() }).strict()
    .refine((body) => body.token !== undefined || body.code !== undefined));
  if (call instanceof Response) return call;
  const { body, shop, cardSecret, phoneSecret } = call;
  const pin = newPin(body.pin), email = body.email ? typedAddress(body.email) : null;
  const shown = body.token && await cardTokenValid(cardSecret, shop.businessId, body.token, ANY_TOKEN) ? cardTokenKey(body.token) : null;
  const key = shown && await cardTokenValid(cardSecret, shop.businessId, body.token!, ["order"]) ? shown : null;
  const parts = body.code && await winCodeSigned(cardSecret, shop.businessId, body.code) ? winCodeParts(body.code) : null;
  const card = shown ? await pinCard(c.env.DB, shop.businessId, { key: shown }) : parts ? await pinCard(c.env.DB, shop.businessId, { id: parts.cardId }) : null;
  if (!shown && !parts) return c.json({ state: "none" }, 404);
  if (!card) return c.json({ error: "card_not_found" }, 404);
  // a code counts only for its own card, and not once staff undid its stamp (the number may have been someone else's)
  const own = parts && parts.cardId === card.id && !(await c.env.DB.prepare("SELECT 1 AS undone FROM loyalty_events WHERE id>=? AND id<? AND undone_at IS NOT NULL")
    .bind(parts.eventFrom, parts.eventTo).first()) ? parts : null;
  if (!key && !own) return c.json({ error: "ask_manager" }, 403);
  const ownOrder = own && own.eventFrom !== NO_STAMP ? own : null;
  const { salt, hash } = await pinHash(phoneSecret, shop.businessId, pin);
  await setFirstPin(c.env.DB, { cardId: card.id, businessId: shop.businessId, key: shown, salt, hash, needed: shop.needed,
    emailKey: email ? await emailKeyOf(phoneSecret, shop.businessId, email) : null,
    ownUsed: ownOrder && ownOrder.used === usedMark(card.rewards_redeemed) ? ownOrder.used : null, managerMayAllow: Boolean(key || ownOrder) }, new Date());
  return c.json({ saved: true });
});

// A new PIN, a new reset address, or none ("email": null), with the current PIN.
router.post("/api/loyalty/pin/:slug/change", async (c) => {
  const call = await guest(c, z.object({ ...who, pin: pinText, newPin: pinText.optional(), email: address.nullable().optional() }).strict()
    .refine((body) => one(body) && (body.newPin !== undefined || body.email !== undefined)));
  if (call instanceof Response) return call;
  const { body, shop, phoneSecret } = call;
  const current = typedPin(body.pin), next = body.newPin === undefined ? null : newPin(body.newPin);
  const email = body.email ? typedAddress(body.email) : body.email === undefined ? undefined : null;
  const key = await cardKey(call, body);
  if (!key) return c.json({ state: "none" }, 404);
  const card = await tryPin(c.env.DB, phoneSecret, shop.businessId, key, current, new Date());
  await changePin(c.env.DB, shop.businessId, key, card, { pin: next ? await pinHash(phoneSecret, shop.businessId, next) : undefined,
    emailKey: email ? await emailKeyOf(phoneSecret, shop.businessId, email) : email }, new Date());
  return c.json({ saved: true });
});

// The number (or token) and the PIN open the card in any browser: the card as routes/pager.ts's card call shows it, a view-only
// token and, with a gift ready that no order holds, the gift's one-time code.
router.post("/api/loyalty/pin/:slug/unlock", async (c) => {
  const call = await guest(c, z.object({ ...who, pin: pinText, gift: z.literal(1).optional() }).strict().refine(one));
  if (call instanceof Response) return call;
  const { body, shop, slug, phoneSecret, cardSecret } = call;
  const pin = typedPin(body.pin), key = await cardKey(call, body), now = new Date();
  if (!key) return c.json({ state: "none" }, 404);
  const card = await tryPin(c.env.DB, phoneSecret, shop.businessId, key, pin, now);
  const view = await cardToken(cardSecret, shop.businessId, key, "view");
  const code = await cardCode(cardSecret, shop.businessId, card.id, card.rewards_redeemed);
  const { code: works, ...seen } = await guestCard(c.env.DB, cardSecret, slug, view, code, now.getTime(), body.gift === 1);
  return c.json({ ...seen, token: view, ...(works && seen.state === "card" && !seen.held ? { code } : {}) });
});

// Forgot the PIN: a code goes to the typed address only when it is the card's. The answer is the same either way and is sent
// before the address is looked at, so neither the words nor the time tell which.
router.post("/api/loyalty/pin/:slug/forgot", async (c) => {
  const call = await guest(c, z.object({ ...who, email: address, language: z.enum(["en", "ar"]).default("en") }).strict().refine(one));
  if (call instanceof Response) return call;
  const { body, shop, phoneSecret } = call;
  const mail = mailSetup(c.env);
  if (!mail) return c.json({ error: "email_unavailable" }, 503);
  const email = typedAddress(body.email), key = await cardKey(call, body), now = new Date();
  if (!key) return c.json({ state: "none" }, 404);
  if (await emailCapReached(c.env.DB, now)) return c.json({ error: "email_limit" }, 429);
  const work = (async () => {
    const code = await newResetCode(c.env.DB, phoneSecret, shop.businessId, key, await emailKeyOf(phoneSecret, shop.businessId, email), now, () => reserveEmail(c.env.DB, now));
    if (code) await sendPinResetEmail(mail, email, renderPinResetEmail({ code, cafe: shop.name, minutes: RESET_CODE_MINUTES, locale: body.language ?? "en" }));
  })().catch((error: unknown) => console.error("loyalty_pin_reset_failed", error instanceof Error ? error.name : "unknown"));
  const later = pagerBackground(() => c.executionCtx);
  if (later) later(work); else await work;
  return c.json({ sent: true, resendAfterSeconds: RESET_RESEND_SECONDS, validMinutes: RESET_CODE_MINUTES });
});

// The emailed code sets a new PIN.
router.post("/api/loyalty/pin/:slug/reset", async (c) => {
  const call = await guest(c, z.object({ ...who, code: z.string().max(12), pin: pinText }).strict().refine(one));
  if (call instanceof Response) return call;
  const { body, shop, phoneSecret } = call;
  const pin = newPin(body.pin), key = await cardKey(call, body);
  if (!key) return c.json({ state: "none" }, 404);
  await resetPin(c.env.DB, phoneSecret, shop.businessId, key, asciiDigits(body.code).trim(), pin, new Date());
  return c.json({ saved: true });
});

// The customer's answer to a cashier's request for the gift on their order: { orderId, pin } or { orderId, decline: true }, from
// the phone that sent the order (its order cookie, routes/pager.ts).
const orderId = z.string().regex(/^[0-9a-f-]{36}$/);
router.post("/api/loyalty/pin/:slug/use", async (c) => {
  const call = await guest(c, z.union([z.object({ orderId, pin: pinText }).strict(), z.object({ orderId, decline: z.literal(true) }).strict()]));
  if (call instanceof Response) return call;
  const { body, shop, phoneSecret, cardSecret } = call, phone = guestPhone(c);
  const place = { db: c.env.DB, orders: orderBook(c.env, shop.pageId), books: (pageId: string) => orderBook(c.env, pageId), secret: () => cardSecret,
    businessId: shop.businessId, pageId: shop.pageId, now: new Date() };
  const answer = await answerAsk(place, body.orderId, phone ? await deviceKey(shop.pageId, phone, "") : "", "pin" in body ? { pin: typedPin(body.pin), phoneSecret } : { decline: true });
  if (!answer.ok) return c.json({ error: answer.error }, answer.error === "not_found" ? 404 : answer.error === "gift_failed" ? 503 : 409);
  if ("declined" in answer) return c.json({ declined: true });
  const { state, gift, totalMinor, currency } = answer.applied;
  return c.json({ applied: true, state, gift, totalMinor, currency });
});

/** The manager's and the owner's clear: the card by the customer's number. */
async function clearByNumber(context: OwnerContext, by: { by: string; role: "manager" | "owner"; actorId: string }) {
  context.header("cache-control", "private, no-store");
  const body = await input(context, z.object({ phone }).strict());
  const businessId = context.req.param("businessId") ?? "", number = normalizePhone(body.phone);
  if (!number) throw new DomainError("invalid_phone", 422);
  await clearPin(context.env.DB, { businessId, key: await phoneKey(loyaltyPhoneSecret(context.env), businessId, number), ...by }, new Date());
  return context.json({ cleared: true, setWithinMinutes: MANAGER_ALLOW_MINUTES });
}

// A signed-in counter manager, not a cashier.
router.post("/owner/businesses/:businessId/pages/:pageId/counter/pin-reset", async (context) => {
  const denied = await requireCounter(context, "loyalty");
  if (denied) return denied;
  const lock = context.get("counterLock")!;
  if (!signedManager(lock)) return context.json({ error: "manager_required" }, 403);
  return clearByNumber(context, { by: lock.cashierName!, role: "manager", actorId: lock.cashierId! });
});

router.post("/owner/businesses/:businessId/pages/:pageId/loyalty/pin-reset", async (context) => {
  const denied = (await authorizeBranch(context, "loyalty")) ?? (await requireBusinessOwner(context));
  if (denied) return denied;
  return clearByNumber(context, { by: "Owner", role: "owner", actorId: context.get("ownerActor")!.identityId });
});

export default router;

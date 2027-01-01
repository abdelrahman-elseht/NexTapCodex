// Owns the owner's loyalty and cashier-mode settings routes: the program, cashiers and their PINs, phones in cashier mode
// (turning this phone on, turning another off), choosing what to keep after a move below tier 3 (keep-staff), the daily
// view, removing a guest's card on request, and the owner app's one-tap order stamp and private card link. A phone in
// cashier mode cannot reach these (routes/owner-counter.ts gate). Rules live in domain/loyalty.ts and domain/counter.ts.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { createCashier, createLock, listCashiers, listLocks, revokeLock, updateCashier } from "../domain/counter";
import { keepWithinPlan, staffOverPlan } from "../domain/staff-plan-keep";
import { getProgram, loyaltySummary, pageTimezone, removeCard, setStampCount, type StampActor } from "../domain/loyalty";
import { guestCardRequest, moveCardRequest } from "./owner-loyalty-move";
import { claimOrderByPhone, createCardLink, MAX_GROUP_MEMBERS, stampGroupLater, stampOrder } from "../domain/loyalty-guest";
import { confirmWithStamp, orderStampKey, undoOrderStamp } from "../domain/loyalty-confirm";
import { giftForSaving, readGift, validateGift } from "../domain/loyalty-gift";
import { settleBeforeStamp, settleConfirmed } from "../domain/loyalty-gift-settle";
import { saveProgram } from "../domain/loyalty-program-save";
import { COOLDOWN_MINUTES, STAMPS_NEEDED } from "../domain/loyalty-program-limits";
import { orderBook } from "../domain/order-book";
import { pageAddress, publicPageUrl } from "../domain/public-page-url";
import { cardPhone, loyaltyCardSecret, loyaltyPhoneSecret, normalizePhone, normalizePin, phoneKey } from "../domain/loyalty-keys";
import { DomainError } from "../domain/errors";
import { MAX_MIN_ORDER_MINOR } from "../domain/loyalty-minimum";
import { authorizeBranch, branchAccess } from "./owner-pager";
import { tierHasFeature, type PlanFeature } from "../domain/entitlements";
import { formatTableList, parseTableList } from "../domain/pager-tables";
import { pagerTableCount } from "../domain/pager-subscriptions";
import { input, ownerOrGrant, requireBusinessOwner, type OwnerContext } from "./owner-route-helpers";
import { setCounterCookie } from "./owner-counter";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId/loyalty";
const router = new Hono<App>();
const oneLine = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}]+$/u);
const lineText = z.string().trim().max(80).regex(/^[^\p{Cc}]*$/u);
const pinInput = z.string().max(12).transform((value, ctx) => {
  const pin = normalizePin(value);
  if (!pin) { ctx.addIssue({ code: "custom", message: "invalid_pin" }); return z.NEVER; }
  return pin;
});
const role = z.enum(["cashier", "manager"]);
// A waiter's tables as typed ("1-5, 8"); empty or null: every table (a cashier).
const tablesInput = z.string().max(600).nullable().optional();
async function staffTables(context: OwnerContext, raw: string | null | undefined): Promise<string | null | undefined> {
  if (raw === undefined) return undefined;
  if (raw === null || raw.trim() === "") return null;
  const parsed = parseTableList(raw, await pagerTableCount(context.env.DB, context.req.param("pageId") ?? ""));
  if (!parsed.ok) throw new DomainError(parsed.error === "out_of_range" ? "tables_out_of_range" : "tables_invalid", 422);
  return formatTableList(parsed.tables);
}
const businessOf = (context: { req: { param(name: string): string | undefined } }) => context.req.param("businessId") ?? "";
/** Cashier PINs, other phones' cashier mode and removing a guest's card are the owner's alone; a collaborator with page
 * access can still read the settings, stamp orders and send card links. The program and fixing a guest's count are the
 * owner's or a collaborator's the owner gave "loyalty:manage" (owner, Dec 19; authorizeLoyaltyManager). */
// Loyalty is tier 3 (domain/entitlements.ts). One cashier PIN phone comes with tier 2; more staff, tables and phones are tier 3.
const requireOwnerOnlyAnyTier = async (context: OwnerContext) => (await authorizeBranch(context)) ?? requireBusinessOwner(context);
const authorizeOwnerOnly = async (context: OwnerContext, feature: PlanFeature = "loyalty") => (await authorizeBranch(context, feature)) ?? requireBusinessOwner(context);
async function authorizeLoyaltyManager(context: OwnerContext): Promise<{ denied: Response } | { role: "owner" | "collaborator" }> {
  const denied = await authorizeBranch(context, "loyalty");
  return denied ? { denied } : ownerOrGrant(context, "loyalty:manage");
}
/** Cashier PINs and the counter phone start at tier 2 (cashierRing): one cashier, one manager and one phone, no waiter tables;
 *  tier 3 staff extras lift those limits (domain/counter.ts BASIC_STAFF). `basic` is true below tier 3. */
async function staffAccess(context: OwnerContext, ownerOnly: boolean): Promise<{ denied: Response } | { basic: boolean }> {
  const access = await branchAccess(context, "cashierRing");
  if ("denied" in access) return access;
  const denied = ownerOnly ? await requireBusinessOwner(context) : null;
  return denied ? { denied } : { basic: !tierHasFeature(access.planTier, "staffExtras") };
}

router.get(owner + "/settings", async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const businessId = businessOf(context);
  const [{ giftId, ...program }, cashiers, phones] = await Promise.all([getProgram(context.env.DB, businessId), listCashiers(context.env.DB, businessId), listLocks(context.env.DB, businessId)]);
  // The café's time zone only while someone is locked by wrong PINs, to say until when: one more read, then only.
  const locked = cashiers.some((cashier) => cashier.lockedUntil && Date.parse(cashier.lockedUntil) > Date.now());
  // beside the program, not in it: an older owner app sends the whole program back, and nothing it does not know is accepted
  const gift = await readGift(context.env.DB, businessId, giftId);
  return context.json({ program, gift: gift?.gift ?? null, cashiers, phones, ...(locked ? { timezone: await pageTimezone(context.env.DB, context.req.param("pageId") ?? "") } : {}) });
});

router.put(owner + "/settings", async (context) => {
  const access = await authorizeLoyaltyManager(context);
  if ("denied" in access) return access.denied;
  const body = await input(context, z.object({ enabled: z.boolean(), stampsNeeded: z.number().int().min(STAMPS_NEEDED.min).max(STAMPS_NEEDED.max), rewardEn: oneLine(60), rewardAr: oneLine(60),
    cooldownMinutes: z.number().int().min(COOLDOWN_MINUTES.min).max(COOLDOWN_MINUTES.max), cashierDailyCap: z.number().int().min(1).max(9999),
    undoMinutes: z.number().int().min(1).max(120).optional(),
    // the smallest order that earns a stamp, minor units of the page's currency, 0 off; an older owner app sends none (kept)
    minOrderMinor: z.number().int().min(0).max(MAX_MIN_ORDER_MINOR).optional(),
    // the line under the guest's optional number at checkout: the program's default text, the owner's own (both languages), or none
    lineMode: z.enum(["default", "custom", "off"]).default("default"), lineEn: lineText.default(""), lineAr: lineText.default(""),
    // a group order (guests' items sent by QR to one phone): stamp only the guest who placed it, or each guest who added a number too
    groupStamps: z.enum(["owner", "members"]).default("owner"),
    // what the gift does on an order (domain/loyalty-gift.ts); an older owner app sends none
    gift: z.unknown().optional(),
    // older owner apps send how lowering treats cards; ignored since Dec 15 (see below)
    existingCards: z.enum(["reward", "cap"]).default("reward") }).strict()
    .refine((program) => program.lineMode !== "custom" || (program.lineEn !== "" && program.lineAr !== ""), { path: ["lineEn"], message: "required" }));
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- sent by older owner apps, ignored (see below)
  const { existingCards, undoMinutes, minOrderMinor, gift: asked, ...rest } = body;
  const before = await getProgram(context.env.DB, businessOf(context));
  // an older owner app sends no undoMinutes: the saved value stays
  const program = { ...rest, undoMinutes: undoMinutes ?? before.undoMinutes, minOrderMinor: minOrderMinor ?? before.minOrderMinor };
  const gift = asked === undefined ? undefined : await giftForSaving(context.env.DB, context.req.param("pageId") ?? "", validateGift(asked));
  const { giftId, ...saved } = await saveProgram(context.env.DB, businessOf(context), program, new Date().toISOString(),
    { actor: { identityId: context.get("ownerActor")!.identityId, role: access.role }, before }, gift);
  // A change of the stamps needed rewrites no card: each card moves to the new number at its next real stamp, keeping its
  // free items and carrying its progress, so a guest past a lowered number gets the free item with that stamp (owner,
  // Dec 15, job 7 item 12; domain/loyalty-target.ts). existingCards is still accepted from older owner apps and ignored.
  return context.json({ program: saved, gift: (await readGift(context.env.DB, businessOf(context), giftId))?.gift ?? null });
});

router.post(owner + "/cashiers", async (context) => {
  const access = await staffAccess(context, true);
  if ("denied" in access) return access.denied;
  const { tables, ...body } = await input(context, z.object({ name: oneLine(40), role, pin: pinInput, tables: tablesInput }).strict());
  const id = await createCashier(context.env.DB, businessOf(context), { ...body, tables: (await staffTables(context, tables)) ?? null }, new Date().toISOString(), access.basic);
  return context.json({ id }, 201);
});

router.patch(owner + "/cashiers/:cashierId", async (context) => {
  const access = await staffAccess(context, true);
  if ("denied" in access) return access.denied;
  const { tables, ...body } = await input(context, z.object({ name: oneLine(40).optional(), role: role.optional(), pin: pinInput.optional(), active: z.boolean().optional(), tables: tablesInput }).strict());
  const typed = await staffTables(context, tables);
  await updateCashier(context.env.DB, businessOf(context), context.req.param("cashierId") ?? "", { ...body, ...(typed === undefined ? {} : { tables: typed }) }, new Date().toISOString(), access.basic);
  return context.json({ updated: true });
});

// Puts the phone making this request into cashier mode for this page.
router.post(owner + "/counter-phones", async (context) => {
  const access = await staffAccess(context, false);
  if ("denied" in access) return access.denied;
  const body = await input(context, z.object({ label: oneLine(40).nullable() }).strict());
  const lock = await createLock(context.env.DB, { businessId: businessOf(context), pageId: context.req.param("pageId") ?? "",
    identityId: context.get("ownerActor")!.identityId, label: body.label }, new Date().toISOString(), access.basic);
  setCounterCookie(context, lock.token);
  return context.json({ id: lock.id }, 201);
});

// Turns cashier mode off on another phone (for example when a manager PIN is forgotten).
router.delete(owner + "/counter-phones/:lockId", async (context) => {
  const denied = await requireOwnerOnlyAnyTier(context);
  if (denied) return denied;
  if (!await revokeLock(context.env.DB, businessOf(context), context.req.param("lockId") ?? "", new Date().toISOString())) return context.notFound();
  return context.body(null, 204);
});

/** Choosing what to keep after a move below tier 3 is the owner's, on any tier (it only removes), like turning a phone off. */
async function keepAccess(context: OwnerContext): Promise<{ denied: Response } | { basic: boolean }> {
  const access = await branchAccess(context);
  if ("denied" in access) return access;
  const denied = await requireBusinessOwner(context);
  return denied ? { denied } : { basic: !tierHasFeature(access.planTier, "staffExtras") };
}

// The counter phones, cashiers, managers and this page's connected phones, and whether the business is over its plan's
// staff limits (the owner app's "Choose what to keep" card; domain/staff-plan-keep.ts).
router.get(owner + "/keep-staff", async (context) => {
  const access = await keepAccess(context);
  if ("denied" in access) return access.denied;
  return context.json(await staffOverPlan(context.env.DB, businessOf(context), context.req.param("pageId") ?? "", access.basic));
});

// Keeps the chosen ids and removes the rest of each list over the plan, in one batch.
router.post(owner + "/keep-staff", async (context) => {
  const access = await keepAccess(context);
  if ("denied" in access) return access.denied;
  const ids = z.array(z.string().min(1).max(64)).max(100);
  const body = await input(context, z.object({ counterPhones: ids, staff: ids, devices: ids }).strict());
  return context.json(await keepWithinPlan(context.env.DB, { businessId: businessOf(context), pageId: context.req.param("pageId") ?? "" }, body, new Date().toISOString(), access.basic));
});

router.get(owner + "/summary", async (context) => {
  const denied = await authorizeBranch(context, "loyalty");
  if (denied) return denied;
  // The daily totals are kept 400 days (domain/loyalty-history.ts).
  const days = z.coerce.number().int().min(1).max(400).catch(30).parse(context.req.query("days") ?? 30);
  return context.json(await loyaltySummary(context.env.DB, businessOf(context), context.req.param("pageId") ?? "", days, new Date()));
});

// A guest asked to be removed: their card, stamps and history are deleted.
router.post(owner + "/remove-guest", async (context) => {
  const denied = await authorizeOwnerOnly(context);
  if (denied) return denied;
  const body = await input(context, z.object({ phone: z.string().min(1).max(40) }).strict());
  const phone = normalizePhone(body.phone);
  if (!phone) throw new DomainError("invalid_phone", 422);
  const removed = await removeCard(context.env.DB, businessOf(context), await phoneKey(loyaltyPhoneSecret(context.env), businessOf(context), phone));
  return removed ? context.json({ removed: true }) : context.json({ error: "card_not_found" }, 404);
});

router.post(owner + "/guest-card", async (context) => (await authorizeBranch(context, "loyalty")) ?? guestCardRequest(context));

// A guest changed number: their card moves to it (domain/loyalty-move.ts). The owner's alone.
router.post(owner + "/move-card", async (context) => (await authorizeOwnerOnly(context)) ?? moveCardRequest(context));

router.post(owner + "/fix-count", async (context) => {
  const access = await authorizeLoyaltyManager(context);
  if ("denied" in access) return access.denied;
  // from: the count the screen showed; a card that changed since is refused (card_changed) and left as it is.
  const body = await input(context, z.object({ phone: z.string().min(1).max(40), stamps: z.number().int().min(0).max(200), from: z.number().int().min(0).optional() }).strict());
  const phone = normalizePhone(body.phone);
  if (!phone) throw new DomainError("invalid_phone", 422);
  const businessId = businessOf(context);
  const result = await setStampCount(context.env.DB, { businessId, key: await phoneKey(loyaltyPhoneSecret(context.env), businessId, phone),
    stamps: body.stamps, from: body.from, actor: context.get("ownerActor")!.identityId, role: access.role }, new Date());
  return context.json({ before: result.before, after: result.after });
});

// One-tap stamp from an order card in the owner app (no cashier signed in: the stamp is recorded as "Owner app"). It also
// marks the order done.
router.post(owner + "/orders/:orderId/stamp", async (context) => {
  const denied = await authorizeBranch(context, "loyalty");
  if (denied) return denied;
  // A table order has no number: staff type the guest's WhatsApp number (`phone`) and the order's name goes on a new card.
  const body = await input(context, z.object({ idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/), phone: z.string().min(1).max(40).optional(),
    firstName: z.string().trim().min(1).max(40).regex(/^[^\p{Cc}]+$/u).optional(), group: z.number().int().min(0).max(MAX_GROUP_MEMBERS).optional(),
    // staff confirmed the bill reached the owner's minimum, for an order with no server total (domain/loyalty-minimum.ts)
    meetsMinimum: z.boolean().optional() }).strict());
  const orderId = context.req.param("orderId") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return context.notFound();
  if (body.phone) await claimTypedNumber(context, ownerApp(context), orderId, body.phone, body.firstName);
  return context.json(await stampRequest(context, ownerApp(context), orderId, body), 201);
});

// Undo of an order's stamp, and the group guests a Confirm left out (domain/loyalty-confirm.ts, loyalty-guest.ts).
router.post(owner + "/orders/:orderId{[0-9a-f-]{36}}/undo-stamp", async (context) => {
  const denied = await authorizeBranch(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, undoStampInput);
  const at = ownerApp(context);
  return context.json(await undoOrderStamp(context.env.DB, orderBook(context.env, at.pageId), at, context.req.param("orderId") ?? "", body.eventId, new Date()));
});
router.post(owner + "/orders/:orderId{[0-9a-f-]{36}}/stamp-group", async (context) => {
  const denied = await authorizeBranch(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, stampGroupInput);
  const actor = ownerApp(context), orderId = context.req.param("orderId") ?? "";
  return context.json({ groupStamped: await stampGroupLater(context.env.DB, orderBook(context.env, actor.pageId), loyaltyCardSecret(context.env), actor, orderId, orderStampKey(orderId), new Date(), body.group) }, 201);
});

// A private link to a guest's card, for the WhatsApp message with their count (owner app order card).
router.post(owner + "/card-link", async (context) => {
  const denied = await authorizeBranch(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.object({ phone: z.string().min(1).max(40) }).strict());
  return context.json(await cardLink(context, body.phone), 201);
});

/** The private card link for the guest with this number on this page (a signed token: no write); shared with the cashier routes. */
export async function cardLink(context: OwnerContext, rawPhone: string): Promise<{ token: string; url: string | null }> {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new DomainError("invalid_phone", 422);
  const businessId = businessOf(context);
  const token = await createCardLink(context.env.DB, loyaltyCardSecret(context.env), businessId, await phoneKey(loyaltyPhoneSecret(context.env), businessId, phone));
  return { token, url: await publicPageUrl(context.env, businessId, context.req.param("pageId") ?? "") };
}

/** A stamp from the owner app: no cashier signed in, so no daily cap. */
const ownerApp = (context: OwnerContext) => ({ businessId: businessOf(context), pageId: context.req.param("pageId") ?? "", cashierId: null, cashierName: "Owner app" });
export const undoStampInput = z.object({ eventId: z.string().uuid() }).strict();
export const stampGroupInput = z.object({ group: z.number().int().min(1).max(MAX_GROUP_MEMBERS) }).strict();

/** What Confirm sends to stamp the order's card in the same request: a typed number for a table order without one, the group
 * guests stamped with it, and staff's word that the bill reached the owner's minimum. */
export const confirmStampInput = z.object({ phone: z.string().min(1).max(40).optional(), firstName: z.string().trim().min(1).max(40).regex(/^[^\p{Cc}]+$/u).optional(),
  group: z.number().int().min(0).max(MAX_GROUP_MEMBERS).optional(), meetsMinimum: z.boolean().optional() }).strict();

/** Puts the number staff typed on a table order without one. Throws invalid_phone, or when the loyalty secret is missing. */
export async function claimTypedNumber(context: OwnerContext, at: { businessId: string; pageId: string }, orderId: string, rawPhone: string, firstName: string | undefined): Promise<void> {
  const phone = cardPhone(rawPhone);
  if (!phone) throw new DomainError("invalid_phone", 422);
  await claimOrderByPhone(context.env.DB, orderBook(context.env, at.pageId), { orderId, businessId: at.businessId, key: await phoneKey(loyaltyPhoneSecret(context.env), at.businessId, phone),
    last3: phone.slice(-3), firstName: firstName?.split(/\s+/)[0]?.slice(0, 40) ?? null }, new Date());
}

/** The one-tap stamp of both staff routes: the gift the order uses first, then its stamp. */
export async function stampRequest(context: OwnerContext, actor: StampActor, orderId: string, asked: { idempotencyKey: string; group?: number | undefined; meetsMinimum?: boolean | undefined }) {
  const orders = orderBook(context.env, actor.pageId), secret = loyaltyCardSecret(context.env);
  const gift = await settleBeforeStamp(context.env.DB, orders, () => secret, actor, orderId, new Date());
  const result = await stampOrder(context.env.DB, orders, secret, actor, orderId, asked.idempotencyKey, new Date(), asked.group ?? 0, asked.meetsMinimum === true);
  return { ...await orderStampAnswer(context, result), ...(gift ? { gift } : {}) };
}

/** Confirm with a stamp, as both staff routes answer it: 200 { already?, gift?, stamp }, 404 for an unknown order. `refused`: why this
 * phone may not stamp (its plan, or no cashier signed in); the order still confirms. */
export async function confirmAnswer(context: OwnerContext, orderId: string, by: string, actor: StampActor, stamp: z.infer<typeof confirmStampInput>, refused: string | null = null): Promise<Response> {
  const orders = orderBook(context.env, actor.pageId);
  if (refused) {
    const mark = await orders.mark(orderId, "done", by);
    const gift = await settleConfirmed(context.env.DB, orders, () => loyaltyCardSecret(context.env), { ...actor, cashierName: actor.cashierName || by }, orderId, mark, new Date());
    return mark.ok ? context.json({ ...("already" in mark ? { already: mark.already } : {}), ...(gift ? { gift } : {}), stamp: { ok: false, error: refused } }) : context.notFound();
  }
  // One guest's card link address comes with the stamp's own reads (loyalty-order-stamp.ts). A group's is read while its
  // stamps are written, so the answer waits for one of them only.
  const pageUrl = stamp.group ? publicPageUrl(context.env, businessOf(context), context.req.param("pageId") ?? "") : undefined;
  pageUrl?.catch(() => undefined);
  const answer = await confirmWithStamp(context.env.DB, orders, orderId, by, { actor, secret: () => loyaltyCardSecret(context.env), group: stamp.group ?? 0, meetsMinimum: stamp.meetsMinimum === true,
    claim: stamp.phone ? () => claimTypedNumber(context, actor, orderId, stamp.phone!, stamp.firstName) : undefined }, new Date());
  if (!answer.mark.ok) return context.notFound();
  return context.json({ ...("already" in answer.mark ? { already: answer.mark.already } : {}), ...(answer.gift ? { gift: answer.gift } : {}),
    ...(answer.stamp ? { stamp: answer.stamp.ok ? { ok: true, ...await orderStampAnswer(context, answer.stamp.result, pageUrl) } : answer.stamp } : {}) });
}

export default router;

/** An order stamp's answer: the card, the reward's name and the guest's card link for the WhatsApp message. */
export async function orderStampAnswer(context: OwnerContext, result: Awaited<ReturnType<typeof stampOrder>>, pageUrl?: Promise<string | null>) {
  const { shareToken, pageSlug, ...rest } = result;
  const url = pageSlug === undefined ? await (pageUrl ?? publicPageUrl(context.env, businessOf(context), context.req.param("pageId") ?? ""))
    : pageSlug === null ? null : pageAddress(context.env, pageSlug);
  return { ...rest, link: { token: shareToken, url } };
}

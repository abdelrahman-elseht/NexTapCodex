// Owns the owner's loyalty and cashier-mode settings routes: the program, cashiers and their PINs, phones in cashier mode
// (turning this phone on, turning another off), the daily view, removing a guest's card on request, and the owner app's
// one-tap order stamp and private card link. A phone in
// cashier mode cannot reach these (routes/owner-counter.ts gate). Rules live in domain/loyalty.ts and domain/counter.ts.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { createCashier, createLock, listCashiers, listLocks, revokeLock, updateCashier } from "../domain/counter";
import { capProgressAfterLowering, keepRewardsAfterRaising, getProgram, lookupCard, loyaltySummary, removeCard, saveProgram, setStampCount } from "../domain/loyalty";
import { cardRound } from "../domain/loyalty-history";
import { claimOrderByPhone, createCardLink, MAX_GROUP_MEMBERS, stampOrder } from "../domain/loyalty-guest";
import { orderBook } from "../domain/order-book";
import { publicPageUrl } from "../domain/public-page-url";
import { loyaltyCardSecret, loyaltyPhoneSecret, normalizePhone, normalizePin, phoneKey } from "../domain/loyalty-keys";
import { DomainError } from "../domain/errors";
import { authorizeBranch } from "./owner-pager";
import type { PlanFeature } from "../domain/entitlements";
import { formatTableList, parseTableList } from "../domain/pager-tables";
import { pagerTableCount } from "../domain/pager-subscriptions";
import { input, requireBusinessOwner, type OwnerContext } from "./owner-route-helpers";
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
/** The program, cashier PINs, other phones' cashier mode and guests' counts are the owner's alone; a collaborator with page
 * access can still read the settings, stamp orders and send card links. */
// Loyalty is tier 4 (domain/entitlements.ts); cashiers with PINs and cashier-mode phones are tier 4 staff extras.
const requireOwnerOnlyAnyTier = async (context: OwnerContext) => (await authorizeBranch(context)) ?? requireBusinessOwner(context);
const authorizeOwnerOnly = async (context: OwnerContext, feature: PlanFeature = "loyalty") => (await authorizeBranch(context, feature)) ?? requireBusinessOwner(context);

router.get(owner + "/settings", async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const businessId = businessOf(context);
  const [program, cashiers, phones] = await Promise.all([getProgram(context.env.DB, businessId), listCashiers(context.env.DB, businessId), listLocks(context.env.DB, businessId)]);
  return context.json({ program, cashiers, phones });
});

router.put(owner + "/settings", async (context) => {
  const denied = await authorizeOwnerOnly(context);
  if (denied) return denied;
  const body = await input(context, z.object({ enabled: z.boolean(), stampsNeeded: z.number().int().min(2).max(20), rewardEn: oneLine(60), rewardAr: oneLine(60),
    cooldownMinutes: z.number().int().min(0).max(43200), cashierDailyCap: z.number().int().min(1).max(9999),
    undoMinutes: z.number().int().min(1).max(120).optional(),
    // the line under the guest's optional number at checkout: the program's default text, the owner's own (both languages), or none
    lineMode: z.enum(["default", "custom", "off"]).default("default"), lineEn: lineText.default(""), lineAr: lineText.default(""),
    // a group order (guests' items sent by QR to one phone): stamp only the guest who placed it, or each guest who added a number too
    groupStamps: z.enum(["owner", "members"]).default("owner"),
    // Fewer stamps needed: cards already past the new count get their free item now ("reward", the default), or stop one short ("cap").
    existingCards: z.enum(["reward", "cap"]).default("reward") }).strict()
    .refine((program) => program.lineMode !== "custom" || (program.lineEn !== "" && program.lineAr !== ""), { path: ["lineEn"], message: "required" }));
  const { existingCards, undoMinutes, ...rest } = body;
  const before = await getProgram(context.env.DB, businessOf(context));
  // an older owner app sends no undoMinutes: the saved value stays
  const program = { ...rest, undoMinutes: undoMinutes ?? before.undoMinutes };
  await saveProgram(context.env.DB, businessOf(context), program, new Date().toISOString());
  if (existingCards === "cap" && program.stampsNeeded < before.stampsNeeded) {
    await capProgressAfterLowering(context.env.DB, businessOf(context), before.stampsNeeded, program.stampsNeeded, new Date().toISOString());
  }
  // More stamps needed: free items already earned are kept (owner, Dec 13).
  if (program.stampsNeeded > before.stampsNeeded) {
    await keepRewardsAfterRaising(context.env.DB, businessOf(context), before.stampsNeeded, program.stampsNeeded, new Date().toISOString());
  }
  return context.json({ program });
});

router.post(owner + "/cashiers", async (context) => {
  const denied = await authorizeOwnerOnly(context, "staffExtras");
  if (denied) return denied;
  const { tables, ...body } = await input(context, z.object({ name: oneLine(40), role, pin: pinInput, tables: tablesInput }).strict());
  const id = await createCashier(context.env.DB, businessOf(context), { ...body, tables: (await staffTables(context, tables)) ?? null }, new Date().toISOString());
  return context.json({ id }, 201);
});

router.patch(owner + "/cashiers/:cashierId", async (context) => {
  const denied = await authorizeOwnerOnly(context, "staffExtras");
  if (denied) return denied;
  const { tables, ...body } = await input(context, z.object({ name: oneLine(40).optional(), role: role.optional(), pin: pinInput.optional(), active: z.boolean().optional(), tables: tablesInput }).strict());
  const typed = await staffTables(context, tables);
  await updateCashier(context.env.DB, businessOf(context), context.req.param("cashierId") ?? "", { ...body, ...(typed === undefined ? {} : { tables: typed }) }, new Date().toISOString());
  return context.json({ updated: true });
});

// Puts the phone making this request into cashier mode for this page.
router.post(owner + "/counter-phones", async (context) => {
  const denied = await authorizeBranch(context, "staffExtras");
  if (denied) return denied;
  const body = await input(context, z.object({ label: oneLine(40).nullable() }).strict());
  const lock = await createLock(context.env.DB, { businessId: businessOf(context), pageId: context.req.param("pageId") ?? "",
    identityId: context.get("ownerActor")!.identityId, label: body.label }, new Date().toISOString());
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

router.post(owner + "/guest-card", async (context) => {
  const denied = await authorizeBranch(context, "loyalty");
  if (denied) return denied;
  const body = await input(context, z.object({ phone: z.string().min(1).max(40) }).strict());
  const phone = normalizePhone(body.phone);
  if (!phone) throw new DomainError("invalid_phone", 422);
  const businessId = businessOf(context);
  const key = await phoneKey(loyaltyPhoneSecret(context.env), businessId, phone);
  const { card } = await lookupCard(context.env.DB, businessId, key, new Date());
  if (!card) return context.json({ error: "card_not_found" }, 404);
  // The latest stamps' dates, who gave the last one, and the free items given in the last 90 days.
  const round = await cardRound(context.env.DB, businessId, key);
  return context.json({ stamps: card.stamps, rewardsReady: card.rewardsReady, stampsNeeded: card.stampsNeeded, firstName: card.firstName, last3: card.last3, ...round });
});

router.post(owner + "/fix-count", async (context) => {
  const denied = await authorizeOwnerOnly(context);
  if (denied) return denied;
  const body = await input(context, z.object({ phone: z.string().min(1).max(40), stamps: z.number().int().min(0).max(200) }).strict());
  const phone = normalizePhone(body.phone);
  if (!phone) throw new DomainError("invalid_phone", 422);
  const businessId = businessOf(context);
  const result = await setStampCount(context.env.DB, { businessId, key: await phoneKey(loyaltyPhoneSecret(context.env), businessId, phone),
    stamps: body.stamps, actor: context.get("ownerActor")!.identityId }, new Date());
  return context.json({ before: result.before, after: result.after });
});

// One-tap stamp from an order card in the owner app (no cashier signed in: the stamp is recorded as "Owner app"). It also
// marks the order done.
router.post(owner + "/orders/:orderId/stamp", async (context) => {
  const denied = await authorizeBranch(context, "loyalty");
  if (denied) return denied;
  // A table order has no number: staff type the guest's WhatsApp number (`phone`) and the order's name goes on a new card.
  const body = await input(context, z.object({ idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/), phone: z.string().min(1).max(40).optional(),
    firstName: z.string().trim().min(1).max(40).regex(/^[^\p{Cc}]+$/u).optional(), group: z.number().int().min(0).max(MAX_GROUP_MEMBERS).optional() }).strict());
  const orderId = context.req.param("orderId") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(orderId)) return context.notFound();
  if (body.phone) {
    const phone = normalizePhone(body.phone);
    if (!phone) throw new DomainError("invalid_phone", 422);
    await claimOrderByPhone(context.env.DB, orderBook(context.env, context.req.param("pageId") ?? ""), { orderId, businessId: businessOf(context),
      key: await phoneKey(loyaltyPhoneSecret(context.env), businessOf(context), phone), last3: phone.slice(-3),
      firstName: body.firstName?.split(/\s+/)[0]?.slice(0, 40) ?? null }, new Date());
  }
  const result = await stampOrder(context.env.DB, orderBook(context.env, context.req.param("pageId") ?? ""), loyaltyCardSecret(context.env), { businessId: businessOf(context), pageId: context.req.param("pageId") ?? "", cashierId: null, cashierName: "Owner app" },
    orderId, body.idempotencyKey, new Date(), body.group ?? 0);
  return context.json(await orderStampAnswer(context, result), 201);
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

export default router;

/** An order stamp's answer: the card, the reward's name and the guest's card link for the WhatsApp message. */
export async function orderStampAnswer(context: OwnerContext, result: Awaited<ReturnType<typeof stampOrder>>) {
  const { shareToken, ...rest } = result;
  return { ...rest, link: { token: shareToken, url: await publicPageUrl(context.env, businessOf(context), context.req.param("pageId") ?? "") } };
}

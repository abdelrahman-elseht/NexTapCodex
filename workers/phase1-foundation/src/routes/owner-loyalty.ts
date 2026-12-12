// Owns the owner's loyalty and cashier-mode settings routes: the program, cashiers and their PINs, phones in cashier mode
// (turning this phone on, turning another off), the daily view, and removing a guest's card on request. A phone in
// cashier mode cannot reach these (routes/owner-counter.ts gate). Rules live in domain/loyalty.ts and domain/counter.ts.
import { Hono } from "hono";
import { z } from "zod";
import type { AppVariables, Env } from "../env";
import { createCashier, createLock, listCashiers, listLocks, revokeLock, updateCashier } from "../domain/counter";
import { getProgram, loyaltySummary, removeCard, saveProgram } from "../domain/loyalty";
import { loyaltyPhoneSecret, normalizePhone, normalizePin, phoneKey } from "../domain/loyalty-keys";
import { DomainError } from "../domain/errors";
import { authorizeBranch } from "./owner-pager";
import { input } from "./owner-route-helpers";
import { setCounterCookie } from "./owner-counter";

type App = { Bindings: Env; Variables: AppVariables };
const owner = "/owner/businesses/:businessId/pages/:pageId/loyalty";
const router = new Hono<App>();
const oneLine = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}]+$/u);
const pinInput = z.string().max(12).transform((value, ctx) => {
  const pin = normalizePin(value);
  if (!pin) { ctx.addIssue({ code: "custom", message: "invalid_pin" }); return z.NEVER; }
  return pin;
});
const role = z.enum(["cashier", "manager"]);
const businessOf = (context: { req: { param(name: string): string | undefined } }) => context.req.param("businessId") ?? "";

router.get(owner + "/settings", async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const businessId = businessOf(context);
  const [program, cashiers, phones] = await Promise.all([getProgram(context.env.DB, businessId), listCashiers(context.env.DB, businessId), listLocks(context.env.DB, businessId)]);
  return context.json({ program, cashiers, phones });
});

router.put(owner + "/settings", async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const body = await input(context, z.object({ enabled: z.boolean(), stampsNeeded: z.number().int().min(2).max(20), rewardEn: oneLine(60), rewardAr: oneLine(60),
    cooldownMinutes: z.number().int().min(0).max(1440), cashierDailyCap: z.number().int().min(1).max(2000) }).strict());
  await saveProgram(context.env.DB, businessOf(context), body, new Date().toISOString());
  return context.json({ program: body });
});

router.post(owner + "/cashiers", async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const body = await input(context, z.object({ name: oneLine(40), role, pin: pinInput }).strict());
  const id = await createCashier(context.env.DB, businessOf(context), body, new Date().toISOString());
  return context.json({ id }, 201);
});

router.patch(owner + "/cashiers/:cashierId", async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const body = await input(context, z.object({ name: oneLine(40).optional(), role: role.optional(), pin: pinInput.optional(), active: z.boolean().optional() }).strict());
  await updateCashier(context.env.DB, businessOf(context), context.req.param("cashierId") ?? "", body, new Date().toISOString());
  return context.json({ updated: true });
});

// Puts the phone making this request into cashier mode for this page.
router.post(owner + "/counter-phones", async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const body = await input(context, z.object({ label: oneLine(40).nullable() }).strict());
  const lock = await createLock(context.env.DB, { businessId: businessOf(context), pageId: context.req.param("pageId") ?? "",
    identityId: context.get("ownerActor")!.identityId, label: body.label }, new Date().toISOString());
  setCounterCookie(context, lock.token);
  return context.json({ id: lock.id }, 201);
});

// Turns cashier mode off on another phone (for example when a manager PIN is forgotten).
router.delete(owner + "/counter-phones/:lockId", async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  if (!await revokeLock(context.env.DB, businessOf(context), context.req.param("lockId") ?? "", new Date().toISOString())) return context.notFound();
  return context.body(null, 204);
});

router.get(owner + "/summary", async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const days = z.coerce.number().int().min(1).max(90).catch(30).parse(context.req.query("days") ?? 30);
  return context.json(await loyaltySummary(context.env.DB, businessOf(context), context.req.param("pageId") ?? "", days, new Date()));
});

// A guest asked to be removed: their card, stamps and history are deleted.
router.post(owner + "/remove-guest", async (context) => {
  const denied = await authorizeBranch(context);
  if (denied) return denied;
  const body = await input(context, z.object({ phone: z.string().min(1).max(40) }).strict());
  const phone = normalizePhone(body.phone);
  if (!phone) throw new DomainError("invalid_phone", 422);
  const removed = await removeCard(context.env.DB, businessOf(context), await phoneKey(loyaltyPhoneSecret(context.env), businessOf(context), phone));
  return removed ? context.json({ removed: true }) : context.json({ error: "card_not_found" }, 404);
});

export default router;

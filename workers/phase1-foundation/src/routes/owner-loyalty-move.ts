// Owns the guest card the owner app looks up by number, and its "Move to a new number" request (rules in
// domain/loyalty-move.ts). Mounted by owner-loyalty.ts, which authorizes both (the move is the business owner's only); a
// phone in cashier mode cannot reach them (routes/owner-counter.ts gate).
import { z } from "zod";
import { DomainError } from "../domain/errors";
import { lookupCard, pageTimezone } from "../domain/loyalty";
import { cardRound } from "../domain/loyalty-history";
import { loyaltyPhoneSecret, normalizePhone, phoneKey } from "../domain/loyalty-keys";
import { cardFacts, moveCard } from "../domain/loyalty-move";
import { input, type OwnerContext } from "./owner-route-helpers";

const count = z.number().int().min(0).max(100_000);
const body = z.object({ from: z.string().min(1).max(40), to: z.string().min(1).max(40),
  seen: z.object({ cardId: z.string().min(1).max(64), stamps: count, rewardsRedeemed: count, lastStampAt: z.string().max(40).nullable() }).strict(),
  into: z.object({ cardId: z.string().min(1).max(64), stamps: count, rewardsRedeemed: count }).strict().optional() }).strict();

export async function guestCardRequest(context: OwnerContext): Promise<Response> {
  const asked = await input(context, z.object({ phone: z.string().min(1).max(40) }).strict());
  const phone = normalizePhone(asked.phone);
  if (!phone) throw new DomainError("invalid_phone", 422);
  const businessId = context.req.param("businessId") ?? "";
  const key = await phoneKey(loyaltyPhoneSecret(context.env), businessId, phone);
  const { card } = await lookupCard(context.env.DB, businessId, key, new Date());
  if (!card) return context.json({ error: "card_not_found" }, 404);
  // The latest stamps' dates, who gave the last one, the free items given in the last 90 days, the cafe's time zone for
  // those times, and what a move of this card is conditional on.
  const [round, facts, timezone] = await Promise.all([cardRound(context.env.DB, businessId, key), cardFacts(context.env.DB, businessId, key),
    pageTimezone(context.env.DB, context.req.param("pageId") ?? "")]);
  return context.json({ stamps: card.stamps, rewardsReady: card.rewardsReady, stampsNeeded: card.stampsNeeded, firstName: card.firstName, last3: card.last3, timezone, ...facts, ...round });
}

export async function moveCardRequest(context: OwnerContext): Promise<Response> {
  const asked = await input(context, body);
  const from = normalizePhone(asked.from), to = normalizePhone(asked.to);
  if (!from || !to) throw new DomainError("invalid_phone", 422);
  const businessId = context.req.param("businessId") ?? "";
  const secret = loyaltyPhoneSecret(context.env);
  return context.json(await moveCard(context.env.DB, { businessId, actor: context.get("ownerActor")!.identityId,
    fromKey: await phoneKey(secret, businessId, from), toKey: await phoneKey(secret, businessId, to), toLast3: to.slice(-3),
    seen: asked.seen, into: asked.into }, new Date()));
}

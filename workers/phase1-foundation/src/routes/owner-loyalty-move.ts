// Owns the owner app's "Move to a new number" request (rules in domain/loyalty-move.ts). Mounted by owner-loyalty.ts for the
// business owner only; a phone in cashier mode cannot reach it (routes/owner-counter.ts gate).
import { z } from "zod";
import { DomainError } from "../domain/errors";
import { loyaltyPhoneSecret, normalizePhone, phoneKey } from "../domain/loyalty-keys";
import { moveCard } from "../domain/loyalty-move";
import { input, type OwnerContext } from "./owner-route-helpers";

const count = z.number().int().min(0).max(100_000);
const body = z.object({ from: z.string().min(1).max(40), to: z.string().min(1).max(40),
  seen: z.object({ cardId: z.string().min(1).max(64), stamps: count, rewardsRedeemed: count, lastStampAt: z.string().max(40).nullable() }).strict(),
  into: z.object({ cardId: z.string().min(1).max(64), stamps: count, rewardsRedeemed: count }).strict().optional() }).strict();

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

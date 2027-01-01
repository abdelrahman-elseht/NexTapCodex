// Owns reading the loyalty settings as the bot changes them, the confirmed write and its Undo, both through
// confirmed-change.ts and the owner app's own save (domain/loyalty-program-save.ts) with the permission and plan of its
// settings route (routes/owner-loyalty.ts). Excludes what the owner asked for and the questions (loyalty.ts).
import { requireFeature } from "../domain/entitlements";
import { DomainError } from "../domain/errors";
import { getProgram, type LoyaltyProgram } from "../domain/loyalty";
import { giftForSaving, readGift, validateGift, type GiftInput, type SavedGift } from "../domain/loyalty-gift";
import { saveProgram } from "../domain/loyalty-program-save";
import { operatingPagePlan } from "../domain/operating-pages";
import type { ActionContext } from "./chat";
import { runLiveChange, undoLiveChange } from "./confirmed-change";
import { loyaltyText } from "./loyalty-texts";

export const LOYALTY_CHANGED = "telegram.loyalty.change";
/** The settings route: page editing, then the owner or a collaborator given the loyalty program. */
export const LOYALTY_CAPABILITIES = ["page:edit", "loyalty:manage"] as const;

/** The program with its gift beside it: a gift's row id changes when the same gift is saved again, what it does does not. */
export interface LoyaltySettings { program: LoyaltyProgram; gift: SavedGift }

export async function readSettings(ctx: ActionContext): Promise<LoyaltySettings> {
  const program = await getProgram(ctx.db, ctx.person.businessId);
  return { program, gift: (await readGift(ctx.db, ctx.person.businessId, program.giftId))?.gift ?? { v: 1, kind: "text" } };
}

const same = (one: LoyaltySettings, other: LoyaltySettings) => {
  const keys = new Set([...Object.keys(one.program), ...Object.keys(other.program)] as Array<keyof LoyaltyProgram>);
  keys.delete("giftId");
  return [...keys].every((key) => one.program[key] === other.program[key]) && JSON.stringify(one.gift) === JSON.stringify(other.gift);
};

async function save(ctx: ActionContext, before: LoyaltySettings, program: LoyaltyProgram, gift?: SavedGift): Promise<void> {
  const plan = await operatingPagePlan(ctx.db, ctx.person);
  if (!plan) throw new DomainError("page_not_operating", 404);
  requireFeature(plan.planTier, "loyalty");
  await saveProgram(ctx.db, ctx.person.businessId, program, ctx.now.toISOString(), { before: before.program, onlyOver: true,
    actor: { identityId: ctx.person.actor.identityId, role: ctx.person.membershipKind === "owner" ? "owner" : "collaborator" } }, gift);
}

const REFUSALS = { feature_not_entitled: loyaltyText.notInPlan, page_not_operating: loyaltyText.notOperating };

/** `gift`: only when the prize itself changes. */
export const changeLoyalty = (ctx: ActionContext, before: LoyaltySettings, program: LoyaltyProgram, gift: GiftInput | undefined, done: string) => runLiveChange(ctx, {
  operation: LOYALTY_CHANGED, entityType: "loyalty_program", capabilities: LOYALTY_CAPABILITIES, done, refusals: REFUSALS,
  write: async () => {
    await save(ctx, before, program, gift && await giftForSaving(ctx.db, ctx.person.pageId, validateGift(gift)));
    return { entityId: ctx.person.businessId, recorded: { before, after: await readSettings(ctx) } };
  },
});

/** Puts every setting back from the audit row, while they are still all as that change left them. */
export async function undoLoyalty(ctx: ActionContext, row: { id: string; metadata_json: string }): Promise<void> {
  const { before, after } = JSON.parse(row.metadata_json) as Record<"before" | "after", LoyaltySettings>;
  await undoLiveChange(ctx, row.id, {
    capabilities: LOYALTY_CAPABILITIES, done: loyaltyText.undone, refusals: { ...REFUSALS, program_changed: loyaltyText.changedSince },
    write: async () => {
      const now = await readSettings(ctx);
      if (!same(now, after)) throw new DomainError("program_changed", 409);
      await save(ctx, now, before.program, before.gift);
    },
  });
}

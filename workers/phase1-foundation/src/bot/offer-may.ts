// Owns whether the linked person may make or end an offer, asked before the conversation starts so nobody is shown a yes that is then refused. The
// write checks the same again (confirmed-change.ts). Excludes the plan and the offers themselves.
import { PAGE_CHANGE } from "./confirmed-change";
import type { ActionContext } from "./chat";
import { botMay } from "./links";
import { timedOfferCapabilities } from "./timed-offer-write";

/** "deal": a checkout offer, which changes the page; "timed": an offer on an item or a meal. Not known yet: what both need. */
export async function mayOffer(ctx: ActionContext, kind?: "deal" | "timed"): Promise<boolean> {
  const needed = kind === "deal" ? PAGE_CHANGE : kind === "timed" ? await timedOfferCapabilities(ctx) : ["page:publish"];
  for (const capability of needed) if (!await botMay(ctx.db, ctx.person, capability)) return false;
  return true;
}

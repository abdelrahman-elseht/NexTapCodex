// Owns the conversation that suggests offers: the ideas with their reasons, a button for each one this person may make, and
// what a press starts: the normal offer conversation with that idea filled in, which shows it in full before a yes. Nothing is
// written here. Excludes the ideas (offer-ideas-read.ts), their words and the offer's own steps (offers.ts, timed-offer-chat.ts).
import { shiftDay } from "../domain/cafe-day";
import { getBusinessEntitlements } from "../domain/entitlements";
import type { OfferIdea } from "../domain/offer-ideas";
import { ask, cleared, reply, type ActionContext, type Choice } from "./chat";
import { botMay } from "./links";
import { asksForIdeas } from "./offer-ideas-ask";
import { readOfferIdeas } from "./offer-ideas-read";
import { ideaText, offerIdeasLines, offerIdeasText as words } from "./offer-ideas-texts";
import { readCafeDay } from "./report-numbers";
import type { OfferDraft, SessionState } from "./session";
import { botText, offerText, reportText } from "./texts";
import { timedOfferCapabilities } from "./timed-offer-write";

/** A meal has no end of its own in the suggestion: a week, as the other item offers. */
const MEAL_DAYS = 7;

/** A whole message that asks for suggestions, with no model. Null for any other message. */
export const startIdeas = async (ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> =>
  asksForIdeas(text) ? showIdeas(ctx, state) : null;

/** The suggestions now; a button only for what this person may make and publish. */
export async function showIdeas(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const done = cleared(state), say = async (text: string) => { await reply(ctx, text); return done; };
  if (!await botMay(ctx.db, ctx.person, "page:edit")) return say(botText.notAllowed);
  if (!(await getBusinessEntitlements(ctx.db, ctx.person.businessId)).features.offers) return say(offerText.notInPlan);
  const found = await readOfferIdeas(ctx.db, ctx.orders, ctx.person, ctx.now);
  if (!found) return say(reportText.notOperating);
  const text = offerIdeasLines(found).join("\n"), { ideas } = found, can = await mayMake(ctx, ideas);
  const choices = ideas.flatMap((idea, index): Choice[] => can(idea) ? [{ label: words.make(index + 1, ideaText(idea, found).title), value: `offer:idea:${index}` }] : []);
  if (!choices.length) return say(text);
  const draft = { intent: "new_offer" as const, offer: { ideas } };
  return { ...(await ask(ctx, { ...done, draft }, text, [...choices, { label: words.notNow, value: "no" }], 1)), awaiting: "choice" };
}

/** What the write of each kind asks for: an offer on the order is a change of the page, one on an item or a meal has its own. */
async function mayMake(ctx: ActionContext, ideas: readonly OfferIdea[]): Promise<(idea: OfferIdea) => boolean> {
  if (!ideas.length || !await botMay(ctx.db, ctx.person, "page:publish")) return () => false;
  let timed = ideas.some(({ kind }) => kind !== "quiet");
  if (timed) for (const capability of await timedOfferCapabilities(ctx)) timed &&= await botMay(ctx.db, ctx.person, capability);
  return ({ kind }) => kind === "quiet" || timed;
}

/** The offer an idea proposes, as the offer conversation takes it; today is the first of its days. */
export async function offerOfIdea(ctx: ActionContext, idea: OfferIdea): Promise<OfferDraft> {
  if (idea.kind === "quiet") {
    return { suggested: true, kind: "order_off", pct: idea.pct, minMinor: null, when: { days: [idea.weekday], hours: [idea.from * 60, idea.to === 24 ? 0 : idea.to * 60] } };
  }
  const { today } = await readCafeDay(ctx.db, ctx.person, ctx.now), lasts = (days: number) => ({ to: shiftDay(today, days - 1) });
  if (idea.kind !== "together") return { suggested: true, timed: { itemIds: [idea.itemId], pct: idea.pct }, when: lasts(idea.days) };
  return { suggested: true, timed: { itemIds: [idea.itemId, idea.partnerId], meal: true, ...(idea.priceMinor === undefined ? {} : { priceMinor: idea.priceMinor }) }, when: lasts(MEAL_DAYS) };
}

/** The confirmation's third button, for an offer that came from a suggestion: its value is asked again (`withoutValue`). */
export const otherValue = ({ suggested, timed }: OfferDraft): Choice[] =>
  suggested ? [{ label: timed?.meal ? words.otherPrice : words.otherPercent, value: "offer:other" }] : [];

/** The offer without its percent or price, and nothing else changed. `shown` goes too: the owner has not seen what comes. */
export const withoutValue = (offer: OfferDraft = {}): OfferDraft =>
  offer.timed ? { ...offer, timed: { ...offer.timed, pct: undefined, priceMinor: undefined, shown: undefined } } : { ...offer, pct: undefined };

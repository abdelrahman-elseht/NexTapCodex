// Owns the conversation that ends an offer at once: the checkout offers and the offers on items and meals, planned ones too, in one list. One is
// shown for a yes, several become buttons, and a name in the message picks its own. Excludes the writes (offer-write.ts, timed-offer-write.ts).
import { ask, cleared, reply, type ActionContext } from "./chat";
import { itemName } from "./actions";
import { exactMatches } from "./item-search";
import { runningDeals } from "./offer-deals";
import { shownMenu } from "./offer-items";
import { mayOffer } from "./offer-may";
import { readOfferTimes } from "./offer-times";
import { dayMonth, plainName } from "./offer-words";
import { endOffer } from "./offer-write";
import { dayIn } from "../domain/order-book";
import type { OfferDraft, SessionState } from "./session";
import { botText, offerText } from "./texts";
import { timedAskText as say } from "./timed-offer-texts";
import { endTimedOffer } from "./timed-offer-write";
import { readOfferMenu, readTimedOffers, timedOfferLine } from "./timed-offers";
import { loadMenu } from "./understanding";

const YES_NO = [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }];
/** `print`: an item or meal offer as it is now; absent for a checkout offer. */
interface Running { id: string; line: string; itemIds: readonly string[]; days?: readonly number[] | undefined; print?: string }

async function everyOffer(ctx: ActionContext): Promise<Running[]> {
  const [{ items }, timed, { timeZone }] = await Promise.all([shownMenu(ctx), readTimedOffers(ctx), readOfferMenu(ctx, [])]);
  const { on, line } = await runningDeals(ctx, items), today = dayIn(ctx.now.getTime(), timeZone);
  return [...on.map((deal) => ({ id: deal.id, days: deal.days, itemIds: [...deal.productIds ?? [], ...deal.freeIds ?? []], line: deal.from && deal.from > today ? offerText.startsOn(line(deal), dayMonth(deal.from)) : line(deal) })),
    ...timed.map((offer) => ({ id: offer.id, itemIds: offer.itemIds, line: timedOfferLine(offer, timeZone, ctx.now), print: offer.print }))];
}

export async function advanceEndOffer(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  if (!state.draft?.offer && !await mayOffer(ctx)) { await reply(ctx, botText.notAllowed); return cleared(state); }
  const { offerId, timed } = state.draft?.offer ?? {}, id = offerId ?? timed?.id, all = await everyOffer(ctx);
  const tell = async (text: string): Promise<SessionState> => { await reply(ctx, text); return cleared(state); };
  const confirm = async (offer: Running): Promise<SessionState> => {
    if (!await mayOffer(ctx, offer.print === undefined ? "deal" : "timed")) return tell(botText.notAllowed);
    const shown: OfferDraft = offer.print === undefined ? { offerId: offer.id } : { timed: { id: offer.id, shown: offer.print } };
    return { ...(await ask(ctx, { ...state, draft: { ...state.draft!, offer: shown } }, offerText.confirmEnd(offer.line), YES_NO)), awaiting: "confirm" };
  };
  if (id) {
    const offer = all.find((each) => each.id === id);
    if (!offer) return tell(offerText.alreadyEnded);
    if (state.awaiting !== "confirm") return confirm(offer);
    // an item or meal offer is ended only as the owner saw it
    await (offer.print === undefined ? endOffer(ctx, offer.id, offer.line) : endTimedOffer(ctx, { id: offer.id, print: timed?.shown ?? "" }));
    return cleared(state);
  }
  const named = exactMatches(state.draft?.text ?? "", (await loadMenu(ctx)).items), ids = new Set(named.map((item) => item.id));
  // all the named items when one offer has them ("وقف عرض الكابتشينو والكرواسون"), else any
  const any = all.filter((offer) => offer.itemIds.some((each) => ids.has(each))), every = any.filter((offer) => [...ids].every((each) => offer.itemIds.includes(each))), about = every.length ? every : any;
  const names = named.map((item) => plainName(itemName(item))), elsewhere = named.length > 0 && !about.length;
  if (!all.length) return tell(elsewhere ? say.noneOnAny(names) : offerText.noneToEnd);
  // "the one of every Saturday" picks among them; days that no offer has change nothing, and the offer is shown in any case
  const { days, weekday } = readOfferTimes(state.draft?.text ?? "", ctx.now.toISOString().slice(0, 10)).when ?? {}, said = days ?? (weekday ? [weekday.day] : []);
  const from = about.length ? about : all, onDays = said.length ? from.filter((offer) => said.every((day) => offer.days?.includes(day))) : [], choices = onDays.length ? onDays : from;
  if (choices.length === 1 && !elsewhere) return confirm(choices[0]!);
  return { ...(await ask(ctx, state, elsewhere ? say.noneOn(names) : offerText.whichToEnd, choices.map((offer) => ({ label: offer.line, value: `offer:${offer.print === undefined ? "end" : "end_timed"}:${offer.id}` })), 1)), awaiting: "choice" };
}

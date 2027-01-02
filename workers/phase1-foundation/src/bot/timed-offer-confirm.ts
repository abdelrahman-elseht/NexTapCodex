// Owns the end of the conversation about an offer on one item or a meal: the whole offer with its price before and after, when it runs and every
// warning, shown for a yes, and after the yes the write of exactly that. An offer for one stretch of time is a schedule (timed-offer-write.ts);
// a percent that comes again on days or hours is a checkout offer (offer-write.ts). Excludes what is still missing (timed-offer-chat.ts).
import { shiftDay } from "../domain/cafe-day";
import { contentPrint } from "../domain/content-print";
import { timesOf, type DealWhen, type NewDeal } from "../domain/order-deal-edit";
import { dayIn } from "../domain/order-book";
import { ask, cleared, reply, type ActionContext } from "./chat";
import { minuteNow } from "./hours-page";
import { dealOf, runningDeals, shapeOf } from "./offer-deals";
import { otherValue } from "./offer-ideas-chat";
import { mayOffer } from "./offer-may";
import { shownMenu } from "./offer-items";
import { everRuns } from "./offer-times";
import { dayMonth, whenWords } from "./offer-words";
import { makeOffer } from "./offer-write";
import { optionPriceTargets } from "./questions";
import type { SessionState } from "./session";
import { botText, offerText } from "./texts";
import { checkTimedOffer, warningsOf, type NewTimedOffer } from "./timed-offer-check";
import { timedAskText as say, timedOfferText as words } from "./timed-offer-texts";
import { makeTimedOffer } from "./timed-offer-write";
import { endsAtOf, liveItem, livePrice, nameOf, readOfferMenu, readTimedOffers, timedOfferLine } from "./timed-offers";

const YES_NO = [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }];
/** `again`: the part whose answer cannot be, taken out of the state, and why. */
export interface Confirmed { state: SessionState; again?: { step: "value" | "end"; why: string } }

const everyDay = (when: DealWhen) => Boolean(when.days || (when.hours && !(when.from && when.from === when.to)));
/** The moments one stretch of time starts and ends: whole days, or the hours of its one day. */
function momentsOf({ from, to, hours }: DealWhen, today: string, now: Date, timeZone: string): Pick<NewTimedOffer, "startsAtUtc" | "endsAtUtc"> {
  const first = from ?? today;
  if (hours) return { startsAtUtc: endsAtOf(first, hours[0], timeZone), endsAtUtc: endsAtOf(hours[1] > hours[0] ? first : shiftDay(first, 1), hours[1], timeZone) };
  return { startsAtUtc: first > today ? endsAtOf(first, 0, timeZone) : now.toISOString(), endsAtUtc: endsAtOf(to!, null, timeZone) };
}
/** Whether the hours of that one day are not over. */
export const everStarts = (ctx: ActionContext, when: DealWhen, timeZone: string) =>
  Date.parse(momentsOf(when, dayIn(ctx.now.getTime(), timeZone), ctx.now, timeZone).endsAtUtc) > ctx.now.getTime();

const shownAs = (state: SessionState, shown: string): SessionState => ({ ...state, draft: { ...state.draft!, offer: { ...state.draft!.offer, timed: { ...state.draft!.offer!.timed, shown } } } });
const without = (state: SessionState, part: "value" | "end"): SessionState => {
  const { timed, when, ...offer } = state.draft!.offer!;
  return { ...state, draft: { ...state.draft!, offer: part === "end" ? { ...offer, timed, when: { from: when?.from } } : { ...offer, timed: { ...timed, pct: undefined, priceMinor: undefined }, when } } };
};

/** `yes`: the owner said yes to what `timed.shown` is a print of. */
export async function confirmTimed(ctx: ActionContext, state: SessionState, yes: boolean): Promise<Confirmed> {
  const { timed, when = {} } = state.draft!.offer!, itemIds = timed!.itemIds!, { timeZone } = await readOfferMenu(ctx, []), today = dayIn(ctx.now.getTime(), timeZone);
  // which of the two kinds it is, is known only now
  if (!yes && !await mayOffer(ctx, everyDay(when) ? "deal" : "timed")) { await reply(ctx, botText.notAllowed); return { state: cleared(state) }; }
  if (everyDay(when)) return confirmRepeating(ctx, state, { kind: "item_off", itemId: itemIds[0]!, pct: timed!.pct!, when: timesOf(when) }, yes);
  const offer: NewTimedOffer = { itemIds, discount: timed!.pct !== undefined ? { type: "percent", value: timed!.pct } : { type: "price", value: timed!.priceMinor! }, ...momentsOf(when, today, ctx.now, timeZone) };
  if (yes) { await makeTimedOffer(ctx, offer, timed!.shown!); return { state: cleared(state) }; }
  const { refusals, warnings, line, print } = await checkTimedOffer(ctx, offer), [first] = refusals;
  if (first && refusals.length === 1) {
    if (["not_lower", "meal_not_lower", "bad_percent", "bad_price"].includes(first.code)) return { state: without(state, "value"), again: { step: "value", why: first.line } };
    if (first.code === "ended" || first.code === "ends_before_start") return { state: without(state, "end"), again: { step: "end", why: first.line } };
  }
  if (first) { await reply(ctx, refusals.map((refusal) => refusal.line).join("\n")); return { state: cleared(state) }; }
  const shown = [say.confirm(line!), ...warnings.map((warning) => warning.line), offerText.startIt].join("\n");
  return { state: { ...(await ask(ctx, shownAs(state, print), shown, [...YES_NO, ...otherValue(state.draft!.offer!)])), awaiting: "confirm" } };
}

async function confirmRepeating(ctx: ActionContext, state: SessionState, wanted: NewDeal & { kind: "item_off"; when: DealWhen }, yes: boolean): Promise<Confirmed> {
  const { itemId, pct, when } = wanted, menu = await readOfferMenu(ctx, [itemId]), product = liveItem(menu, itemId), before = livePrice(product), name = nameOf(menu, itemId), money = (minor: number) => words.money(minor, menu.live?.currency ?? "EGP");
  const end = async (text: string): Promise<Confirmed> => { await reply(ctx, text); return { state: cleared(state) }; };
  if (!menu.live) return end(words.refused.not_published);
  if (!product) return end(words.refused.not_shown([name]));
  if (!before) return end(words.refused.no_price([name]));
  if (!Number.isInteger(pct) || pct < 1 || pct > 90) return { state: without(state, "value"), again: { step: "value", why: words.refused.bad_percent } };
  const { items } = await shownMenu(ctx), { line, on } = await runningDeals(ctx, items), { timeZone } = menu, today = dayIn(ctx.now.getTime(), timeZone), runs = whenWords(when, today), deal = dealOf(wanted);
  if (!everRuns(when, today, minuteNow(ctx.now, timeZone))) return end(offerText.neverRuns(runs));
  const same = on.find((each) => shapeOf(each) === shapeOf(deal));
  if (same) return end(offerText.already(line(same)));

  const from = when.from && when.from > today ? when.from : today, last = when.to ?? "9999-12-31", startsAt = Date.parse(endsAtOf(from, 0, timeZone));
  // a meal is an entry of its own, which this discount does not reach
  const timed = (await readTimedOffers(ctx)).filter((offer) => offer.kind !== "meal" && offer.itemIds.includes(itemId) && Date.parse(offer.endsAtUtc) > startsAt && dayIn(Date.parse(offer.startsAtUtc), timeZone) <= last);
  const shown = [say.confirm(line(dealOf({ ...wanted, when: undefined }))), say.priceNow(money(before - Math.round(before * pct / 100)), words.bare(before)), offerText.runs(runs), say.inCart,
    ...(optionPriceTargets({ id: itemId, title: {}, priceMinor: before, options: pricedOptions(menu.stored.get(itemId)?.options ?? []) }).length ? [say.onChoices] : []),
    ...(timed.length ? [say.itemOfferToo(timed.map((offer) => timedOfferLine(offer, timeZone, ctx.now)))] : []),
    ...warningsOf(menu, [itemId], { ...when, from }).filter(({ code }) => code === "checkout").map((warning) => warning.line), offerText.startIt].join("\n"), print = contentPrint(shown);
  if (yes) {
    if (print !== state.draft!.offer!.timed!.shown) return end(words.changedMeanwhile);
    await makeOffer(ctx, wanted, when.from && when.from > today ? offerText.startsOn(line(deal), dayMonth(when.from)) : line(deal));
    return { state: cleared(state) };
  }
  return { state: { ...(await ask(ctx, shownAs(state, print), shown, YES_NO)), awaiting: "confirm" } };
}
/** The groups with only the choices that cost more. */
const pricedOptions = (groups: readonly unknown[]) => groups.map((group) => ({ values: ((group as { values?: unknown[] } | null)?.values ?? []).filter((value) => Boolean((value as { priceMinorDelta?: number } | null)?.priceMinorDelta)) }));

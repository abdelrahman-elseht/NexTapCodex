// Owns the conversation that makes an offer on one item or a meal: what the message says (timed-offer-read.ts), the items it does not name
// exactly (offer-items.ts: the decision model's closed list, then buttons), and each missing part asked with buttons or a typed answer. Excludes
// the confirmation and what is made after it (timed-offer-confirm.ts), and ending one (offer-end.ts). No text model.
import { shiftDay } from "../domain/cafe-day";
import { dayIn } from "../domain/order-book";
import { itemName } from "./actions";
import { readUntil, UNTIL_REMOVED } from "./announcement-read";
import { ask, cleared, reply, type ActionContext } from "./chat";
import { nearestItems } from "./item-search";
import { numbersIn, onePriceMinor } from "./numbers";
import { findItem, namesSize, shownMenu } from "./offer-items";
import { guardedAnswer } from "./offer-guard";
import { offerChatText } from "./offer-chat-texts";
import { dayQuestion, typedDay, withDay } from "./offer-day";
import { appLine, offerGuardText } from "./offer-guard-texts";
import { mayOffer } from "./offer-may";
import { readOffer } from "./offer-read";
import { datesJustOver, hourChoices, monthLater, readOfferTimes } from "./offer-times";
import { plainName } from "./offer-words";
import type { OfferDraft, OfferWhen, SessionState, TimedDraft } from "./session";
import { botText, offerText, reportText } from "./texts";
import { confirmTimed, everStarts } from "./timed-offer-confirm";
import { readTimedOffer, type TimedRead } from "./timed-offer-read";
import { plainDates } from "./special-menu-read";
import { timedAskText as say, timedOfferText } from "./timed-offer-texts";
import { liveItem, livePrice, nameOf, readOfferMenu, type OfferMenu } from "./timed-offers";
import { loadMenu, refuse } from "./understanding";

const PERCENT_BUTTONS = [10, 15, 20, 25], ITEM_BUTTONS = 3, MAX_PERCENT = 90;
const YES_NO = [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }];

const withTimed = (state: SessionState, timed: TimedDraft, when: OfferWhen | undefined): SessionState => ({ ...state, draft: { ...state.draft, intent: "new_offer", offer: { ...(state.draft?.offer?.suggested ? { suggested: true } : {}), timed, ...(when ? { when } : {}) } } });
async function tell(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> { await reply(ctx, text); return cleared(state); }

const stopLine = ({ stop, unread = "" }: TimedRead) => ({ badDates: offerText.badDates, endHour: offerChatText.endHour, conditions: offerText.inApp.conditions, size: offerText.inApp.size, section: offerText.inApp.item,
  count: say.count, amount: say.amount, oneByOne: say.oneByOne, unread: say.unread(unread) })[stop!];

/** What a message says of such an offer, on the café's date. */
async function readMessage(ctx: ActionContext, text: string, loose: boolean): Promise<TimedRead | null> {
  // most messages are not about one: no read of the menu for them
  if (!loose && !/[\d٠-٩۰-۹]/.test(text)) return null;
  return readTimedOffer(text, dayIn(ctx.now.getTime(), (await readOfferMenu(ctx, [])).timeZone), await loadMenu(ctx), loose);
}
const draftOf = ({ itemIds, words, pct, priceMinor, was, meal, needsEnd }: TimedRead): TimedDraft => ({ itemIds, ...(words.length ? { words } : {}), pct, priceMinor, was, meal, needsEnd });

/** An offer on an item or a meal in one message; null for any other message. `loose`: the decision model already said it is one. */
export async function startTimedOffer(ctx: ActionContext, state: SessionState, text: string, loose = false): Promise<SessionState | null> {
  const read = await readMessage(ctx, text, loose);
  if (!read) return null;
  if (!await mayOffer(ctx, read.when && repeats(read.when) ? "deal" : undefined)) return tell(ctx, state, botText.notAllowed);
  return read.stop ? tell(ctx, state, stopLine(read)) : advanceTimedOffer(ctx, withTimed({ ...state, awaiting: undefined }, draftOf(read), read.when));
}

type Step = "item" | "value" | "day" | "hours" | "end";
/** Hours or week days that come again: a percent in the cart (domain/order-deal-edit.ts "item_off"). One day's hours are one stretch of time. */
export const repeats = ({ days, hours, times, from, to }: OfferWhen = {}) => Boolean(days || ((hours || times) && !(from && from === to)));
function missing({ itemIds = [], words = [], pct, priceMinor, needsEnd }: TimedDraft, when: OfferWhen | undefined): Step | null {
  if (words.length || !itemIds.length) return "item";
  if (pct === undefined && priceMinor === undefined) return "value";
  return when?.weekday ? "day" : when?.times ? "hours" : !when?.to && (needsEnd || !repeats(when)) ? "end" : null;
}

/** What a button means, added to the offer being made. */
export function chooseTimed(offer: OfferDraft, step: string, value: string): OfferDraft {
  const timed = { ...offer.timed };
  if (step === "until") return { ...offer, when: { ...offer.when, to: value } };
  if (step === "item") return { ...offer, timed: { ...timed, itemIds: [...timed.itemIds ?? [], value], words: timed.words?.slice(1), near: undefined } };
  return { ...offer, timed: step === "pct" ? { ...timed, pct: Number(value), priceMinor: undefined, was: undefined } : { ...timed, priceMinor: Number(value), pct: undefined } };
}

/** Asks for the next missing part of `draft.offer.timed`, shows the whole offer for a yes, or (after the yes) makes it. */
export async function advanceTimedOffer(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const text = state.draft?.text, blank = !state.draft?.offer?.timed?.itemIds && !state.draft?.offer?.timed?.words;
  let timed = { ...state.draft?.offer?.timed }, when = state.draft?.offer?.when;
  // its kind was chosen with a button: the message may say the rest
  if (blank && text) {
    const read = await readMessage(ctx, text, true);
    if (read?.stop) return tell(ctx, state, stopLine(read));
    if (read) { timed = { ...draftOf(read), pct: read.pct ?? timed.pct }; when = read.when ?? when; }
  }
  const settled = await settleItems(ctx, timed);
  if (settled === "refused") { await refuse(ctx, "text", "offer_item"); return cleared(state); }
  if (settled === "size") return tell(ctx, state, offerText.inApp.size);
  timed = settled;
  const itemIds = timed.itemIds ?? [], yes = state.awaiting === "confirm";
  // a yes to a question before the offer was shown takes what that question said
  if (yes && !timed.shown) { if (timed.meal === false) timed.meal = true; else delete timed.was; }
  if (timed.words?.length || !itemIds.length) return askStep(ctx, withTimed(state, timed, when), "item");

  const menu = await readOfferMenu(ctx, itemIds), money = (minor: number) => timedOfferText.money(minor, menu.live?.currency ?? "EGP"), names = itemIds.map((id) => nameOf(menu, id));
  if (itemIds.length > 1 && timed.pct !== undefined) return tell(ctx, state, offerText.inApp.item);
  const question = async (line: string): Promise<SessionState> => ({ ...(await ask(ctx, withTimed(state, timed, when), line, YES_NO)), awaiting: "confirm" });
  if (timed.meal === false && timed.priceMinor !== undefined) return question(say.oneMeal(names, money(timed.priceMinor)));
  const now = priceNow(menu, itemIds);
  if (timed.was !== undefined && now !== null && timed.was !== now) return question(itemIds.length > 1 ? say.otherSum(money(now), money(timed.was)) : say.otherPrice(names[0]!, money(now), money(timed.was)));
  delete timed.was;

  // hours of one day that are over leave one meaning; any others are asked
  if (when?.times) {
    const pairs = hourChoices(when.times), ahead = when.from && when.from === when.to ? pairs.filter((hours) => everStarts(ctx, { ...when, hours }, menu.timeZone)) : pairs;
    if (!when.times.some((time) => time.unsaid)) when = { ...when, times: undefined, hours: [when.times[0]!.minute, when.times[1]!.minute] };
    else if (ahead.length === 1) when = { ...when, times: undefined, hours: ahead[0]! };
  }
  const next = withTimed(state, timed, when);
  if (timed.priceMinor !== undefined && !when?.weekday && repeats(when)) {
    if (itemIds.length > 1) return tell(ctx, state, say.mealRepeats);
    const percent = now ? Math.round((now - timed.priceMinor) * 100 / now) : 0, good = percent >= 1 && percent <= MAX_PERCENT;
    const lost = withTimed(state, { ...timed, priceMinor: undefined }, when);
    return { ...(await ask(ctx, lost, say.priceRepeats(good ? { percent, price: money(now! - Math.round(now! * percent / 100)) } : undefined), good ? [{ label: say.asPercent(percent), value: `offer:pct:${percent}` }, YES_NO[1]!] : [YES_NO[1]!])), awaiting: "offer" };
  }
  const step = missing(timed, when);
  if (step) return askStep(ctx, next, step);
  const made = await confirmTimed(ctx, next, yes && timed.shown !== undefined);
  // one answer puts it right: that is asked again, under the reason
  return made.again ? askStep(ctx, made.state, made.again.step, made.again.why) : made.state;
}

const priceNow = (menu: OfferMenu, itemIds: readonly string[]) => itemIds.reduce<number | null>((sum, id) => { const price = livePrice(liveItem(menu, id)); return sum === null || price === null ? null : sum + price; }, 0);

/** Each of the owner's words as an item, until one is not decided (`near`: what to offer for it). */
async function settleItems(ctx: ActionContext, timed: TimedDraft): Promise<TimedDraft | "refused" | "size"> {
  const itemIds = [...timed.itemIds ?? []], words = [...timed.words ?? []];
  if (!words.length || timed.near) return timed;
  const menu = await shownMenu(ctx);
  while (words.length) {
    const found = await findItem(ctx.models.decision, menu, { text: words[0]! });
    if (found === "refused") return found;
    const item = menu.items.find((each) => each.id === found.itemId);
    if (!item) return { ...timed, itemIds, words, near: found.near ?? [] };
    if (namesSize(words[0]!, item)) return "size";
    itemIds.push(item.id);
    words.shift();
  }
  return { ...timed, itemIds, words: undefined, near: undefined };
}

async function askStep(ctx: ActionContext, state: SessionState, step: Step, why?: string): Promise<SessionState> {
  const { timed = {}, when } = state.draft!.offer!, { timeZone } = await readOfferMenu(ctx, []), today = dayIn(ctx.now.getTime(), timeZone);
  const show = async (text: string, choices: Array<{ label: string; value: string }>, perRow?: number): Promise<SessionState> =>
    ({ ...(await ask(ctx, state, why ? `${why}\n${text}` : text, choices, perRow)), awaiting: "offer" });
  if (step === "day") { const { text, choices } = dayQuestion(when!, today); return show(text, choices, 1); }
  if (step === "hours") return show(offerText.whichHours, hourChoices(when!.times!).map(([from, to]) => ({ label: reportText.hoursOf(from, to), value: `offer:hours:${from}-${to}` })), 1);
  if (step === "end") {
    const first = when?.from && when.from > today ? when.from : today, ends = { day: first, week: shiftDay(first, 6), month: shiftDay(monthLater(first), -1) };
    return show(say.end, (["day", "week", "month"] as const).map((each) => ({ label: each === "day" && first !== today ? say.ends.firstDay : say.ends[each], value: `offer:until:${ends[each]}` })), 3);
  }
  if (step === "value") {
    if ((timed.itemIds?.length ?? 0) > 1) { await reply(ctx, why ? `${why}\n${say.mealPrice}` : say.mealPrice); return { ...state, nonce: undefined, choices: undefined, awaiting: "offer" }; }
    return show(say.value, PERCENT_BUTTONS.map((percent) => ({ label: `${percent}%`, value: `offer:pct:${percent}` })), PERCENT_BUTTONS.length);
  }
  const all = (await shownMenu(ctx)).items.filter((item) => !timed.itemIds?.includes(item.id)), said = timed.words?.[0], near = all.filter((item) => timed.near?.includes(item.id));
  if (!all.length) return tell(ctx, state, reportText.noMenu);
  return show(said ? say.whichMeant(plainName(said)) : say.whichItem, (near.length ? near : nearestItems(said ?? "", all, ITEM_BUTTONS)).slice(0, ITEM_BUTTONS).map((item) => ({ label: plainName(itemName(item)), value: `offer:item:${item.id}` })), 1);
}

/** A typed answer to the part that was asked; null when the message is something else. */
export async function answerTimedOffer(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const offer = state.draft!.offer!, { timed = {}, when } = offer, step = missing(timed, when), today = dayIn(ctx.now.getTime(), (await readOfferMenu(ctx, [])).timeZone);
  const go = (next: TimedDraft, times = when) => advanceTimedOffer(ctx, withTimed({ ...state, awaiting: undefined }, next, times));
  // a request of its own, not the answer
  if (!step || readOffer(readOfferTimes(text, today).rest) || (step !== "value" && await readMessage(ctx, text, false))) return null;
  if (step === "item") {
    const { items } = await shownMenu(ctx), kept = guardedAnswer({}, text, readOfferTimes(text, today), true, items);
    if (kept === "bad") return tell(ctx, state, offerText.badDates);
    if (kept.kind === "app" || kept.when) return tell(ctx, state, kept.why ? appLine(kept) : offerGuardText.unread(text));
    return go({ ...timed, words: [text, ...timed.words?.slice(1) ?? []], near: undefined });
  }
  if (step === "day") {
    const day = typedDay(text, when!, today);
    return day ? go(timed, withDay(when, day)) : null;
  }
  if (step === "hours") {
    const evening = /^\W*(?:م|مساء|بالليل|بليل|العصر|المغرب|الضهر|pm)\W*$/iu.test(` ${text} `) ? 1 : /^\W*(?:ص|الصبح|صباحا|am)\W*$/iu.test(` ${text} `) ? 0 : -1, hours = hourChoices(when!.times!)[evening];
    return hours ? go(timed, { ...when, times: undefined, hours }) : null;
  }
  if (step === "end") {
    const until = readUntil(datesJustOver(plainDates(text), today), today);
    if (until === UNTIL_REMOVED) return askStep(ctx, state, "end");
    if (until) return go(timed, { ...when, to: until });
    for (const said of [text, `لحد ${text}`, `لمدة ${text}`]) {
      const read = readOfferTimes(said, today);
      if (read.endHour) return askStep(ctx, state, "end", offerChatText.endHour);
      if (read.badDates) return askStep(ctx, state, "end", timedOfferText.refused.ended);
      if (!read.rest.trim() && !read.unclear && read.when?.to) return go(timed, { ...when, ...read.when });
    }
    return null;
  }
  const numbers = numbersIn(text), [number] = numbers, price = onePriceMinor(text);
  if (numbers.length !== 1 || /\p{L}/u.test(text.replace(/جنيه(?:ا)?|ج(?=\s|$)|بـ?(?=\s*[\d٠-٩۰-۹])|خصم|في\s*ال?مي[ةه]|بال?مي[ةه]|egp|le\b|pounds?|off|percent|discount/giu, ""))) return null;
  const percent = number!.percent || /خصم|مي[ةه]|percent|off|discount/iu.test(text);
  if ((timed.itemIds?.length ?? 0) > 1) return percent || price === null ? askStep(ctx, state, "value") : go({ ...timed, priceMinor: price });
  if (percent) return go({ ...timed, pct: number!.value });
  if (price === null) return askStep(ctx, state, "value");
  const bare = !/جنيه|ج(?=\s|$)|ب|egp|le\b|pound/iu.test(text);
  const menu = await readOfferMenu(ctx, timed.itemIds ?? []), { live } = menu, now = priceNow(menu, timed.itemIds ?? []);
  // "95" alone, for an item that costs no more: a percent above the limit
  if (bare && number!.value > MAX_PERCENT && number!.value <= 100 && now !== null && price >= now) return askStep(ctx, state, "value", timedOfferText.refused.bad_percent);
  if (!bare || number!.value > MAX_PERCENT || !Number.isInteger(number!.value)) return go({ ...timed, priceMinor: price });
  // "40" alone may be either
  return { ...(await ask(ctx, state, say.percentOrPrice(number!.value), [{ label: say.asPercent(number!.value), value: `offer:pct:${number!.value}` }, { label: say.asPrice(timedOfferText.money(price, live?.currency ?? "EGP")), value: `offer:price:${price}` }], 1)), awaiting: "offer" };
}

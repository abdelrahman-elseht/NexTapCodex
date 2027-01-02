// Owns the conversation that makes or ends a checkout offer: understanding the request cheapest first (offer-read.ts
// patterns, then the decision model choosing the kind and the items from closed lists, never the text model), asking for
// each missing part with buttons or a typed answer, and showing the whole offer before a yes. Excludes the writes and Undo
// (offer-write.ts) and the offers made in the app, which get a plain line.
import { MAX_DEAL_UNITS, MAX_ORDER_OFF_PCT, dealHasEnded, type OrderDeal } from "../domain/order-deals";
import { listLiveDeals, shownItems, timesOf, type NewDeal } from "../domain/order-deal-edit";
import { dayIn } from "../domain/order-book";
import { ask, cleared, reply, type ActionContext } from "./chat";
import { itemName } from "./actions";
import { planItemChoice, resolveItem } from "./item-choice";
import { exactMatches, nearestItems, normaliseName, type MenuMap, type SearchItem } from "./item-search";
import type { DecisionModel } from "./models";
import { minuteNow } from "./hours-page";
import { onePriceMinor } from "./numbers";
import { hasConditions, readBuyGet, readOffer, readOrderOff, typedNumber } from "./offer-read";
import { endOffer, makeOffer } from "./offer-write";
import { everRuns, hourChoices, readOfferTimes, type OfferTimes } from "./offer-times";
import { dayMonth, dealLine, plainName, whenWords, withoutConditions } from "./offer-words";
import { guardQuestion, itemQuestion, offerQuestion, optionPriceTargets, sectionQuestion } from "./questions";
import { readCafeDay } from "./report-numbers";
import { readRunningOffers } from "./report-offers";
import type { OfferDraft, OfferSide, SessionState } from "./session";
import { botText, offerText, reportText } from "./texts";
import { answerOf, classify, guardOf, loadMenu, refuse } from "./understanding";

const YES_NO = [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }];
const COUNT_BUTTONS = [1, 2, 3];
const PERCENT_BUTTONS = [10, 15, 20, 25];
const ITEM_BUTTONS = 3;

const scopeOf = (ctx: ActionContext) => ({ businessId: ctx.person.businessId, pageId: ctx.person.pageId });

/** The menu cut to the items guests see now: only those can be in an offer. */
async function shownMenu(ctx: ActionContext): Promise<MenuMap> {
  const shown = new Set((await shownItems(ctx.db, scopeOf(ctx))).map((item) => item.id));
  const menu = await loadMenu(ctx);
  return { ...menu, items: menu.items.filter((item) => shown.has(item.id)) };
}

/** A whole message that is an offer request, with no model unless an item's words do not decide it. Null for any other message. */
export async function startOffer(decision: DecisionModel, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const ending = readOffer(text), plain = ending?.intent === "end_offer" ? { rest: text } : readOfferTimes(text, ctx.now.toISOString().slice(0, 10)), read = readOffer(plain.rest);
  if (!read) return null;
  if (read.intent === "end_offer") {
    if (read.later) { await reply(ctx, offerText.endLaterInApp); return cleared(state); }
    return advanceEndOffer(ctx, { ...state, draft: { intent: "end_offer", text } });
  }
  if (read.intent === "item_offer") {
    if (!exactMatches(read.words, (await shownMenu(ctx)).items).length) return null;
    return advanceNewOffer(ctx, withOffer(state, { kind: "app", why: "item" }));
  }
  return settle(decision, ctx, state, text, read.offer, await timesIn(ctx, text));
}

/** The model said the message asks for a new offer: its kind from a closed list when the words do not say it. */
export async function understandOffer(decision: DecisionModel, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> {
  const times = await timesIn(ctx, text), { rest } = times, spoken = readBuyGet(rest);
  if (spoken) return settle(decision, ctx, state, text, spoken, times);
  const answers = await classify(decision, { text, questions: [offerQuestion], purpose: "bot.offer" });
  const kind = answers ? answerOf(answers, offerQuestion) : null;
  if (!kind?.decided) return settle(decision, ctx, state, text, readOrderOff(rest), times);
  if (kind.optionId === "order_off") return settle(decision, ctx, state, text, { ...readOrderOff(rest), kind: "order_off" }, times);
  return settle(decision, ctx, state, text, kind.optionId === "buy_get" ? { kind: "buy_get" } : { kind: "app", why: kind.optionId === "item" ? "item" : "other" }, times);
}

const withOffer = (state: SessionState, offer: OfferDraft): SessionState => ({ ...state, draft: { ...state.draft, intent: "new_offer", offer } });

/** When the offer runs, as the message says it, on the café's date; that is read only for a message that says a time. */
async function timesIn(ctx: ActionContext, text: string): Promise<OfferTimes> {
  const said = readOfferTimes(text, ctx.now.toISOString().slice(0, 10));
  return said.when ? readOfferTimes(text, (await readCafeDay(ctx.db, ctx.person, ctx.now)).today) : said;
}
/** The offer with its days and hours; one with anything else beside it is made in the app, and one on a day that is over is not made. */
function timed(read: OfferDraft, { rest, when, unclear, badDates }: OfferTimes): OfferDraft | "bad" {
  if (read.kind === "app") return read;
  if (unclear || hasConditions(rest)) return { kind: "app", why: "conditions" };
  return badDates ? "bad" : when && Object.keys(when).length ? { ...read, when } : read;
}
async function badDates(ctx: ActionContext, state: SessionState): Promise<SessionState> { await reply(ctx, offerText.badDates); return cleared(state); }

async function settle(decision: DecisionModel, ctx: ActionContext, state: SessionState, text: string, said: OfferDraft, times: OfferTimes): Promise<SessionState> {
  const read = timed(said, times);
  if (read === "bad") return badDates(ctx, state);
  if (read.kind !== "buy_get") return advanceNewOffer(ctx, withOffer(state, read));
  const menu = await shownMenu(ctx), offer = { ...read };
  for (const key of ["buy", "get"] as const) {
    const side = offer[key];
    if (!side?.text) continue;
    const found = await findItem(decision, menu, side);
    if (found === "refused") { await refuse(ctx, "text", "offer_item"); return cleared(state); }
    const item = menu.items.find((entry) => entry.id === found.itemId);
    if (item && namesSize(side.text, item)) return advanceNewOffer(ctx, withOffer(state, { kind: "app", why: "size" }));
    offer[key] = found;
  }
  return advanceNewOffer(ctx, withOffer(state, offer));
}

/** The item one side's words mean: an exact name, else the closed item choice, else buttons (`near`). */
async function findItem(decision: DecisionModel, menu: MenuMap, side: OfferSide): Promise<OfferSide | "refused"> {
  const text = side.text!, exact = exactMatches(text, menu.items);
  if (exact.length === 1) return { ...side, itemId: exact[0]!.id };
  if (exact.length || !menu.items.length) return { ...side, near: exact.map((item) => item.id) };
  const plan = planItemChoice(menu, text, { section: sectionQuestion, item: itemQuestion }, { limit: 15, eager: true });
  const answers = await classify(decision, { text, questions: [guardQuestion, ...plan.first] });
  if (!answers) return side;
  if (guardOf(answers).verdict === "refused") return "refused";
  const choice = await resolveItem(plan, answers, (questions) => classify(decision, { text, questions }));
  return choice.kind === "item" ? { ...side, itemId: choice.id } : choice.kind === "candidates" ? { ...side, near: choice.ids } : side;
}

/** The words name a size or choice of the item: an offer counts every size, so it cannot be made as said. */
function namesSize(text: string, item: SearchItem): boolean {
  const words = ` ${normaliseName(text)} `, title = normaliseName(Object.values(item.title).join(" "));
  return optionPriceTargets(item).some((target) => target.label.split(" / ").map(normaliseName)
    .some((label) => label && !title.includes(label) && (words.includes(` ${label} `) || words.includes(` ال${label} `))));
}

type Step = "hours" | "kind" | "pct" | "min" | "buy_item" | "buy_count" | "get_item" | "get_count";
function missing(offer: OfferDraft): Step | null {
  const unsaidHours = offer.when?.times ? "hours" : null;
  if (!offer.kind) return "kind";
  if (offer.kind === "order_off") return offer.pct === undefined ? "pct" : offer.minMinor === undefined ? "min" : unsaidHours;
  if (!offer.buy?.itemId) return "buy_item";
  if (!offer.buy.count) return "buy_count";
  if (!offer.same && !offer.get?.itemId) return "get_item";
  return offer.get?.count ? unsaidHours : "get_count";
}

/** What an offer button means, added to the offer being made (or ended). */
export function chooseOffer(offer: OfferDraft | undefined, choice: string): OfferDraft {
  const [, step, ...rest] = choice.split(":"), value = rest.join(":");
  if (step === "end") return { ...offer, offerId: value };
  if (step === "kind") return value === "item" || value === "other" ? { kind: "app", why: value } : { ...offer, kind: value as "buy_get" | "order_off" };
  if (step === "pct") return { ...offer, pct: Number(value) };
  if (step === "min") return { ...offer, minMinor: null };
  if (step === "hours") return { ...offer, when: { ...offer?.when, times: undefined, hours: value.split("-").map(Number) as [number, number] } };
  if (step === "same") return { ...offer, same: true };
  const [side, part] = step!.split("_") as ["buy" | "get", "item" | "count"];
  return { ...offer, [side]: { ...offer?.[side], ...(part === "item" ? { itemId: value } : { count: Number(value) }) } };
}

/** A typed answer to the part the bot asked for; null when the message is something else. */
export async function answerOffer(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const offer = state.draft?.offer ?? {}, step = missing(offer);
  if (!step || step === "kind" || readOffer(readOfferTimes(text, ctx.now.toISOString().slice(0, 10)).rest)) return null;
  const next = (choice: string) => advanceNewOffer(ctx, withOffer(state, chooseOffer(offer, choice)));
  if (step === "hours") {
    const evening = /^\W*(?:م|مساء|بالليل|بليل|العصر|المغرب|الضهر|pm)\W*$/iu.test(` ${text} `) ? 1 : /^\W*(?:ص|الصبح|صباحا|am)\W*$/iu.test(` ${text} `) ? 0 : -1, pair = hourChoices(offer.when!.times!)[evening];
    return pair ? next(`offer:hours:${pair.join("-")}`) : null;
  }
  if (step === "min") {
    const minMinor = onePriceMinor(text);
    return minMinor === null ? null : advanceNewOffer(ctx, withOffer(state, { ...offer, minMinor }));
  }
  if (step === "buy_item" || step === "get_item") {
    const { items } = await shownMenu(ctx), exact = exactMatches(text, items), side = step === "buy_item" ? "buy" : "get";
    if (exact.length === 1) return next(`offer:${step}:${exact[0]!.id}`);
    return advanceNewOffer(ctx, withOffer(state, { ...offer, [side]: { ...offer[side], text, near: exact.map((item) => item.id) } }));
  }
  if (!/[\d٠-٩۰-۹]/.test(text) && typedNumber(text, "count") === undefined) return null;
  const value = typedNumber(text, step === "pct" ? "percent" : "count");
  // a number outside the limits: the same question again, which says them
  return value === undefined ? advanceNewOffer(ctx, state) : next(`offer:${step}:${value}`);
}

/** Asks for the next missing part (read from the message when only its intent was chosen), shows the whole offer for a yes, or (after the yes) makes it. */
export async function advanceNewOffer(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const text = state.draft?.text ?? "", times = state.draft?.offer || !text ? null : await timesIn(ctx, text);
  const read = state.draft?.offer ?? (times ? timed(readOrderOff(times.rest), times) : {});
  if (read === "bad") return badDates(ctx, state);
  // hours of the whole message are one pair; said in full they need no question
  const offer: OfferDraft = read.when?.times && !read.when.times.some((time) => time.unsaid) ? chooseOffer(read, `offer:hours:${read.when.times.map(({ minute }) => minute).join("-")}`) : read;
  if (offer.kind === "app") { await reply(ctx, offerText.inApp[offer.why ?? "other"]); return cleared(state); }
  const { items } = await shownMenu(ctx);
  if (!items.length) { await reply(ctx, reportText.noMenu); return cleared(state); }
  const step = missing(offer);
  if (step) return askStep(ctx, withOffer(state, offer), offer, step, items);

  const when = offer.when && Object.keys(timesOf(offer.when)).length ? { when: timesOf(offer.when) } : {};
  const wanted: NewDeal = offer.kind === "order_off" ? { ...when, kind: "order_off", pct: offer.pct!, minSubtotalMinor: offer.minMinor ?? undefined }
    : { ...when, kind: "buy_get", buy: offer.buy!.count!, get: offer.get!.count!, buyItemId: offer.buy!.itemId!, getItemId: offer.same ? undefined : offer.get!.itemId };
  const { line, on, scheduled: { timeZone } } = await runningDeals(ctx, items), today = dayIn(ctx.now.getTime(), timeZone);
  const runs = wanted.when && whenWords(wanted.when, today);
  if (runs && !everRuns(wanted.when!, today, minuteNow(ctx.now, timeZone))) { await reply(ctx, offerText.neverRuns(runs)); return cleared(state); }
  const full = line(dealOf(wanted)), from = wanted.when?.from, words = from && from > today ? offerText.startsOn(full, dayMonth(from)) : full, same = on.find((deal) => shapeOf(deal) === shapeOf(dealOf(wanted)));
  if (same) { await reply(ctx, offerText.already(line(same))); return cleared(state); }
  if (state.awaiting === "confirm") { await makeOffer(ctx, wanted, words); return cleared(state); }
  const others = wanted.kind === "order_off" ? on.filter((deal) => deal.kind === "order_off").map(line) : [];
  const shown = [offerText.confirmNew(line(dealOf({ ...wanted, when: undefined }))), ...(wanted.kind === "buy_get" ? [offerText.repeats] : wanted.minSubtotalMinor ? [] : [offerText.anyOrder]), runs ? offerText.runs(runs) : offerText.always,
    ...(others.length ? [offerText.alsoOnOrder(others)] : []), offerText.startIt].join("\n");
  return { ...(await ask(ctx, state, shown, YES_NO)), awaiting: "confirm" };
}

async function askStep(ctx: ActionContext, state: SessionState, offer: OfferDraft, step: Step, items: readonly SearchItem[]): Promise<SessionState> {
  const show = async (text: string, choices: Array<{ label: string; value: string }>, perRow?: number): Promise<SessionState> =>
    ({ ...(await ask(ctx, state, text, choices, perRow)), awaiting: step === "kind" ? "choice" : "offer" });
  const numbers = (values: readonly number[], unit = "") => values.map((value) => ({ label: `${value}${unit}`, value: `offer:${step}:${value}` }));
  if (step === "kind") {
    const kinds = (["buy_get", "order_off", "item", "other"] as const).filter((kind) => offer.pct === undefined || kind !== "buy_get");
    return show(offer.pct === undefined ? offerText.whichKind : offerText.offOnWhat(offer.pct), kinds.map((kind) => ({ label: offerText.kinds[kind], value: `offer:kind:${kind}` })), 1);
  }
  if (step === "pct") return show(offerText.whichPercent(MAX_ORDER_OFF_PCT), numbers(PERCENT_BUTTONS, "%"), PERCENT_BUTTONS.length);
  if (step === "hours") return show(offerText.whichHours, hourChoices(offer.when!.times!).map(([from, to]) => ({ label: reportText.hoursOf(from, to), value: `offer:hours:${from}-${to}` })), 1);
  if (step === "min") return show(offerText.whichMinimum, [{ label: offerText.noMinimum, value: "offer:min:none" }]);
  const side = step.startsWith("buy") ? offer.buy : offer.get;
  if (step === "buy_count" || step === "get_count") {
    const item = items.find((entry) => entry.id === (offer.same ? offer.buy : side)?.itemId), name = item ? plainName(itemName(item)) : "";
    return show((step === "buy_count" ? offerText.howManyBought : offerText.howManyGiven)(name, MAX_DEAL_UNITS), numbers(COUNT_BUTTONS), COUNT_BUTTONS.length);
  }
  const given = step === "get_item", near = items.filter((item) => side?.near?.includes(item.id) && !(given && item.id === offer.buy?.itemId));
  const choices = near.length ? near : nearestItems(side?.text ?? "", items.filter((item) => !(given && item.id === offer.buy?.itemId)), ITEM_BUTTONS);
  return show(given ? offerText.whichGiven : offerText.whichBought, [...choices.slice(0, ITEM_BUTTONS).map((item) => ({ label: plainName(itemName(item)), value: `offer:${step}:${item.id}` })),
    ...(given ? [{ label: offerText.sameItem, value: "offer:same" }] : [])], 1);
}

const dealOf = (offer: NewDeal): OrderDeal => offer.kind === "order_off"
  ? { id: "", on: true, kind: "order_off", pct: offer.pct, ...(offer.minSubtotalMinor ? { minSubtotalMinor: offer.minSubtotalMinor } : {}), ...timesOf(offer.when) }
  : { id: "", on: true, kind: "buy_get", buy: offer.buy, get: offer.get, productIds: [offer.buyItemId], ...(offer.getItemId && offer.getItemId !== offer.buyItemId ? { freeIds: [offer.getItemId] } : {}), ...timesOf(offer.when) };
/** What an offer does, without its id and names, to tell a second one just like it (which would count twice). */
const shapeOf = (deal: OrderDeal) => JSON.stringify(Object.entries({ ...deal, id: null, name: null, i18n: null }).sort(([a], [b]) => a.localeCompare(b)));

/** The page's offers switched on and not past their last day (one outside its hours now counts too), and how to word one. */
async function runningDeals(ctx: ActionContext, items: readonly SearchItem[]) {
  const scheduled = await readRunningOffers(ctx.db, ctx.person, ctx.now), names = new Map(items.map((item) => [item.id, itemName(item)]));
  const money = (minor: number) => reportText.money(minor, scheduled.currency);
  return { scheduled, line: (deal: OrderDeal) => dealLine(deal, money, names),
    on: (await listLiveDeals(ctx.db, scopeOf(ctx))).filter((deal) => deal.on && !dealHasEnded(deal, ctx.now)) };
}

/** The page's offers, switched off and ended ones too, and what to call one without its conditions (extend.ts). */
export async function dealsForExtending(ctx: ActionContext) {
  const { line } = await runningDeals(ctx, (await shownMenu(ctx)).items), deals = await listLiveDeals(ctx.db, scopeOf(ctx));
  return { deals, nameOf: (deal: OrderDeal) => line(withoutConditions(deal)) };
}

/** One running offer is shown for a yes, several become buttons; item and meal offers are ended in the app. */
export async function advanceEndOffer(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const { items } = await shownMenu(ctx), { on, line, scheduled } = await runningDeals(ctx, items);
  const offerId = state.draft?.offer?.offerId;
  const confirm = async (deal: OrderDeal): Promise<SessionState> => ({ ...(await ask(ctx, { ...state, draft: { ...state.draft!, offer: { offerId: deal.id } } }, offerText.confirmEnd(line(deal)), YES_NO)), awaiting: "confirm" });
  if (offerId) {
    const deal = on.find((entry) => entry.id === offerId);
    if (deal && state.awaiting !== "confirm") return confirm(deal);
    if (deal) await endOffer(ctx, deal.id, line(deal)); else await reply(ctx, offerText.alreadyEnded);
    return cleared(state);
  }
  const text = state.draft?.text ?? "", named = new Set(exactMatches(text, items).map((item) => item.id));
  const about = on.filter((deal) => [...(deal.productIds ?? []), ...(deal.freeIds ?? [])].some((id) => named.has(id)));
  const inApp = [...scheduled.items, ...scheduled.meals];
  const namesInApp = exactMatches(text, inApp.map(({ name }) => ({ id: name, title: { ar: name }, priceMinor: null }))).length > 0;
  if ((!on.length && inApp.length) || (namesInApp && !about.length)) { await reply(ctx, offerText.endInApp); return cleared(state); }
  if (!on.length) { await reply(ctx, offerText.noneToEnd); return cleared(state); }
  const choices = about.length ? about : on;
  if (choices.length === 1) return confirm(choices[0]!);
  return { ...(await ask(ctx, state, offerText.whichToEnd, choices.map((deal) => ({ label: line(deal), value: `offer:end:${deal.id}` })), 1)), awaiting: "choice" };
}

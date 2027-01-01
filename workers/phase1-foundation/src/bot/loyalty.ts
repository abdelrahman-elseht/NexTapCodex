// Owns the conversation that shows or changes the loyalty settings: understanding the request cheapest first
// (loyalty-read.ts patterns, then the decision model choosing what it is about from a closed list, never the text model),
// asking for each value not said, and showing every change, old value then new, before a yes. Excludes the write and Undo
// (loyalty-write.ts), and what is done in the app: turning loyalty on or off, other prizes and one customer's stamps.
import { tierHasFeature } from "../domain/entitlements";
import { defaultProgram, type LoyaltyProgram } from "../domain/loyalty";
import type { GiftInput } from "../domain/loyalty-gift";
import { MAX_MIN_ORDER_MINOR } from "../domain/loyalty-minimum";
import { COOLDOWN_MINUTES, STAMPS_NEEDED, orderOffName } from "../domain/loyalty-program-limits";
import { operatingPagePlan } from "../domain/operating-pages";
import { MAX_ORDER_OFF_PCT } from "../domain/order-deals";
import { ask, cleared, reply, type ActionContext } from "./chat";
import { botMay } from "./links";
import { looseLoyalty, readLoyalty, typedField } from "./loyalty-read";
import { loyaltyText as words } from "./loyalty-texts";
import { LOYALTY_CAPABILITIES, changeLoyalty, readSettings, type LoyaltySettings } from "./loyalty-write";
import type { DecisionModel } from "./models";
import { plainName } from "./offer-words";
import { loyaltyQuestion } from "./questions";
import { readRunningOffers } from "./report-offers";
import type { LoyaltyDraft, LoyaltyField, SessionState } from "./session";
import { botText, reportText } from "./texts";
import { answerOf, classify } from "./understanding";

const FIELDS: readonly LoyaltyField[] = ["friends", "stamps", "prize", "gap", "minimum"];
const isField = (id: string): id is LoyaltyField => FIELDS.includes(id as LoyaltyField);
/** The values most owners pick, as buttons beside a typed answer. */
const BUTTONS = { stamps: [5, 8, 10], prize: [10, 15, 20, 25], gap: [0, 360, 1440], minimum: [0] } as const;
const LIMITS = { stamps: STAMPS_NEEDED, prize: { min: 1, max: MAX_ORDER_OFF_PCT }, gap: COOLDOWN_MINUTES, minimum: { min: 0, max: MAX_MIN_ORDER_MINOR } } as const;

const withLoyalty = (state: SessionState, loyalty: LoyaltyDraft): SessionState => ({ ...state, draft: { ...state.draft, intent: "loyalty", loyalty } });

/** A whole message about the loyalty settings, with no model. Null for any other message. */
export async function startLoyalty(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const read = readLoyalty(text);
  if (!read) return null;
  if (read.kind === "show") return showSettings(ctx, state);
  if (read.kind === "on_off") return say(ctx, state, words.onOffInApp);
  return advanceLoyalty(ctx, withLoyalty(state, read.kind === "change" ? read.wish : {}));
}

/** The model said the message is about loyalty: what about it from a closed list, the values from the words. */
export async function understandLoyalty(decision: DecisionModel, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> {
  const found = looseLoyalty(text), answers = await classify(decision, { text, questions: [loyaltyQuestion], purpose: "bot.loyalty" });
  const about = answers ? answerOf(answers, loyaltyQuestion) : null;
  // not sure which setting: the buttons, and only the one picked is changed
  if (!about?.decided) return askWhich(ctx, withLoyalty(state, found));
  if (about.optionId === "show") return showSettings(ctx, state);
  if (about.optionId === "switch") return say(ctx, state, words.onOffInApp);
  if (about.optionId === "customer") return say(ctx, state, words.customerInApp);
  if (about.optionId === "other") return say(ctx, state, words.otherInApp);
  if (about.optionId === "prize_other") return advanceLoyalty(ctx, withLoyalty(state, { ...found, prize: undefined, ask: found.ask?.filter((field) => field !== "prize"), prizeInApp: true }));
  const missing = isField(about.optionId) && found[about.optionId] === undefined && !(about.optionId === "prize" && found.prizeInApp) ? [about.optionId] : [];
  return advanceLoyalty(ctx, withLoyalty(state, { ...found, ask: [...new Set([...found.ask ?? [], ...missing])] }));
}

async function say(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> { await reply(ctx, text); return cleared(state); }

/** What a loyalty button means, added to the change being made. */
export function chooseLoyalty(wish: LoyaltyDraft | undefined, choice: string): LoyaltyDraft {
  const [, field, value] = choice.split(":") as [string, LoyaltyField | "pick", string];
  // one of "which setting": its value if the message said it, else it is asked
  if (field === "pick") return isField(value) && wish?.[value] !== undefined ? { [value]: wish[value] } : { ask: [value as LoyaltyField] };
  return valued(wish, field, field === "friends" ? value as "owner" | "members" : Number(value));
}
const valued = (wish: LoyaltyDraft | undefined, field: LoyaltyField, value: LoyaltyDraft[LoyaltyField]): LoyaltyDraft => ({ ...wish, [field]: value, ask: wish?.ask?.filter((asked) => asked !== field) });

/** A typed answer to the value the bot asked for; null when the message is something else. */
export async function answerLoyalty(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const wish = state.draft?.loyalty ?? {}, field = missing(wish);
  if (!field) return null;
  const read = readLoyalty(text);
  // another setting named while this one is asked is a request of its own
  if (read && !(read.kind === "change" && read.wish[field] !== undefined && Object.keys(read.wish).length === 1)) return null;
  const value = typedField(text, field);
  return value === undefined ? null : advanceLoyalty(ctx, withLoyalty(state, valued(wish, field, value)));
}

/** The first value to ask for: said but not clear, or outside what the owner app takes. */
function missing(wish: LoyaltyDraft): LoyaltyField | undefined {
  return FIELDS.find((field) => {
    const value = wish[field];
    if (wish.ask?.includes(field)) return true;
    return typeof value === "number" && field !== "friends" && !(Number.isInteger(value) && value >= LIMITS[field].min && value <= LIMITS[field].max);
  });
}

type Money = (minor: number) => string;
const moneyOf = async (ctx: ActionContext): Promise<Money> => {
  const { currency } = await readRunningOffers(ctx.db, ctx.person, ctx.now);
  return (minor) => reportText.money(minor, currency);
};

/** The settings in words, as the confirmation, the result and the list of settings all say them. */
function wordsOf({ program, gift }: LoyaltySettings, money: Money): Record<LoyaltyField, string> {
  const name = plainName(program.rewardAr);
  return { friends: words.friends[program.groupStamps], stamps: words.stamps(program.stampsNeeded), gap: words.gap(program.cooldownMinutes),
    prize: gift.kind === "text" ? words.prizeByStaff(name) : gift.kind === "deal" && gift.maxMinor !== undefined ? words.prizeMost(name, money(gift.maxMinor)) : name,
    minimum: program.minOrderMinor ? money(program.minOrderMinor) : words.anyOrder };
}

/** Nothing was ever saved over what a new business starts with. */
const neverSetUp = (program: LoyaltyProgram) => !program.giftId && (Object.keys(defaultProgram) as Array<keyof LoyaltyProgram>).every((key) => program[key] === defaultProgram[key]);

async function refusal(ctx: ActionContext, capabilities: readonly string[]): Promise<string | null> {
  for (const capability of capabilities) if (!await botMay(ctx.db, ctx.person, capability)) return botText.notAllowed;
  const plan = await operatingPagePlan(ctx.db, ctx.person);
  return !plan ? words.notOperating : tierHasFeature(plan.planTier, "loyalty") ? null : words.notInPlan;
}

async function showSettings(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const refused = await refusal(ctx, ["page:edit"]);
  if (refused) return say(ctx, state, refused);
  const settings = await readSettings(ctx);
  if (neverSetUp(settings.program)) return say(ctx, state, words.notSetUp);
  const now = wordsOf(settings, await moneyOf(ctx));
  return say(ctx, state, [words.settings(settings.program.enabled), ...FIELDS.map((field) => words.value(words.fields[field], now[field])), words.settingsHint].join("\n"));
}

/** The settings with the wish on top; `gift` only when the prize changes. A percent prize keeps its other conditions. */
function applied({ program, gift }: LoyaltySettings, wish: LoyaltyDraft): { program: LoyaltyProgram; gift?: GiftInput } {
  const next: LoyaltyProgram = { ...program, groupStamps: wish.friends ?? program.groupStamps, stampsNeeded: wish.stamps ?? program.stampsNeeded,
    cooldownMinutes: wish.gap ?? program.cooldownMinutes, minOrderMinor: wish.minimum ?? program.minOrderMinor };
  const old = gift.kind === "deal" && gift.deal.kind === "order_off" ? gift.deal.pct : undefined;
  if (wish.prize === undefined || wish.prize === old) return { program: next };
  const percent = `${wish.prize}%`, name = orderOffName({ en: percent, ar: percent });
  if (old === undefined || gift.kind !== "deal") return { program: { ...next, rewardEn: name.en, rewardAr: name.ar }, gift: { kind: "deal", deal: { kind: "order_off", pct: wish.prize } } };
  // the saved name may say the order it starts from: only its percent changes
  const renamed = (saved: string, fresh: string) => new RegExp(`(?<!\\d)${old}%`).test(saved) ? saved.replace(new RegExp(`(?<!\\d)${old}%`), percent) : fresh;
  return { program: { ...next, rewardEn: renamed(program.rewardEn, name.en), rewardAr: renamed(program.rewardAr, name.ar) }, gift: { ...gift, deal: { ...gift.deal, pct: wish.prize } } };
}

/** Asks for the next value, shows the whole change for a yes, or (after the yes) saves it if it is still the one shown. */
export async function advanceLoyalty(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const wish = state.draft?.loyalty ?? looseLoyalty(state.draft?.text ?? "");
  const refused = await refusal(ctx, LOYALTY_CAPABILITIES);
  if (refused) return say(ctx, state, refused);
  const before = await readSettings(ctx);
  if (neverSetUp(before.program)) return say(ctx, state, words.notSetUp);
  const money = await moneyOf(ctx), step = missing(wish);
  if (step) return askValue(ctx, withLoyalty(state, wish), step, money);
  const wanted = FIELDS.filter((field) => wish[field] !== undefined);
  if (!wanted.length) return wish.prizeInApp ? say(ctx, state, words.prizeInApp) : askWhich(ctx, withLoyalty(state, wish));

  const { program, gift } = applied(before, wish);
  const was = wordsOf(before, money), becomes = wordsOf({ program, gift: gift ? { v: 1, items: [], ...gift } as LoyaltySettings["gift"] : before.gift }, money);
  const lines = (fields: readonly LoyaltyField[]) => fields.map((field) => words.value(words.fields[field], becomes[field]));
  const changed = wanted.filter((field) => field === "prize" ? Boolean(gift) : was[field] !== becomes[field]);
  const leftOut = [...(wish.prizeInApp ? [words.prizeLeftOut] : []), ...(wish.partly ? [words.partLeftOut] : [])];
  if (!changed.length) return say(ctx, state, [words.already, ...lines(wanted), ...leftOut].join("\n"));
  const shown = [words.confirm, ...changed.map((field) => words.change(words.fields[field], was[field], becomes[field])),
    // a card keeps its own number until its next stamp (domain/loyalty-target.ts), and the gifts it earned (loyalty-gift-list.ts)
    ...(changed.includes("stamps") ? [program.stampsNeeded < before.program.stampsNeeded ? words.cardsLowered : words.cardsRaised] : []),
    ...(changed.includes("prize") ? [words.earnedStays] : []), ...(before.program.enabled ? [] : [words.staysOff]), ...leftOut, words.ask].join("\n");
  const confirming = state.awaiting === "confirm";
  if (confirming && shown === wish.shown) { await changeLoyalty(ctx, before, program, gift, words.done(lines(changed).join("\n"))); return cleared(state); }
  return { ...(await ask(ctx, withLoyalty(state, { ...wish, shown }), confirming ? `${words.changedMeanwhile}\n${shown}` : shown,
    [{ label: botText.buttons.yes, value: "yes" }, { label: botText.buttons.no, value: "no" }])), awaiting: "confirm" };
}

const askWhich = async (ctx: ActionContext, state: SessionState): Promise<SessionState> =>
  ({ ...(await ask(ctx, state, words.which, FIELDS.map((field) => ({ label: words.fields[field], value: `loyalty:pick:${field}` })), 1)), awaiting: "choice" });

async function askValue(ctx: ActionContext, state: SessionState, field: LoyaltyField, money: Money): Promise<SessionState> {
  const show = async (text: string, choices: Array<{ label: string; value: string | number }>, perRow = choices.length): Promise<SessionState> =>
    ({ ...(await ask(ctx, state, text, choices.map(({ label, value }) => ({ label, value: `loyalty:${field}:${value}` })), perRow)), awaiting: "loyalty" });
  if (field === "friends") return show(words.whichFriends, (["members", "owner"] as const).map((value) => ({ label: words.friends[value], value })), 1);
  const buttons = (label: (value: number) => string) => BUTTONS[field].map((value) => ({ label: label(value), value }));
  if (field === "stamps") return show(words.whichStamps(STAMPS_NEEDED.min, STAMPS_NEEDED.max), buttons(String));
  if (field === "prize") return show(words.whichPrize(MAX_ORDER_OFF_PCT), buttons((value) => `${value}%`));
  if (field === "gap") return show(words.whichGap(words.gap(COOLDOWN_MINUTES.max)), buttons(words.gap));
  return show(words.whichMinimum(money(MAX_MIN_ORDER_MINOR)), buttons(() => words.anyOrder));
}

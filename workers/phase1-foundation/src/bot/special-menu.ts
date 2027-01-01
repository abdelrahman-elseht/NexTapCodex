// Owns the steps that make a special menu (owner, Jan 1), or open one there is to change it or use it again: started by words (special-menu-read.ts patterns, then the decision model
// choosing the occasion from a closed list, never the text model) or buttons, then when it runs, this menu only or added to the usual one, the
// items, and everything shown before a yes, where each answer can still be changed. Nothing is written before that yes. Excludes the ticks
// (special-menu-items.ts), what the confirmation says (special-menu-preview.ts), the write and Undo (special-menu-save.ts), and seeing,
// ending and choosing a menu there is (special-menu-manage.ts).
import type { Catalog } from "../domain/catalog";
import { loadEditableCatalog } from "../domain/catalog-item-edit";
import { requireBusinessProFeature } from "../domain/entitlements";
import { MAX_MENU_TIME_NAME, MAX_MENU_TIMES } from "../domain/menu-times";
import { nextOccasion, nextYearly, type HijriOccasion } from "../domain/occasion-dates";
import { shiftDay } from "../domain/order-records";
import { offSometimes } from "../domain/special-menu-edit";
import { askRows, cleared, reply, YES, type ActionContext, type Choice } from "./chat";
import { botMay } from "./links";
import type { DecisionModel } from "./models";
import { hasOtherUnpublishedEdits } from "./publish-queue";
import { occasionQuestion } from "./questions";
import { readCafeDay } from "./report-numbers";
import type { SessionState } from "./session";
import { shortPrint, type Occasion, type SpecialDraft, type SpecialWhen } from "./special-menu-draft";
import { nextRun } from "./special-menu-days";
import { draftForOneDay, goneItems } from "./special-menu-open";
import { itemsView, pressItems, sectionsOf, typeItems } from "./special-menu-items";
import { draftName, planSpecial, shownName } from "./special-menu-preview";
import { readHours, readSpecial } from "./special-menu-read";
import { addSpecialMenu, changeSpecialMenu, MENU_CAPABILITY, refusalOf } from "./special-menu-save";
import { specialText as words } from "./special-menu-texts";
import { botText } from "./texts";
import { answerOf, askGuardOnly, classify, refuse } from "./understanding";

const { buttons } = words;
const HIJRI = new Set<string>(["ramadan", "last_ten", "fitr", "adha"] satisfies HijriOccasion[]);
const isHijri = (occasion: string | undefined): occasion is HijriOccasion => HIJRI.has(occasion ?? "");
const WEEKEND = [5, 6];
const weekdayOf = (date: string) => new Date(date).getUTCDay();
const today = async (ctx: ActionContext) => (await readCafeDay(ctx.db, ctx.person, ctx.now)).today;
const keep = (state: SessionState, special: SpecialDraft): SessionState => ({ ...state, draft: { ...state.draft, intent: "special_menu", special }, awaiting: special.step === "confirm" ? "confirm" : "special" });
async function say(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> { await reply(ctx, text); return cleared(state); }

/** A whole message that asks for a special menu, with no model. Null for any other. `loose`: no model is there to ask, so unknown words pass. */
export async function startSpecialMenu(ctx: ActionContext, state: SessionState, text: string, loose = false): Promise<SessionState | null> {
  // most messages are about something else: no database read for them
  if (!readSpecial(text, ctx.now.toISOString().slice(0, 10)).wish) return null;
  const read = readSpecial(text, await today(ctx));
  return read.wish && !read.other && (read.strict || loose) ? begin(ctx, state, read.when, read.badDates) : null;
}

/** The model said the message is about a special menu: when, from the words, else the occasion from a closed list, else the buttons. */
export async function understandSpecialMenu(decision: DecisionModel | null, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> {
  const read = readSpecial(text, await today(ctx));
  if (read.when.occasion || read.badDates || !decision) return begin(ctx, state, read.when, read.badDates);
  const answers = await classify(decision, { text, questions: [occasionQuestion], purpose: "bot.special_menu" });
  const answer = answers ? answerOf(answers, occasionQuestion) : null;
  return begin(ctx, state, answer?.decided && answer.optionId !== "other" ? answer.optionId === "weekend" ? { occasion: "days", days: WEEKEND } : { occasion: answer.optionId as Occasion } : {});
}

async function begin(ctx: ActionContext, state: SessionState, when: SpecialWhen, badDates = false): Promise<SessionState> {
  if (!await botMay(ctx.db, ctx.person, MENU_CAPABILITY)) return say(ctx, state, botText.notAllowed);
  let catalog: Catalog;
  try { await requireBusinessProFeature(ctx.db, ctx.person.businessId, "menuTimesEdit"); catalog = await loadEditableCatalog(ctx.db, ctx.person); } catch (error) { return say(ctx, state, refusalOf(error)); }
  if ((catalog.menuTimes?.length ?? 0) >= MAX_MENU_TIMES) return say(ctx, state, words.tooMany(MAX_MENU_TIMES));
  if (!sectionsOf(catalog, "only").length) return say(ctx, state, words.noItems);
  if (badDates) { await reply(ctx, words.badDates); return askStep(ctx, state, { occasion: "dates", ...withWhen({ step: "dates" }, when) }); }
  return settleWhen(ctx, state, withWhen({ step: "occasion" }, when), when.occasion === "eid");
}

/** A menu there is, in the same steps: everything as it is now, or the one step `edit` names. `when`: its dates are asked or proposed first. */
export async function openSpecialMenu(ctx: ActionContext, state: SessionState, draft: SpecialDraft, { edit, when, eid }: { edit?: string | undefined; when?: boolean; eid?: boolean } = {}): Promise<SessionState> {
  if (edit) return chooseSpecialMenu(ctx, keep(state, draft), `edit:${edit}`);
  return when ? settleWhen(ctx, state, draft, eid) : askStep(ctx, state, draft);
}

/** What was said of the time, over what was known: an occasion starts afresh, dates and week days take each other's place. */
function withWhen(draft: SpecialDraft, { occasion, days, weekly, from, to }: SpecialWhen): SpecialDraft {
  const named = occasion && occasion !== "dates" && occasion !== "days" && occasion !== "eid" ? occasion : undefined;
  if (named) return { ...draft, occasion: named, days, weekly: undefined, from, to };
  if (from) return { ...draft, occasion: draft.occasion && draft.occasion !== "days" ? draft.occasion : "dates", days, weekly: undefined, from, to };
  if (days) return { ...draft, occasion: "days", days, weekly, from: undefined, to: undefined };
  return { ...draft, ...(occasion && occasion !== "eid" ? { occasion, from: undefined, to: undefined } : {}), ...(weekly === undefined ? {} : { weekly }) };
}

/** The next question about the time, or the step after it when it is all known. */
async function settleWhen(ctx: ActionContext, state: SessionState, draft: SpecialDraft, eid = false): Promise<SessionState> {
  if (eid) return askStep(ctx, state, { ...draft, step: "eid" });
  if (!draft.occasion) return askStep(ctx, state, { ...draft, step: "occasion" });
  if (draft.from || draft.weekly) return settled(ctx, state, draft);
  if (isHijri(draft.occasion)) {
    const dates = nextOccasion(draft.occasion, await today(ctx));
    return askStep(ctx, state, dates ? { ...draft, ...dates, step: "propose" } : { ...draft, step: "dates" });
  }
  if (draft.occasion !== "days") return askStep(ctx, state, { ...draft, step: draft.occasion === "christmas" ? "christmas" : "dates" });
  if (!draft.days?.length) return askStep(ctx, state, { ...draft, step: "days" });
  if (draft.weekly === undefined) return askStep(ctx, state, { ...draft, step: "repeat" });
  return settled(ctx, state, { ...draft, ...nextTime(draft.days, await today(ctx)) });
}
const settled = (ctx: ActionContext, state: SessionState, draft: SpecialDraft) => askStep(ctx, state, { ...draft, winner: undefined, step: draft.edit ? "confirm" : "mode" });

/** The next run of these week days that starts after today, as its first and last date. */
function nextTime(days: readonly number[], now: string): { from: string; to: string } {
  let from = shiftDay(now, 1);
  while (!days.includes(weekdayOf(from)) || (days.length < 7 && days.includes(weekdayOf(shiftDay(from, -1))))) from = shiftDay(from, 1);
  return { from, to: Array.from({ length: 7 }, (_, at) => shiftDay(from, at)).filter((date) => days.includes(weekdayOf(date))).at(-1)! };
}

const BACK: Choice = { label: buttons.back, value: "back" }, NO: Choice = { label: botText.buttons.no, value: "no" };
const pairs = (choices: Choice[]): Choice[][] => Array.from({ length: Math.ceil(choices.length / 2) }, (_, row) => choices.slice(row * 2, row * 2 + 2));

/** Asks the draft's step. `how`: in place of the message whose button was pressed, or a new one (chat.ts askRows). */
async function askStep(ctx: ActionContext, state: SessionState, draft: SpecialDraft, how: "send" | "redraw" | "tick" = "send", before = ""): Promise<SessionState> {
  const show = (text: string, rows: Choice[][], back = true) => askRows(ctx, keep(state, draft), `${before}${text}`, [...rows, back ? [BACK, NO] : [NO]], how);
  const { step, days = [] } = draft, name = draftName(draft).ar, occasion = (id: keyof typeof words.occasions): Choice => ({ label: words.occasions[id], value: `occ:${id}` });
  if (step === "confirm" || step === "clash") return confirm(ctx, state, draft, before);
  if (step === "occasion") return show(words.whichOccasion, pairs((["weekend", "days", "ramadan", "last_ten", "fitr", "adha", "christmas", "dates"] as const).map(occasion)), Boolean(draft.edit));
  if (step === "eid") return show(words.whichEid, [[occasion("fitr"), occasion("adha")]]);
  if (step === "christmas") { const now = await today(ctx); return show(words.whichChristmas, [[nextYearly(12, 25, now), nextYearly(1, 7, now)].map((date) => ({ label: words.day(date), value: `on:${date}` })), [{ label: buttons.otherDates, value: "dates" }]]); }
  if (step === "days") return show(words.whichDays, [...pairs([6, 0, 1, 2, 3, 4, 5].map((day) => ({ label: `${days.includes(day) ? "✅ " : "▫️ "}${words.weekday(day)}`, value: `day:${day}` }))), [{ label: buttons.ok, value: "go" }]]);
  if (step === "repeat") {
    const next = nextTime(days, await today(ctx));
    return show(words.repeat(days), [[{ label: words.everyWeek, value: "weekly" }], [{ label: words.once(next.from, next.to), value: "once" }], [{ label: buttons.otherDays, value: "days" }]]);
  }
  if (step === "propose") return show(words.propose(name, draft.from!, draft.to!, isHijri(draft.occasion)), [[{ label: buttons.ok, value: "go" }], [{ label: buttons.earlier, value: "move:-1" }, { label: buttons.later, value: "move:1" }], [{ label: buttons.otherDates, value: "dates" }]]);
  if (step === "dates") return show(words.whichDates, []);
  if (step === "hours") return show(words.whichHours, [[{ label: buttons.wholeDay, value: "whole" }]]);
  if (step === "name") return show(words.whichName(MAX_MENU_TIME_NAME), []);
  const catalog = await loadEditableCatalog(ctx.db, ctx.person);
  if (step === "mode") {
    const canAdd = catalog.products.some((product) => product.visible && offSometimes(catalog, product));
    return show(`${words.whichMode(name)}${canAdd ? "" : words.nothingToAdd}`, [[{ label: words.only, value: "only" }], ...(canAdd ? [[{ label: words.added, value: "added" }]] : [])]);
  }
  if (!sectionsOf(catalog, draft.mode).length) return say(ctx, state, words.noItems);
  const view = itemsView(draft, catalog, name);
  return askRows(ctx, keep(state, draft), `${before}${view.text}`, view.rows, how);
}

/** Shows the whole menu for a yes; first asks which one runs where it meets another of its rank. With `answer` (the yes) it is saved, if it is
 *  still what the owner saw. */
async function confirm(ctx: ActionContext, state: SessionState, draft: SpecialDraft, before = "", answer?: string): Promise<SessionState> {
  const catalog = await loadEditableCatalog(ctx.db, ctx.person), name = draftName(draft).ar;
  const { base } = draft;
  if (base && !catalog.menuTimes?.some((time) => time.id === base.id)) return say(ctx, state, words.menuGone(name));
  // used again: not without its new dates
  if (base?.again && !draft.from && !draft.weekly) return askStep(ctx, state, { ...draft, edit: true, step: draft.occasion === "days" ? "days" : "dates" });
  const plan = planSpecial(draft, catalog, await readCafeDay(ctx.db, ctx.person, ctx.now), base?.again ? await goneItems(ctx, catalog, base.id) : []);
  if (!plan) return askStep(ctx, state, { ...draft, step: "items" }, "send", `${words.pickFirst}\n\n`);
  if (plan.clash) {
    const { name: old, when } = plan.clash;
    return askRows(ctx, keep(state, { ...draft, step: "clash" }), words.clash(name, old, when), [[{ label: buttons.theNew(name), value: "new" }], [{ label: old, value: "old" }], [{ label: buttons.when, value: "edit:when" }], [BACK, NO]]);
  }
  const edits = [[{ label: buttons.items, value: "edit:items" }, { label: buttons.when, value: "edit:when" }], [{ label: buttons.hours, value: "edit:hours" }, { label: buttons.name, value: "edit:name" }]];
  if (plan.same) return askRows(ctx, keep(state, { ...draft, step: "confirm", edit: undefined }), `${before}${plan.text}\n${words.whatToChange}`, [...edits, [{ label: buttons.oneDay, value: "one_day" }], [NO]]);
  const dirty = await hasOtherUnpublishedEdits({ DB: ctx.db }, ctx.person.pageId, catalog), text = `${plan.text}${dirty ? `\n${botText.otherEdits}` : ""}\n${!base ? words.ask : base.again ? words.askAgain : words.askChange}`, shown = shortPrint(text);
  if (answer && shown === draft.shown) { await (base ? changeSpecialMenu : addSpecialMenu)(ctx, catalog, plan, answer !== "draft_only"); return cleared(state); }
  return askRows(ctx, keep(state, { ...draft, step: "confirm", edit: undefined, shown }), `${answer ? `${words.changedMeanwhile}\n` : before}${text}`, [
    ...yesRows(dirty),
    ...edits, [BACK, NO]]);
}

/** The yes of a change to the menu; with edits made in the app beside it, whether those go out too. */
export const yesRows = (dirty: boolean): Choice[][] => { const { yes, publishAll, draftOnly } = botText.buttons; return dirty ? [[{ label: publishAll, value: "publish_all" }], [{ label: draftOnly, value: "draft_only" }]] : [[{ label: yes, value: "yes" }]]; };

/** A new menu for the next day this one runs, or a day that is asked; the one it came from stays as it is. */
async function forOneDay(ctx: ActionContext, state: SessionState, id: string): Promise<SessionState> {
  const catalog = await loadEditableCatalog(ctx.db, ctx.person), time = catalog.menuTimes?.find((one) => one.id === id);
  if (!time) return say(ctx, state, botText.changedMeanwhile);
  const date = time.to ? undefined : nextRun(catalog.menuTimes!, time, await today(ctx))?.from;
  return askStep(ctx, state, draftForOneDay(catalog, time, date && words.oneDayName(shownName(time), date, MAX_MENU_TIME_NAME), date));
}

/** A pressed button. */
export async function chooseSpecialMenu(ctx: ActionContext, state: SessionState, choice: string): Promise<SessionState> {
  const draft = state.draft!.special!, { step } = draft, [kind, value = ""] = choice.split(/:(.*)/s) as [string, string?];
  const go = (next: Partial<SpecialDraft>, how?: "redraw" | "tick") => askStep(ctx, state, { ...draft, ...next }, how);
  try {
    if (choice === "yes" || choice === "publish_all" || choice === "draft_only") return await confirm(ctx, state, draft, "", choice);
    if (choice === "one_day") return await forOneDay(ctx, state, draft.base!.id);
    if (kind === "edit") return await go({ edit: true, step: value !== "when" ? value as "items" : isHijri(draft.occasion) ? "propose" : draft.occasion === "days" ? "days" : "dates", ...(value === "items" ? { section: 0, page: 0 } : {}) });
    if (step === "items") {
      const catalog = await loadEditableCatalog(ctx.db, ctx.person), next = sectionsOf(catalog, draft.mode).length ? pressItems(draft, catalog, choice) : null;
      if (next) return await askStep(ctx, state, next, next.picks !== draft.picks ? "tick" : "redraw");
      if (choice === "finish") return await go({ step: "confirm" });
    }
    if (choice === "back") return await go(backFrom(draft));
    if (kind === "occ") return await settleWhen(ctx, state, withWhen(draft, value === "weekend" ? { occasion: "days", days: WEEKEND } : { occasion: value as Occasion, ...(value === "days" ? { days: [] } : {}) }));
    if (kind === "on") return await settled(ctx, state, { ...draft, from: value, to: value });
    if (kind === "day") { const day = Number(value), days = draft.days ?? []; return await go({ days: days.includes(day) ? days.filter((one) => one !== day) : [...days, day].sort((a, b) => a - b) }, "tick"); }
    if (kind === "move") return await go({ from: shiftDay(draft.from!, Number(value)), to: shiftDay(draft.to!, Number(value)) }, "redraw");
    if (choice === "go") return step === "propose" ? await settled(ctx, state, draft) : draft.days?.length ? await settleWhen(ctx, state, { ...draft, weekly: undefined, from: undefined, to: undefined }) : await askStep(ctx, state, draft, "send", `${words.pickDay}\n`);
    if (choice === "weekly" || choice === "once") return await settleWhen(ctx, state, { ...draft, weekly: choice === "weekly", from: undefined, to: undefined });
    if (choice === "days" || choice === "dates") return await go({ step: choice });
    if (choice === "only" || choice === "added") return await go({ mode: choice, step: "items", section: 0, page: 0 });
    if (choice === "whole") return await go(withHours(draft, undefined));
    return await go({ winner: choice as "new" | "old", step: "confirm" });
  } catch (error) { return say(ctx, state, refusalOf(error)); }
}

/** Hours the owner gave; a menu there is then has these alone. */
const withHours = ({ base }: SpecialDraft, hours: SpecialDraft["hours"]): Partial<SpecialDraft> => ({ hours, winner: undefined, step: "confirm", ...(base ? { base: { ...base, moreHours: undefined, allDay: hours ? undefined : true } } : {}) });

function backFrom(draft: SpecialDraft): Partial<SpecialDraft> {
  const { step, occasion } = draft, when = isHijri(occasion) ? "propose" : occasion === "christmas" ? "christmas" : occasion === "dates" ? "dates" : "repeat";
  if (step === "confirm" || step === "clash") return { step: "items", winner: undefined, section: draft.section ?? 0, ...(draft.base ? { edit: true } : {}) };
  if (draft.edit || step === "hours" || step === "name") return { step: "confirm" };
  if (step === "items") return { step: "mode" };
  return { step: step === "mode" ? when : "occasion" };
}

/** A typed answer to the step on screen; null when the message is something else, which ends this request. `decision`: the guard, for a name. */
export async function answerSpecialMenu(decision: DecisionModel, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const draft = state.draft!.special!, { step } = draft;
  if (text.startsWith("/")) return null;
  try {
    if (step === "name") {
      const name = text.replace(/\s+/g, " ").trim();
      if (name.length > MAX_MENU_TIME_NAME) return await askStep(ctx, state, draft, "send", `${words.badName(MAX_MENU_TIME_NAME)}\n`);
      const guard = await askGuardOnly(decision, name);
      if (guard.verdict === "refused") { await refuse(ctx, "text", "name"); return cleared(state); }
      return guard.verdict === "unsure" ? await askStep(ctx, state, draft, "send", `${botText.guardUnsure}\n`) : await askStep(ctx, state, { ...draft, name, step: "confirm" });
    }
    if (YES.test(text)) {
      if (step === "propose" || step === "days") return await chooseSpecialMenu(ctx, state, "go");
      await reply(ctx, botText.useButtons);
      return state;
    }
    const read = readSpecial(text, await today(ctx));
    // a wish of its own starts again; anything else is an answer to the step
    if (read.wish || read.other) return null;
    if (step === "hours") {
      const hours = readHours(text);
      if (hours) return await askStep(ctx, state, { ...draft, ...withHours(draft, hours === "day" ? undefined : hours) });
      return /[\d٠-٩]/.test(text) ? await askStep(ctx, state, draft, "send", `${words.badHours}\n`) : null;
    }
    if (step === "items") {
      const typed = typeItems(draft, await loadEditableCatalog(ctx.db, ctx.person), text);
      if (typed) return await askStep(ctx, state, typed.draft, "send", `${words.ticked(typed.names)}\n\n`);
      // a few words may be a name with a slip in it; a sentence is another request
      return text.trim().split(/\s+/).length <= 3 ? await askStep(ctx, state, draft, "send", `${words.noSuchItem}\n\n`) : null;
    }
    if (step === "mode" || step === "clash") return null;
    if (read.badDates) return await askStep(ctx, state, { ...draft, step: "dates" }, "send", `${words.badDates}\n`);
    const { when } = read;
    return read.strict && (when.occasion || when.weekly !== undefined) ? await settleWhen(ctx, state, withWhen(draft, when), when.occasion === "eid") : null;
  } catch (error) { return say(ctx, state, refusalOf(error)); }
}

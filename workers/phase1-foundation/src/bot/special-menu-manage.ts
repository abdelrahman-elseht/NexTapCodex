// Owns the conversation about the special menus there are (owner, Jan 1), and is where a message or a button about any special menu comes in:
// what runs on the coming days, ending one (now, after today, or a weekly one's next time), and which one is changed or used again, which then
// goes through the steps that make one (special-menu.ts). Patterns first, then the decision model's closed lists, never the text model; nothing
// is written before a yes. Excludes the patterns (special-menu-manage-read.ts), the days (special-menu-days.ts) and the write (special-menu-save.ts).
import type { Catalog } from "../domain/catalog";
import { loadEditableCatalog } from "../domain/catalog-item-edit";
import { requireBusinessProFeature } from "../domain/entitlements";
import { siteMenuTimes, type MenuTime } from "../domain/menu-times";
import { shiftDay } from "../domain/order-records";
import { endedSpecialMenu, onMenu, skippedSpecialMenu } from "../domain/special-menu-change";
import { cafeNow, isOver, isSpecial, lastDay, nextRun, type CafeNow } from "../domain/special-menu-days";
import { skipName } from "../domain/special-menu-occasions";
import { itemName } from "./actions";
import { ask, askRows, cleared, reply, type ActionContext, type Choice } from "./chat";
import { botMay } from "./links";
import type { DecisionModel } from "./models";
import { hasOtherUnpublishedEdits } from "./publish-queue";
import { menusQuestion, whichMenuQuestion } from "./questions";
import { readCafeDay } from "./report-numbers";
import type { MenusDraft, SessionState } from "./session";
import { chooseSpecialMenu, openSpecialMenu, startSpecialMenu, understandSpecialMenu, yesRows } from "./special-menu";
import { scheduleWords, wordsOn } from "./special-menu-days";
import { shortPrint } from "./special-menu-draft";
import { typeItems } from "./special-menu-items";
import { asksWhen, readAskedDay, readMenuChange, readMenusWish, readWhichMenus, type MenusWish } from "./special-menu-manage-read";
import { draftToChange, draftToUseAgain } from "./special-menu-open";
import { shownName } from "./special-menu-preview";
import { MENU_CAPABILITY, refusalOf, saveMenuChange } from "./special-menu-save";
import { specialText as words } from "./special-menu-texts";
import { botText } from "./texts";
import { answerOf, classify } from "./understanding";

const { buttons } = words;
const MAX_NAMES = 10;
type Picking = "end" | "again" | "change";
interface Menus { catalog: Catalog; times: MenuTime[]; special: MenuTime[]; cafe: CafeNow }
async function say(ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> { await reply(ctx, text); return cleared(state); }

/** The café's menus and its day, or the line that refuses. Seeing them asks for what seeing the menu does; a change also for the plan. */
async function openMenus(ctx: ActionContext, wish: MenusWish): Promise<Menus | string> {
  if (!await botMay(ctx.db, ctx.person, MENU_CAPABILITY)) return botText.notAllowed;
  try {
    if (wish !== "see") await requireBusinessProFeature(ctx.db, ctx.person.businessId, "menuTimesEdit");
    const catalog = await loadEditableCatalog(ctx.db, ctx.person), times = catalog.menuTimes ?? [];
    return { catalog, times, special: times.filter(isSpecial), cafe: cafeNow(times, await readCafeDay(ctx.db, ctx.person, ctx.now), ctx.now) };
  } catch (error) { return refusalOf(error); }
}

/** A whole message about special menus, with no model: about the ones there are, else a new one. Null for any other. */
export async function startMenus(ctx: ActionContext, state: SessionState, text: string, loose = false): Promise<SessionState | null> {
  const day = ctx.now.toISOString().slice(0, 10), wish = readMenusWish(text, day);
  if (!wish) return startSpecialMenu(ctx, state, text, loose);
  const menus = await openMenus(ctx, wish);
  if (typeof menus === "string") return loose || readWhichMenus(text, [], day).known ? say(ctx, state, menus) : null;
  const { found, known, rest } = readWhichMenus(text, menus.special, menus.cafe.date);
  const clear = wish === "change" && found[0] ? changeOf(menus, found[0], text, rest).known : known;
  return clear || loose ? follow(ctx, state, menus, wish, text, found) : null;
}

/** The model said the message is about a special menu: what it wants and which menu, from closed lists, else from the words. */
export async function understandMenus(decision: DecisionModel | null, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> {
  const said = readMenusWish(text, ctx.now.toISOString().slice(0, 10)), menus = await openMenus(ctx, said ?? "see");
  if (typeof menus === "string") return say(ctx, state, menus);
  const whichQuestion = whichMenuQuestion(menus.special.map((time) => ({ id: time.id, label: shownName(time) })));
  const answers = decision && menus.special.length ? await classify(decision, { text, purpose: "bot.special_menu", questions: [menusQuestion, whichQuestion] }) : null;
  const answer = answers && answerOf(answers, menusQuestion), wish = answer?.decided && answer.optionId !== "other" ? answer.optionId as MenusWish | "make" : said;
  if (!wish || wish === "make") return understandSpecialMenu(decision, ctx, state, text);
  const which = answers && answerOf(answers, whichQuestion), { found } = readWhichMenus(text, menus.special, menus.cafe.date);
  return follow(ctx, state, menus, wish, text, found.length || !which?.decided ? found : menus.special.filter((time) => time.id === which.optionId));
}

/** Does what is wanted with the menus the words name, or asks which one. */
async function follow(ctx: ActionContext, state: SessionState, menus: Menus, wish: MenusWish, text: string, found: MenuTime[]): Promise<SessionState> {
  const { special, cafe } = menus;
  if (wish === "see") return see(ctx, state, menus, text, found);
  const over = special.filter((time) => isOver(time, cafe.date)), coming = special.filter((time) => !over.includes(time));
  if (wish === "delete") { await reply(ctx, words.deleteInApp); if (!coming.length || (found.length && !found.some((time) => coming.includes(time)))) return cleared(state); }
  const what: Picking = wish === "delete" ? "end" : wish === "change" && found.length && found.every((time) => over.includes(time)) ? "again" : wish, pool = what === "again" ? over : coming;
  const fit = found.filter((time) => pool.includes(time)), { named } = readWhichMenus(text, special, cafe.date);
  if (fit.length === 1) return act(ctx, state, menus, what, fit[0]!, text);
  if (found.length && !fit.length) return say(ctx, state, what === "again" ? words.alreadyOn(shownName(found[0]!), words.when(found[0]!)) : words.over(shownName(found[0]!)));
  if (!pool.length) return say(ctx, state, { end: words.noneToEnd, change: words.noneToChange, again: words.noneOver }[what]);
  if (!named && pool.length === 1) return act(ctx, state, menus, what, pool[0]!, text);
  return pick(ctx, state, what, fit.length ? fit : pool, text, named && !fit.length ? `${words.notFound} ` : "");
}

/** Asks which menu; those of one name are told apart by their days. */
async function pick(ctx: ActionContext, state: SessionState, what: Picking, times: readonly MenuTime[], text: string, before = ""): Promise<SessionState> {
  const label = (time: MenuTime) => times.some((one) => one !== time && shownName(one) === shownName(time)) ? `${shownName(time)} (${words.when(time)})` : shownName(time);
  return { ...await ask(ctx, { ...state, draft: { intent: "special_menu", menus: {}, text } }, `${before}${words.which[what]}`, [...times.map((time) => ({ label: label(time), value: `${what}:${time.id}` })), { label: botText.buttons.no, value: "no" }], 1), awaiting: "choice" };
}

async function see(ctx: ActionContext, state: SessionState, { times, special, cafe }: Menus, text: string, found: readonly MenuTime[]): Promise<SessionState> {
  const day = asksWhen(text) ? null : readAskedDay(text, cafe.date), over = special.filter((time) => isOver(time, cafe.date));
  const answer = day && day !== cafe.date ? words.dayRuns(day, wordsOn(times, day, cafe)) : found.length && !day ? found.map((time) => over.includes(time) ? words.over(shownName(time)) : words.runs(words.named(shownName(time)), words.when(time))).join("\n")
    : special.length ? scheduleWords(times, cafe) : words.noneYet;
  const choices: Choice[] = [...(special.length > over.length ? [{ label: buttons.end, value: "end" }, { label: buttons.change, value: "change" }] : []), ...(over.length ? [{ label: buttons.again, value: "again" }] : []), { label: buttons.make, value: "make" }];
  return { ...await ask(ctx, { ...state, draft: { intent: "special_menu", menus: {} } }, answer, choices), awaiting: "choice" };
}

/** The menu's answers with the change the message asks for; items it names are ticked. */
function changeOf({ catalog, cafe }: Menus, time: MenuTime, text: string, rest: string) {
  const change = readMenuChange(text, rest, draftToChange(catalog, time, cafe.date), cafe.date, cafe.opens), items = change.edit ? null : typeItems(change.draft, catalog, rest);
  return { ...change, ...(items ? { draft: items.draft } : {}) };
}

async function act(ctx: ActionContext, state: SessionState, menus: Menus, what: Picking, time: MenuTime, text: string): Promise<SessionState> {
  if (what === "end") return askEnd(ctx, state, menus, time);
  if (what === "again") { const { draft, eid } = draftToUseAgain(menus.catalog, time, menus.cafe.date); return openSpecialMenu(ctx, state, draft, { when: true, eid }); }
  const { draft, edit } = changeOf(menus, time, text, readWhichMenus(text, [time], menus.cafe.date).rest);
  return openSpecialMenu(ctx, state, draft, { edit });
}

/** When it ends: only the ways that differ for this menu; one way goes straight to its confirmation. */
async function askEnd(ctx: ActionContext, state: SessionState, menus: Menus, time: MenuTime): Promise<SessionState> {
  const { times, cafe } = menus, run = nextRun(times, time, cafe.date), now = run?.from === cafe.date, weekly = !time.to;
  const choices: Choice[] = [...(weekly && run ? [{ label: buttons.skip(words.range(run.from, run.to)), value: "how:skip" }] : []), { label: weekly ? now ? buttons.offNow : buttons.off : buttons.now, value: "how:now" },
    ...(now && time.to !== cafe.date ? [{ label: weekly ? buttons.offAfter : buttons.after, value: "how:after" }] : [])];
  if (choices.length === 1) return confirmEnd(ctx, state, { id: time.id, how: "now" });
  return { ...await ask(ctx, { ...state, draft: { intent: "special_menu", menus: { id: time.id } } }, words.whenToEnd(shownName(time), words.when(time)), [...choices, { label: botText.buttons.no, value: "no" }], 1), awaiting: "choice" };
}

/** What ending it does, for a yes; with `answer` (the yes) it is saved, if it is still what the owner saw. */
async function confirmEnd(ctx: ActionContext, state: SessionState, { id, how = "now", shown }: MenusDraft, answer?: string): Promise<SessionState> {
  const menus = await openMenus(ctx, "end");
  if (typeof menus === "string") return say(ctx, state, menus);
  const { catalog, times, cafe } = menus, time = times.find((one) => one.id === id), run = time && nextRun(times, time, cafe.date);
  if (!time || isOver(time, cafe.date) || (how === "skip" && !run)) return say(ctx, state, botText.changedMeanwhile);
  const name = shownName(time), running = run?.from === cafe.date, begun = !time.from || time.from <= cafe.date;
  const edited = how === "skip" ? skippedSpecialMenu(catalog, time.id, run!, skipName(name), cafe.date) : endedSpecialMenu(catalog, time.id, how === "after" ? cafe.date : lastDay(time, cafe));
  const first = how === "after" ? shiftDay(cafe.date, 1) : run?.from, instead = first && wordsOn(edited.menuTimes, first, cafe);
  const back = how === "skip" ? nextRun(edited.menuTimes, edited.menuTimes.find((one) => one.id === id)!, run!.from) : null, alone = catalog.products.filter((product) => product.visible && onMenu(catalog, product, time.id)
    && siteMenuTimes.of(product, catalog.categories, times)!.length === 1).map(itemName);
  const dirty = await hasOtherUnpublishedEdits({ DB: ctx.db }, ctx.person.pageId, catalog);
  const text = [how === "skip" ? words.skipping(name, words.range(run!.from, run!.to)) : words.ending[how === "after" ? "after" : !begun ? "cancel" : running ? "now" : "off"](name),
    ...(!instead ? [] : how !== "after" && running ? [words.insteadNow(instead)] : [words.insteadFrom(first, instead)]), ...(back ? [words.backOn(back.from)] : []),
    ...(alone.length ? [words.stopsToo(words.some(alone.slice(0, MAX_NAMES), alone.length - MAX_NAMES))] : []), ...(how === "skip" ? [] : [words.keeps]), ...(dirty ? [botText.otherEdits] : []), words.askEnd].join("\n"), print = shortPrint(text);
  if (answer && print === shown) { await saveMenuChange(ctx, catalog, time.id, edited, words.endDone[how](name), answer !== "draft_only"); return cleared(state); }
  return { ...await askRows(ctx, { ...state, draft: { intent: "special_menu", menus: { id, how, shown: print } } }, `${answer ? `${words.changedMeanwhile}\n` : ""}${text}`, [...yesRows(dirty), [{ label: botText.buttons.no, value: "no" }]]), awaiting: "confirm" };
}

/** A pressed button, of these questions or of the steps of one menu. */
export async function chooseMenus(ctx: ActionContext, state: SessionState, choice: string): Promise<SessionState> {
  const { menus: draft, special, text = "" } = state.draft!;
  if (special || !draft) return chooseSpecialMenu(ctx, state, choice);
  const [kind, value] = choice.split(":") as [Picking | "how" | "make", string?];
  if (kind === "make") return understandSpecialMenu(null, ctx, cleared(state), "");
  if (kind === "how") return confirmEnd(ctx, state, { ...draft, how: value as MenusDraft["how"] });
  if (choice === "yes" || choice === "publish_all" || choice === "draft_only") return confirmEnd(ctx, state, draft, choice);
  const menus = await openMenus(ctx, kind);
  if (typeof menus === "string") return say(ctx, state, menus);
  if (!value) return follow(ctx, state, menus, kind, text, []);
  const time = menus.special.find((one) => one.id === value);
  return time ? act(ctx, state, menus, kind, time, text) : say(ctx, state, botText.changedMeanwhile);
}

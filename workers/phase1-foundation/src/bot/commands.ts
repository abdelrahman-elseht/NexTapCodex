// Owns understanding a linked person's message, cheapest first: L0 patterns (buttons, commands, voice length, exact item
// name with a known verb and a clear number), L1 the decision model's closed questions in one call (guard, intent and
// the item: the menu section, plus the nearest items as the fallback), then one more call for the item inside the chosen
// section (item-choice.ts) when the menu is too big for one list, L2 a closed list of values when the number is not clear, L3 open wording (GLM only, after
// the guard; new-item-text.ts). Then actions.ts asks, confirms or runs. Excludes linking (conversation.ts) and publishing (publisher.ts).
import type { D1Database } from "@cloudflare/workers-types";
import type { AiLimit } from "./ai-limit";
import type { BotEvent } from "./updates";
import type { TelegramClient } from "./telegram-api";
import type { BotPerson } from "./links";
import type { Publisher, PublishOutcome } from "./publisher";
import { ModelUnavailableError, type DecisionModel, type TextModel } from "./models";
import { answerOf, askGuardOnly, classify, guardAllows, guardOf, loadMenu, menuItems, refuse } from "./understanding";
import { understandVoice, VOICE_NOTES_ENABLED } from "./voice";
import { INTENTS, OTHER_NUMBER, guardQuestion, intentQuestion, itemQuestion, optionPriceTargets, sectionQuestion, type Intent } from "./questions";
import { exactMatches, nearestItems, normaliseName, type SearchItem } from "./item-search";
import { planItemChoice, resolveItem } from "./item-choice";
import { onePriceMinor } from "./numbers";
import { loadSession, saveSession, buttonChoice, type RequestDraft, type SessionState } from "./session";
import { advance, itemName, publishNowFor } from "./actions";
import { answerAnnouncement, chooseAnnouncement, startAnnouncement } from "./announcement";
import { answerUnread, ask, dropPending, NO, YES, type ActionContext } from "./chat";
import { chooseExtend } from "./extend";
import { answerHours, chooseHours, startHours } from "./hours";
import { answerLoyalty, chooseLoyalty, startLoyalty, understandLoyalty } from "./loyalty";
import { isLoyaltyWish } from "./loyalty-read";
import { pressMessageButton } from "./message-buttons";
import { answerNotices, chooseNotices, startNotices } from "./notice-settings";
import { asksFigures } from "./notice-read";
import { asksForIdeas, intentByWish } from "./offer-ideas-ask";
import { startIdeas } from "./offer-ideas-chat";
import { newItemFromText } from "./new-item-text";
import { answerOffer, chooseOffer, startOffer, understandOffer } from "./offers";
import { answerSpecialMenu } from "./special-menu";
import { chooseMenus, startMenus, understandMenus } from "./special-menu-manage";
import { botText } from "./texts";
import { undoBotChange } from "./undo";
import { PUBLISH_NOW, RETRY_PUBLISH } from "./publish-queue";
import { answerByModel, answerQuestion, answerWithoutModel, offerReports, sendReport } from "./report-replies";
import { looksLikeReport, reportFromData } from "./report-ask";
import type { Orders } from "./report-numbers";

export interface CommandDeps {
  db: D1Database;
  telegram: TelegramClient;
  publisher: Publisher;
  /** "Publish now" and "try again": the page's batch at once (publish-queue.ts publishPageNow). */
  publishNow: (person: BotPerson) => Promise<PublishOutcome>;
  decision: DecisionModel;
  text: TextModel;
  /** One message's view of the day's limit on those models (ai-limit.ts). */
  limit?: AiLimit;
  now: () => Date;
  /** The pages' order books, for the questions about sales (report-numbers.ts), and where the report page opens (report-link.ts; no button without it). */
  orders: Orders; reportOrigin?: string | null;
  /** Voice notes on or off; default `VOICE_NOTES_ENABLED` (voice.ts), which is off. */
  voiceNotes?: boolean;
}

const ITEM_INTENTS = new Set<Intent>(["sold_out", "back", "price", "hide_item"]);
const intentNames: Partial<Record<Intent, string>> = { sold_out: "صنف خلص", back: "صنف رجع", price: "تغيير سعر", hide_item: "إخفاء صنف",
  new_item: "صنف جديد", new_offer: "عرض جديد", end_offer: "إنهاء عرض", hours: "المواعيد", closed_today: "قافلين النهارده",
  announcement: "إعلان", loyalty: "اللويالتي", special_menu: "منيو خاص", analytics: "الأرقام", bot_messages: "التقرير والتنبيهات", undo: "تراجع", help: "مساعدة" };

/** Verb families for the no-model path; a message that hits more than one family goes to the model. */
const KEYWORDS: Array<[Intent, RegExp]> = [
  ["sold_out", /(خلص|خلصت|خلصان|خلصانه|نفد|نفذ|مفيش|sold\s*out|out\s*of\s*stock)/i],
  ["back", /(رجع|رجعت|متوفر|موجود\s*تاني|back\s*in|available\s*again)/i],
  ["price", /(سعر|بقى\s*ب|بقت\s*ب|price)/i],
  ["hide_item", /(اخفي|اخفى|إخفاء|شيل|امسح|hide|remove)/i],
  ["new_item", /(ضيف|اضف|أضف|زود\s*صنف|صنف\s*جديد|add\s)/i],
  // No \b after Arabic: it is ASCII-only, so it never ends "تراجع". The word ends where a letter, mark or digit would continue it.
  ["undo", /^(\/undo(@\w+)?|تراجع|undo)(?![\p{L}\p{M}\p{N}_])/iu],
  ["help", /^(\/help|مساعده|مساعدة|help|بتعمل\s*ايه)/i],
];

function keywordIntent(text: string): Intent | null {
  const hits = KEYWORDS.filter(([, pattern]) => pattern.test(normaliseName(text)) || pattern.test(text)).map(([intent]) => intent);
  // "سعر ... رجع" style overlaps are left to the model; a price with a number beats "back"/"sold out" words in names.
  return hits.length === 1 ? hits[0]! : null;
}

export function makeCommandHandler(deps: CommandDeps): (person: BotPerson, event: BotEvent) => Promise<void> {
  return async (person, event) => {
    const now = deps.now();
    const ctx: ActionContext = { db: deps.db, telegram: deps.telegram, publisher: deps.publisher, person, now, orders: deps.orders, models: { decision: deps.decision, text: deps.text }, limit: deps.limit, ...(event.kind === "button" ? { pressedOn: event.messageId } : {}) };
    let state = await loadSession(deps.db, person, now);
    state = await handle(deps, ctx, state, event);
    for (let turns = 0; !state.draft && state.queue?.length && turns < 5; turns += 1) {
      const [next, ...rest] = state.queue;
      state = await understandText(deps, ctx, { ...state, queue: rest }, next!);
    }
    await saveSession(deps.db, person, state, now);
  };
}

async function handle(deps: CommandDeps, ctx: ActionContext, state: SessionState, event: BotEvent): Promise<SessionState> {
  if (event.kind === "photo") { await ctx.telegram.sendMessage(ctx.person.chatId, botText.photoInApp); return state; }
  if (event.kind === "button") {
    if (/^u:[A-Za-z0-9-]{1,60}$/.test(event.data)) { await undoBotChange(ctx, event.data.slice(2)); return state; }
    if (event.data === PUBLISH_NOW || event.data === RETRY_PUBLISH) { await publishNowFor(ctx, deps.publishNow); return state; }
    const asked = reportFromData(event.data);
    if (asked) { await sendReport(deps, ctx, asked); return state; }
    const choice = buttonChoice(state, event.data);
    return choice ? applyChoice(ctx, state, choice) : await pressMessageButton(ctx, state, event.data) ?? state;
  }
  if (event.kind === "voice") return understandVoice(deps.decision, ctx, state, event, deps.voiceNotes ?? VOICE_NOTES_ENABLED);
  const text = event.text.trim().slice(0, 1000);
  // A question about the numbers is answered and changes nothing, so an open request stays as it is.
  if (state.draft && await answerQuestion(deps, ctx, text, state.awaiting)) return state;
  if (state.draft && (state.awaiting === "confirm" || state.awaiting === "choice")) {
    if (YES.test(text)) {
      // A typed yes answers only a question that has a yes: "yes", or the publish-everything button of a dirty-menu confirm.
      // Item, intent, size and price lists have no yes, so the buttons stay pending and nothing is run.
      const yes = state.choices?.includes("yes") ? "yes" : state.choices?.includes("publish_all") ? "publish_all" : null;
      if (!yes) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.useButtons); return state; }
      return applyChoice(ctx, state, yes);
    }
  }
  if (state.draft && NO.test(text)) return applyChoice(ctx, state, "no");
  if (state.draft && state.awaiting && !asksForIdeas(text) && state.awaiting !== "confirm" && state.awaiting !== "choice") {
    const answered = await answerTyped(deps, ctx, state, text);
    if (answered) return answered;
  }
  return understandText(deps, ctx, await dropPending(ctx, state), text);
}

async function applyChoice(ctx: ActionContext, state: SessionState, choice: string): Promise<SessionState> {
  const draft = state.draft;
  if (!draft) return state;
  if (choice === "no") {
    const dropped = await dropPending(ctx, state);
    await ctx.telegram.sendMessage(ctx.person.chatId, botText.cancelled);
    return dropped;
  }
  if (draft.special || draft.menus || draft.extend) return (draft.extend ? chooseExtend : chooseMenus)(ctx, state, choice);
  const cleared = { ...state, nonce: undefined, choices: undefined };
  if (choice === "yes") return advance(ctx, cleared);
  if (choice === "publish_all" || choice === "draft_only") {
    return advance(ctx, { ...cleared, draft: { ...draft, publishAll: choice === "publish_all" }, awaiting: state.awaiting === "confirm" ? "confirm" : undefined });
  }
  if (choice === OTHER_NUMBER) {
    await ctx.telegram.sendMessage(ctx.person.chatId, botText.typePrice);
    return { ...cleared, awaiting: "price_number" };
  }
  const next: RequestDraft = { ...draft };
  if (choice.startsWith("item:")) next.itemId = choice.slice(5);
  else if (choice === "whole" || choice.startsWith("opt:")) next.target = choice;
  else if (choice.startsWith("price:")) next.priceMinor = Number(choice.slice(6));
  else if (choice.startsWith("offer:")) next.offer = chooseOffer(draft.offer, choice);
  else if (choice.startsWith("loyalty:")) next.loyalty = chooseLoyalty(draft.loyalty, choice);
  else if (choice.startsWith("hours:")) next.hours = chooseHours(draft.hours, choice);
  else if (choice.startsWith("news:")) next.announcement = chooseAnnouncement(draft.announcement, choice);
  else if (choice.startsWith("notice:")) next.notices = chooseNotices(draft.notices, choice);
  else if (choice.startsWith("intent:")) next.intent = choice.slice(7) as Intent;
  return continueDraft(ctx, { ...cleared, awaiting: undefined, draft: next });
}

/** A typed answer to the question the bot asked (a name or a number), taken as written. */
async function answerTyped(deps: CommandDeps, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const draft = state.draft!;
  if (state.awaiting === "offer") return keywordIntent(text) ? null : answerOffer(ctx, state, text);
  if (state.awaiting === "hours") return keywordIntent(text) ? null : answerHours(ctx, state, text);
  if (state.awaiting === "announcement") return answerAnnouncement(ctx, state, text);
  if (state.awaiting === "notices") return answerNotices(ctx, state, text);
  if (state.awaiting === "loyalty") return answerLoyalty(ctx, state, text);
  if (state.awaiting === "special") return draft.special?.step !== "name" && keywordIntent(text) ? null : answerSpecialMenu(deps.decision, ctx, state, text);
  if (state.awaiting === "price_number") {
    const price = onePriceMinor(text);
    if (price === null) return null;
    const next = draft.intent === "new_item" ? { ...draft, newItem: { ...draft.newItem, priceMinor: price } } : { ...draft, priceMinor: price, text: `${draft.text ?? ""} ${text}` };
    return advance(ctx, { ...state, awaiting: undefined, draft: next });
  }
  if (state.awaiting === "item_name") {
    const items = await menuItems(ctx);
    const matches = exactMatches(text, items);
    if (matches.length === 1) return continueDraft(ctx, { ...state, awaiting: undefined, draft: { ...draft, itemId: matches[0]!.id, ...(draft.text ? { text: `${draft.text} ${text}` } : {}) } });
    const near = nearestItems(text, items, 3);
    return askItem(ctx, state, near);
  }
  if (state.awaiting === "new_item_name") {
    const name = text.replace(/\s+/g, " ").trim().slice(0, 120);
    if (!name || /^\//.test(name)) return null;
    // Free text goes through the guard when the model is there; it is stored only as an item name either way.
    const guard = await askGuardOnly(deps.decision, name);
    if (guard.verdict === "refused") { await refuse(ctx, "text", "name"); return { ...state, draft: undefined, awaiting: undefined }; }
    if (guard.verdict === "unsure") { await ctx.telegram.sendMessage(ctx.person.chatId, botText.guardUnsure); return state; }
    const arabic = /[\u0600-\u06FF]/.test(name);
    const newItem = { ...draft.newItem, ...(arabic ? { nameAr: name } : { nameEn: name }) };
    return advance(ctx, { ...state, awaiting: undefined, draft: { ...draft, newItem } });
  }
  return null;
}

async function askItem(ctx: ActionContext, state: SessionState, candidates: SearchItem[]): Promise<SessionState> {
  if (!candidates.length) {
    await ctx.telegram.sendMessage(ctx.person.chatId, botText.typeItemName);
    return { ...state, awaiting: "item_name", nonce: undefined, choices: undefined };
  }
  return { ...(await ask(ctx, state, botText.whichItem, candidates.slice(0, 3).map((item) => ({ label: itemName(item), value: `item:${item.id}` })), 1)), awaiting: "choice" };
}

/** After the item is known: for a price, which size when the message named one; then actions.ts. */
async function continueDraft(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const draft = state.draft!;
  if (draft.intent === "special_menu") return understandMenus(null, ctx, state, draft.text ?? "");
  if (ITEM_INTENTS.has(draft.intent) && !draft.itemId) return askItem(ctx, state, nearestItems(draft.text ?? "", await menuItems(ctx), 3));
  if (draft.intent === "price" && !draft.target && draft.itemId) {
    const item = (await menuItems(ctx)).find((candidate) => candidate.id === draft.itemId);
    const targets = item ? optionPriceTargets(item) : [];
    const named = targets.filter((target) => draft.text && normaliseName(draft.text).includes(normaliseName(target.label.split(" / ")[0] ?? "")));
    if (named.length === 1) return advance(ctx, { ...state, draft: { ...draft, target: named[0]!.id } });
    if (targets.length && draft.text === undefined) {
      return { ...(await ask(ctx, state, botText.whichSize, [{ label: botText.buttons.whole, value: "whole" }, ...targets.slice(0, 7).map((target) => ({ label: target.label, value: target.id }))])), awaiting: "choice" };
    }
  }
  return advance(ctx, state);
}

async function understandText(deps: CommandDeps, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> {
  if (await answerQuestion(deps, ctx, text)) return state;
  const started = await startNotices(ctx, state, text) ?? await startAnnouncement(ctx, state, text) ?? await startHours(ctx, state, text) ?? await startLoyalty(ctx, state, text) ?? await startMenus(ctx, state, text) ?? await startOffer(deps.decision, ctx, state, text) ?? await startIdeas(ctx, state, text);
  if (started) return started;
  const menu = await loadMenu(ctx);
  const items = [...menu.items];
  // L0: a known verb, one exact item and (for a price) one clear number: no model at all.
  const intent = keywordIntent(text);
  const exact = exactMatches(text, items);
  if (intent === "undo") { await undoBotChange(ctx, "latest"); return state; }
  if (intent === "help") return advance(ctx, { ...state, draft: { intent } });
  if (intent && ITEM_INTENTS.has(intent) && exact.length === 1) {
    const price = intent === "price" ? onePriceMinor(text) : null;
    return continueDraft(ctx, { ...state, draft: { intent, itemId: exact[0]!.id, text, ...(price !== null ? { priceMinor: price } : {}) } });
  }

  // L1: guard, intent and the item question(s) in one call: the menu section (plus the nearest items as the fallback) when
  // the menu is bigger than one list, else the nearest items alone.
  const near = nearestItems(text, items);
  const plan = planItemChoice(menu, text, { section: sectionQuestion, item: itemQuestion }, { limit: 15, eager: true });
  const answers = await classify(deps.decision, { text, questions: [guardQuestion, intentQuestion, ...plan.first] });
  if (!answers) {
    // Model down: buttons and patterns only.
    if (intent && ITEM_INTENTS.has(intent)) return continueDraft(ctx, { ...state, draft: { intent, text, ...(onePriceMinor(text) !== null && intent === "price" ? { priceMinor: onePriceMinor(text)! } : {}) } });
    if (intent === "new_item") return advance(ctx, { ...state, draft: { intent, text, newItem: {} } });
    const read = await answerWithoutModel(ctx, state, text) ?? await startMenus(ctx, state, text, true);
    if (read) return read;
    await answerUnread(ctx, botText.notUnderstood);
    return state;
  }
  // Refuse only when a bad option passed the gate; an unsure guard goes on when the intent is a decided action (guardAllows),
  // otherwise it asks the owner to rephrase and writes no refusal.
  const guard = guardOf(answers);
  if (guard.verdict === "refused") { await refuse(ctx, "text", guard.reason); return state; }
  if (!guardAllows(guard, answers)) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.guardUnsure); return state; }
  const intentAnswer = answerOf(answers, intentQuestion);
  if (!intentAnswer.decided) {
    const candidates = intentAnswer.candidates.filter((candidate) => candidate !== "unclear" && intentNames[candidate as Intent]);
    if (!candidates.length) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.notUnderstood); return state; }
    return { ...(await ask(ctx, { ...state, draft: { intent: "unclear", text } }, "تقصد إيه؟", candidates.map((candidate) => ({ label: intentNames[candidate as Intent]!, value: `intent:${candidate}` })))), awaiting: "choice" };
  }
  const decidedIntent = intentByWish(intentAnswer.optionId as Intent, text);
  if (!INTENTS.includes(decidedIntent)) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.notUnderstood); return state; }
  // Only questions, several of them: the buttons, so the text model is never used for the numbers.
  if (decidedIntent === "multiple" && !intent && !exact.length && looksLikeReport(text)) { await offerReports(ctx); return state; }
  // Several loyalty wishes are one change; with another request in the message it is still split.
  if (decidedIntent === "loyalty" || (decidedIntent === "multiple" && !exact.length && isLoyaltyWish(text))) return understandLoyalty(deps.decision, ctx, state, text);
  if (decidedIntent === "multiple") return splitAndQueue(deps, ctx, state, text);
  if (decidedIntent === "analytics" || (decidedIntent === "bot_messages" && asksFigures(text))) return answerByModel(deps, ctx, state, text, exact.length > 0);
  if (decidedIntent === "undo") { await undoBotChange(ctx, "latest"); return state; }
  if (decidedIntent === "special_menu") return understandMenus(deps.decision, ctx, state, text);
  if (decidedIntent === "new_offer") return understandOffer(deps.decision, ctx, state, text);
  if (decidedIntent === "new_item") return advance(ctx, { ...state, draft: { intent: decidedIntent, newItem: await newItemFromText(deps.text, text) } });
  const draft: RequestDraft = { intent: decidedIntent, text };
  if (ITEM_INTENTS.has(decidedIntent)) {
    if (exact.length === 1) draft.itemId = exact[0]!.id;
    else {
      const item = await resolveItem(plan, answers, (questions) => classify(deps.decision, { text, questions }));
      if (item.kind === "item") draft.itemId = item.id;
      else if (item.kind === "several") { await ctx.telegram.sendMessage(ctx.person.chatId, botText.sendOneByOne); return state; }
      else if (item.kind === "none") { await ctx.telegram.sendMessage(ctx.person.chatId, botText.itemNotFound); return state; }
      else return askItem(ctx, { ...state, draft }, item.ids.length ? items.filter((entry) => item.ids.includes(entry.id)) : near.slice(0, 3));
    }
    if (decidedIntent === "price") {
      const price = onePriceMinor(text);
      if (price !== null) draft.priceMinor = price;
    }
  }
  return continueDraft(ctx, { ...state, draft });
}

async function splitAndQueue(deps: CommandDeps, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> {
  let parts: string[] = [];
  try { parts = (await deps.text.splitCommands(text)).map((part) => part.trim()).filter(Boolean).slice(0, 5); } catch (error) {
    if (!(error instanceof ModelUnavailableError)) throw error;
  }
  if (parts.length < 2) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.sendOneByOne); return state; }
  await ctx.telegram.sendMessage(ctx.person.chatId, botText.severalFound(parts.length));
  return { ...state, queue: [...parts, ...(state.queue ?? [])].slice(0, 5) };
}

// Owns understanding a linked person's message, cheapest first: L0 patterns (buttons, commands, voice length, exact item
// name with a known verb and a clear number), L1 the decision model's closed questions in one call (guard, intent, item
// from the nearest items), L2 a closed list of values when the number is not clear, L3 open wording (GLM only, after
// the guard). Then actions.ts asks, confirms or runs. Excludes linking (conversation.ts) and publishing (publisher.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { getCatalog } from "../domain/catalog";
import type { BotEvent } from "./updates";
import type { TelegramClient } from "./telegram-api";
import type { BotPerson } from "./links";
import type { Publisher, PublishOutcome } from "./publisher";
import { ModelUnavailableError, gate, type ClosedAnswer, type ClosedQuestion, type DecisionInput, type DecisionModel, type TextModel } from "./models";
import { GUARD_NORMAL, INTENTS, ITEM_NONE, ITEM_SEVERAL, OTHER_NUMBER, guardQuestion, intentQuestion, itemQuestion, newItemPriceQuestion,
  optionPriceTargets, priceAroundQuestion, priceFieldQuestion, type Intent } from "./questions";
import { exactMatches, nearestItems, normaliseName, type SearchItem } from "./item-search";
import { onePriceMinor } from "./numbers";
import { loadSession, saveSession, buttonChoice, type RequestDraft, type SessionState } from "./session";
import { advance, ask, itemName, money, type ActionContext } from "./actions";
import { botText } from "./texts";
import { undoBotChange } from "./undo";
import { PUBLISH_NOW, RETRY_PUBLISH } from "./publish-queue";
import { botMay } from "./links";

export const VOICE_MAX_SECONDS = 30;
const VOICE_ITEM_OPTIONS = 60;

export interface CommandDeps {
  db: D1Database;
  telegram: TelegramClient;
  publisher: Publisher;
  /** "Publish now" and "try again": the page's batch at once (publish-queue.ts publishPageNow). */
  publishNow: (person: BotPerson) => Promise<PublishOutcome>;
  decision: DecisionModel;
  text: TextModel;
  now: () => Date;
}

const ITEM_INTENTS = new Set<Intent>(["sold_out", "back", "price", "hide_item"]);
const intentNames: Partial<Record<Intent, string>> = { sold_out: "صنف خلص", back: "صنف رجع", price: "تغيير سعر", hide_item: "إخفاء صنف",
  new_item: "صنف جديد", new_offer: "عرض جديد", end_offer: "إنهاء عرض", hours: "المواعيد", closed_today: "قافلين النهارده",
  announcement: "إعلان", loyalty: "اللويالتي", analytics: "الأرقام", undo: "تراجع", help: "مساعدة" };

/** Verb families for the no-model path; a message that hits more than one family goes to the model. */
const KEYWORDS: Array<[Intent, RegExp]> = [
  ["sold_out", /(خلص|خلصت|خلصان|خلصانه|نفد|نفذ|مفيش|sold\s*out|out\s*of\s*stock)/i],
  ["back", /(رجع|رجعت|متوفر|موجود\s*تاني|back\s*in|available\s*again)/i],
  ["price", /(سعر|بقى\s*ب|بقت\s*ب|price)/i],
  ["hide_item", /(اخفي|اخفى|إخفاء|شيل|امسح|hide|remove)/i],
  ["new_item", /(ضيف|اضف|أضف|زود\s*صنف|صنف\s*جديد|add\s)/i],
  ["undo", /^(\/undo|تراجع|undo)\b/i],
  ["help", /^(\/help|مساعده|مساعدة|help|بتعمل\s*ايه)/i],
];

function keywordIntent(text: string): Intent | null {
  const hits = KEYWORDS.filter(([, pattern]) => pattern.test(normaliseName(text)) || pattern.test(text)).map(([intent]) => intent);
  // "سعر ... رجع" style overlaps are left to the model; a price with a number beats "back"/"sold out" words in names.
  return hits.length === 1 ? hits[0]! : null;
}

const YES = /^(تمام|اه|آه|ايوه|أيوه|نعم|اوك|ok|okay|yes|نفذ|نفّذ)$/i;
const NO = /^(لا|لأ|لاء|الغي|إلغاء|الغاء|no|cancel)$/i;

export function makeCommandHandler(deps: CommandDeps): (person: BotPerson, event: BotEvent) => Promise<void> {
  return async (person, event) => {
    const now = deps.now();
    const ctx: ActionContext = { db: deps.db, telegram: deps.telegram, publisher: deps.publisher, person, now };
    let state = await loadSession(deps.db, person.businessId, now);
    state = await handle(deps, ctx, state, event);
    for (let turns = 0; !state.draft && state.queue?.length && turns < 5; turns += 1) {
      const [next, ...rest] = state.queue;
      state = await understandText(deps, ctx, { ...state, queue: rest }, next!);
    }
    await saveSession(deps.db, person.businessId, state, now);
  };
}

async function handle(deps: CommandDeps, ctx: ActionContext, state: SessionState, event: BotEvent): Promise<SessionState> {
  if (event.kind === "photo") { await ctx.telegram.sendMessage(ctx.person.chatId, botText.photoInApp); return state; }
  if (event.kind === "button") {
    if (/^u:[A-Za-z0-9-]{1,60}$/.test(event.data)) { await undoBotChange(ctx, event.data.slice(2)); return state; }
    if (event.data === PUBLISH_NOW || event.data === RETRY_PUBLISH) { await publishNowFor(deps, ctx); return state; }
    const choice = buttonChoice(state, event.data);
    return choice ? applyChoice(ctx, state, choice) : state;
  }
  if (event.kind === "voice") return understandVoice(deps, ctx, state, event);
  const text = event.text.trim().slice(0, 1000);
  if (state.draft && (state.awaiting === "confirm" || state.awaiting === "choice")) {
    if (YES.test(text)) return applyChoice(ctx, state, state.choices?.includes("yes") ? "yes" : "publish_all");
    if (NO.test(text)) return applyChoice(ctx, state, "no");
  }
  if (state.draft && state.awaiting && state.awaiting !== "confirm" && state.awaiting !== "choice") {
    const answered = await answerTyped(deps, ctx, state, text);
    if (answered) return answered;
  }
  return understandText(deps, ctx, { ...state, draft: undefined, awaiting: undefined, nonce: undefined, choices: undefined }, text);
}

async function applyChoice(ctx: ActionContext, state: SessionState, choice: string): Promise<SessionState> {
  const draft = state.draft;
  if (!draft) return state;
  const cleared = { ...state, nonce: undefined, choices: undefined };
  if (choice === "no") {
    await ctx.telegram.sendMessage(ctx.person.chatId, botText.cancelled);
    return { ...cleared, draft: undefined, awaiting: undefined };
  }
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
  else if (choice.startsWith("intent:")) next.intent = choice.slice(7) as Intent;
  return continueDraft(ctx, { ...cleared, awaiting: undefined, draft: next });
}

/** A typed answer to the question the bot asked (a name or a number), taken as written. */
async function answerTyped(deps: CommandDeps, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState | null> {
  const draft = state.draft!;
  if (state.awaiting === "price_number") {
    const price = onePriceMinor(text);
    if (price === null) return null;
    const next = draft.intent === "new_item" ? { ...draft, newItem: { ...draft.newItem, priceMinor: price } } : { ...draft, priceMinor: price };
    return advance(ctx, { ...state, awaiting: undefined, draft: next });
  }
  if (state.awaiting === "item_name") {
    const items = await menuItems(ctx);
    const matches = exactMatches(text, items);
    if (matches.length === 1) return continueDraft(ctx, { ...state, awaiting: undefined, draft: { ...draft, itemId: matches[0]!.id } });
    const near = nearestItems(text, items, 3);
    return askItem(ctx, state, near);
  }
  if (state.awaiting === "new_item_name") {
    const name = text.replace(/\s+/g, " ").trim().slice(0, 120);
    if (!name || /^\//.test(name)) return null;
    // Free text goes through the guard when the model is there; it is stored only as an item name either way.
    const guard = await askGuardOnly(deps, name);
    if (guard === "refused") { await refuse(ctx, "text", "name"); return { ...state, draft: undefined, awaiting: undefined }; }
    const arabic = /[\u0600-\u06FF]/.test(name);
    const newItem = { ...draft.newItem, ...(arabic ? { nameAr: name } : { nameEn: name }) };
    return advance(ctx, { ...state, awaiting: undefined, draft: { ...draft, newItem } });
  }
  return null;
}

async function menuItems(ctx: ActionContext): Promise<SearchItem[]> {
  const catalog = await getCatalog(ctx.db, { businessId: ctx.person.businessId, pageId: ctx.person.pageId }).catch(() => null);
  return (catalog?.products ?? []).map((product) => ({ id: product.id, title: product.title, priceMinor: product.priceMinor, options: product.options }));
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

async function refuse(ctx: ActionContext, kind: "text" | "voice", reason: string): Promise<void> {
  await ctx.db.prepare(`INSERT INTO audit_events (id,actor_id,operation,business_id,entity_type,entity_id,outcome,metadata_json,created_at)
    VALUES (?,?,'telegram.refused',?,'telegram_bot',?,'denied',?,?)`)
    .bind(crypto.randomUUID(), ctx.person.actor.identityId, ctx.person.businessId, ctx.person.membershipId, JSON.stringify({ kind, reason }), ctx.now.toISOString()).run();
  await ctx.telegram.sendMessage(ctx.person.chatId, botText.refused);
}

/** The guard alone, for free text the bot asked for. Model down: accepted (it is stored only as a validated name). */
async function askGuardOnly(deps: CommandDeps, text: string): Promise<"ok" | "refused"> {
  try {
    const answers = await deps.decision.classify({ text, questions: [guardQuestion] });
    const verdict = gate(guardQuestion, answers.find((answer) => answer.questionId === guardQuestion.id));
    return verdict.decided && verdict.optionId === GUARD_NORMAL ? "ok" : "refused";
  } catch (error) {
    if (error instanceof ModelUnavailableError) return "ok";
    throw error;
  }
}

async function classify(deps: CommandDeps, input: DecisionInput): Promise<ClosedAnswer[] | null> {
  try { return await deps.decision.classify(input); } catch (error) {
    if (error instanceof ModelUnavailableError) return null;
    throw error;
  }
}

const answerOf = (answers: ClosedAnswer[], question: ClosedQuestion) => gate(question, answers.find((answer) => answer.questionId === question.id));

async function understandText(deps: CommandDeps, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> {
  const items = await menuItems(ctx);
  // L0: a known verb, one exact item and (for a price) one clear number: no model at all.
  const intent = keywordIntent(text);
  const exact = exactMatches(text, items);
  if (intent === "undo") { await undoBotChange(ctx, "latest"); return state; }
  if (intent === "help") return advance(ctx, { ...state, draft: { intent } });
  if (intent && ITEM_INTENTS.has(intent) && exact.length === 1) {
    const price = intent === "price" ? onePriceMinor(text) : null;
    return continueDraft(ctx, { ...state, draft: { intent, itemId: exact[0]!.id, text, ...(price !== null ? { priceMinor: price } : {}) } });
  }

  // L1: guard, intent and item in one call.
  const near = nearestItems(text, items);
  const itemQ = itemQuestion(near);
  const answers = await classify(deps, { text, questions: [guardQuestion, intentQuestion, itemQ] });
  if (!answers) {
    // Model down: buttons and patterns only.
    if (intent && ITEM_INTENTS.has(intent)) return continueDraft(ctx, { ...state, draft: { intent, text, ...(onePriceMinor(text) !== null && intent === "price" ? { priceMinor: onePriceMinor(text)! } : {}) } });
    if (intent === "new_item") return advance(ctx, { ...state, draft: { intent, text, newItem: {} } });
    await ctx.telegram.sendMessage(ctx.person.chatId, botText.notUnderstood);
    return state;
  }
  const guard = answerOf(answers, guardQuestion);
  if (guard.decided && guard.optionId !== GUARD_NORMAL) { await refuse(ctx, "text", guard.optionId); return state; }
  if (!guard.decided) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.notUnderstood); return state; }
  const intentAnswer = answerOf(answers, intentQuestion);
  if (!intentAnswer.decided) {
    const candidates = intentAnswer.candidates.filter((candidate) => candidate !== "unclear" && intentNames[candidate as Intent]);
    if (!candidates.length) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.notUnderstood); return state; }
    return { ...(await ask(ctx, { ...state, draft: { intent: "unclear", text } }, "تقصد إيه؟", candidates.map((candidate) => ({ label: intentNames[candidate as Intent]!, value: `intent:${candidate}` })))), awaiting: "choice" };
  }
  const decidedIntent = intentAnswer.optionId as Intent;
  if (!INTENTS.includes(decidedIntent)) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.notUnderstood); return state; }
  if (decidedIntent === "multiple") return splitAndQueue(deps, ctx, state, text);
  if (decidedIntent === "undo") { await undoBotChange(ctx, "latest"); return state; }
  if (decidedIntent === "new_item") return newItemFromText(deps, ctx, state, text);
  const draft: RequestDraft = { intent: decidedIntent, text };
  if (ITEM_INTENTS.has(decidedIntent)) {
    if (exact.length === 1) draft.itemId = exact[0]!.id;
    else {
      const item = answerOf(answers, itemQ);
      if (item.decided && item.optionId.startsWith("item:")) draft.itemId = item.optionId.slice(5);
      else if (item.decided && item.optionId === ITEM_SEVERAL) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.sendOneByOne); return state; }
      else if (item.decided && item.optionId === ITEM_NONE) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.itemNotFound); return state; }
      else {
        const ids = item.decided ? [] : item.candidates.filter((candidate) => candidate.startsWith("item:")).map((candidate) => candidate.slice(5));
        return askItem(ctx, { ...state, draft }, ids.length ? items.filter((entry) => ids.includes(entry.id)) : near.slice(0, 3));
      }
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

/** L3: the name and price of a new item from free text, by the text model, after the guard already passed. */
async function newItemFromText(deps: CommandDeps, ctx: ActionContext, state: SessionState, text: string): Promise<SessionState> {
  let extracted = null;
  try { extracted = await deps.text.extractNewItem(text); } catch (error) {
    if (!(error instanceof ModelUnavailableError)) throw error;
  }
  const clean = (value: string | undefined) => value?.replace(/\s+/g, " ").trim().slice(0, 120) || undefined;
  const newItem = { ...(clean(extracted?.nameAr) ? { nameAr: clean(extracted?.nameAr)! } : {}), ...(clean(extracted?.nameEn) ? { nameEn: clean(extracted?.nameEn)! } : {}),
    ...(extracted?.priceMinor !== undefined && Number.isSafeInteger(extracted.priceMinor) && extracted.priceMinor > 0 ? { priceMinor: extracted.priceMinor } : {}) };
  // The price written in the text wins over the model's reading of it.
  const typed = onePriceMinor(text);
  if (typed !== null) newItem.priceMinor = typed;
  const missing = newItem.nameAr ? "en" : newItem.nameEn ? "ar" : null;
  if (missing) {
    try {
      const translated = clean(await deps.text.translateName((newItem.nameAr ?? newItem.nameEn)!, missing) ?? undefined);
      if (translated) Object.assign(newItem, missing === "ar" ? { nameAr: translated } : { nameEn: translated });
    } catch (error) {
      if (!(error instanceof ModelUnavailableError)) throw error;
    }
  }
  return advance(ctx, { ...state, draft: { intent: "new_item", newItem } });
}

async function understandVoice(deps: CommandDeps, ctx: ActionContext, state: SessionState, event: Extract<BotEvent, { kind: "voice" }>): Promise<SessionState> {
  if (event.durationSeconds > VOICE_MAX_SECONDS) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceTooLong); return state; }
  const bytes = await ctx.telegram.downloadFile(event.fileId);
  if (!bytes) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceRepeat); return state; }
  const audio = { bytes, mimeType: "audio/ogg" as const };
  const items = await menuItems(ctx);
  const itemQ = itemQuestion(items.slice(0, VOICE_ITEM_OPTIONS));
  const answers = await classify(deps, { audio, questions: [guardQuestion, intentQuestion, itemQ] });
  if (!answers) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceUnavailable); return state; }
  const miss = async (candidates: Array<{ label: string; value: string }> = []): Promise<SessionState> => {
    const misses = (state.voiceMisses ?? 0) + 1;
    if (misses >= 2) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceUseText); return { ...state, voiceMisses: 0 }; }
    if (candidates.length) return { ...(await ask(ctx, { ...state, voiceMisses: misses }, botText.voiceRepeat, candidates, 1)), awaiting: "choice" };
    await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceRepeat);
    return { ...state, voiceMisses: misses };
  };
  const guard = answerOf(answers, guardQuestion);
  if (guard.decided && guard.optionId !== GUARD_NORMAL) { await refuse(ctx, "voice", guard.optionId); return { ...state, voiceMisses: 0 }; }
  if (!guard.decided) return miss();
  const intentAnswer = answerOf(answers, intentQuestion);
  if (!intentAnswer.decided || intentAnswer.optionId === "unclear") return miss();
  const intent = intentAnswer.optionId as Intent;
  const understood = { ...state, voiceMisses: 0 };
  if (intent === "multiple") { await ctx.telegram.sendMessage(ctx.person.chatId, botText.sendOneByOne); return understood; }
  if (intent === "new_item") {
    const value = await classify(deps, { audio, questions: [newItemPriceQuestion()] });
    const price = value ? answerOf(value, newItemPriceQuestion()) : null;
    const priceMinor = price?.decided && price.optionId !== OTHER_NUMBER ? Number(price.optionId) : undefined;
    return advance(ctx, { ...understood, draft: { intent, newItem: priceMinor ? { priceMinor } : {} } });
  }
  if (intent === "undo") { await undoBotChange(ctx, "latest"); return understood; }
  if (!ITEM_INTENTS.has(intent)) return advance(ctx, { ...understood, draft: { intent } });
  const item = answerOf(answers, itemQ);
  if (!item.decided || !item.optionId.startsWith("item:")) {
    if (item.decided && item.optionId === ITEM_SEVERAL) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.sendOneByOne); return understood; }
    const ids = item.decided ? [] : item.candidates.filter((candidate: string) => candidate.startsWith("item:"));
    return miss(ids.map((id) => ({ label: itemName(items.find((entry) => `item:${entry.id}` === id) ?? { title: {} }), value: id })))
      .then((next) => next.choices ? { ...next, draft: { intent } } : next);
  }
  const itemId = item.optionId.slice(5);
  const draft: RequestDraft = { intent, itemId };
  if (intent === "price") {
    const product = items.find((entry) => entry.id === itemId)!;
    const valueQ = priceAroundQuestion(product.priceMinor);
    const fieldQ = priceFieldQuestion(product);
    const value = await classify(deps, { audio, questions: fieldQ ? [valueQ, fieldQ] : [valueQ] });
    if (value) {
      const price = answerOf(value, valueQ);
      if (price.decided && price.optionId !== OTHER_NUMBER) draft.priceMinor = Number(price.optionId);
      else if (!price.decided && price.candidates.length) {
        const choices = price.candidates.filter((candidate) => candidate !== OTHER_NUMBER).map((candidate) => ({ label: money(Number(candidate)), value: `price:${candidate}` }));
        if (fieldQ) { const field = answerOf(value, fieldQ); draft.target = field.decided ? field.optionId : "whole"; }
        return { ...(await ask(ctx, { ...understood, draft }, "السعر كام؟", [...choices, { label: botText.buttons.other, value: OTHER_NUMBER }])), awaiting: "choice" };
      }
      if (fieldQ) {
        const field = answerOf(value, fieldQ);
        if (field.decided) draft.target = field.optionId;
      }
    }
    draft.target ??= "whole";
  }
  return advance(ctx, { ...understood, draft });
}

async function publishNowFor(deps: CommandDeps, ctx: ActionContext): Promise<void> {
  if (!await botMay(ctx.db, ctx.person, "page:publish")) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.notAllowed); return; }
  const outcome = await deps.publishNow(ctx.person);
  await ctx.telegram.sendMessage(ctx.person.chatId, outcome.status === "published" ? botText.publishedNow : outcome.status === "unchanged" ? botText.nothingToPublish : botText.failed,
    outcome.status === "failed" ? [[{ text: botText.buttons.retry, callbackData: RETRY_PUBLISH }]] : undefined);
}

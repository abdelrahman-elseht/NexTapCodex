// Owns understanding a voice note without speech-to-text (switched off by VOICE_NOTES_ENABLED until an audio-capable decision model is used): 30 seconds at most (checked before download), the decision
// model's guard, intent and menu-section questions on the audio itself (the item inside the chosen section is a second
// call with the audio again, item-choice.ts), a closed price list for a price, asked again once when unclear and then
// text or buttons. Excludes the text path (commands.ts).
import type { BotEvent } from "./updates";
import { OTHER_NUMBER, guardQuestion, intentQuestion, itemQuestion, newItemPriceQuestion, priceAroundQuestion, priceFieldQuestion, sectionQuestion, type Intent } from "./questions";
import type { RequestDraft, SessionState } from "./session";
import { advance, itemName, money } from "./actions";
import { ask, dropPending, type ActionContext } from "./chat";
import { answerOf, classify, guardAllows, guardOf, loadMenu, refuse } from "./understanding";
import { planItemChoice, resolveItem } from "./item-choice";
import { undoBotChange } from "./undo";
import type { DecisionModel } from "./models";
import { botText } from "./texts";

export const VOICE_MAX_SECONDS = 30;
/** The one switch for voice notes, OFF (owner decision 2026-12-20): live d1 rejects audio (HTTP 400 "Liquid does not accept
 *  input_audio parts", only text and image_url). While off, every voice note gets `voiceOff` with no download and no model
 *  call. Turn it on (here, or per handler with CommandDeps.voiceNotes) only with a decision model that accepts audio; the
 *  rest of this file (section first, then the item, price lists, misses) is kept ready for that. */
export const VOICE_NOTES_ENABLED = false;
/** Items per item question for a voice note (no text to rank them by, so menu order inside the chosen section). */
const VOICE_ITEM_OPTIONS = 60;
const ITEM_INTENTS = new Set<Intent>(["sold_out", "back", "price", "hide_item"]);

export async function understandVoice(decision: DecisionModel, ctx: ActionContext, open: SessionState, event: Extract<BotEvent, { kind: "voice" }>, enabled = VOICE_NOTES_ENABLED): Promise<SessionState> {
  if (!enabled) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceOff); return open; }
  if (event.durationSeconds > VOICE_MAX_SECONDS) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceTooLong); return open; }
  // a note the bot listens to is a new message: an open request ends here, as with a typed one
  const state = await dropPending(ctx, open);
  const bytes = await ctx.telegram.downloadFile(event.fileId);
  if (!bytes) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceRepeat); return state; }
  const audio = { bytes, mimeType: "audio/ogg" as const };
  const menu = await loadMenu(ctx);
  const items = [...menu.items];
  // The audio is billed per call: the section question rides in this call, the item in the section is one more call, and the
  // fallback list over the first 60 items is asked only when the section does not decide.
  const plan = planItemChoice(menu, undefined, { section: sectionQuestion, item: itemQuestion }, { limit: VOICE_ITEM_OPTIONS, eager: false });
  const answers = await classify(decision, { audio, questions: [guardQuestion, intentQuestion, ...plan.first] });
  if (!answers) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceUnavailable); return state; }
  const miss = async (candidates: Array<{ label: string; value: string }> = []): Promise<SessionState> => {
    const misses = (state.voiceMisses ?? 0) + 1;
    if (misses >= 2) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceUseText); return { ...state, voiceMisses: 0 }; }
    if (candidates.length) return { ...(await ask(ctx, { ...state, voiceMisses: misses }, botText.voiceRepeat, candidates, 1)), awaiting: "choice" };
    await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceRepeat);
    return { ...state, voiceMisses: misses };
  };
  const guard = guardOf(answers);
  if (guard.verdict === "refused") { await refuse(ctx, "voice", guard.reason); return { ...state, voiceMisses: 0 }; }
  if (!guardAllows(guard, answers)) return miss();
  const intentAnswer = answerOf(answers, intentQuestion);
  if (!intentAnswer.decided || intentAnswer.optionId === "unclear") return miss();
  const intent = intentAnswer.optionId as Intent;
  const understood = { ...state, voiceMisses: 0 };
  if (intent === "multiple") { await ctx.telegram.sendMessage(ctx.person.chatId, botText.sendOneByOne); return understood; }
  if (intent === "new_item") {
    const value = await classify(decision, { audio, questions: [newItemPriceQuestion()] });
    const price = value ? answerOf(value, newItemPriceQuestion()) : null;
    const priceMinor = price?.decided && price.optionId !== OTHER_NUMBER ? Number(price.optionId) : undefined;
    return advance(ctx, { ...understood, draft: { intent, newItem: priceMinor ? { priceMinor } : {} } });
  }
  if (intent === "undo") { await undoBotChange(ctx, "latest"); return understood; }
  if (!ITEM_INTENTS.has(intent)) return advance(ctx, { ...understood, draft: { intent } });
  const item = await resolveItem(plan, answers, (questions) => classify(decision, { audio, questions }));
  if (item.kind === "several") { await ctx.telegram.sendMessage(ctx.person.chatId, botText.sendOneByOne); return understood; }
  if (item.kind !== "item") {
    const ids = item.kind === "candidates" ? item.ids.map((id) => `item:${id}`) : [];
    return miss(ids.map((id) => ({ label: itemName(items.find((entry) => `item:${entry.id}` === id) ?? { title: {} }), value: id })))
      .then((next) => next.choices ? { ...next, draft: { intent } } : next);
  }
  const itemId = item.id;
  const draft: RequestDraft = { intent, itemId };
  if (intent === "price") {
    const product = items.find((entry) => entry.id === itemId)!;
    const valueQ = priceAroundQuestion(product.priceMinor);
    const fieldQ = priceFieldQuestion(product);
    const value = await classify(decision, { audio, questions: fieldQ ? [valueQ, fieldQ] : [valueQ] });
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

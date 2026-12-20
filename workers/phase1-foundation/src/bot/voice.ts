// Owns understanding a voice note without speech-to-text: 30 seconds at most (checked before download), the decision
// model's guard, intent and item questions on the audio itself, a closed price list for a price, asked again once when
// unclear and then text or buttons. Excludes the text path (commands.ts).
import type { BotEvent } from "./updates";
import { GUARD_NORMAL, ITEM_SEVERAL, OTHER_NUMBER, guardQuestion, intentQuestion, itemQuestion, newItemPriceQuestion, priceAroundQuestion, priceFieldQuestion, type Intent } from "./questions";
import type { RequestDraft, SessionState } from "./session";
import { advance, ask, itemName, money, type ActionContext } from "./actions";
import { answerOf, classify, menuItems, refuse } from "./understanding";
import { undoBotChange } from "./undo";
import type { DecisionModel } from "./models";
import { botText } from "./texts";

export const VOICE_MAX_SECONDS = 30;
const VOICE_ITEM_OPTIONS = 60;
const ITEM_INTENTS = new Set<Intent>(["sold_out", "back", "price", "hide_item"]);

export async function understandVoice(decision: DecisionModel, ctx: ActionContext, state: SessionState, event: Extract<BotEvent, { kind: "voice" }>): Promise<SessionState> {
  if (event.durationSeconds > VOICE_MAX_SECONDS) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceTooLong); return state; }
  const bytes = await ctx.telegram.downloadFile(event.fileId);
  if (!bytes) { await ctx.telegram.sendMessage(ctx.person.chatId, botText.voiceRepeat); return state; }
  const audio = { bytes, mimeType: "audio/ogg" as const };
  const items = await menuItems(ctx);
  const itemQ = itemQuestion(items.slice(0, VOICE_ITEM_OPTIONS));
  const answers = await classify(decision, { audio, questions: [guardQuestion, intentQuestion, itemQ] });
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
    const value = await classify(decision, { audio, questions: [newItemPriceQuestion()] });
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

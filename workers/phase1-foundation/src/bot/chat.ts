// Owns what every step of a bot conversation shares: the context a request runs in, a plain reply, buttons tied to a fresh
// nonce, the typed words for yes and no, and a state with no open request. Excludes what is asked (the steps' own files).
import type { D1Database } from "@cloudflare/workers-types";
import type { BotPerson } from "./links";
import type { Publisher } from "./publisher";
import { newNonce, saveSession, type SessionState } from "./session";
import type { TelegramButton, TelegramClient } from "./telegram-api";

export interface ActionContext {
  db: D1Database;
  telegram: TelegramClient;
  publisher: Publisher;
  person: BotPerson;
  now: Date;
}

export const YES = /^(تمام|اه|آه|ايوه|أيوه|نعم|اوك|ok|okay|yes|نفذ|نفّذ)$/i;
/** The whole message is a refusal; one that goes on ("مش عايز الكابتشينو في المنيو") is a request. */
export const NO = /^(?:(?:(?:خلاص|لا|لأ|لاء)[\s،,]+)?(?:لا|لأ|لاء|بلاش|مش\s+(?:عايز|عاوز)[هة]?)(?:[\s،,]+(?:خلاص|شكر(?:ا|ًا|اً)))?|الغي|إلغاء|الغاء|no(?:[\s,]+(?:thanks|thank\s+you))?|never\s*mind|cancel)[\s.!،]*$/i;

/** The state once the open request is over. */
export const cleared = (state: SessionState): SessionState => ({ ...state, draft: undefined, awaiting: undefined, nonce: undefined, choices: undefined });

/** Ends the open request and saves that at once, so its buttons are dead even when a later step of this message fails. */
export async function dropPending(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const next = cleared(state);
  if (state.draft) await saveSession(ctx.db, ctx.person.businessId, next, ctx.now);
  return next;
}

/** Shows buttons tied to a fresh nonce; each button's meaning is kept by index in the session. */
export async function ask(ctx: ActionContext, state: SessionState, text: string, choices: Array<{ label: string; value: string }>, perRow = 2): Promise<SessionState> {
  const nonce = newNonce();
  const buttons: TelegramButton[][] = [];
  choices.forEach((choice, index) => {
    if (index % perRow === 0) buttons.push([]);
    buttons.at(-1)!.push({ text: choice.label, callbackData: `p:${nonce}:${index}` });
  });
  await ctx.telegram.sendMessage(ctx.person.chatId, text, buttons);
  return { ...state, nonce, choices: choices.map((choice) => choice.value) };
}

export async function reply(ctx: ActionContext, text: string): Promise<void> {
  await ctx.telegram.sendMessage(ctx.person.chatId, text);
}

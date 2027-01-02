// Owns what every step of a bot conversation shares: the context a request runs in, a plain reply, buttons tied to a fresh
// nonce, the typed words for yes and no, and a state with no open request. Excludes what is asked (the steps' own files).
import type { D1Database } from "@cloudflare/workers-types";
import type { AiLimit } from "./ai-limit";
import type { BotPerson } from "./links";
import type { DecisionModel, TextModel } from "./models";
import type { Publisher } from "./publisher";
import type { Orders } from "./report-numbers";
import { newNonce, saveSession, type SessionState } from "./session";
import type { TelegramButton, TelegramClient } from "./telegram-api";
import { botText } from "./texts";

export interface ActionContext {
  db: D1Database;
  telegram: TelegramClient;
  publisher: Publisher;
  person: BotPerson;
  now: Date;
  /** The pages' order books, for what is read from the sales. */
  orders: Orders;
  /** For wording and the guard on it (announcement.ts); the other steps are given theirs. */
  models: { decision: DecisionModel; text: TextModel };
  /** Set when the café's day has a limit of model calls. */
  limit?: AiLimit | undefined;
  /** The message whose button was pressed, when Telegram said which. */
  pressedOn?: number | undefined;
}

export const YES = /^(تمام|اه|آه|ايوه|أيوه|نعم|اوك|ok|okay|yes|نفذ|نفّذ)$/i;
/** The whole message is a refusal; one that goes on ("مش عايز الكابتشينو في المنيو") is a request. */
export const NO = /^(?:(?:(?:خلاص|لا|لأ|لاء)[\s،,]+)?(?:لا|لأ|لاء|بلاش|مش\s+(?:عايز|عاوز)[هة]?)(?:[\s،,]+(?:خلاص|شكر(?:ا|ًا|اً)))?|الغي|إلغاء|الغاء|no(?:[\s,]+(?:thanks|thank\s+you))?|never\s*mind|cancel)[\s.!،]*$/i;

/** The state once the open request is over. */
export const cleared = (state: SessionState): SessionState => ({ ...state, draft: undefined, awaiting: undefined, nonce: undefined, choices: undefined });

/** Ends the open request and saves that at once, so its buttons are dead even when a later step of this message fails. */
export async function dropPending(ctx: ActionContext, state: SessionState): Promise<SessionState> {
  const next = cleared(state);
  if (state.draft) await saveSession(ctx.db, ctx.person, next, ctx.now);
  return next;
}

export interface Choice { label: string; value: string }

/** Shows buttons tied to a fresh nonce; each button's meaning is kept by index in the session. */
export async function ask(ctx: ActionContext, state: SessionState, text: string, choices: Choice[], perRow = 2): Promise<SessionState> {
  return askRows(ctx, state, text, Array.from({ length: Math.ceil(choices.length / perRow) }, (_, row) => choices.slice(row * perRow, (row + 1) * perRow)));
}

/** The same with its rows given. "redraw" changes the message whose button was pressed, when there is one and Telegram lets it. "tick" also
 *  keeps the nonce: the buttons mean what they meant, so a second tap sent before the message changed still counts. */
export async function askRows(ctx: ActionContext, state: SessionState, text: string, rows: Choice[][], how: "send" | "redraw" | "tick" = "send"): Promise<SessionState> {
  const nonce = how === "tick" && state.nonce ? state.nonce : newNonce();
  let index = 0;
  const buttons: TelegramButton[][] = rows.map((row) => row.map(({ label }) => ({ text: label, callbackData: `p:${nonce}:${index++}` })));
  const changed = how !== "send" && ctx.pressedOn !== undefined && await ctx.telegram.editMessage?.(ctx.person.chatId, ctx.pressedOn, text, buttons);
  if (!changed) await ctx.telegram.sendMessage(ctx.person.chatId, text, buttons);
  return { ...state, nonce, choices: rows.flat().map((choice) => choice.value) };
}

export async function reply(ctx: ActionContext, text: string): Promise<void> {
  await ctx.telegram.sendMessage(ctx.person.chatId, text);
}

/** The answer when no model read the message and no pattern did: that today's limit is reached, once a message, when that is why. */
export async function answerUnread(ctx: ActionContext, otherwise: string): Promise<void> {
  if (!ctx.limit?.reached) return reply(ctx, otherwise);
  if (ctx.limit.told) return;
  ctx.limit.told = true;
  await reply(ctx, botText.aiLimit);
}

// Owns POST /telegram/webhook: checks Telegram's secret header, runs each update_id once and hands the event to the bot, one
// person's events one at a time (bot/turns.ts).
// Excludes conversation rules (bot/conversation.ts). Always answers 200 to Telegram once the secret matches, so a failed
// command is not redelivered and run twice; a linked person whose command crashed gets one short apology (no details).
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { parseUpdate } from "../bot/updates";
import { handleBotEvent, replyAfterFailure, startCode, type BotDeps } from "../bot/conversation";
import { buildBotDeps } from "../bot/bot-deps";
import { botText } from "../bot/texts";
import { inTurn, receiveUpdate } from "../bot/turns";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();

/** Overridden by tests. Models stay unconfigured (buttons, patterns, exact names) until their keys are set. */
export const botDepsFactory: { make: (env: Env) => BotDeps } = { make: (env) => buildBotDeps(env) };

function sameSecret(given: string, expected: string): boolean {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let index = 0; index < b.length; index += 1) diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return diff === 0;
}

router.post("/telegram/webhook", async (context) => {
  const secret = context.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || secret.length < 32) return context.json({ error: "not_found" }, 404);
  if (!sameSecret(context.req.header("x-telegram-bot-api-secret-token") ?? "", secret)) return context.json({ error: "forbidden" }, 403);
  const parsed = parseUpdate(await context.req.json().catch(() => null));
  if (!parsed) return context.json({ ok: true });
  const { updateId, event } = parsed;
  const received = await receiveUpdate(context.env.DB, { updateId, userId: event?.userId ?? null, always: event !== null && startCode(event) !== null, now: new Date() });
  if (received === "seen" || !event) return context.json({ ok: true });
  let deps: BotDeps | undefined;
  try {
    const bot = deps = botDepsFactory.make(context.env);
    // Not linked when it came: nothing to run and no answer (conversation.ts), only the button's spinner stops.
    if (received === "plain") { if (event.kind === "button") await bot.telegram.answerCallback(event.callbackId).catch(() => undefined); }
    else if (!await inTurn(context.env.DB, updateId, event.userId, () => handleBotEvent(bot, event))) {
      console.error(JSON.stringify({ event: "telegram.turn_not_reached" }));
      await bot.telegram.sendMessage(event.chatId, botText.somethingWrong).catch(() => undefined);
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "telegram.update_failed", errorName: error instanceof Error ? error.name : "unknown",
      errorCode: error instanceof Error ? error.message.slice(0, 80) : "unknown" }));
    if (deps) await replyAfterFailure(deps, event);
  }
  return context.json({ ok: true });
});

export default router;

// Owns POST /telegram/webhook: checks Telegram's secret header, runs each update_id once and hands the event to the bot.
// Excludes conversation rules (bot/conversation.ts). Always answers 200 to Telegram once the secret matches, so a failed
// command is not redelivered and run twice.
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { parseUpdate } from "../bot/updates";
import { handleBotEvent, type BotDeps } from "../bot/conversation";
import { telegramClient } from "../bot/telegram-api";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();

/** Overridden by tests and by later phases (the command layers); the default links accounts only. */
export const botDepsFactory: { make: (env: Env) => BotDeps } = {
  make: (env) => ({ db: env.DB, telegram: telegramClient(env), now: () => new Date() }),
};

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
  const seen = await context.env.DB.prepare("INSERT OR IGNORE INTO telegram_updates (update_id, received_at) VALUES (?, ?)")
    .bind(parsed.updateId, new Date().toISOString()).run();
  if (seen.meta.changes !== 1 || !parsed.event) return context.json({ ok: true });
  try {
    await handleBotEvent(botDepsFactory.make(context.env), parsed.event);
  } catch (error) {
    console.error(JSON.stringify({ event: "telegram.update_failed", errorName: error instanceof Error ? error.name : "unknown",
      errorCode: error instanceof Error ? error.message.slice(0, 80) : "unknown" }));
  }
  return context.json({ ok: true });
});

export default router;

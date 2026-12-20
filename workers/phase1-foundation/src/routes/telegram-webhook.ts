// Owns POST /telegram/webhook: checks Telegram's secret header, runs each update_id once and hands the event to the bot.
// Excludes conversation rules (bot/conversation.ts). Always answers 200 to Telegram once the secret matches, so a failed
// command is not redelivered and run twice; a linked person whose command crashed gets one short apology (no details).
import { Hono } from "hono";
import type { AppVariables, Env } from "../env";
import { parseUpdate } from "../bot/updates";
import { handleBotEvent, replyAfterFailure, type BotDeps } from "../bot/conversation";
import { telegramClient } from "../bot/telegram-api";
import { makeCommandHandler } from "../bot/commands";
import { publishPageNow, queuePublisher } from "../bot/publish-queue";
import { botModels, usageLogMeter } from "../bot/model-config";

type App = { Bindings: Env; Variables: AppVariables };
const router = new Hono<App>();

/** Overridden by tests. Models stay unconfigured (buttons, patterns, exact names) until their keys are set. */
export const botDepsFactory: { make: (env: Env) => BotDeps } = {
  make: (env) => {
    const telegram = telegramClient(env);
    const now = () => new Date();
    const usage = usageLogMeter();
    const models = botModels(env, usage);
    const handle = makeCommandHandler({ db: env.DB, telegram, publisher: queuePublisher(env, now), decision: models.decision, text: models.text, now,
      publishNow: (person) => publishPageNow(env, { businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId, now: now() }) });
    // Models run only for a linked person's message, so the meter learns the business before any call.
    return { db: env.DB, telegram, now, handleCommand: (person, event) => { usage.businessId = person.businessId; return handle(person, event); } };
  },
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
  let deps: BotDeps | undefined;
  try {
    deps = botDepsFactory.make(context.env);
    await handleBotEvent(deps, parsed.event);
  } catch (error) {
    console.error(JSON.stringify({ event: "telegram.update_failed", errorName: error instanceof Error ? error.name : "unknown",
      errorCode: error instanceof Error ? error.message.slice(0, 80) : "unknown" }));
    if (deps) await replyAfterFailure(deps, parsed.event);
  }
  return context.json({ ok: true });
});

export default router;

// Owns how the bot's dependencies are put together for one environment: the Telegram client, the publisher, the models and the usage
// meter, behind one command handler. The webhook (routes/telegram-webhook.ts) builds them with the real Telegram client; the staff check
// page's bot chat (routes/staff-ai-check-bot.ts) builds the same ones with a client that captures replies instead of sending them.
import type { Env } from "../env";
import type { BotDeps } from "./conversation";
import { makeCommandHandler } from "./commands";
import { orderBook } from "../domain/order-book";
import { botModels, usageLogMeter } from "./model-config";
import type { UsageMeter } from "./openrouter";
import { publishPageNow, queuePublisher } from "./publish-queue";
import { telegramClient, type TelegramClient } from "./telegram-api";

/** `meter` learns the business before any model call (the bot's models run only for a linked person's message). */
export function buildBotDeps(env: Env, options: { telegram?: TelegramClient; meter?: UsageMeter & { businessId: string } } = {}): BotDeps {
  const telegram = options.telegram ?? telegramClient(env);
  const now = () => new Date();
  const usage = options.meter ?? usageLogMeter();
  const models = botModels(env, usage);
  const handle = makeCommandHandler({ db: env.DB, telegram, publisher: queuePublisher(env, now), decision: models.decision, text: models.text, now,
    orders: (pageId) => orderBook(env, pageId),
    publishNow: (person) => publishPageNow(env, { businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId, now: now() }) });
  return { db: env.DB, telegram, now, handleCommand: (person, event) => { usage.businessId = person.businessId; return handle(person, event); } };
}

// Owns how the bot's dependencies are put together for one environment: the Telegram client, the publisher, the models and the usage
// meter, behind one command handler. The webhook (routes/telegram-webhook.ts) builds them with the real Telegram client; the staff check
// page's bot chat (routes/staff-ai-check-bot.ts) builds the same ones with a client that captures replies instead of sending them.
import type { Env } from "../env";
import type { BotDeps } from "./conversation";
import { makeCommandHandler } from "./commands";
import { orderBook } from "../domain/order-book";
import { limitedModels } from "./ai-limit";
import type { BotPerson } from "./links";
import { botModels, usageLogMeter } from "./model-config";
import { openRouterEnabled, type UsageMeter } from "./openrouter";
import { publishPageNow, queuePublisher } from "./publish-queue";
import { reportOrigin } from "./report-link";
import { telegramClient, type TelegramClient } from "./telegram-api";

/** `meter` learns the business before any model call (the bot's models run only for a linked person's message). Each message gets its own
 *  models, whose calls are taken from its café's day (ai-limit.ts); with no models set up there is nothing to count. */
export function buildBotDeps(env: Env, options: { telegram?: TelegramClient; meter?: UsageMeter & { businessId: string } } = {}): BotDeps {
  const telegram = options.telegram ?? telegramClient(env);
  const now = () => new Date();
  const usage = options.meter ?? usageLogMeter();
  const models = botModels(env, usage);
  const commands = { db: env.DB, telegram, publisher: queuePublisher(env, now), now,
    orders: (pageId: string) => orderBook(env, pageId), reportOrigin: reportOrigin(env),
    publishNow: (person: BotPerson) => publishPageNow(env, { businessId: person.businessId, pageId: person.pageId, actorId: person.actor.identityId, now: now() }) };
  return { db: env.DB, telegram, now, handleCommand: (person, event) => {
    usage.businessId = person.businessId;
    const own = openRouterEnabled(env) ? limitedModels(models, { db: env.DB, businessId: person.businessId, timeZone: person.timeZone, now }) : models;
    return makeCommandHandler({ ...commands, ...own })(person, event);
  } };
}

// Owns connecting staging's Telegram bot: run by the staging deploy (.github/workflows/staging.yml) after the Workers
// and their other secrets are in place. Without STAGING_TELEGRAM_BOT_TOKEN it changes nothing and succeeds.
// With it, in this order: reads the bot's username; stops, before any write, if the bot's webhook is another
// environment's; stores the three TELEGRAM_* secrets on both staging Workers (the owner Worker gets Telegram's messages,
// the staff Worker's cron sends the daily report); registers the webhook; checks that it answers.
// The webhook secret is made from the token, the same at every deploy, so the stored one and Telegram's never disagree.
// It fails loudly when Telegram is down or the check fails: it is the deploy's last step, so the Workers are already out
// and checked, and running it again is safe (every write puts the same values).
// The token is part of Telegram's address, so every error leaves through scrubber(): no token, secret or Telegram
// address is ever printed. Excludes production and the demo: it only names the two nextap-staging-* Workers.
// Guide: infra/cloudflare/STAGING.md, "Telegram bot".
import { createHmac } from "node:crypto";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { stagingWorkerName } from "../build-staging-hosted.mjs";
import { putSecrets } from "../staging-secrets.mjs";

const TELEGRAM = "https://api.telegram.org";
const CHECK_TRIES = 10;
const CHECK_WAIT_MS = 3000;
const REQUEST_TIMEOUT_MS = 15_000;

/** The secret Telegram sends with every update (64 hex characters; the Worker asks for at least 32). */
export const webhookSecret = (token) => createHmac("sha256", token).update("nextap telegram webhook v1").digest("hex");

/** Takes the token (whole, its key part, and URL-encoded), the webhook secret and any Telegram address out of a text. */
export function scrubber(token) {
  const hidden = [token, encodeURIComponent(token), token.slice(token.indexOf(":") + 1), webhookSecret(token)];
  return (value) => {
    let text = value instanceof Error ? value.message : String(value);
    for (const part of hidden) text = text.replaceAll(part, "[hidden]");
    return text.replace(/(?:https?:\/\/)?api\.telegram\.org[^\s"'<>)]*/gi, "[Telegram address]").replace(/\s+/g, " ").trim();
  };
}

/** One Bot API call; its errors name the method and Telegram's reason only. */
async function telegram(send, token, method, body) {
  const clean = scrubber(token);
  let status, answer;
  try {
    const response = await send(`${TELEGRAM}/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    status = response.status;
    answer = await response.json().catch(() => null);
  } catch (error) {
    // No `cause`: it would carry the address.
    throw new Error(`Telegram ${method} could not be reached: ${clean(error)}`);
  }
  if (status !== 200 || answer?.ok !== true) throw new Error(`Telegram ${method} answered ${status}: ${clean(answer?.description ?? "no reason given")}`);
  return answer.result;
}

const hostOf = (url) => { try { return new URL(url).host; } catch { return null; } };

/** The webhook address's answer to an empty update, which the bot ignores; 0 when it did not answer. */
async function webhookAnswer(send, url, headers) {
  try {
    const response = await send(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: "{}",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    return response.status;
  } catch { return 0; }
}

/** Connects the bot; returns the line to print. Network, Wrangler and waiting are given by tests. */
export async function connectStagingTelegram(env = process.env, { send = fetch, store = putSecrets, wait = sleep } = {}) {
  const token = (env.STAGING_TELEGRAM_BOT_TOKEN ?? "").trim();
  if (!token) return "no Telegram bot token: the bot stays as it is";
  if (!/^\d{5,20}:[A-Za-z0-9_-]{20,100}$/.test(token)) throw new Error("STAGING_TELEGRAM_BOT_TOKEN is not a bot token (digits, a colon, then letters)");
  const subdomain = env.STAGING_WORKERS_SUBDOMAIN ?? "";
  if (!/^[a-z0-9-]+$/.test(subdomain)) throw new Error("STAGING_WORKERS_SUBDOMAIN is missing");
  const host = `${stagingWorkerName("owner")}.${subdomain}.workers.dev`;
  const url = `https://${host}/telegram/webhook`;
  const secret = webhookSecret(token);

  const username = (await telegram(send, token, "getMe"))?.username;
  if (typeof username !== "string" || !/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(username)) throw new Error("Telegram getMe gave no usable bot username");
  const current = (await telegram(send, token, "getWebhookInfo"))?.url;
  if (typeof current !== "string") throw new Error("Telegram getWebhookInfo gave no webhook field; nothing was changed");
  if (current && hostOf(current) !== host) {
    throw new Error("this bot's webhook belongs to another environment; nothing was changed. Make a bot for staging only (infra/cloudflare/STAGING.md, Telegram bot)");
  }

  try {
    await store({ TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret, TELEGRAM_BOT_USERNAME: username });
  } catch (error) {
    throw new Error(`the bot's secrets were not stored on both staging Workers: ${scrubber(token)(error)}`);
  }
  await telegram(send, token, "setWebhook", { url, secret_token: secret, allowed_updates: ["message", "callback_query"], drop_pending_updates: false });

  // A new secret takes a moment to be live. Without the secret: 403. With it: 200, so the stored one is the one Telegram sends.
  let without = 0, withSecret = 0;
  for (let attempt = 1; attempt <= CHECK_TRIES; attempt += 1) {
    without = await webhookAnswer(send, url, {});
    withSecret = without === 403 ? await webhookAnswer(send, url, { "x-telegram-bot-api-secret-token": secret }) : 0;
    if (withSecret === 200) break;
    if (attempt < CHECK_TRIES) await wait(CHECK_WAIT_MS);
  }
  if (without !== 403) throw new Error(`the bot's webhook address answered ${without || "nothing"} to a call without the secret, not 403`);
  if (withSecret !== 200) throw new Error(`the bot's webhook address answered ${withSecret || "nothing"} to a call with the secret, not 200`);
  if ((await telegram(send, token, "getWebhookInfo"))?.url !== url) throw new Error("Telegram does not hold staging's webhook address after setting it");
  return `Telegram bot @${username} is connected to staging`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(await connectStagingTelegram());
  } catch (error) {
    // The message only, already scrubbed: a stack or a cause could hold more.
    console.error(`::error::Staging Telegram bot: ${error instanceof Error ? error.message : "failed"}`);
    process.exitCode = 1;
  }
}

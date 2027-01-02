import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { connectStagingTelegram, scrubber, webhookSecret } from "../../scripts/ops/staging-telegram.mjs";
import { putSecrets } from "../../scripts/staging-secrets.mjs";

// Made up for this test, and put together here so that no scanner takes it for a real token.
const key = "Fake_key-".repeat(4);
const token = `1234567890:${key}`;
const env = { STAGING_TELEGRAM_BOT_TOKEN: token, STAGING_WORKERS_SUBDOMAIN: "team" };
const url = "https://nextap-staging-owner.team.workers.dev/telegram/webhook";

type Fake = { webhook?: string; username?: string; without?: number[]; withSecret?: number[]; fail?: string; failWith?: () => Response };
function world({ webhook = "", username = "nextap_staging_bot", without = [403], withSecret = [200], fail, failWith }: Fake = {}) {
  const steps: string[] = [], stored: Record<string, string>[] = [], set: Record<string, unknown>[] = [];
  let hook = webhook;
  const next = (answers: number[]) => (answers.length > 1 ? answers.shift() : answers[0]) ?? 0;
  const send = (async (input: string, init: RequestInit) => {
    if (input === url) {
      const given = new Headers(init.headers).get("x-telegram-bot-api-secret-token");
      steps.push(given ? "webhook with secret" : "webhook without secret");
      expect(given === null || given === webhookSecret(token)).toBe(true);
      return new Response("{}", { status: next(given ? withSecret : without) });
    }
    expect(input.startsWith(`https://api.telegram.org/bot${token}/`)).toBe(true);
    const method = input.split("/").at(-1) ?? "";
    steps.push(method);
    if (method === fail) {
      if (failWith) return failWith();
      throw new TypeError(`request to ${input} failed`, { cause: new Error(input) });
    }
    if (method === "setWebhook") { const body = JSON.parse(String(init.body)); set.push(body); hook = body.url; }
    return Response.json({ ok: true, result: method === "getMe" ? { username } : method === "getWebhookInfo" ? { url: hook } : true });
  }) as unknown as typeof fetch;
  const store = async (values: Record<string, string>) => { steps.push("store"); stored.push(values); };
  const wait = (async () => { steps.push("wait"); }) as never;
  return { steps, stored, set, deps: { send, store, wait } };
}
const failure = async (run: Promise<unknown>) => run.then(() => { throw new Error("it did not fail"); }, (error: Error) => error);
function expectClean(error: Error) {
  const text = `${error.message}\n${error.stack}\n${String(error.cause ?? "")}`;
  for (const hidden of [token, key, encodeURIComponent(token), webhookSecret(token), "api.telegram.org"]) expect(text).not.toContain(hidden);
}

describe("staging's Telegram step", () => {
  it("does nothing without a token", async () => {
    const w = world();
    expect(await connectStagingTelegram({ STAGING_WORKERS_SUBDOMAIN: "team", STAGING_TELEGRAM_BOT_TOKEN: "" }, w.deps)).toBe("no Telegram bot token: the bot stays as it is");
    expect(w.steps).toEqual([]);
  });

  it("reads, stores, registers, then checks, and puts the same secret at every deploy", async () => {
    const w = world();
    const line = await connectStagingTelegram(env, w.deps);
    expect(line).toBe("Telegram bot @nextap_staging_bot is connected to staging");
    const order = ["getMe", "getWebhookInfo", "store", "setWebhook", "webhook without secret", "webhook with secret", "getWebhookInfo"];
    expect(w.steps).toEqual(order);
    await connectStagingTelegram(env, w.deps);
    expect(w.steps).toEqual([...order, ...order]);
    const secret = w.stored[0]?.TELEGRAM_WEBHOOK_SECRET;
    expect(secret).toMatch(/^[a-f0-9]{64}$/);
    for (const values of w.stored) expect(values).toEqual({ TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret, TELEGRAM_BOT_USERNAME: "nextap_staging_bot" });
    for (const body of w.set) expect(body).toEqual({ url, secret_token: secret, allowed_updates: ["message", "callback_query"], drop_pending_updates: false });
    expect(webhookSecret(`${token}x`)).not.toBe(secret);
  });

  it("stops before any write when the bot belongs to another environment", async () => {
    for (const webhook of ["https://owner.example.test/telegram/webhook", "https://nextap-staging-owner.team.workers.dev.example.test/x", "not a url"]) {
      const w = world({ webhook });
      const error = await failure(connectStagingTelegram(env, w.deps));
      expect(error.message).toContain("another environment");
      expect(w.steps).toEqual(["getMe", "getWebhookInfo"]);
    }
  });

  it("stops before any call on a token of the wrong shape or a missing address, and before any write on a bad username", async () => {
    const w = world();
    const error = await failure(connectStagingTelegram({ ...env, STAGING_TELEGRAM_BOT_TOKEN: `bot${token}` }, w.deps));
    expect(error.message).toContain("is not a bot token");
    expectClean(error);
    await expect(connectStagingTelegram({ STAGING_TELEGRAM_BOT_TOKEN: token }, w.deps)).rejects.toThrow(/SUBDOMAIN/);
    expect(w.steps).toEqual([]);
    const bad = world({ username: "a b" });
    await expect(connectStagingTelegram(env, bad.deps)).rejects.toThrow(/username/);
    expect(bad.stored).toEqual([]);
  });

  it("never shows the token, the secret or Telegram's address in an error", async () => {
    for (const fail of ["getMe", "getWebhookInfo", "setWebhook"]) {
      const thrown = await failure(connectStagingTelegram(env, world({ fail }).deps));
      expect(thrown.message).toContain(`Telegram ${fail} could not be reached`);
      expectClean(thrown);
      const refused = await failure(connectStagingTelegram(env, world({ fail, failWith: () =>
        Response.json({ ok: false, description: `Unauthorized: bot${token} ${webhookSecret(token)}` }, { status: 401 }) }).deps));
      expect(refused.message).toContain(`Telegram ${fail} answered 401: Unauthorized`);
      expectClean(refused);
    }
    expect(scrubber(token)(`a https://api.telegram.org/bot${encodeURIComponent(token)}/getMe b ${key}`)).toBe("a [Telegram address] b [hidden]");
  });

  it("hides what Wrangler prints when it fails, deletes the secrets file and does not register the webhook", async () => {
    const w = world();
    let file = "";
    const run = (args: string[]) => { file = args[2] ?? ""; throw new Error(`wrangler secret bulk failed:\n${readFileSync(file, "utf8")}`); };
    const error = await failure(connectStagingTelegram(env, { ...w.deps, store: (values: Record<string, string>) => putSecrets(values, run) }));
    expect(error.message).toContain("wrangler secret bulk failed");
    expectClean(error);
    expect(file).not.toBe("");
    expect(existsSync(file)).toBe(false);
    expect(w.steps).toEqual(["getMe", "getWebhookInfo"]);
  });

  it("stores the values on both staging Workers", async () => {
    const calls: string[] = [];
    await putSecrets({ A: "1" }, (args: string[]) => { calls.push(`${args[0]} ${args[1]} ${args.at(-1)}`.replaceAll("\\", "/")); return ""; });
    expect(calls).toEqual(["staff", "owner"].map((app) => `secret bulk .wrangler/staging-hosted/${app}/wrangler.json`));
  });

  it("waits for the new secret, and fails on any answer but 403 without it and 200 with it", async () => {
    const slow = world({ without: [404, 403], withSecret: [403, 200] });
    await connectStagingTelegram(env, slow.deps);
    expect(slow.steps.filter((step) => step === "wait")).toHaveLength(2);
    for (const status of [405, 404, 200]) {
      const w = world({ without: [status] });
      await expect(connectStagingTelegram(env, w.deps)).rejects.toThrow(new RegExp(`answered ${status} .*not 403`));
      expect(w.steps.filter((step) => step === "wait")).toHaveLength(9);
    }
    await expect(connectStagingTelegram(env, world({ withSecret: [403] }).deps)).rejects.toThrow(/with the secret, not 200/);
  });
});

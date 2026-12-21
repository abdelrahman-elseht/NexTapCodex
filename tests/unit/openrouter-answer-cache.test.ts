// Covers the AI answer cache (bot/openrouter-cache.ts): the same request asked again within 7 days is answered from KV with no model call and no cost;
// a retry that wants a new answer skips it; the bot and the brand copy are never cached; AI_CACHE="off" and no KV turn it off; an unreadable answer is not kept.
import { describe, expect, it } from "vitest";
import { openRouterDecisionModel, openRouterTextModel, type OpenRouterEnv, type UsageEntry } from "../../workers/phase1-foundation/src/bot/openrouter";
import { ANSWER_CACHE_TTL_S, answerKey } from "../../workers/phase1-foundation/src/bot/openrouter-cache";

function kv() {
  const store = new Map<string, string>();
  const puts: Array<{ key: string; ttl: number | undefined }> = [];
  return { store, puts, namespace: {
    get: async (key: string, type?: string) => { const value = store.get(key); return value === undefined ? null : type === "json" ? JSON.parse(value) : value; },
    put: async (key: string, value: string, options?: { expirationTtl?: number }) => { store.set(key, value); puts.push({ key, ttl: options?.expirationTtl }); },
  } };
}

function api(contents: string[], extra: Partial<OpenRouterEnv> = {}) {
  const calls: string[] = [];
  const cache = kv();
  const fake = { fetch: async (url: string) => {
    calls.push(url);
    if (url.endsWith("/decisions")) return new Response(JSON.stringify({ answers: { q0: { type: "choice", choice: "o0", probabilities: { o0: 0.9, o1: 0.1 } } }, usage: { input_tokens: 5, cost: 0.0001 } }));
    const content = contents[Math.min(calls.length - 1, contents.length - 1)]!;
    return new Response(JSON.stringify({ usage: { prompt_tokens: 5, completion_tokens: 3, cost: 0.0002 }, choices: [{ message: { content } }] }));
  } };
  const env = { OPENROUTER_API_KEY: "k", AI_MODELS_ENABLED: "true", OPENROUTER_API: fake as unknown as NonNullable<OpenRouterEnv["OPENROUTER_API"]>,
    LOOKUP_CACHE: cache.namespace as unknown as NonNullable<OpenRouterEnv["LOOKUP_CACHE"]>, ...extra } satisfies OpenRouterEnv;
  return { calls, cache, env };
}
const page = { bytes: new Uint8Array([1, 2, 3]).buffer, mimeType: "image/webp" };
const rows = '{"rows":[{"nameEn":"Latte","price":45}]}';
const question = { questions: [{ id: "kind", prompt: "What is it?", options: [{ id: "menu", label: "menu page" }, { id: "other", label: "other" }] }] };

describe("AI answer cache", () => {
  it("reads the same menu page once: the second read is free and gives the same rows", async () => {
    const { calls, cache, env } = api([rows]);
    const usage: UsageEntry[] = [];
    const model = openRouterTextModel(env, { record: (entry) => usage.push(entry) });
    const first = await model.extractMenuRows(page, { batch: true });
    const second = await model.extractMenuRows(page, { batch: true });
    expect(second).toEqual(first);
    expect(first[0]).toMatchObject({ nameEn: "Latte" });
    expect(calls).toHaveLength(1);
    expect(usage.at(-1)).toMatchObject({ cached: true, costUsd: 0, purpose: "menu.read" });
    expect(cache.puts).toEqual([{ key: expect.stringMatching(/^ai:v1:menu\.read:[0-9a-f]{64}$/), ttl: ANSWER_CACHE_TTL_S }]);
  });

  it("asks again for another photo, and keeps the verify read apart from the first read", async () => {
    const { calls, env } = api([rows]);
    const model = openRouterTextModel(env);
    await model.extractMenuRows(page, { batch: true });
    await model.extractMenuRows({ ...page, bytes: new Uint8Array([9]).buffer }, { batch: true });
    await model.extractMenuRows(page, { batch: true, verify: true });
    expect(calls).toHaveLength(3);
  });

  it("answers the same closed question about the same input from the cache", async () => {
    const { calls, env } = api([rows]);
    const usage: UsageEntry[] = [];
    const model = openRouterDecisionModel(env, { record: (entry) => usage.push(entry) });
    const ask = () => model.classify({ text: "Latte 45", ...question, purpose: "menu.guard" });
    const first = await ask();
    expect(await ask()).toEqual(first);
    expect(calls).toHaveLength(1);
    expect(usage.at(-1)).toMatchObject({ cached: true, costUsd: 0 });
    // no purpose: never cached
    await model.classify({ text: "Latte 45", ...question });
    await model.classify({ text: "Latte 45", ...question });
    expect(calls).toHaveLength(3);
  });

  it("does not keep an unreadable answer, and its retry asks the model again", async () => {
    const { calls, cache, env } = api(["not json", rows]);
    const model = openRouterTextModel(env);
    expect(await model.extractMenuRows(page, { batch: true })).toHaveLength(1);
    expect(calls).toHaveLength(2);
    expect(cache.store.size).toBe(1);
    // the stored answer is the readable one
    expect(await model.extractMenuRows(page, { batch: true })).toHaveLength(1);
    expect(calls).toHaveLength(2);
  });

  it("never caches the bot or the brand copy, and is off with AI_CACHE=off or with no KV", async () => {
    const bot = api(['{"name":"قهوة"}']);
    await openRouterTextModel(bot.env).translateName("Coffee", "ar");
    await openRouterTextModel(bot.env).translateName("Coffee", "ar");
    expect(bot.calls).toHaveLength(2);
    const off = api([rows], { AI_CACHE: "off" });
    await openRouterTextModel(off.env).extractMenuRows(page, { batch: true });
    await openRouterTextModel(off.env).extractMenuRows(page, { batch: true });
    expect(off.calls).toHaveLength(2);
    const none = api([rows]);
    delete (none.env as Partial<OpenRouterEnv>).LOOKUP_CACHE;
    await openRouterTextModel(none.env).extractMenuRows(page, { batch: true });
    await openRouterTextModel(none.env).extractMenuRows(page, { batch: true });
    expect(none.calls).toHaveLength(2);
  });

  it("keys on the whole request: the model and every byte of it", async () => {
    expect(await answerKey("menu.read", "m1", { a: 1 })).not.toBe(await answerKey("menu.read", "m2", { a: 1 }));
    expect(await answerKey("menu.read", "m1", { a: 1 })).not.toBe(await answerKey("menu.read", "m1", { a: 2 }));
    expect(await answerKey("menu.read", "m1", { a: 1 })).toBe(await answerKey("menu.read", "m1", { a: 1 }));
  });
});

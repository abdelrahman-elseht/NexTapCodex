// Covers the OpenRouter adapter with a stand-in API (bot/openrouter.ts): nothing runs without the key and the switch,
// the request carries the configured model ids and the closed options, answers keep only asked questions, and text
// answers are cut to size. No real call is made.
import { describe, expect, it } from "vitest";
import { openRouterDecisionModel, openRouterEnabled, openRouterTextModel, type OpenRouterEnv, type UsageEntry } from "../../workers/phase1-foundation/src/bot/openrouter";
import { gate, ModelUnavailableError } from "../../workers/phase1-foundation/src/bot/models";
import { botModels } from "../../workers/phase1-foundation/src/bot/model-config";
import type { Env } from "../../workers/phase1-foundation/src/env";

function fakeApi(content: unknown, status = 200, decisions?: unknown) {
  const calls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
  const api = { fetch: async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    if (status !== 200) return new Response(JSON.stringify({ error: { message: "No endpoints found" } }), { status });
    if (url.endsWith("/decisions")) return new Response(JSON.stringify({ answers: decisions, usage: { input_tokens: 300, output_tokens: 0, cost: 0.0000126 } }));
    return new Response(JSON.stringify({ choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content) } }] }), { status });
  } };
  return { calls, env: { OPENROUTER_API_KEY: "test-key", AI_MODELS_ENABLED: "true", OPENROUTER_API: api as unknown as NonNullable<OpenRouterEnv["OPENROUTER_API"]> } satisfies OpenRouterEnv };
}

describe("OpenRouter models", () => {
  it("stays off without the key and the switch", async () => {
    expect(openRouterEnabled({ OPENROUTER_API_KEY: "k" })).toBe(false);
    expect(openRouterEnabled({ AI_MODELS_ENABLED: "true" })).toBe(false);
    await expect(botModels({ OPENROUTER_API_KEY: "k" } as Env).decision.classify({ questions: [] })).rejects.toBeInstanceOf(ModelUnavailableError);
  });

  it("asks d1 through the Decisions API with safe keys, maps the probabilities back and records the cost", async () => {
    const { calls, env } = fakeApi(null, 200, { q0: { type: "choice", choice: "o0", probabilities: { o0: 0.93, o1: 0.07 }, confidence: 0.93 },
      q1: { type: "refusal" } });
    const intent = { id: "intent", prompt: "What?", options: [{ id: "sold_out", label: "sold out" }, { id: "back", label: "back" }] };
    const item = { id: "item", prompt: "Which?", options: [{ id: "item:a-1", label: "Latte" }] };
    const usage: UsageEntry[] = [];
    const answers = await openRouterDecisionModel(env, { record: (entry) => usage.push(entry) }).classify({ text: "اللاتيه خلص",
      audio: { bytes: new Uint8Array([1, 2]).buffer, mimeType: "audio/webm;codecs=opus" }, questions: [intent, item] });
    expect(calls[0]?.url).toBe("https://openrouter.ai/api/v1/decisions");
    expect(calls[0]?.headers.authorization).toBe("Bearer test-key");
    expect(calls[0]?.body).toMatchObject({ model: "liquid/d1.3-ultra", questions: { q0: { type: "choice", instructions: "What?", criteria: { o0: "sold out", o1: "back" } },
      q1: { criteria: { o0: "Latte" } } }, state: ["اللاتيه خلص", { type: "input_audio", input_audio: { data: "AQI=", format: "webm" } }] });
    expect(answers).toEqual([{ questionId: "intent", ranked: [{ optionId: "sold_out", confidence: 0.93 }, { optionId: "back", confidence: 0.07 }] },
      { questionId: "item", ranked: [] }]);
    expect(gate(intent, answers[0])).toEqual({ decided: true, optionId: "sold_out" });
    expect(usage).toEqual([expect.objectContaining({ model: "liquid/d1.3-ultra", promptTokens: 300, costUsd: 0.0000126 })]);
  });

  it("voids an answer that names an option it was not sent, refuses WebP for d1, and records an API error", async () => {
    const { env } = fakeApi(null, 200, { q0: { type: "choice", probabilities: { o0: 0.5, o9: 0.5 } } });
    const question = { id: "intent", prompt: "What?", options: [{ id: "sold_out", label: "sold out" }] };
    expect(await openRouterDecisionModel(env).classify({ text: "x", questions: [question] })).toEqual([{ questionId: "intent", ranked: [] }]);
    await expect(openRouterDecisionModel(env).classify({ image: { bytes: new Uint8Array([1]).buffer, mimeType: "image/webp" }, questions: [question] }))
      .rejects.toBeInstanceOf(ModelUnavailableError);
    const usage: UsageEntry[] = [];
    await expect(openRouterDecisionModel(fakeApi(null, 404).env, { record: (entry) => usage.push(entry) }).classify({ text: "x", questions: [question] }))
      .rejects.toBeInstanceOf(ModelUnavailableError);
    expect(usage[0]?.error).toBe("http 404: No endpoints found");
  });

  it("uses the configured GLM id, validates its JSON and reports an API failure as unavailable", async () => {
    const { calls, env } = fakeApi('```json\n{"nameAr":"كرواسون زعتر","price":45}\n```');
    expect(await openRouterTextModel({ ...env, OPENROUTER_TEXT_MODEL: "z-ai/glm-next" }).extractNewItem("ضيف كرواسون زعتر بـ 45")).toEqual({ nameAr: "كرواسون زعتر", nameEn: undefined, priceMinor: 4500 });
    expect(calls[0]?.body.model).toBe("z-ai/glm-next");
    const rows = await openRouterTextModel(fakeApi({ rows: [{ nameEn: "Latte", price: 75, sizes: [{ label: "L", price: 85 }] }, { price: 5 }] }).env)
      .extractMenuRows({ bytes: new Uint8Array([1]).buffer, mimeType: "image/webp" }, { batch: true });
    expect(rows).toEqual([{ nameEn: "Latte", priceMinor: 7500, sizes: [{ label: "L", priceMinor: 8500 }] }]);
    await expect(openRouterTextModel(fakeApi({}, 500).env).splitCommands("x")).rejects.toBeInstanceOf(ModelUnavailableError);
  });
});

// Covers the OpenRouter adapter with a stand-in API (bot/openrouter.ts): nothing runs without the key and the switch,
// the request carries the configured model ids and the closed options, answers keep only asked questions, and text
// answers are cut to size. No real call is made.
import { describe, expect, it } from "vitest";
import { openRouterDecisionModel, openRouterEnabled, openRouterTextModel, type OpenRouterEnv } from "../../workers/phase1-foundation/src/bot/openrouter";
import { gate, ModelUnavailableError } from "../../workers/phase1-foundation/src/bot/models";
import { botModels } from "../../workers/phase1-foundation/src/bot/model-config";
import type { Env } from "../../workers/phase1-foundation/src/env";

function fakeApi(content: unknown, status = 200) {
  const calls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = [];
  const api = { fetch: async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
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

  it("asks d1 with the closed options and keeps only asked questions and listed options", async () => {
    const { calls, env } = fakeApi({ answers: [{ id: "intent", ranked: [{ option: "sold_out", confidence: 0.93 }, { option: "made_up", confidence: 0.99 }] },
      { id: "not_asked", ranked: [{ option: "x", confidence: 1 }] }] });
    const question = { id: "intent", prompt: "What?", options: [{ id: "sold_out", label: "sold out" }, { id: "back", label: "back" }] };
    const answers = await openRouterDecisionModel(env).classify({ text: "اللاتيه خلص", audio: { bytes: new Uint8Array([1, 2]).buffer, mimeType: "audio/ogg" }, questions: [question] });
    expect(calls[0]?.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(calls[0]?.headers.authorization).toBe("Bearer test-key");
    expect(calls[0]?.body).toMatchObject({ model: "liquid/d1.3-ultra", temperature: 0, response_format: { type: "json_object" } });
    expect(JSON.stringify(calls[0]?.body)).toContain("input_audio");
    expect(answers.map((answer) => answer.questionId)).toEqual(["intent"]);
    expect(gate(question, answers[0])).toEqual({ decided: false, candidates: [] }); // an invented id voids the answer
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

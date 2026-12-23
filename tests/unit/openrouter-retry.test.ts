// Covers the one retry of every OpenRouter call (bot/openrouter.ts post): a timeout, network error, 429 or 5xx is tried once more, for GLM and for d1; a 4xx is not;
// both tries are on the meter; a second try gets only the time left of the call's budget; the brand writer has the long-answer timeout. No real call is made.
import { afterEach, describe, expect, it, vi } from "vitest";
import { openRouterDecisionModel, openRouterTextModel, type OpenRouterEnv, type UsageEntry } from "../../workers/phase1-foundation/src/bot/openrouter";

type Reply = { status: number } | "timeout" | "ok";
afterEach(() => vi.restoreAllMocks());

function api(replies: Reply[], onCall?: () => void) {
  const calls: string[] = [];
  const fake = { fetch: async (url: string) => {
    calls.push(url);
    onCall?.();
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)]!;
    if (reply === "timeout") throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    if (reply !== "ok" && reply.status !== 200) return new Response(JSON.stringify({ error: { message: "x" } }), { status: reply.status });
    return url.endsWith("/decisions")
      ? new Response(JSON.stringify({ answers: { q0: { type: "choice", choice: "o0", probabilities: { o0: 1 } } }, usage: { input_tokens: 5, cost: 0.00001 } }))
      : new Response(JSON.stringify({ provider: "Wafer", usage: { prompt_tokens: 5, completion_tokens: 3, cost: 0.00001 }, choices: [{ message: { content: '{"name":"قهوة"}' } }] }));
  } };
  return { calls, env: { OPENROUTER_API_KEY: "k", AI_MODELS_ENABLED: "true", OPENROUTER_API: fake as unknown as NonNullable<OpenRouterEnv["OPENROUTER_API"]> } satisfies OpenRouterEnv };
}
const translate = (env: OpenRouterEnv, usage: UsageEntry[] = []) => openRouterTextModel(env, { record: (entry) => usage.push(entry) }).translateName("Coffee", "ar");
const classify = (env: OpenRouterEnv, usage: UsageEntry[] = []) => openRouterDecisionModel(env, { record: (entry) => usage.push(entry) }).classify({ text: "x", questions: [{ id: "q", prompt: "?", options: [{ id: "a", label: "a" }] }] });

describe("the one retry", () => {
  it.each<[string, Reply]>([["a timeout", "timeout"], ["429", { status: 429 }], ["500", { status: 500 }], ["503", { status: 503 }]])("GLM: %s is tried once more and the second answer is used", async (_name, first) => {
    const { calls, env } = api([first, "ok"]);
    const usage: UsageEntry[] = [];
    expect(await translate(env, usage)).toBe("قهوة");
    expect(calls).toHaveLength(2);
    expect(usage).toHaveLength(2);
    expect(usage[0]).toMatchObject({ error: expect.any(String), costUsd: null });
    expect(usage[0]!.retries).toBeUndefined();
    expect(usage[1]).toMatchObject({ retries: 1, costUsd: 0.00001, provider: "Wafer" });
  });

  it("d1 too: a 503 is tried once more, a 400 is not", async () => {
    const retried = api([{ status: 503 }, "ok"]);
    const usage: UsageEntry[] = [];
    expect(await classify(retried.env, usage)).toEqual([{ questionId: "q", ranked: [{ optionId: "a", confidence: 1 }] }]);
    expect(retried.calls).toHaveLength(2);
    expect(usage[1]).toMatchObject({ retries: 1 });
    const refused = api([{ status: 400 }, "ok"]);
    await expect(classify(refused.env)).rejects.toThrow("decision_model_unavailable");
    expect(refused.calls).toHaveLength(1);
  });

  it.each([400, 401, 402, 403, 404, 422])("does not retry a %s (a refusal of the request itself)", async (status) => {
    const { calls, env } = api([{ status }, "ok"]);
    await expect(translate(env)).rejects.toThrow("text_model_unavailable");
    expect(calls).toHaveLength(1);
  });

  it("retries once only: two failures end the call with both tries on the meter", async () => {
    const { calls, env } = api([{ status: 503 }, "timeout", "ok"]);
    const usage: UsageEntry[] = [];
    await expect(translate(env, usage)).rejects.toThrow("text_model_unavailable");
    expect(calls).toHaveLength(2);
    expect(usage.map((entry) => entry.retries)).toEqual([undefined, 1]);
  });

  it("gives the second try only the time left of the 85 s budget, and none under 5 s", async () => {
    const timeouts: number[] = [];
    const real = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => { timeouts.push(ms); return real(ms); });
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    // a first try that failed after 30 s leaves 55 s: the second try gets the ordinary 20 s
    expect(await translate(api([{ status: 503 }, "ok"], () => { now += 30_000; }).env)).toBe("قهوة");
    // after 82 s only 3 s are left: no second try
    now = 1_000_000;
    const late = api([{ status: 503 }, "ok"], () => { now += 82_000; });
    await expect(translate(late.env)).rejects.toThrow();
    expect(late.calls).toHaveLength(1);
    expect(timeouts).toEqual([20_000, 20_000, 20_000]);
  });

  it("the brand writer has the long-answer timeout (40 s), other GLM calls 20 s, and a retry never pushes one call past the budget", async () => {
    const timeouts: number[] = [];
    const real = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => { timeouts.push(ms); return real(ms); });
    const brand = { businessName: "Griffin", tones: ["friendly"], languages: ["en"] as Array<"en">, amenities: [], ownerText: [], about: true, services: [], limits: { aboutHeading: 40, aboutBody: 500, serviceTitle: 32, serviceDescription: 125, actionLabel: 18 } };
    const { env } = api(["timeout", "timeout"]);
    await expect(openRouterTextModel(env).writeBrandCopy(brand, { batch: false })).rejects.toThrow();
    expect(timeouts).toEqual([40_000, 40_000]); // 80 s in all, inside the 85 s budget
  });

  it("add-on suggestions take the long-answer timeout too (run 3: menu.addons timed out at 20 s twice, P4)", async () => {
    const timeouts: number[] = [];
    const real = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => { timeouts.push(ms); return real(ms); });
    const { env } = api(["timeout", "timeout"]);
    await expect(openRouterTextModel(env).suggestAddOns([{ key: "c1", title: "Sandwiches", items: ["Club"] }], ["en"], { batch: false })).rejects.toThrow();
    expect(timeouts).toEqual([40_000, 40_000]);
  });
});

describe("temperature", () => {
  it("copy.write asks at 0.05 (owner decision 2026-12-21), every other GLM role at 0, and the eval-only MODEL_TEMP overrides both", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fake = { fetch: async (_url: string, init: RequestInit) => { bodies.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ provider: "Wafer", choices: [{ message: { content: '{"name":"قهوة","options":[]}' } }] })); } };
    const env = { OPENROUTER_API_KEY: "k", AI_MODELS_ENABLED: "true", OPENROUTER_API: fake as unknown as NonNullable<OpenRouterEnv["OPENROUTER_API"]> } satisfies OpenRouterEnv;
    const brand = { businessName: "Griffin", tones: ["friendly"], languages: ["en"] as Array<"en">, amenities: [], ownerText: [], about: true, services: [], limits: { aboutHeading: 40, aboutBody: 500, serviceTitle: 32, serviceDescription: 125, actionLabel: 18 } };
    await openRouterTextModel(env).writeBrandCopy(brand, { batch: false });
    await openRouterTextModel(env).suggestArabicName("Griffin", { batch: false });
    await openRouterTextModel({ ...env, MODEL_TEMP: "0" }).writeBrandCopy(brand, { batch: false });
    expect(bodies.map((body) => body.temperature)).toEqual([0.05, 0, 0]);
  });
});

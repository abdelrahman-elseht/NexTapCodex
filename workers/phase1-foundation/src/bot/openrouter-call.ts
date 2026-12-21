// Owns the HTTP side of the OpenRouter calls: the routing of GLM calls (cheapest provider, no data collection, a price ceiling), one try with its timeout and metering,
// the one retry, the json_schema fallback, and `chat`, the GLM call returning fixed JSON. Which questions are asked and how answers are read: openrouter.ts and openrouter-parse.ts.
// The key never leaves the Authorization header; nothing here is logged but tokens, cost, time, provider and the kind of failure.
import { schemaEnabled } from "./openrouter-schema";
import { ModelUnavailableError } from "./models";
import { parseAnswer } from "./openrouter-tolerant";
import { answerCache, answerKey, keepAnswer, readAnswer } from "./openrouter-cache";
import type { OpenRouterEnv, UsageEntry, UsageMeter } from "./openrouter";

export const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
export const TIMEOUT_MS = 20_000;
/** Calls that write a long answer (a menu page's rows, the other language of 100 names) get longer: at the cheapest providers 100 Arabic names took 12 to 18 seconds live and three runs hit the 20. */
const LONG_ANSWER_TIMEOUT_MS = 40_000;

export type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } } | { type: "input_audio"; input_audio: { data: string; format: string } };

/**
 * Chat calls (GLM) go to the cheapest provider that serves the model; if it fails the next cheapest is tried. `data_collection: "deny"` leaves out providers that may keep or train on the
 * prompt (owner photos and menus), and `max_price` (USD per million tokens, about 3x the cheapest provider's price on 2026-12-21: 0.0375 in, 0.125 out) keeps one expensive fallback from
 * being billed; live check 2026-12-21: with both, the same cheap providers served the calls at the same cost. `require_parameters` stays unset: it would drop providers that lack a parameter.
 * The decisions endpoint (d1) has one provider, so it needs no routing.
 */
export const TEXT_PROVIDER_ROUTING = { sort: "price", allow_fallbacks: true, data_collection: "deny", max_price: { prompt: 0.12, completion: 0.4 } } as const;
export const CHAT_ENDPOINT = ENDPOINT;
export const DECISIONS_ENDPOINT = "https://openrouter.ai/api/v1/decisions";
/** One call (a first try and its one retry together) never runs longer than this: the Worker's answer goes through Cloudflare's proxy, which gives up on a response after 100 seconds. A second try gets only what is left, and none starts with under 5 seconds left. */
const CALL_BUDGET_MS = 85_000;
const MIN_RETRY_MS = 5_000;

type Failure = { status: number; transient: boolean };

/** One try: records tokens, cost and any error on the meter. `retries` is 1 when this is the second try. */
async function attempt(env: OpenRouterEnv, url: string, model: string, kind: "decision" | "text", payload: Record<string, unknown>, meter: UsageMeter | undefined, purpose: string | undefined, timeoutMs: number, flags: { retries?: 1; schemaFallback?: true }): Promise<{ ok: true; body: Record<string, unknown>; entry: UsageEntry } | { ok: false; failure: Failure }> {
  const started = Date.now();
  const init: RequestInit = { method: "POST", signal: AbortSignal.timeout(timeoutMs),
    headers: { "content-type": "application/json", authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "x-title": "NexTap" },
    body: JSON.stringify({ model, ...(kind === "text" ? { provider: TEXT_PROVIDER_ROUTING } : {}), ...payload }) };
  const fail = (error: string, failure: Failure): { ok: false; failure: Failure } => {
    meter?.record({ model, promptTokens: 0, completionTokens: 0, costUsd: null, ms: Date.now() - started, error: error.slice(0, 300), ...(purpose ? { purpose } : {}), ...flags });
    return { ok: false, failure };
  };
  let response: Response;
  try {
    response = env.OPENROUTER_API ? await (env.OPENROUTER_API.fetch(url, init as never) as unknown as Promise<Response>) : await fetch(url, init);
  } catch (error) {
    return fail(`network: ${error instanceof Error ? error.name : "error"}`, { status: 0, transient: true });
  }
  const body = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (!response.ok || !body) {
    const message = (body?.error as { message?: unknown } | undefined)?.message;
    return fail(`http ${response.status}${typeof message === "string" ? `: ${message}` : ""}`, { status: response.status, transient: response.ok || response.status === 408 || response.status === 429 || response.status >= 500 }); // a 200 whose body never arrived (cut by the timeout) is a timeout
  }
  const usage = (body.usage ?? {}) as { prompt_tokens?: number; completion_tokens?: number; input_tokens?: number; output_tokens?: number; cost?: number; completion_tokens_details?: { reasoning_tokens?: number } };
  const finish = (body.choices as Array<{ finish_reason?: unknown }> | undefined)?.[0]?.finish_reason;
  const entry: UsageEntry = { model, promptTokens: usage.prompt_tokens ?? usage.input_tokens ?? 0, completionTokens: usage.completion_tokens ?? usage.output_tokens ?? 0,
    costUsd: typeof usage.cost === "number" ? usage.cost : null, ms: Date.now() - started, ...(purpose ? { purpose } : {}), ...flags,
    ...(typeof body.provider === "string" ? { provider: body.provider.slice(0, 40) } : {}),
    ...(typeof body.id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(body.id) ? { generationId: body.id } : {}),
    ...(typeof usage.completion_tokens_details?.reasoning_tokens === "number" ? { reasoningTokens: usage.completion_tokens_details.reasoning_tokens } : {}),
    ...(finish === "length" ? { truncated: true as const } : {}) };
  meter?.record(entry);
  return { ok: true, body, entry };
}

/**
 * One call to OpenRouter with at most one retry, for both models: a timeout, a network error, 429 or 5xx is tried once more with the same request (with whatever time is left of CALL_BUDGET_MS);
 * a 4xx is a refusal of the request itself and is not retried, except that a 400 or 422 on a request that asked for a json_schema is retried once with `fallback` (the same request asking for json_object).
 * Every try is recorded on the meter (failed tries as errors; the second try carries `retries: 1`) and a failure after the last try throws ModelUnavailableError.
 */
export async function post(env: OpenRouterEnv, url: string, model: string, kind: "decision" | "text", payload: Record<string, unknown>, meter?: UsageMeter, purpose?: string, timeoutMs = TIMEOUT_MS, fallback?: Record<string, unknown>): Promise<{ body: Record<string, unknown>; entry: UsageEntry }> {
  const started = Date.now();
  const first = await attempt(env, url, model, kind, payload, meter, purpose, Math.min(timeoutMs, CALL_BUDGET_MS), {});
  if (first.ok) return first;
  const left = CALL_BUDGET_MS - (Date.now() - started);
  const refusedSchema = fallback !== undefined && (first.failure.status === 400 || first.failure.status === 422);
  if ((refusedSchema || first.failure.transient) && left >= MIN_RETRY_MS) {
    const second = await attempt(env, url, model, kind, refusedSchema ? fallback : payload, meter, purpose, Math.min(timeoutMs, left), { retries: 1, ...(refusedSchema ? { schemaFallback: true as const } : {}) });
    if (second.ok) return second;
  }
  throw new ModelUnavailableError(kind);
}

/** The GLM call: a fixed JSON answer. `schema` (see openrouter-schema.ts) asks for json_schema when its purpose is switched on; the parsers read the answer either way. */
/** `fresh`: a retry that wants a new answer, so the answer cache (openrouter-cache.ts) is not read; its answer replaces the stored one. */
export async function chat(env: OpenRouterEnv, model: string, system: string, parts: Part[], meter?: UsageMeter, limits?: { maxTokens: number; reasoningEffort: "low" | "medium"; longAnswer?: boolean; temperature?: number }, purpose?: string, schema?: Record<string, unknown>, fresh = false): Promise<unknown> {
  // Eval-only overrides (MODEL_EFFORT, MODEL_TEMP; a call's own `limits.temperature` is its default, else 0). Each call's limits are for effort "medium" (owner decision 2026-12-21; max_tokens 2.5x what "low" needed,
  // as reasoning counts inside max_tokens); the override "low" keeps them, "high" doubles them (at most 64,000).
  const effort = env.MODEL_EFFORT === "low" || env.MODEL_EFFORT === "medium" || env.MODEL_EFFORT === "high" ? env.MODEL_EFFORT : undefined, room = effort === "high" ? 2 : 1;
  const temperature = env.MODEL_TEMP !== undefined && env.MODEL_TEMP !== "" && Number.isFinite(Number(env.MODEL_TEMP)) ? Number(env.MODEL_TEMP) : limits?.temperature ?? 0;
  const request = (responseFormat: Record<string, unknown>) => ({ temperature, response_format: responseFormat, usage: { include: true }, ...(limits ? { max_tokens: Math.min(Math.round(limits.maxTokens * room), room > 1 ? 64_000 : limits.maxTokens), reasoning: { effort: effort ?? limits.reasoningEffort } } : {}),
    messages: [{ role: "system", content: system }, { role: "user", content: parts }] });
  const jsonObject = { type: "json_object" };
  const wanted = schema && schemaEnabled(purpose, env.MODEL_SCHEMA) ? { type: "json_schema", json_schema: { name: (purpose ?? "answer").replace(/[^A-Za-z0-9_-]/g, "_"), strict: true, schema } } : undefined;
  const cache = answerCache(env, purpose);
  const key = cache && purpose ? await answerKey(purpose, model, request(wanted ?? jsonObject)) : null;
  if (cache && key && !fresh) {
    const started = Date.now();
    const stored = await readAnswer<{ answer: unknown }>(cache, key);
    if (stored && stored.answer !== null && stored.answer !== undefined) {
      meter?.record({ model, promptTokens: 0, completionTokens: 0, costUsd: 0, ms: Date.now() - started, cached: true, ...(purpose ? { purpose } : {}) });
      return stored.answer;
    }
  }
  const { body, entry } = await post(env, CHAT_ENDPOINT, model, "text", request(wanted ?? jsonObject), meter, purpose, limits?.longAnswer ? LONG_ANSWER_TIMEOUT_MS : TIMEOUT_MS, wanted ? request(jsonObject) : undefined);
  const content = (body.choices as Array<{ message?: { content?: unknown } }> | undefined)?.[0]?.message?.content;
  // An answer that is no JSON is noted on the meter (the cost report counts these), then read as no answer.
  const unreadable = () => { meter?.record({ model, promptTokens: 0, completionTokens: 0, costUsd: null, ms: 0, error: "unreadable answer: not JSON", ...(purpose ? { purpose } : {}) }); return null; };
  if (typeof content !== "string") return unreadable();
  // parseAnswer is JSON.parse, but a merged group (a repeated "rows" key) is cut back into its groups instead of losing all but the last (openrouter-tolerant.ts).
  const answer = parseAnswer(content.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  if (answer === null || answer === undefined) return unreadable();
  // An answer cut off at max_tokens is used but not kept: the next try may finish.
  if (cache && key && !entry.truncated) await keepAnswer(cache, key, { answer });
  return answer;
}

// Owns which models the bot uses in this environment: OpenRouter (liquid/d1.3-ultra for closed questions,
// z-ai/glm-5.3-flash for wording) once OPENROUTER_API_KEY is set and AI_MODELS_ENABLED is "true"; otherwise the
// unconfigured stand-ins, and the bot runs on buttons, number patterns and exact names. Also owns the bot's usage meter:
// one log line per model call (purpose, model, tokens, cost, time, and the kind of failure), with the business id and never the
// message, the photo or the model's answers. There is no usage table; the log is the record.
import type { Env } from "../env";
import { unconfiguredDecisionModel, unconfiguredTextModel, type DecisionModel, type TextModel } from "./models";
import { openRouterDecisionModel, openRouterEnabled, openRouterTextModel, type UsageEntry, type UsageMeter } from "./openrouter";

/** Logs each call as `ai.usage`. Set `businessId` once the person is known (before their message reaches a model). */
export function usageLogMeter(sink: (line: string) => void = console.log): UsageMeter & { businessId: string } {
  const meter = { businessId: "unknown",
    record(entry: UsageEntry): void {
      // The error is cut to its kind ("http 404", "network", "image ..."): OpenRouter's message text is not logged.
      const error = entry.error?.split(/[:\s]+/, 2).join(" ").slice(0, 40);
      sink(JSON.stringify({ event: "ai.usage", businessId: meter.businessId, purpose: entry.purpose ?? "unlabeled", ...(entry.provider ? { provider: entry.provider } : {}), model: entry.model, promptTokens: entry.promptTokens,
        completionTokens: entry.completionTokens, costUsd: entry.costUsd, ms: entry.ms, ...(error ? { error } : {}), ...(entry.imageIgnored ? { imageIgnored: true } : {}), ...(entry.retries ? { retries: entry.retries } : {}), ...(entry.schemaFallback ? { schemaFallback: true } : {}), ...(entry.cached ? { cached: true } : {}) }));
    } };
  return meter;
}

export function botModels(env: Env, meter?: UsageMeter): { decision: DecisionModel; text: TextModel } {
  if (!openRouterEnabled(env)) return { decision: unconfiguredDecisionModel, text: unconfiguredTextModel };
  return { decision: openRouterDecisionModel(env, meter), text: openRouterTextModel(env, meter) };
}

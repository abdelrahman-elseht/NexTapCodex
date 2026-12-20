// Owns which models the bot uses in this environment: OpenRouter (liquid/d1.3-ultra for closed questions,
// z-ai/glm-5.3-flash for wording) once OPENROUTER_API_KEY is set and AI_MODELS_ENABLED is "true"; otherwise the
// unconfigured stand-ins, and the bot runs on buttons, number patterns and exact names.
import type { Env } from "../env";
import { unconfiguredDecisionModel, unconfiguredTextModel, type DecisionModel, type TextModel } from "./models";
import { openRouterDecisionModel, openRouterEnabled, openRouterTextModel } from "./openrouter";

export function botModels(env: Env): { decision: DecisionModel; text: TextModel } {
  if (!openRouterEnabled(env)) return { decision: unconfiguredDecisionModel, text: unconfiguredTextModel };
  return { decision: openRouterDecisionModel(env), text: openRouterTextModel(env) };
}

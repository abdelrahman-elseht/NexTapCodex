// Owns the onboarding assistant's model boundary. The decision model (shared with the bot, src/bot/models.ts) answers
// closed questions about each photo, menu row and the brand; the vision text model (GLM Flash, batch when the owner is
// not waiting) is used only for what no list can hold: reading a menu photo into rows and writing short copy.
import type { DecisionModel } from "../bot/models";
import { ModelUnavailableError, unconfiguredDecisionModel } from "../bot/models";
import type { Env } from "../env";
import { openRouterDecisionModel, openRouterEnabled, openRouterTextModel } from "../bot/openrouter";

/** One row read off a menu page, before review. Prices are in piastres. */
export interface RawMenuRow { section?: string; nameAr?: string; nameEn?: string; descriptionAr?: string; descriptionEn?: string; priceMinor?: number; sizes?: Array<{ label: string; priceMinor: number }> }

export interface BrandCopyInput { businessName: string; tone: string; language: "ar" | "en" | "both"; services: string[]; facts: string[] }
export interface BrandCopy { taglineAr?: string; taglineEn?: string; aboutAr?: string; aboutEn?: string }

export interface VisionTextModel {
  /** Rows of one menu page photo (only photos the decision model passed as readable with prices). Fixed JSON, no tools. */
  extractMenuRows(image: { bytes: ArrayBuffer; mimeType: string }, options: { batch: boolean }): Promise<RawMenuRow[]>;
  /** A short tagline and about text from facts the owner confirmed, in the chosen tone. */
  writeBrandCopy(input: BrandCopyInput, options: { batch: boolean }): Promise<BrandCopy>;
}

export const unconfiguredVisionModel: VisionTextModel = {
  extractMenuRows: async () => { throw new ModelUnavailableError("text"); },
  writeBrandCopy: async () => { throw new ModelUnavailableError("text"); },
};

export interface OnboardingModels { decision: DecisionModel; vision: VisionTextModel }

/** OpenRouter once the key is set and AI_MODELS_ENABLED is "true" (bot/openrouter.ts); the stand-ins otherwise. Tests replace make. */
export const onboardingModelsFactory: { make: (env: Env) => OnboardingModels } = {
  make: (env) => openRouterEnabled(env)
    ? { decision: openRouterDecisionModel(env), vision: openRouterTextModel(env) }
    : { decision: unconfiguredDecisionModel, vision: unconfiguredVisionModel },
};

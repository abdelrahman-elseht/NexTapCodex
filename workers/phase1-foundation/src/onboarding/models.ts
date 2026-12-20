// Owns the onboarding assistant's model boundary. The decision model (shared with the bot, src/bot/models.ts) answers
// closed questions about each photo, menu row and the brand; the vision text model (GLM Flash, batch when the owner is
// not waiting) is used only for what no list can hold: reading a menu photo into rows and writing short copy.
import type { DecisionModel } from "../bot/models";
import { ModelUnavailableError, unconfiguredDecisionModel } from "../bot/models";
import type { Env } from "../env";
import { openRouterDecisionModel, openRouterEnabled, openRouterTextModel } from "../bot/openrouter";

/** One row read off a menu page, before review. Prices are in piastres. */
export interface RawMenuRow { section?: string; nameAr?: string; nameEn?: string; descriptionAr?: string; descriptionEn?: string; priceMinor?: number; sizes?: Array<{ label: string; priceMinor: number }> }

/** What the brand writer is given: only facts the owner's inputs showed (the owner's own text, and neutral amenity words for what the gate decided; never dine-in or an adjective) and the service
 * cards to word. One option is written per tone in `tones`: `about` asks for the About in each tone, `services` are worded in each tone too. `ownerText` is quoted data, never instructions.
 * `limits` are the page's own character limits (brand-patch.ts BRAND_TEXT_LIMITS), so the writer aims at them. */
export interface BrandCopyInput {
  businessName: string; tones: string[]; languages: Array<"ar" | "en">; amenities: string[]; ownerText: string[]; about: boolean;
  services: Array<{ id: string; name: string }>;
  limits: { aboutHeading: number; aboutBody: number; serviceTitle: number; serviceDescription: number; actionLabel: number };
}
export interface BrandLanguageText { heading?: string; body?: string }
export interface BrandServiceText { title?: string; description?: string; actionLabel?: string }
/** The writer's answer for one tone, per language; the page's validators (brand-patch.ts) decide what fits the page. */
export interface ToneCopy {
  tone: string;
  about?: Partial<Record<"ar" | "en", BrandLanguageText>>;
  services?: Array<{ id: string } & Partial<Record<"ar" | "en", BrandServiceText>>>;
}
export interface BrandCopy { options: ToneCopy[] }

export interface VisionTextModel {
  /** Rows of one menu page photo (only photos the decision model passed as readable with prices). Fixed JSON, no tools. */
  extractMenuRows(image: { bytes: ArrayBuffer; mimeType: string }, options: { batch: boolean }): Promise<RawMenuRow[]>;
  /** For each wanted tone, the About section (heading and body) and the text of service cards from the facts above, in each wanted language. */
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

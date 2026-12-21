// Owns the onboarding assistant's model boundary. The decision model (shared with the bot, src/bot/models.ts) answers
// closed questions about each photo, menu row and the brand; the vision text model (GLM Flash, batch when the owner is
// not waiting) is used only for what no list can hold: reading a menu photo into rows and writing short copy.
import type { DecisionModel } from "../bot/models";
import { ModelUnavailableError, unconfiguredDecisionModel } from "../bot/models";
import type { Env } from "../env";
import { openRouterDecisionModel, openRouterEnabled, openRouterTextModel, type UsageMeter } from "../bot/openrouter";

/** One choice printed on the menu inside an option group; `plusMinor` is what it adds to the item's price ("+10" printed). */
export interface RawOptionChoice { label: string; plusMinor?: number }
/** A group of choices printed for one item: extras to tick (`multi`, "بالجبنة +10") or a plain choice (sauce, spice level). Sizes are `sizes`. */
export interface RawOptionGroup { title?: string; multi?: boolean; choices: RawOptionChoice[] }
/**
 * One row read off a menu page, before review. Prices are in piastres. `sizes` carry the price as printed (the item's own
 * price is the smallest); `options` only what the menu prints; `tags`, `includes` and `facts` (item-window details) only when printed.
 */
export interface RawMenuRow {
  section?: string; nameAr?: string; nameEn?: string; descriptionAr?: string; descriptionEn?: string; priceMinor?: number;
  sizes?: Array<{ label: string; priceMinor: number }>; options?: RawOptionGroup[];
  tags?: string[]; includes?: string[]; facts?: Array<{ label: string; value: string }>;
}

/** Add-on names the writer proposes for one menu section: names only (the owner sets any price), never read from the menu. */
export interface RawAddOnGroup { titleAr?: string; titleEn?: string; names: Array<{ ar?: string; en?: string }> }
export interface AddOnCategoryInput { key: string; title: string; items: string[] }
export interface DescriptionItemInput { key: string; name: string; section?: string }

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

/** One menu item or section the menu reader saw in one language only. `name` / `description` are what was read, in the language `lang`; the writer answers each one in the other language.
 * `context` is the item's other text (its section, or the name when only the description is missing a language) to word it by; quoted data, never instructions. */
export interface MenuLanguageEntry {
  key: string; kind: "item" | "section";
  name?: { lang: "ar" | "en"; text: string }; description?: { lang: "ar" | "en"; text: string }; context?: string;
}
/** The page's writing style when the route knows it (the brand step's tone and language style); absent, the writer defaults to an Egyptian café's own menu style. */
export interface MenuLanguageStyle { tone?: string; languageStyle?: string }
export interface WrittenMenuLanguage { key: string; name?: string; description?: string }

/** The business facts the vision text model reads from one social screenshot, logo, photo or owner text, strings as printed (the parser keeps only these keys). Never a guess. */
export type RawProfileFieldId = "nameAr" | "nameEn" | "area" | "phone" | "whatsapp" | "address" | "hours";
export type RawProfileFields = Partial<Record<RawProfileFieldId, string>>;

export interface VisionTextModel {
  /** The business's own name, area, phone, WhatsApp, address and hours exactly as printed in ONE image or ONE owner text (strict JSON, only what is shown; nothing is looked up or invented). */
  readProfileFields(source: { image: { bytes: ArrayBuffer; mimeType: string } } | { text: string }, options: { batch: boolean }): Promise<RawProfileFields>;
  /** The Arabic version of a business name that was read in Latin letters: a transliteration for a brand or person's name, a translation for an ordinary word; null when the answer is not pure Arabic letters. Only ever a suggestion. */
  suggestArabicName(nameEn: string, options: { batch: boolean }): Promise<string | null>;
  /** Rows of one menu page photo (only photos the decision model passed as readable with prices). Fixed JSON, no tools. */
  extractMenuRows(image: { bytes: ArrayBuffer; mimeType: string }, options: { batch: boolean; /** The second read of the same page, to compare its prices with the first (menu-agree.ts). */ verify?: boolean }): Promise<RawMenuRow[]>;
  /** Up to 3 add-on groups (names only, no prices) for each section where add-ons are common (sandwiches: coleslaw, fries); a section with none common is left out. */
  suggestAddOns(categories: AddOnCategoryInput[], languages: Array<"ar" | "en">, options: { batch: boolean }): Promise<Array<{ key: string; groups: RawAddOnGroup[] }>>;
  /** A short generic description per item from its name alone, in each wanted language; the owner accepts, edits or skips it. */
  suggestDescriptions(items: DescriptionItemInput[], languages: Array<"ar" | "en">, options: { batch: boolean }): Promise<Array<{ key: string; ar?: string; en?: string }>>;
  /** The other language of names, descriptions and section names a menu printed in one language only (up to about 100 entries per call): each answer is in the language opposite to its source. Suggestions only; the caller validates and marks them. */
  writeOtherLanguage(entries: MenuLanguageEntry[], style: MenuLanguageStyle, options: { batch: boolean }): Promise<WrittenMenuLanguage[]>;
  /** Photo step, text only: the items of one menu section grouped by what the dish looks like (dish, then flavour, topping or filling), as a raw tree for onboarding/photo-groups.ts to validate strictly. Optional: without it the photo step groups by the shared words of the names. */
  groupMenuItems?(items: Array<{ id: string; en?: string; ar?: string }>, options: { batch: boolean }): Promise<unknown>;
  /** Photo step: one short description of what ONE photo visibly shows (dish and visible topping or flavour, never a guessed menu name); null when there is none. Optional. */
  /** The section's look-alike sets and the photo questions that tell them apart, raw (onboarding/photo-keys.ts validates it). */
  writeLookalikeKeys?(items: Array<{ id: string; en?: string; ar?: string; description?: string }>, options: { batch: boolean }): Promise<unknown>;
  describePhoto?(image: { bytes: ArrayBuffer; mimeType: string }, options: { batch: boolean }): Promise<string | null>;
  /** Photo step, the second opinion: the same closed choice d1 answered (2 to 4 menu items; `id` null is "none of them"), asked of this model for ONE photo, with how sure it is (0 to 1); null when it gave no usable answer. Optional. */
  choosePhotoItem?(image: { bytes: ArrayBuffer; mimeType: string }, options: Array<{ id: string; label: string }>, settings: { batch: boolean }): Promise<{ id: string | null; confidence: number } | null>;
  /** Photo step, the more-photo check: whether `second` shows exactly the item `first` is already on (`same` null: unsure), with how sure it is; null when it gave no usable answer. Optional. */
  sameDish?(first: { bytes: ArrayBuffer; mimeType: string }, second: { bytes: ArrayBuffer; mimeType: string }, settings: { batch: boolean; /** The item's name when it comes in several flavours, toppings or colours (a merged family): then any of them is the same item. */ anyFlavourOf?: string | undefined }): Promise<{ same: boolean | null; confidence: number } | null>;
  /** For each wanted tone, the About section (heading and body) and the text of service cards from the facts above, in each wanted language. */
  writeBrandCopy(input: BrandCopyInput, options: { batch: boolean }): Promise<BrandCopy>;
}

export const unconfiguredVisionModel: VisionTextModel = {
  readProfileFields: async () => { throw new ModelUnavailableError("text"); },
  suggestArabicName: async () => { throw new ModelUnavailableError("text"); },
  extractMenuRows: async () => { throw new ModelUnavailableError("text"); },
  suggestAddOns: async () => { throw new ModelUnavailableError("text"); },
  suggestDescriptions: async () => { throw new ModelUnavailableError("text"); },
  writeOtherLanguage: async () => { throw new ModelUnavailableError("text"); },
  writeBrandCopy: async () => { throw new ModelUnavailableError("text"); },
};

export interface OnboardingModels { decision: DecisionModel; vision: VisionTextModel }

/** True when both models are real (not the stand-ins): the key is set and AI_MODELS_ENABLED is "true" (or, in tests, a fake pair replaced `make`). */
export const onboardingModelsConfigured = (models: OnboardingModels): boolean => models.decision !== unconfiguredDecisionModel && models.vision !== unconfiguredVisionModel;

/** OpenRouter once the key is set and AI_MODELS_ENABLED is "true" (bot/openrouter.ts); the stand-ins otherwise. The `meter` (the routes pass the
 * business's usage log meter) sees every model call, its cost and the kind of its failure. The `brief` (shop-brief.ts) is the writer's and reader's memory of the shop: it goes
 * to the vision text model's writing and reading calls only, never to the decision model's closed questions. Tests replace make. */
export const onboardingModelsFactory: { make: (env: Env, meter?: UsageMeter, brief?: string) => OnboardingModels } = {
  make: (env, meter, brief) => openRouterEnabled(env)
    ? { decision: openRouterDecisionModel(env, meter), vision: openRouterTextModel(env, meter, brief) }
    : { decision: unconfiguredDecisionModel, vision: unconfiguredVisionModel },
};

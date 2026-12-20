// Owns the onboarding wizard's shared types: steps, field keys and statuses, and the Worker's progress and reading shapes.
// Excludes requests (api.ts) and the pure field rules (fields.ts).
export type Locale = "en" | "ar";

export const STEPS = ["welcome", "photos", "page", "contact", "menu", "media", "publish", "done"] as const;
export type Step = (typeof STEPS)[number];
/** The steps the top stepper shows, in order (welcome and done sit outside it). */
export const STEPPER_STEPS = ["photos", "page", "contact", "menu", "media", "publish"] as const satisfies readonly Step[];

export const FIELD_KEYS = ["nameAr", "nameEn", "tagline", "area", "phone", "whatsapp", "address", "hours", "logo", "cover"] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];
export type FieldStatus = "ok" | "unsure" | "empty";
export type FieldStatuses = Record<FieldKey, FieldStatus>;

/** The text fields the owner types in (the number box covers both phone and whatsapp). */
export type TextFieldKey = "nameAr" | "nameEn" | "tagline" | "area" | "phone" | "address" | "hours";

export type Progress = {
  step: Step;
  fields: FieldStatuses;
  skipped: string[];
  aiAvailable: boolean;
  completedAt: string | null;
  published: boolean;
  templateChosen: boolean;
};

/** One field of POST .../onboarding/profile: where it came from is the screenshot's index. */
export type ReadField = { value: string; status: "ok" | "unsure"; source: { imageIndex: number } | null };
export type ProfileReading = {
  fields: Partial<Record<"nameAr" | "nameEn" | "tagline" | "area" | "phone" | "whatsapp" | "address" | "hours", ReadField>>;
  logoCandidate: { imageIndex: number } | null;
  coverCandidate: { imageIndex: number } | null;
  /** Screenshots the Worker could not use, and why. */
  skipped?: Array<{ imageIndex: number; reason: "unreadable_photo" | "unrelated_photo" }>;
};

/** What POST .../onboarding/brand says about templates: up to three ids and the colour-or-look choice. */
export type BrandSuggestion = {
  templateIds: string[];
  templateChoice?: { source: "colour" | "look"; closest: string | null; candidates: string[]; chooseAnother: true };
};

/** A photo sent to the AI: a JPEG reading copy, never stored. */
export type ReadingImage = { id: string; name: string; mimeType: string; dataBase64: string };

export type PhotoState = "reading" | "used" | "unusable" | "ready";
export type PhotoTileKey = "social" | "logo" | "cover";

export function emptyStatuses(): FieldStatuses {
  return Object.fromEntries(FIELD_KEYS.map((key) => [key, "empty"])) as FieldStatuses;
}

/** A progress answer with every field present, so a short or older answer never leaves a key undefined. */
export function normalizeProgress(raw: Partial<Progress> | null | undefined): Progress {
  const step = STEPS.includes(raw?.step as Step) ? (raw!.step as Step) : "welcome";
  return {
    step,
    fields: { ...emptyStatuses(), ...(raw?.fields ?? {}) },
    skipped: Array.isArray(raw?.skipped) ? raw!.skipped.filter((item): item is string => typeof item === "string") : [],
    aiAvailable: raw?.aiAvailable === true,
    completedAt: raw?.completedAt ?? null,
    published: raw?.published === true,
    templateChosen: raw?.templateChosen === true,
  };
}

/** The skipped list after the owner skips `step` (kept once, in the order skipped). */
export const withSkipped = (skipped: readonly string[], step: Step): string[] => (skipped.includes(step) ? [...skipped] : [...skipped, step]);
/** The skipped list after the owner completes `step`. */
export const withoutSkipped = (skipped: readonly string[], step: Step): string[] => skipped.filter((item) => item !== step);

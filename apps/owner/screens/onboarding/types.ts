// Owns the onboarding wizard's shared types: steps, field keys and statuses, and the Worker's progress and reading shapes.
// Excludes requests (api.ts) and the pure field rules (fields.ts).
import type { SetupPart, SetupScreen, SetupTimes } from "@/workers/phase1-foundation/src/domain/setup-screens";
import type { AboutOption } from "./about";

export type Locale = "en" | "ar";

export const STEPS = ["welcome", "page", "quick", "services", "home_check", "menu", "media", "catalog_check", "options", "offers", "cart", "final_check", "publish", "done"] as const;
export type Step = (typeof STEPS)[number];
/** Step names an earlier build stored: the photos moved onto the welcome step, `contact` became the quick actions. */
const RENAMED_STEPS: Readonly<Record<string, Step>> = { photos: "welcome", contact: "quick" };
export const currentStep = (value: unknown): Step | null => (STEPS.includes(value as Step) ? (value as Step) : typeof value === "string" ? RENAMED_STEPS[value] ?? null : null);

/** The page follows the guest page's own order: Home page, Catalog, Cart. Each group's steps are what the top bar counts; welcome, the final preview, publish and done sit outside it. */
export const GROUPS = [
  { id: "home", steps: ["page", "quick", "services", "home_check"] },
  { id: "catalog", steps: ["menu", "media", "catalog_check", "options", "offers"] },
  { id: "cart", steps: ["cart"] },
] as const satisfies ReadonlyArray<{ id: string; steps: readonly Step[] }>;
export type GroupId = (typeof GROUPS)[number]["id"];
/** The steps the top bar counts (welcome, the final preview, publish and done sit outside it). */
export type StepperStep = (typeof GROUPS)[number]["steps"][number];
/** The screens inside the `page` step, in order (page-screens.ts). */
export const PAGE_SCREENS = ["name", "hours", "style"] as const;
export type PageScreen = (typeof PAGE_SCREENS)[number];
/** A preview of the page as built so far: the owner looks, then carries on. It has nothing to fill, so it is never skipped. */
export const CHECKPOINTS = ["home_check", "catalog_check", "final_check"] as const satisfies readonly Step[];
export const isCheckpoint = (step: Step): boolean => (CHECKPOINTS as readonly Step[]).includes(step);

export const FIELD_KEYS = ["nameAr", "nameEn", "area", "phone", "whatsapp", "address", "hours", "logo", "cover"] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];
export type FieldStatus = "ok" | "unsure" | "empty";
export type FieldStatuses = Record<FieldKey, FieldStatus>;

/** The text fields the owner types in (the number box covers both phone and whatsapp). */
export type TextFieldKey = "nameAr" | "nameEn" | "area" | "hours" | "phone" | "whatsapp" | "address";

/** One upload tile's photo as kept across a reload: its name and status only (the photo stays on the owner's phone). */
export type ResumePhoto = { name: string; state: "used" | "unusable" | "ready" | "failed"; reason?: "unreadable" | "unrelated" | "nothing" | "logoPicked" | "coverPicked"; rows?: number };
export type ResumePhotos = { logo?: ResumePhoto; cover?: ResumePhoto; social?: ResumePhoto[]; menu?: ResumePhoto[] };
export type SetupPosition = { at: SetupScreen; passed: SetupPart[]; later: SetupScreen[]; times?: SetupTimes };
/** What the wizard keeps of its view across a reload (the Worker's `resume`, migration 0054): the style being looked at, the fields found in photos, the hours text the AI read that is not a week, and the photos' names and statuses. */
export type Resume = { /** The new setup's position (screens/setup/flow.ts). */ setup?: SetupPosition; template?: string; found?: TextFieldKey[]; hoursHint?: string; photos?: ResumePhotos; /** The open screen of the `page` step (left out on its first). */ screen?: PageScreen; /** The `page` step's screens the owner skipped. */ unfinished?: PageScreen[] };

export type Progress = {
  step: Step;
  fields: FieldStatuses;
  skipped: string[];
  aiAvailable: boolean;
  completedAt: string | null;
  published: boolean;
  templateChosen: boolean;
  /** When the stored progress last changed, as the Worker says it (the new setup sends it back with its saves). */
  updatedAt?: string | null;
  resume: Resume;
};

/** One field of POST .../onboarding/profile: where it came from is the screenshot's index. */
export type ReadField = { value: string; status: "ok" | "unsure"; source: { imageIndex: number } | null };
export type ProfileReading = {
  fields: Partial<Record<"nameAr" | "nameEn" | "area" | "phone" | "whatsapp" | "address" | "hours", ReadField>>;
  logoCandidate: { imageIndex: number } | null;
  coverCandidate: { imageIndex: number } | null;
  /** Screenshots the Worker could not use, and why. */
  skipped?: Array<{ imageIndex: number; reason: "unreadable_photo" | "unrelated_photo" }>;
};

/** A service card the brand assistant offers to tick (`events`, `booking`, `catering`), in both languages. */
export type ServiceOption = { id: string; en: string; ar: string; source: "detected" | "suggested" };
/** What POST .../onboarding/brand says: up to three template ids and the colour-or-look choice, and what the services step needs (the tone, how guests reach the business, the language choice, the service cards to tick). */
export type BrandSuggestion = {
  templateIds: string[];
  templateChoice?: { source: "colour" | "look"; closest: string | null; candidates: string[]; chooseAnother: true };
  tone?: string | null;
  contact?: "whatsapp" | "call" | null;
  languageChoice?: { primary: "ar" | "en"; second: "ar" | "en" | null; set: boolean };
  serviceOptions?: ServiceOption[];
  /** The About the brand assistant wrote, one per voice (the decided `tone` first when it wrote one), the second language in `i18n`. */
  aboutOptions?: AboutOption[];
};

/** A photo sent to the AI: a JPEG reading copy, never stored. */
/** `readDataBase64`: a menu photo's larger copy for the vision model (api.ts menuReadingImage), next to the d1 copy in `dataBase64`. */
/** `sha256` and `readSha256`: each copy's hash, so a photo the Worker already has is named by hash and not sent again (plan item 1). */
export type ReadingImage = { id: string; name: string; mimeType: string; dataBase64: string; readDataBase64?: string; sha256?: string; readSha256?: string };

/** `ready` is added and not read (no AI, or the photo is past the reading limit); `failed` is sent for reading and the reading did not come back (AI off, network, timeout). */
export type PhotoState = "reading" | "used" | "unusable" | "ready" | "failed";
export type PhotoTileKey = "social" | "logo" | "cover" | "menu";

export function emptyStatuses(): FieldStatuses {
  return Object.fromEntries(FIELD_KEYS.map((key) => [key, "empty"])) as FieldStatuses;
}

/** A progress answer with every field present, so a short or older answer never leaves a key undefined. */
export function normalizeProgress(raw: Partial<Progress> | null | undefined): Progress {
  return {
    step: currentStep(raw?.step) ?? "welcome",
    // a key this build has no field for (the retired tagline) is dropped, never carried back to the Worker
    fields: { ...emptyStatuses(), ...Object.fromEntries(Object.entries(raw?.fields ?? {}).filter(([key]) => (FIELD_KEYS as readonly string[]).includes(key))) },
    skipped: Array.isArray(raw?.skipped) ? [...new Set(raw!.skipped.flatMap((item) => currentStep(item) ?? []))] : [],
    aiAvailable: raw?.aiAvailable === true,
    completedAt: raw?.completedAt ?? null,
    published: raw?.published === true,
    templateChosen: raw?.templateChosen === true,
    updatedAt: typeof raw?.updatedAt === "string" ? raw.updatedAt : null,
    resume: raw?.resume && typeof raw.resume === "object" ? raw.resume : {},
  };
}

/** The step the wizard opens at: where the owner stopped, except that a page that is live opens at `done` (the live page's link and share) instead of asking to publish again, and a finished page that was left unpublished opens at publish. */
export function openingStep(saved: Pick<Progress, "step" | "published">): Step {
  if (saved.step === "done") return saved.published ? "done" : "publish";
  return saved.published && saved.step === "publish" ? "done" : saved.step;
}

/** The skipped list after the owner skips `step` (kept once, in the order skipped). */
export const withSkipped = (skipped: readonly string[], step: Step): string[] => (skipped.includes(step) ? [...skipped] : [...skipped, step]);
/** The skipped list after the owner completes `step`. */
export const withoutSkipped = (skipped: readonly string[], step: Step): string[] => skipped.filter((item) => item !== step);

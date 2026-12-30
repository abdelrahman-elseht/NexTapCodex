// Owns where an owner stopped in the onboarding wizard: one row per page in owner_onboarding_progress (the step, the status of each prefilled
// field, the skipped steps and when they reached `done`), so they can leave and resume at the same step, and the wizard's small view state (`resume`: the style being
// looked at, which fields were found in photos, the names and statuses of the uploaded photos, never the photos). Values are never stored here (they live in the
// page draft). Nothing here publishes: `published` and `templateChosen` are read from the page and its brand settings. Excludes the routes.
import type { D1Database } from "@cloudflare/workers-types";
import { z } from "zod";
import { planHasProFeature } from "./entitlements";
import { SETUP_HAND_MAX, SETUP_ID_LENGTH, SETUP_MOVED_MAX, SETUP_PARTS, SETUP_SCREENS, SETUP_TIME_GROUPS } from "./setup-screens";
import { siteTemplates } from "./site-templates";

export const ONBOARDING_STEPS = ["welcome", "page", "quick", "services", "home_check", "menu", "media", "catalog_check", "options", "offers", "cart", "final_check", "publish", "done"] as const;
/** Step names an earlier build of the wizard stored (the photos moved onto the welcome step, `contact` became the quick actions): read as their successors. */
const RENAMED_STEPS: Readonly<Record<string, OnboardingStep>> = { photos: "welcome", contact: "quick" };
export const ONBOARDING_FIELDS = ["nameAr", "nameEn", "area", "phone", "whatsapp", "address", "hours", "logo", "cover"] as const;
export const FIELD_STATUSES = ["ok", "unsure", "empty"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];
export type OnboardingField = (typeof ONBOARDING_FIELDS)[number];
export type FieldStatus = (typeof FIELD_STATUSES)[number];
export type FieldStatuses = Partial<Record<OnboardingField, FieldStatus>>;

/** The wizard's view state worth keeping across a reload (migration 0054, `resume_json`): closed keys and status words, short names and capped lists, so a row stays small. Photos are
 * never stored, only each upload tile's names and statuses; the owner's originals stay on their phone. */
const PHOTO_STATES = ["used", "unusable", "ready", "failed"] as const;
const PHOTO_REASONS = ["unreadable", "unrelated", "nothing", "logoPicked", "coverPicked"] as const;
const FOUND_FIELDS = ["nameAr", "nameEn", "area", "hours", "phone", "whatsapp", "address"] as const;
const plainText = (value: string) => ![...value].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
/** The screens inside the wizard's `page` step, which the step list cannot name (its CHECK list is fixed, migration 0053). */
const PAGE_SCREENS = ["name", "hours", "style"] as const;
const resumePhoto = z.object({
  name: z.string().max(60).refine(plainText, "control_characters"),
  state: z.enum(PHOTO_STATES), reason: z.enum(PHOTO_REASONS).optional(), rows: z.number().int().min(0).max(1000).optional(),
}).strict();
const setupId = z.string().min(1).max(SETUP_ID_LENGTH).refine(plainText, "control_characters");
const groupTime = z.number().int().min(1).max(999).optional();
const setupTimes = z.object({
  moved: z.array(z.tuple([setupId, z.enum(SETUP_TIME_GROUPS)])).max(SETUP_MOVED_MAX),
  at: z.object({ drinks: groupTime, ready: groupTime, kitchen: groupTime, big: groupTime }).strict(),
  hand: z.array(setupId).max(SETUP_HAND_MAX),
}).strict();
/** Where the owner is in the new setup (setup-screens.ts). It lives here because the `step` column's list is fixed (migration 0053): the open screen, the parts passed and the screens left for later, and what its "times" screen decided (`times`). */
const setupPosition = z.object({
  at: z.enum(SETUP_SCREENS),
  passed: z.array(z.enum(SETUP_PARTS)).max(SETUP_PARTS.length),
  later: z.array(z.enum(SETUP_SCREENS)).max(SETUP_SCREENS.length),
  times: setupTimes.optional(),
}).strict();
const RESUME_MAX_BYTES = 8000;
export const resumeSchema = z.object({
  /** The style (template id) the owner is looking at, before the one-time choice. */
  template: z.string().max(40).refine((id) => siteTemplates.some((template) => template.id === id), "unknown_template").optional(),
  /** The new setup's position. */
  setup: setupPosition.optional(),
  /** The open screen of the `page` step, and the screens of it the owner skipped. */
  screen: z.enum(PAGE_SCREENS).optional(),
  unfinished: z.array(z.enum(PAGE_SCREENS)).max(PAGE_SCREENS.length).optional(),
  /** The fields the AI found in photos (the "from photos" marks). */
  found: z.array(z.enum(FOUND_FIELDS)).max(FOUND_FIELDS.length).optional(),
  /** The opening-hours text the AI read that is not a week the app can build. */
  hoursHint: z.string().max(160).refine(plainText, "control_characters").optional(),
  photos: z.object({
    logo: resumePhoto.nullable().optional(), cover: resumePhoto.nullable().optional(),
    social: z.array(resumePhoto).max(12).optional(), menu: z.array(resumePhoto).max(20).optional(),
  }).strict().optional(),
}).strict().refine((value) => new TextEncoder().encode(JSON.stringify(value)).length <= RESUME_MAX_BYTES, "resume_too_large");
export type Resume = z.infer<typeof resumeSchema>;

const fieldStatusMap = z.record(z.string(), z.enum(FIELD_STATUSES)).refine((fields) => Object.keys(fields).every((key) => (ONBOARDING_FIELDS as readonly string[]).includes(key)), "unknown_field");
const skippedSteps = z.array(z.enum(ONBOARDING_STEPS)).max(ONBOARDING_STEPS.length).optional();
/** The body of PUT .../onboarding/progress: unknown steps, field keys or statuses are 400. `fields` replaces the stored map; `skipped` (deduped) replaces the stored list, and left out keeps it. */
export const progressBodySchema = z.object({
  step: z.enum(ONBOARDING_STEPS),
  fields: fieldStatusMap.default({}),
  skipped: skippedSteps,
  resume: resumeSchema.optional(),
}).strict();

/** A partial save (`merge: true`), sent by the wizard's auto-save: only what changed. `step` and `skipped` replace the stored value when sent; `fields` holds only the changed keys and is merged into the stored map
 * (a key left out keeps its stored status). `resume` (the view state) replaces the stored one when sent. At least one of the four is required. Backward compatible: a body without `merge` is the full replace above. */
export const progressPatchSchema = z.object({
  merge: z.literal(true),
  step: z.enum(ONBOARDING_STEPS).optional(),
  fields: fieldStatusMap.optional(),
  skipped: skippedSteps,
  resume: resumeSchema.optional(),
  /** `updatedAt` as the sender last read it (null: never saved). When sent, the save is refused if something saved since, so an old open page never writes over newer work. */
  seen: z.string().max(40).nullable().optional(),
}).strict().refine((body) => body.step !== undefined || body.fields !== undefined || body.skipped !== undefined || body.resume !== undefined, "nothing_to_save");
/** What PUT .../onboarding/progress accepts: the full body, or a partial one (`merge: true`). */
export const progressRequestSchema = z.union([progressBodySchema, progressPatchSchema]);

export interface OnboardingProgress {
  step: OnboardingStep; fields: FieldStatuses; skipped: OnboardingStep[]; aiAvailable: boolean; completedAt: string | null; published: boolean; templateChosen: boolean; resume: Resume;
  /** When the stored progress last changed; null before the first save. A save may send it back as `seen`. */
  updatedAt: string | null;
}

const known = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === "string" && (list as readonly string[]).includes(value);

function readFields(json: string): FieldStatuses {
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    return Object.fromEntries(ONBOARDING_FIELDS.flatMap((key) => known(FIELD_STATUSES, parsed[key]) ? [[key, parsed[key]]] : [])) as FieldStatuses;
  } catch { return {}; }
}
/** The stored view state, or nothing when it is missing or no longer passes the rules. */
function readResume(json: string | null | undefined): Resume {
  try { const parsed = resumeSchema.safeParse(JSON.parse(json ?? "{}")); return parsed.success ? parsed.data : {}; } catch { return {}; }
}
/** A stored step name as today's step: a current name stays, an old one maps to its successor, anything else is unknown (null). */
export function currentStep(value: unknown): OnboardingStep | null {
  if (known(ONBOARDING_STEPS, value)) return value;
  return typeof value === "string" ? RENAMED_STEPS[value] ?? null : null;
}
function readSkipped(json: string): OnboardingStep[] {
  try {
    const stored = (JSON.parse(json) as unknown[]).map(currentStep);
    return ONBOARDING_STEPS.filter((step) => stored.includes(step));
  } catch { return []; }
}

/** The stored progress, or the start (`welcome`, nothing filled) when there is no row. `aiAvailable` needs Pro (aiOnboarding) and the models configured, which the caller knows. */
export async function getOnboardingProgress(db: D1Database, ids: { businessId: string; pageId: string }, modelsConfigured: boolean): Promise<OnboardingProgress> {
  const row = await db.prepare("SELECT step,fields_json AS fields,skipped_json AS skipped,resume_json AS resume,completed_at AS completedAt,updated_at AS updatedAt FROM owner_onboarding_progress WHERE business_id=? AND page_id=?")
    .bind(ids.businessId, ids.pageId).first<{ step: string; fields: string; skipped: string; resume: string; completedAt: string | null; updatedAt: string }>();
  const page = await db.prepare(`SELECT b.plan_tier AS planTier,b.plan_pro AS pro,(p.published_publication_id IS NOT NULL) AS published,
      (SELECT owner_template_chosen_at IS NOT NULL FROM business_brand_settings WHERE business_id=b.id) AS chosen
    FROM business_pages p JOIN businesses b ON b.id=p.business_id WHERE p.id=? AND p.business_id=?`)
    .bind(ids.pageId, ids.businessId).first<{ planTier: string | null; pro: number; published: number; chosen: number | null }>();
  return { step: currentStep(row?.step) ?? "welcome", fields: row ? readFields(row.fields) : {}, skipped: row ? readSkipped(row.skipped) : [],
    aiAvailable: planHasProFeature(page?.planTier, page?.pro ?? 0, "aiOnboarding") && modelsConfigured, completedAt: row?.completedAt ?? null,
    published: page?.published === 1, templateChosen: page?.chosen === 1, resume: readResume(row?.resume), updatedAt: row?.updatedAt ?? null };
}

/** The view state after a save: the new one (its one `?`), or the stored one when none was sent. Today's setup knows nothing of the new setup's position, so a view state without `setup` keeps the stored one. */
const KEPT_RESUME = `CASE WHEN ? IS NULL THEN owner_onboarding_progress.resume_json
  WHEN json_extract(excluded.resume_json,'$.setup') IS NULL AND json_extract(owner_onboarding_progress.resume_json,'$.setup') IS NOT NULL AND length(CAST(excluded.resume_json AS BLOB))+length(CAST(json_extract(owner_onboarding_progress.resume_json,'$.setup') AS BLOB))<${RESUME_MAX_BYTES - 16}
  THEN json_set(excluded.resume_json,'$.setup',json(json_extract(owner_onboarding_progress.resume_json,'$.setup')))
  ELSE excluded.resume_json END`;

/** Saves the page's progress; false when the body's `seen` is older than what is stored, and nothing was written. A full body replaces the stored step, field statuses and skipped steps. A partial body (`merge: true`) changes only what it carries: the changed field keys are merged into the stored map
 * in one statement (SQLite `json_patch`, so two quick partial saves never undo each other), `step` and `skipped` replace theirs when sent. `completed_at` is set when the step is `done` and kept afterwards (a later step does not clear it); publishing never touches it. */
export async function saveOnboardingProgress(db: D1Database, ids: { businessId: string; pageId: string }, body: z.infer<typeof progressRequestSchema>): Promise<boolean> {
  const now = new Date().toISOString();
  const orderedSteps = (steps: readonly OnboardingStep[] | undefined) => (steps ? JSON.stringify(ONBOARDING_STEPS.filter((step) => steps.includes(step))) : null);
  const keptFields = (fields: Record<string, FieldStatus> | undefined) => JSON.stringify(Object.fromEntries(ONBOARDING_FIELDS.flatMap((key) => fields?.[key] ? [[key, fields[key]]] : [])));
  const skipped = orderedSteps(body.skipped);
  const resume = body.resume === undefined ? null : JSON.stringify(body.resume);
  if ("merge" in body) {
    const unlessChanged = body.seen === undefined ? "" : " WHERE owner_onboarding_progress.updated_at=?";
    const result = await db.prepare(`INSERT INTO owner_onboarding_progress(business_id,page_id,step,fields_json,skipped_json,resume_json,completed_at,updated_at) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(business_id,page_id) DO UPDATE SET step=COALESCE(?,owner_onboarding_progress.step),fields_json=json_patch(owner_onboarding_progress.fields_json,excluded.fields_json),
        skipped_json=COALESCE(?,owner_onboarding_progress.skipped_json),resume_json=${KEPT_RESUME},
        completed_at=COALESCE(owner_onboarding_progress.completed_at,excluded.completed_at),updated_at=excluded.updated_at${unlessChanged}`)
      .bind(ids.businessId, ids.pageId, body.step ?? "welcome", keptFields(body.fields), skipped ?? "[]", resume ?? "{}", body.step === "done" ? now : null, now, body.step ?? null, skipped, resume, ...(body.seen === undefined ? [] : [body.seen])).run();
    return body.seen === undefined || result.meta.changes > 0;
  }
  await db.prepare(`INSERT INTO owner_onboarding_progress(business_id,page_id,step,fields_json,skipped_json,resume_json,completed_at,updated_at) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(business_id,page_id) DO UPDATE SET step=excluded.step,fields_json=excluded.fields_json,skipped_json=COALESCE(?,owner_onboarding_progress.skipped_json),
      resume_json=${KEPT_RESUME},completed_at=COALESCE(owner_onboarding_progress.completed_at,excluded.completed_at),updated_at=excluded.updated_at`)
    .bind(ids.businessId, ids.pageId, body.step, keptFields(body.fields), skipped ?? "[]", resume ?? "{}", body.step === "done" ? now : null, now, skipped, resume).run();
  return true;
}

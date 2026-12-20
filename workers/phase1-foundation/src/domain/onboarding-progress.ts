// Owns where an owner stopped in the onboarding wizard: one row per page in owner_onboarding_progress (the step, the status of each prefilled
// field, the skipped steps and when they reached `done`), so they can leave and resume at the same step. Values are never stored here (they live in the
// page draft). Nothing here publishes: `published` and `templateChosen` are read from the page and its brand settings. Excludes the routes.
import type { D1Database } from "@cloudflare/workers-types";
import { z } from "zod";
import { tierHasFeature } from "./entitlements";

export const ONBOARDING_STEPS = ["welcome", "page", "quick", "services", "home_check", "menu", "media", "catalog_check", "options", "offers", "cart", "final_check", "publish", "done"] as const;
/** Step names an earlier build of the wizard stored (the photos moved onto the welcome step, `contact` became the quick actions): read as their successors. */
const RENAMED_STEPS: Readonly<Record<string, OnboardingStep>> = { photos: "welcome", contact: "quick" };
export const ONBOARDING_FIELDS = ["nameAr", "nameEn", "area", "phone", "whatsapp", "address", "hours", "logo", "cover"] as const;
export const FIELD_STATUSES = ["ok", "unsure", "empty"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];
export type OnboardingField = (typeof ONBOARDING_FIELDS)[number];
export type FieldStatus = (typeof FIELD_STATUSES)[number];
export type FieldStatuses = Partial<Record<OnboardingField, FieldStatus>>;

const fieldStatusMap = z.record(z.string(), z.enum(FIELD_STATUSES)).refine((fields) => Object.keys(fields).every((key) => (ONBOARDING_FIELDS as readonly string[]).includes(key)), "unknown_field");
const skippedSteps = z.array(z.enum(ONBOARDING_STEPS)).max(ONBOARDING_STEPS.length).optional();
/** The body of PUT .../onboarding/progress: unknown steps, field keys or statuses are 400. `fields` replaces the stored map; `skipped` (deduped) replaces the stored list, and left out keeps it. */
export const progressBodySchema = z.object({
  step: z.enum(ONBOARDING_STEPS),
  fields: fieldStatusMap.default({}),
  skipped: skippedSteps,
}).strict();

/** A partial save (`merge: true`), sent by the wizard's auto-save: only what changed. `step` and `skipped` replace the stored value when sent; `fields` holds only the changed keys and is merged into the stored map
 * (a key left out keeps its stored status). At least one of the three is required. Backward compatible: a body without `merge` is the full replace above. */
export const progressPatchSchema = z.object({
  merge: z.literal(true),
  step: z.enum(ONBOARDING_STEPS).optional(),
  fields: fieldStatusMap.optional(),
  skipped: skippedSteps,
}).strict().refine((body) => body.step !== undefined || body.fields !== undefined || body.skipped !== undefined, "nothing_to_save");
/** What PUT .../onboarding/progress accepts: the full body, or a partial one (`merge: true`). */
export const progressRequestSchema = z.union([progressBodySchema, progressPatchSchema]);

export interface OnboardingProgress {
  step: OnboardingStep; fields: FieldStatuses; skipped: OnboardingStep[]; aiAvailable: boolean; completedAt: string | null; published: boolean; templateChosen: boolean;
}

const known = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === "string" && (list as readonly string[]).includes(value);

function readFields(json: string): FieldStatuses {
  try {
    const parsed = JSON.parse(json) as Record<string, unknown>;
    return Object.fromEntries(ONBOARDING_FIELDS.flatMap((key) => known(FIELD_STATUSES, parsed[key]) ? [[key, parsed[key]]] : [])) as FieldStatuses;
  } catch { return {}; }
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

/** The stored progress, or the start (`welcome`, nothing filled) when there is no row. `aiAvailable` needs the tier (aiOnboarding) and the models configured, which the caller knows. */
export async function getOnboardingProgress(db: D1Database, ids: { businessId: string; pageId: string }, modelsConfigured: boolean): Promise<OnboardingProgress> {
  const row = await db.prepare("SELECT step,fields_json AS fields,skipped_json AS skipped,completed_at AS completedAt FROM owner_onboarding_progress WHERE business_id=? AND page_id=?")
    .bind(ids.businessId, ids.pageId).first<{ step: string; fields: string; skipped: string; completedAt: string | null }>();
  const page = await db.prepare(`SELECT b.plan_tier AS planTier,(p.published_publication_id IS NOT NULL) AS published,
      (SELECT owner_template_chosen_at IS NOT NULL FROM business_brand_settings WHERE business_id=b.id) AS chosen
    FROM business_pages p JOIN businesses b ON b.id=p.business_id WHERE p.id=? AND p.business_id=?`)
    .bind(ids.pageId, ids.businessId).first<{ planTier: string | null; published: number; chosen: number | null }>();
  return { step: currentStep(row?.step) ?? "welcome", fields: row ? readFields(row.fields) : {}, skipped: row ? readSkipped(row.skipped) : [],
    aiAvailable: tierHasFeature(page?.planTier, "aiOnboarding") && modelsConfigured, completedAt: row?.completedAt ?? null,
    published: page?.published === 1, templateChosen: page?.chosen === 1 };
}

/** Saves the page's progress. A full body replaces the stored step, field statuses and skipped steps. A partial body (`merge: true`) changes only what it carries: the changed field keys are merged into the stored map
 * in one statement (SQLite `json_patch`, so two quick partial saves never undo each other), `step` and `skipped` replace theirs when sent. `completed_at` is set when the step is `done` and kept afterwards (a later step does not clear it); publishing never touches it. */
export async function saveOnboardingProgress(db: D1Database, ids: { businessId: string; pageId: string }, body: z.infer<typeof progressRequestSchema>): Promise<void> {
  const now = new Date().toISOString();
  const orderedSteps = (steps: readonly OnboardingStep[] | undefined) => (steps ? JSON.stringify(ONBOARDING_STEPS.filter((step) => steps.includes(step))) : null);
  const keptFields = (fields: Record<string, FieldStatus> | undefined) => JSON.stringify(Object.fromEntries(ONBOARDING_FIELDS.flatMap((key) => fields?.[key] ? [[key, fields[key]]] : [])));
  const skipped = orderedSteps(body.skipped);
  if ("merge" in body) {
    await db.prepare(`INSERT INTO owner_onboarding_progress(business_id,page_id,step,fields_json,skipped_json,completed_at,updated_at) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(business_id,page_id) DO UPDATE SET step=COALESCE(?,owner_onboarding_progress.step),fields_json=json_patch(owner_onboarding_progress.fields_json,excluded.fields_json),
        skipped_json=COALESCE(?,owner_onboarding_progress.skipped_json),completed_at=COALESCE(owner_onboarding_progress.completed_at,excluded.completed_at),updated_at=excluded.updated_at`)
      .bind(ids.businessId, ids.pageId, body.step ?? "welcome", keptFields(body.fields), skipped ?? "[]", body.step === "done" ? now : null, now, body.step ?? null, skipped).run();
    return;
  }
  await db.prepare(`INSERT INTO owner_onboarding_progress(business_id,page_id,step,fields_json,skipped_json,completed_at,updated_at) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(business_id,page_id) DO UPDATE SET step=excluded.step,fields_json=excluded.fields_json,skipped_json=COALESCE(?,owner_onboarding_progress.skipped_json),
      completed_at=COALESCE(owner_onboarding_progress.completed_at,excluded.completed_at),updated_at=excluded.updated_at`)
    .bind(ids.businessId, ids.pageId, body.step, keptFields(body.fields), skipped ?? "[]", body.step === "done" ? now : null, now, skipped).run();
}

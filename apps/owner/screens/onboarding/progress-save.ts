// Owns what the wizard's auto-save sends of its progress: the partial body (only the step, the field statuses, the skipped list and the view state (`resume`) that changed since the last save)
// and the saver that sends it (a 409 reloads the progress from the server and keeps the server's values). Excludes the timing and flush rules (apps/owner/autosave.ts)
// and the request itself (api.ts putProgress).
import { OwnerConflictError } from "@/apps/owner/api";
import { AUTOSAVE_DELAY_MS, createAutosaver, stableJson, type Autosaver } from "@/apps/owner/autosave";
import { getProgress, putProgress, type ProgressPatch, type ProgressSnapshot } from "./api";
import { openingStep, type FieldKey, type Progress } from "./types";

const asSet = (skipped: readonly string[]) => [...new Set(skipped)].sort();

/** What changed from `saved` to `next`, as a partial save; null when nothing did (then nothing is sent). */
export function progressPatch(saved: ProgressSnapshot, next: ProgressSnapshot): ProgressPatch | null {
  const changed = (Object.keys(next.fields) as FieldKey[]).filter((key) => saved.fields[key] !== next.fields[key]);
  const patch: ProgressPatch = {
    merge: true,
    ...(saved.step !== next.step ? { step: next.step } : {}),
    ...(changed.length ? { fields: Object.fromEntries(changed.map((key) => [key, next.fields[key]])) } : {}),
    ...(stableJson(asSet(saved.skipped)) !== stableJson(asSet(next.skipped)) ? { skipped: [...new Set(next.skipped)] } : {}),
    ...(stableJson(saved.resume) !== stableJson(next.resume) ? { resume: next.resume } : {}),
  };
  return Object.keys(patch).length > 1 ? patch : null;
}

/** What the progress auto-save compares and sends (a saved `done` as the step the wizard reopens at, see `openingStep`: `done` for a live page, publish for an unpublished one; a live page saved at publish is saved as `done` once it opens there). */
export const snapshotOf = (saved: Progress): ProgressSnapshot => ({ step: saved.step === "done" ? openingStep(saved) : saved.step, fields: saved.fields, skipped: saved.skipped, resume: saved.resume });

/** The progress saver: a partial PUT of what changed, after `delayMs` (null: only when flushed). On a 409 the saved progress is read again, adopted by `onReload` and the unsaved change is dropped, never written over it. */
export function createProgressSaver(options: { businessId: string; pageId: string; onReload: (latest: Progress) => void; /** After the server took a save. */ onSaved?: (saved: ProgressSnapshot) => void; delayMs?: number | null; /** When given, each save says which stored progress it started from (and keeps this up to date), so the Worker refuses one that another page has overtaken. */ seen?: { updatedAt: string | null } }): Autosaver<ProgressSnapshot> {
  const { businessId, pageId, onReload, seen } = options;
  return createAutosaver<ProgressSnapshot>({
    delayMs: options.delayMs === undefined ? AUTOSAVE_DELAY_MS : options.delayMs,
    save: async (next, saved, { keepalive }) => {
      const patch = progressPatch(saved, next);
      if (!patch) return true;
      try {
        const stored = await putProgress(businessId, pageId, seen ? { ...patch, seen: seen.updatedAt } : patch, { keepalive });
        if (seen) seen.updatedAt = (stored as Partial<Progress> | undefined)?.updatedAt ?? seen.updatedAt;
        options.onSaved?.(next);
        return true;
      } catch (failure) {
        if (failure instanceof OwnerConflictError) await getProgress(businessId, pageId).then(onReload, () => undefined);
        return false;
      }
    },
  });
}

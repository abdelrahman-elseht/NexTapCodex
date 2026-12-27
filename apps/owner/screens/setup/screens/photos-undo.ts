// Owns moving a placed photo to another item, removing it, and the Undo of either. The photo stays stored, so putting it back
// only points the items at it again. Excludes drawing.
import type { EditorContext } from "@/apps/owner/screens/live-editor/editors/photo-picker";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { loadCatalog } from "@/apps/owner/screens/live-editor/editors/catalog-api";
import { dropPlaced, movePlaced } from "../../onboarding/media-placement";
import { inLine, writeMenu, type Job } from "./photos-job";
import { restorePhotos, snapshotPhotos, type PhotoSnapshot } from "./photos-model";

/** `itemId`: the item the line names, where the photo went or where it was. */
export type Undo = { kind: "moved" | "removed"; itemId: string; before: PhotoSnapshot };

export function movePhoto(job: Job, ctx: EditorContext, fromId: string, toId: string, assetId: string, model: ProfileModel) {
  job.set(() => ({ undo: null, problem: "" }));
  void inLine(job, async () => {
    const before = snapshotPhotos(await loadCatalog(ctx), [fromId, toId]);
    await movePlaced(ctx, "catalog", { itemId: fromId, assetId, alternatives: [] }, toId, model);
    job.set(() => ({ undo: { kind: "moved", itemId: toId, before } }));
  });
}

export function removePhoto(job: Job, ctx: EditorContext, itemId: string, assetId: string) {
  job.set(() => ({ undo: null, problem: "" }));
  void inLine(job, async () => {
    const before = snapshotPhotos(await loadCatalog(ctx), [itemId]);
    await dropPlaced(ctx, itemId, assetId);
    job.set(() => ({ undo: { kind: "removed", itemId, before } }));
  });
}

export function undoPhoto(job: Job, ctx: EditorContext) {
  const undo = job.get().undo;
  if (!undo) return;
  job.set(() => ({ undo: null, problem: "" }));
  void writeMenu(job, ctx, (menu) => restorePhotos(menu, undo.before), () => job.set(() => ({ undo })));
}

export const forgetUndo = (job: Job) => { if (job.get().undo) job.set(() => ({ undo: null })); };

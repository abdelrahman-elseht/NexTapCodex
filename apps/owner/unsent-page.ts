// Owns the page change that has not reached the server: a copy on this phone from the moment a save leaves until the Worker
// takes it, what that copy means against the page the server holds now, and sending it from a screen other than Your page.
// Excludes Your page's own saving, retrying and asking (screens/live-editor/use-profile-draft.ts) and when the other screens
// send it (unsent-watch.ts). Nothing here sends anything unless a change is waiting.
import { ownerGet, ownerPut } from "@/apps/owner/api";
import { stableJson } from "@/apps/owner/autosave";
import { clearedAs } from "@/apps/owner/sign-out/device-data";
import { unsentKey as keyOf } from "@/apps/owner/unsent-watch";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { Draft } from "@/apps/owner/types";
import { contentPrint } from "@/workers/phase1-foundation/src/domain/content-print";

export type Unsent = {
  /** The page as this phone had it from the server before the change. */
  base: ProfileModel;
  /** The page with the change. */
  model: ProfileModel;
  /** Prints of the saves that left and were not answered: any of them may be on the server. */
  sent: string[];
  /** Stopped by being signed out: only the owner's own press sends it (nothing is sent by itself after signing in again). */
  held?: boolean;
};

export function readUnsent(businessId: string, pageId: string): Unsent | null {
  try {
    const copy = JSON.parse(localStorage.getItem(keyOf(businessId, pageId)) ?? "null") as Unsent | null;
    return copy?.base && copy.model && Array.isArray(copy.sent) ? copy : null;
  } catch { return null; }
}

export function keepUnsent(businessId: string, pageId: string, copy: Unsent): void {
  if (clearedAs() === "all") return;
  try { localStorage.setItem(keyOf(businessId, pageId), JSON.stringify(copy)); } catch { /* full or blocked: the screen still says it is not saved */ }
}

export function dropUnsent(businessId: string, pageId: string): void {
  try { localStorage.removeItem(keyOf(businessId, pageId)); } catch { /* nothing was kept */ }
}

/** "saved": the server has it. "send": nobody else changed the page since, so it goes on top. "ask": someone else did, so
 *  only the owner says which stays. */
export function againstServer(copy: Unsent, latest: Draft): "saved" | "send" | "ask" {
  const content = latest.sections.find((section) => section.kind === "profile-view")?.content;
  if (!content) return "ask";
  const server = stableJson(normalizeProfileModel(content, latest.direction));
  if (server === stableJson(copy.model)) return "saved";
  return server === stableJson(copy.base) || copy.sent.includes(contentPrint(content)) ? "send" : "ask";
}

// Saves Your page has on their way in this run of the app: their copy is not waiting, so nothing else sends it.
const onWay = new Map<string, number>();
export function noteOnWay(businessId: string, pageId: string, by: 1 | -1): void {
  const key = keyOf(businessId, pageId);
  onWay.set(key, (onWay.get(key) ?? 0) + by);
}
export const isOnWay = (businessId: string, pageId: string): boolean => (onWay.get(keyOf(businessId, pageId)) ?? 0) > 0;

let sending: Promise<number | null | false> | null = null;

/** Sends what waits for this page. False: it is still not saved. A number: it was sent, and this is the page's revision
 *  now. Null: nothing was waiting. */
export function sendUnsent(businessId: string, pageId: string): Promise<number | null | false> {
  if (!readUnsent(businessId, pageId)) return Promise.resolve(null);
  if (sending) return sending;
  const run = async (): Promise<number | null | false> => {
    const copy = readUnsent(businessId, pageId);
    if (!copy) return null;
    if (copy.held || isOnWay(businessId, pageId)) return false;
    try {
      const latest = await ownerGet<Draft>(businessId, pageId, "/draft");
      const what = againstServer(copy, latest);
      if (what === "ask") return false;
      const revision = what === "saved" ? latest.draftRevision
        : (await ownerPut<{ revision: number }>(businessId, pageId, "/sections/profile-view", { expectedRevision: latest.draftRevision, content: copy.model })).revision;
      // Changed again while it was on its way: that one is still waiting.
      if (stableJson(readUnsent(businessId, pageId)?.model) !== stableJson(copy.model)) return false;
      dropUnsent(businessId, pageId);
      return revision;
    } catch { return false; }
  };
  sending = run().finally(() => { sending = null; });
  return sending;
}

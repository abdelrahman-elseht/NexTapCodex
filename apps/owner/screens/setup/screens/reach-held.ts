// Owns what is typed on the "reach" screen and cannot go on the page yet: a branch without its name or address or with a
// bad link, a number or a Wi-Fi password that is too short. It is kept in this browser, so leaving the screen loses
// nothing, and it is never part of the page, so it can never be published. Excludes the screen and the page's own fields.
import { useCallback, useRef, useState } from "react";
import type { ProfileBranch, ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { editValidation } from "@/apps/owner/screens/live-editor/validation";
import { readWifi, wifiProblem, writeWifi, type WifiForm } from "../../onboarding/wifi";
import type { MainKey } from "./reach-contacts";

export type Held = {
  typed: Partial<Record<MainKey, string>>;
  /** A new branch not added yet. */
  branch: ProfileBranch | null;
  /** Changes to a branch on the page that are not complete, by its place in the list; the page keeps the last complete one. */
  changed: Record<number, { was: ProfileBranch; next: ProfileBranch }>;
  wifi: WifiForm | null;
};
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const nothingHeld = (): Held => ({ typed: {}, branch: null, changed: {}, wifi: null });
export const heldKey = (businessId: string, pageId: string) => `nextap.setup.reach:${businessId}:${pageId}`;

/** Anything the owner put into a branch's fields. */
export const started = (branch: ProfileBranch | null): branch is ProfileBranch =>
  Boolean(branch && (branch.name.trim() || branch.address.trim() || branch.directionsHref.trim() || branch.linkHref?.trim() || branch.image));

/** What a branch still needs, in words; null when it can go on the page. */
export function branchMissing(model: ProfileModel, branch: ProfileBranch, locale: "en" | "ar"): string | null {
  const say = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const name = branch.name.trim(), address = branch.address.trim();
  if (!name && !address) return say("Type the branch's name and address.", "اكتب اسم الفرع وعنوانه.");
  if (!name) return say("Type the branch's name.", "اكتب اسم الفرع.");
  if (!address) return say("Type the branch's address.", "اكتب عنوان الفرع.");
  return editValidation("branches", { ...model, branches: [branch] }, 0, locale);
}

/** The held changes that still belong to the branch at their place: the list may have changed somewhere else since. */
export const unfinishedChanges = (model: ProfileModel, changed: Held["changed"]): Array<[number, ProfileBranch]> =>
  Object.entries(changed).flatMap(([at, { was, next }]) => {
    const branch = model.branches[Number(at)];
    return branch && branch.name === was.name && branch.address === was.address ? [[Number(at), next] as [number, ProfileBranch]] : [];
  });

/** The held changes once the branch at `index` is removed: the ones after it move up with their branches. */
export const withoutChanged = (changed: Held["changed"], index: number): Held["changed"] =>
  Object.fromEntries(Object.entries(changed).filter(([at]) => Number(at) !== index).map(([at, change]) => [Number(at) > index ? Number(at) - 1 : Number(at), change]));

/** A typed Wi-Fi goes on the page only when it is right. While a password is half typed, a network saved without one comes
 *  off, so the page never tells guests it is open. */
export function holdWifi(model: ProfileModel, form: WifiForm): ProfileModel {
  const problem = wifiProblem(form);
  if (!problem) return writeWifi(model, form);
  const page = readWifi(model);
  return problem === "password" && page.ssid && !page.password ? writeWifi(model, { ssid: "", password: "" }) : model;
}

export function readHeld(store: Store | null, key: string): Held {
  try {
    const saved = JSON.parse(store?.getItem(key) ?? "null") as Partial<Held> | null;
    return { ...nothingHeld(), ...(saved && typeof saved === "object" ? saved : {}) };
  } catch { return nothingHeld(); }
}

/** Keeps only what would otherwise be lost; with nothing of that, the entry is removed. */
export function writeHeld(store: Store | null, key: string, held: Held): void {
  const kept: Held = {
    typed: held.typed,
    branch: started(held.branch) ? held.branch : null,
    changed: held.changed,
    wifi: held.wifi && wifiProblem(held.wifi) ? held.wifi : null,
  };
  try {
    if (Object.keys(kept.typed).length || kept.branch || Object.keys(kept.changed).length || kept.wifi) store?.setItem(key, JSON.stringify(kept));
    else store?.removeItem(key);
  } catch { /* storage refused: it lasts as long as the screen */ }
}

/** The held values, written through at once: the screen may be gone before the next render. */
export function useHeld(businessId: string, pageId: string): [Held, (change: (held: Held) => Held) => void] {
  const store = typeof localStorage === "undefined" ? null : localStorage;
  const key = heldKey(businessId, pageId);
  const [held, setHeld] = useState(() => readHeld(store, key));
  const latest = useRef(held);
  const change = useCallback((edit: (held: Held) => Held) => {
    latest.current = edit(latest.current);
    writeHeld(store, key, latest.current);
    setHeld(latest.current);
  }, [store, key]);
  return [held, change];
}

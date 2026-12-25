// Owns saving by itself on the "Page style and words" screens: one change to the page as it is when it lands, and Undo for
// the last one. Excludes the fields that make the change and the Publish bar that offers Undo.
import { useRef, useState } from "react";
import type { ProfileModel } from "../profile-model";

export type Change = (model: ProfileModel) => ProfileModel;
export type Update = (change: Change) => Promise<boolean>;

type Before = Array<[string, unknown]>;

/** The top-level parts `next` changes, as `model` holds them now. */
export function changedParts(model: ProfileModel, next: ProfileModel): Before {
  const was = model as unknown as Record<string, unknown>, now = next as unknown as Record<string, unknown>;
  const keys = new Set([...Object.keys(was), ...Object.keys(now)]);
  return [...keys].filter((key) => JSON.stringify(was[key]) !== JSON.stringify(now[key])).map((key) => [key, was[key]]);
}

/** Puts back what `before` held; a part that was not there is taken out again. */
export function restoreParts(before: Before): Change {
  return (model) => {
    const next = { ...model } as unknown as Record<string, unknown>;
    for (const [key, value] of before) {
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    return next as unknown as ProfileModel;
  };
}

export type Saved = {
  /** Saves `change`; true when the server took it, or there was nothing to change. `what` names it for "… saved.". */
  save: (what: string, change: Change) => Promise<boolean>;
  /** Present while the last change can be taken back. */
  undo: (() => void) | undefined;
};

export function useSavedChange(model: ProfileModel, update: Update, onSaved: (what: string) => void): Saved {
  // The page as of the last change made here, so two changes in a row build on each other before the next render.
  const current = useRef(model);
  current.current = model;
  const [before, setBefore] = useState<Before | null>(null);

  function save(what: string, change: Change): Promise<boolean> {
    const next = change(current.current);
    const was = changedParts(current.current, next);
    if (!was.length) return Promise.resolve(true);
    current.current = next;
    setBefore(null);
    return update(change).then((ok) => { if (ok) { setBefore(was); onSaved(what); } return ok; });
  }

  function undo() {
    if (!before) return;
    setBefore(null);
    const change = restoreParts(before);
    current.current = change(current.current);
    void update(change);
  }

  return { save, undo: before ? undo : undefined };
}

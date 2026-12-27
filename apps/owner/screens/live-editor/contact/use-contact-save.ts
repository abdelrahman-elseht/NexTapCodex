// Owns saving a change made on the contact screens, saying so, and taking the last one back. Only the fields a change
// touched are put back, so an Undo never takes anything else with it. Excludes the screens and the server call (update).
import { useRef, useState } from "react";
import { clearDone, followDone } from "../editors/done-result";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";

export type Change = (model: ProfileModel) => ProfileModel;
export type Update = (change: Change) => Promise<boolean>;

function restore(model: ProfileModel, before: ReadonlyArray<[string, unknown]>): ProfileModel {
  const next: ProfileModel = { ...model };
  for (const [key, value] of before) {
    if (value === undefined) delete next[key]; else next[key] = value;
  }
  return next;
}

export function useContactSave({ model, update, onSaved, locale }: { model: ProfileModel; update: Update; onSaved: () => void; locale: Locale }) {
  const [last, setLast] = useState<{ text: string; before: Array<[string, unknown]> } | null>(null);
  const [undone, setUndone] = useState(false);
  const [busy, setBusy] = useState(false);
  const modelRef = useRef(model);
  modelRef.current = model;

  /** Saves `change` made to the page as it is now; true when the server took it. */
  async function save(change: Change, text?: string): Promise<boolean> {
    const now = modelRef.current;
    const next = change(now);
    const before = Object.keys({ ...now, ...next })
      .filter((key) => JSON.stringify(now[key]) !== JSON.stringify(next[key]))
      .map((key): [string, unknown] => [key, now[key]]);
    if (!before.length) return true;
    setLast(null); setUndone(false); setBusy(true);
    const answer = update((current) => (modelRef.current = change(current)));
    // For lessons (help/): the button pressed is gone by the time the server answers.
    followDone(answer);
    const saved = await answer;
    setBusy(false);
    if (saved) { setLast({ text: text ?? pick(locale, "Saved.", "تم الحفظ."), before }); onSaved(); }
    return saved;
  }

  async function undo() {
    if (!last) return;
    setLast(null);
    if (await update((current) => (modelRef.current = restore(current, last.before)))) { setUndone(true); onSaved(); }
  }

  /** What the Publish bar shows about the last change. */
  const barProps = last ? { onUndo: () => void undo(), savedText: `${last.text} ${pick(locale, "Customers don't see it yet.", "العملاء لا يرونه بعد.")}` } : {};
  return { save, undone, busy, barProps, forget: () => { setLast(null); setUndone(false); clearDone(); } };
}

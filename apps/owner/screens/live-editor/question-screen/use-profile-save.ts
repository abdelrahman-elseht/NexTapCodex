// Owns what a question screen says about saving into the page's draft: nothing until it saves, then the draft's own
// "Saving…", "Saved" or "Not saved yet". Why not, and the choices after another phone changed the page, are the shared
// line of the Pages bar (../home/publish-bar.tsx). Excludes the save queue (../use-profile-draft.ts) and what is saved.
import { useRef, useState } from "react";
import type { ProfileModel } from "../profile-model";
import type { SaveStatus } from "../use-profile-draft";
import type { SaveState } from "./question-screen";

export type ProfileSaving = {
  /** Saves the whole profile; true when the server took it. */
  onCommit: (next: ProfileModel) => Promise<boolean>;
  status: SaveStatus;
  /** Said to the screen that led here: this part was saved on this visit. */
  onSaved: () => void;
};

export function useProfileSave({ onCommit, status, onSaved }: ProfileSaving) {
  const [used, setUsed] = useState(false);
  // A box saves when it is left, so by the time Done is pressed its save may still be on the way, or have failed.
  const pending = useRef<Promise<boolean> | null>(null);
  const now = useRef(status);
  now.current = status;
  const save = (next: ProfileModel) => {
    setUsed(true);
    const answer = onCommit(next).then((saved) => { if (saved) onSaved(); return saved; });
    pending.current = answer;
    void answer.finally(() => { if (pending.current === answer) pending.current = null; });
    return answer;
  };
  /** What Done waits for when nothing new is typed: the save on its way, or a failed one sent again. */
  const settle = (current: ProfileModel): Promise<boolean> => pending.current ?? (now.current === "error" ? save(current) : Promise.resolve(true));
  const state: SaveState = { status: used ? status : "idle" };
  return { save, settle, state };
}

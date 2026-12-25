// Owns an open box of words (line-fields.tsx): what is typed, whether it can be saved, and saving it on Done or Back, when
// the screen is left another way (the phone's own Back), and warning before the tab closes with words not saved.
// Excludes drawing the boxes.
import { useEffect, useRef, useState } from "react";
import { clearDone, followDone } from "../editors/done-result";
import { useCloseWarning } from "../leave-ask";
import { useSaveOnPageLeave } from "../use-save-on-page-leave";
import type { Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { wordsProblem, withTyped, type Languages, type Line, type Typed } from "./line-fields";
import { changedParts, type Saved } from "./use-saved-change";

export function useLineBox({ model, languages, lines, saved, what, locale }: {
  model: ProfileModel; languages: Languages; lines: Line[]; saved: Saved; what: string; locale: Locale;
}) {
  const [typed, setTyped] = useState<Typed>({});
  const problem = wordsProblem(lines, languages, typed, locale);
  const latest = useRef({ model, languages, lines, typed, saved, problem });
  latest.current = { model, languages, lines, typed, saved, problem };

  const unsaved = () => changedParts(latest.current.model, withTyped(latest.current.model, latest.current.lines, latest.current.languages, latest.current.typed)).length > 0;
  useCloseWarning(unsaved);

  /** Saves what was typed; false when it cannot be saved as it is. `pressed`: the owner asked, so a lesson is told. */
  function finish(pressed = true): boolean {
    const now = latest.current;
    if (now.problem) return false;
    if (!pressed && !unsaved()) return true;
    followDone(now.saved.save(what, (page) => withTyped(page, now.lines, now.languages, now.typed)));
    latest.current = { ...now, typed: {} };
    setTyped({});
    return true;
  }

  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => { clearDone(); return () => { finishRef.current(false); }; }, []);
  useSaveOnPageLeave(() => finishRef.current(false));

  return { typed, problem, finish, type: (key: string, text: string) => setTyped((current) => ({ ...current, [key]: text })) };
}

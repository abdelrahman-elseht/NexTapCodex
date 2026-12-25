// Owns how the stamp rules save: every change by itself, one after another, as a change to the program as it is now on the
// server (so another phone's change to a different rule stays), answered with "Saved" and Undo. Same request as before
// (PUT /loyalty/settings, routes/owner-loyalty.ts).
import { useRef, useState } from "react";
import { ownerGet, ownerPut } from "../../api";
import { pathFor } from "../../ui";
import type { Program } from "../counter/counter-api";
import type { Saved } from "./bits";
import { say } from "./errors";
import { pageChanges } from "./rules";

export type SaveState = "idle" | "saving" | "saved" | "failed";

export function useProgramSave({ businessId, pageId, locale, tell, onSaved }: { businessId: string; pageId: string; locale: "en" | "ar"; tell: (saved: Saved | null) => void; onSaved: (program: Program) => void }) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [state, setState] = useState<SaveState>("idle");

  const run = async (patch: Partial<Program>, undoing: boolean) => {
    setState("saving");
    try {
      const { program: now } = await ownerGet<{ program: Program }>(businessId, pageId, "/loyalty/settings");
      const keys = Object.keys(patch) as Array<keyof Program>;
      // Nothing left to change (the same value left a box twice): no write, and the last answer stays.
      if (keys.every((key) => now[key] === patch[key])) { onSaved(now); setState("saved"); return; }
      const next = { ...now, ...patch };
      await ownerPut(businessId, pageId, "/loyalty/settings", next);
      onSaved(next); setState("saved");
      const before = Object.fromEntries(keys.map((key) => [key, now[key]])) as Partial<Program>;
      const onPage = pageChanges(now, next);
      tell({
        title: undoing ? tr("Undone", "تم التراجع") : tr("Saved", "تم الحفظ"),
        line: patch.enabled === false && !undoing ? tr("Stamps are off now. Customers keep the stamps they have.", "الأختام متوقفة الآن، ويحتفظ العملاء بأختامهم.")
          : onPage ? tr("Your page changes when you publish.", "صفحتك تتغير بعد النشر.") : tr("It works now.", "يعمل من الآن."),
        link: onPage ? { to: pathFor(businessId, pageId, "pages"), label: tr("Go to Your page", "اذهب إلى صفحتك") } : undefined,
        ...(undoing ? {} : { action: { label: tr("Undo", "تراجع"), run: () => void save(before, true) } }),
      });
    } catch (caught) {
      setState("failed");
      tell({ failed: true, title: tr("Not saved", "لم يتم الحفظ"), line: say(caught, ar, "program"), action: { label: tr("Try again", "حاول مرة أخرى"), run: () => void save(patch, undoing) } });
    }
  };
  const save = (patch: Partial<Program>, undoing = false) => {
    const next = queue.current.then(() => run(patch, undoing));
    queue.current = next;
    return next;
  };
  return { save, state };
}

// Owns a product's Save changes button, which changes in place (idle, saving, saved, failed), and each product's save state.
import { useRef, useState } from "react";
import { Check, EyeOff, Loader2, RotateCw } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import type { Locale } from "./catalog-model";

/** The shortest time the spinner shows, so a quick save is still seen (owner, 2026-12-23). */
export const MIN_SAVING_MS = 400;

/** No entry means idle. `published`: the saved changes were published since, so "Only you see it" no longer holds. */
export type SaveState = { status: "saving" } | { status: "saved"; published?: boolean } | { status: "failed"; reason: string };
/** Resolves true when saved; otherwise it has told `refused` why. */
type Save = (refused: (reason: string) => void) => Promise<boolean>;

export function useProductSaves() {
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const running = useRef(new Set<string>());
  const editedMeanwhile = useRef(new Set<string>());

  const put = (id: string, state?: SaveState) => setStates((current) => {
    const next = { ...current };
    if (state) next[id] = state; else delete next[id];
    return next;
  });
  const update = (change: (state: SaveState, id: string) => SaveState | undefined) => setStates((current) => {
    const entries = Object.entries(current).map(([id, state]) => [id, change(state, id)] as const);
    if (entries.every(([id, next]) => next === current[id])) return current;
    return Object.fromEntries(entries.filter((entry): entry is [string, SaveState] => Boolean(entry[1])));
  });

  async function run(id: string, save: Save) {
    if (running.current.has(id)) return;
    running.current.add(id); editedMeanwhile.current.delete(id);
    put(id, { status: "saving" });
    let reason = "";
    const [saved] = await Promise.all([save((words) => { reason = words; }), new Promise((done) => setTimeout(done, MIN_SAVING_MS))]);
    running.current.delete(id);
    // What was typed while the request ran was not sent, so that product is not "Saved".
    put(id, !saved ? { status: "failed", reason } : editedMeanwhile.current.has(id) ? undefined : { status: "saved" });
  }

  return {
    states,
    run,
    /** The owner changed this product: its button goes back to "Save changes" (after the request, if one is running). */
    edited(id: string) {
      // Read from the current state: a photo upload can report its change from an older render.
      if (running.current.has(id)) editedMeanwhile.current.add(id);
      else update((state, key) => key === id ? undefined : state);
    },
    /** A save sends the whole draft, so a product that failed before is stored now too. */
    draftSaved() { update((state) => state.status === "failed" ? undefined : state); },
    draftPublished() { update((state) => state.status === "saved" ? { ...state, published: true } : state); },
    reset() { setStates({}); },
  };
}

type Props = { state: SaveState | undefined; locale: Locale; disabled: boolean; onSave: () => void };

/** One button in one size for every state. The line under it keeps its space, so nothing around it moves. */
export function SaveChanges({ state, locale, disabled, onSave }: Props) {
  const text = (en: string, ar: string) => locale === "en" ? en : ar;
  const status = state?.status ?? "idle";
  const failed = state?.status === "failed";
  const onlyYou = state?.status === "saved" && !state.published;
  return <div className="grid gap-1.5">
    <Button type="button" size="touch-lg" variant={failed ? "outline" : "default"} data-help="catalog.product.save" data-help-state={status}
      className={cn("w-full text-base font-semibold", failed && "border-destructive text-destructive hover:text-destructive")}
      // While saving it stays focused and at full colour; a press does nothing.
      disabled={disabled || status === "saving"} focusableWhenDisabled={status === "saving"}
      aria-label={status === "saving" ? text("Saving…", "جارٍ الحفظ…") : undefined} onClick={onSave}>
      {status === "saving" ? <Loader2 aria-hidden="true" className="size-5 motion-safe:animate-spin" />
        : status === "saved" ? <><Check aria-hidden="true" />{text("Saved", "اتحفظ")}</>
        : failed ? <><RotateCw aria-hidden="true" />{text("Not saved. Try again", "متحفظش. حاول تاني")}</>
        : text("Save changes", "حفظ التغييرات")}
    </Button>
    {/* The only announcement of a product's save: the page's own notice stays empty for it. */}
    <p aria-live="polite" aria-atomic="true" className={cn("min-h-15 text-center text-sm leading-5 min-[360px]:min-h-10", failed ? "text-destructive" : "text-muted-foreground")}>
      {state?.status === "saved" && <span className="sr-only">{text("Saved.", "اتحفظ.")} </span>}
      {onlyYou && <><EyeOff aria-hidden="true" className="me-1.5 inline size-4 align-text-bottom" />{text("Only you see it until you publish", "انت بس اللي شايفه لحد ما تنشر")}</>}
      {state?.status === "failed" && <><span className="sr-only">{text("Not saved.", "متحفظش.")} </span>{state.reason}</>}
    </p>
  </div>;
}

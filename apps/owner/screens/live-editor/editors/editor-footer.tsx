// Owns the dialog footer: Cancel, Done (disabled with a plain reason while invalid; stopped at a box that holds no number;
// showing that it is saving until the save answers), and delete with an inline confirm for saved cards.
// Excludes saving; the screen passes the messages and performs commit, close, and delete.
import { useRef, useState, useSyncExternalStore } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { pick, type Locale } from "../copy";
import { subscribeUploads, uploadsInFlight } from "../fresh-uploads";
import { followDone } from "./done-result";

/** A box that holds something that is not a number keeps the window open: the first one is shown and focused. A closed
 *  card that holds one (marked data-invalid) is opened first. */
export function stopAtInvalid(root: HTMLElement | null | undefined): boolean {
  const found = root?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]');
  if (!found) return false;
  if (found.hasAttribute("data-invalid")) {
    found.click();
    requestAnimationFrame(() => root!.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  } else found.focus();
  return true;
}

export function EditorFooter({ locale, error, canDelete, onCancel, onDone, onDelete, deleteWarning, failure, only }: {
  locale: Locale;
  /** One large button with these words in place of Cancel and Done (opening hours: closing the window is Cancel). */
  only?: string;
  /** Why the last Done did not save, shown by the button, with any choice it needs; a choice saves like Done does. */
  failure?: { message: string; choices?: Array<{ label: string; onPress: () => void | Promise<boolean> }> } | null;
  /** What else the delete touches, said in the confirm (job 7: a product used elsewhere was deleted with no word of it). */
  deleteWarning?: string | null;
  error: string | null;
  canDelete: boolean;
  onCancel: () => void;
  /** A save answers with whether it was taken, which the lessons are told; closing without saving answers nothing. */
  onDone: () => void | Promise<boolean>;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  // Done waits while a photo is still uploading; otherwise the photo was left out of the save (e2e Dec 15).
  const uploading = useSyncExternalStore(subscribeUploads, uploadsInFlight, () => 0) > 0;
  // Done waits for the save and takes one press at a time; Cancel and Close stay free, and the save carries on.
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  function save(press: () => void | Promise<boolean>) {
    if (busy.current) return;
    const answer = press();
    if (!answer) return;
    followDone(answer);
    busy.current = true;
    setSaving(true);
    void answer.catch(() => false).then(() => { busy.current = false; setSaving(false); });
  }
  function done(button: HTMLElement) {
    // Told to a waiting lesson as a save that did not happen.
    if (stopAtInvalid(button.closest("dialog"))) followDone(Promise.resolve(false));
    else save(onDone);
  }
  return (
    <div data-editor-footer className="sticky bottom-0 z-10 grid shrink-0 gap-3 border-t bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!error && !saving && failure && (
        <div role="alert" className="grid gap-2">
          <p className="text-sm text-destructive">{failure.message}</p>
          {failure.choices && (
            <div className="flex flex-wrap gap-2">
              {failure.choices.map((choice) => <Button key={choice.label} type="button" variant="outline" className="min-h-11" onClick={() => save(choice.onPress)}>{choice.label}</Button>)}
            </div>
          )}
        </div>
      )}
      {!error && uploading && <p role="status" className="text-sm text-muted-foreground">{pick(locale, "Wait for the photo to finish uploading.", "انتظر حتى ينتهي رفع الصورة.")}</p>}
      {only ? (
        // Its own mark for the hours tour: a screen under this window has an `editor.done` too.
        <div data-help="tour.hours.save" className="grid">
          <Button type="button" data-help="editor.done" className="min-h-14 w-full text-base" disabled={Boolean(error) || uploading || saving} aria-busy={saving} onClick={(event) => done(event.currentTarget)}>
            {saving ? pick(locale, "Saving…", "جارٍ الحفظ…") : only}
          </Button>
        </div>
      ) : confirming ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{pick(locale, "Delete this card? This cannot be undone.", "هل تريد حذف هذه البطاقة؟ لا يمكن التراجع عن ذلك.")}</p>
          {deleteWarning && <p role="alert" className="basis-full text-sm text-destructive">{deleteWarning}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setConfirming(false)}>
              {pick(locale, "Keep", "إبقاء")}
            </Button>
            <Button type="button" variant="destructive" className="min-h-11" disabled={saving} onClick={onDelete}>
              {pick(locale, "Delete", "حذف")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {canDelete ? (
            <Button type="button" variant="ghost" className="min-h-11 text-destructive" disabled={saving} onClick={() => setConfirming(true)}>
              <Trash2 aria-hidden="true" />
              {pick(locale, "Delete", "حذف")}
            </Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>
              {pick(locale, "Cancel", "إلغاء")}
            </Button>
            <Button type="button" data-help="editor.done" className="min-h-11 min-w-11" disabled={Boolean(error) || uploading || saving} aria-busy={saving} onClick={(event) => done(event.currentTarget)}>
              {saving ? pick(locale, "Saving…", "جارٍ الحفظ…") : pick(locale, "Done", "تم")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

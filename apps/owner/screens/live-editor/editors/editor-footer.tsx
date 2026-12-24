// Owns the dialog footer: Cancel, Done (disabled with a plain reason while invalid), and delete with an inline confirm for saved cards.
// Excludes saving; the screen passes the validation message and performs commit, close, and delete.
import { useState, useSyncExternalStore } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { pick, type Locale } from "../copy";
import { subscribeUploads, uploadsInFlight } from "../fresh-uploads";
import { followDone } from "./done-result";

export function EditorFooter({ locale, error, canDelete, onCancel, onDone, onDelete, deleteWarning }: {
  locale: Locale;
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
  return (
    <div className="sticky bottom-0 z-10 grid shrink-0 gap-3 border-t bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!error && uploading && <p role="status" className="text-sm text-muted-foreground">{pick(locale, "Wait for the photo to finish uploading.", "انتظر حتى ينتهي رفع الصورة.")}</p>}
      {confirming ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{pick(locale, "Delete this card? This cannot be undone.", "هل تريد حذف هذه البطاقة؟ لا يمكن التراجع عن ذلك.")}</p>
          {deleteWarning && <p role="alert" className="basis-full text-sm text-destructive">{deleteWarning}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setConfirming(false)}>
              {pick(locale, "Keep", "إبقاء")}
            </Button>
            <Button type="button" variant="destructive" className="min-h-11" onClick={onDelete}>
              {pick(locale, "Delete", "حذف")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {canDelete ? (
            <Button type="button" variant="ghost" className="min-h-11 text-destructive" onClick={() => setConfirming(true)}>
              <Trash2 aria-hidden="true" />
              {pick(locale, "Delete", "حذف")}
            </Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>
              {pick(locale, "Cancel", "إلغاء")}
            </Button>
            <Button type="button" data-help="editor.done" className="min-h-11 min-w-11" disabled={Boolean(error) || uploading} onClick={() => { const answer = onDone(); if (answer) followDone(answer); }}>
              {pick(locale, "Done", "تم")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

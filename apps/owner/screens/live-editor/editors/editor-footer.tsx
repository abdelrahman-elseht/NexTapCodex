// Owns the dialog footer: Cancel, Done (disabled with a plain reason while invalid), and delete with an inline confirm for saved cards.
// Excludes saving; the screen passes the validation message and performs commit, close, and delete.
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { pick, type Locale } from "../copy";

export function EditorFooter({ locale, error, canDelete, onCancel, onDone, onDelete }: {
  locale: Locale;
  error: string | null;
  canDelete: boolean;
  onCancel: () => void;
  onDone: () => void;
  onDelete: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="sticky bottom-0 z-10 grid shrink-0 gap-3 border-t bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {confirming ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{pick(locale, "Delete this card? This cannot be undone.", "هل تريد حذف هذه البطاقة؟ لا يمكن التراجع عن ذلك.")}</p>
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
            <Button type="button" className="min-h-11" disabled={Boolean(error)} onClick={onDone}>
              {pick(locale, "Done", "تم")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// Owns the setup wizard's way into "Order types and times" (the page editor's own window) from the notice before Publish.
// Excludes the window itself (../live-editor/editors/order-modes-editor.tsx); closing it publishes nothing.
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { pick } from "../live-editor/copy";
import { OrderModesEditor, type OrderModesPatch } from "../live-editor/editors/order-modes-editor";
import type { EditorContext } from "../live-editor/editors/photo-picker";

export function OrderTimesSheet({ open, ctx, onDraftRevision, onOpenHours, onClose }: {
  open: boolean; ctx: EditorContext; onDraftRevision: (revision: number, patch?: OrderModesPatch) => void; onOpenHours: () => void; onClose: () => void;
}) {
  const { locale } = ctx;
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto data-[side=bottom]:h-[92svh] w-full max-w-xl gap-0 rounded-t-2xl p-0">
        <div className="border-b px-4 py-3"><SheetTitle>{pick(locale, "Order types and times", "أنواع الطلب ومواعيدها")}</SheetTitle></div>
        <OrderModesEditor ctx={ctx} onDraftRevision={onDraftRevision} onSaved={onClose} onCancel={onClose} onOpenHours={onOpenHours} />
      </SheetContent>
    </Sheet>
  );
}

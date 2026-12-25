// Owns the question a one-press staff action asks first: what it does, one button that does it, and "Not now"
// (docs/specs/ui-refactor/TASKS.md section 8). The caller runs the action and reports its outcome.
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/apps/shared/components/ui/sheet";

export function ConfirmSheet({ open, title, children, confirm, destructive = false, locale, onConfirm, onClose }: {
  open: boolean; title: ReactNode; children: ReactNode; confirm: string; destructive?: boolean; locale: "en" | "ar"; onConfirm: () => void; onClose: () => void;
}) {
  // The sheet stays on screen while it closes, so a second press would send the action again.
  const sent = useRef(false);
  useEffect(() => { if (open) sent.current = false; }, [open]);
  return <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
    <SheetContent side="bottom" showCloseButton={false} className="mx-auto max-h-[90dvh] max-w-lg overflow-y-auto rounded-t-2xl">
      <div className="grid gap-3 p-4">
        <SheetTitle className="text-lg">{title}</SheetTitle>
        <SheetDescription render={<div />} className="grid gap-1">{children}</SheetDescription>
        <Button type="button" size="touch-lg" className={destructive ? "bg-destructive text-white hover:bg-destructive/90" : undefined} onClick={() => { if (sent.current) return; sent.current = true; onClose(); onConfirm(); }}>{confirm}</Button>
        <Button type="button" size="touch-lg" variant="secondary" onClick={onClose}>{locale === "ar" ? "ليس الآن" : "Not now"}</Button>
      </div>
    </SheetContent>
  </Sheet>;
}

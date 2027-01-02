// Owns the pieces the Products sheets and pages share: the bottom window with its title and Close, the quiet line that
// shows a value and opens in place, the up/down number, and the question before typed work is thrown away. The frame and
// the question also work `inline`, inside a window that is already open (the offer card in the page editor).
import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Minus, Plus, X } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { cn } from "@/apps/shared/utils";
import type { Locale } from "./catalog-model";

const text = (locale: Locale, en: string, ar: string) => locale === "en" ? en : ar;

/** The one dashed "add" button, so it never competes with the large button under it. */
export const addButton = "min-h-11 w-full border-dashed text-sm font-semibold";

/** Puts the cursor in the first box marked wrong, each time a press finds one (`asked` changes). Give the ref to an element
 *  around the boxes (`className="contents"` keeps the layout). */
export function useFocusWrong(asked: unknown) {
  const boxes = useRef<HTMLDivElement>(null);
  useEffect(() => { if (asked) boxes.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]')?.focus(); }, [asked]);
  return boxes;
}

/** `onClose` answers Close, Escape and a press outside; the caller decides whether anything would be lost. */
export function BottomSheet({ locale, onClose, children }: { locale: Locale; onClose: () => void; children: ReactNode }) {
  return <Sheet open onOpenChange={(next) => { if (!next) onClose(); }}>
    <SheetContent side="bottom" dir={locale === "ar" ? "rtl" : "ltr"} showCloseButton={false} className="mx-auto w-full max-w-lg gap-0 rounded-t-2xl">
      {children}
    </SheetContent>
  </Sheet>;
}

/** `inline`: no window of its own, so `onClose` is a back arrow beside the title instead of Close. `tour`: the window's "?" (TourButton). */
export function SheetFrame({ locale, title, onClose, footer, help, tour, inline, children }: { locale: Locale; title: string; onClose: () => void; footer?: ReactNode; help?: string; tour?: ReactNode; inline?: boolean; children: ReactNode }) {
  const Back = locale === "ar" ? ChevronRight : ChevronLeft;
  return <div data-help={help} className={cn("flex min-h-0 flex-col", inline ? "flex-1" : "max-h-[92dvh]")}>
    {inline ? <div className="flex items-center gap-1 px-2 pt-2 pb-1">
      <Button type="button" variant="ghost" size="touch-icon" data-help="catalog.sheet.close" aria-label={text(locale, "Back", "رجوع")} onClick={onClose}><Back aria-hidden="true" className="size-5" /></Button>
      <h3 className="min-w-0 flex-1 break-words text-lg font-semibold">{title}</h3>
    </div> : <div className="flex items-center gap-3 px-4 pt-4 pb-3">
      <SheetTitle className="min-w-0 flex-1 break-words text-lg font-semibold">{title}</SheetTitle>
      <div className="flex shrink-0 gap-1">{tour}<Button type="button" variant="secondary" size="touch-icon" data-help="catalog.sheet.close" aria-label={text(locale, "Close", "إغلاق")} onClick={onClose}><X aria-hidden="true" className="size-5" /></Button></div>
    </div>}
    <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
    {footer && <div data-help-keep className="grid gap-2 border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">{footer}</div>}
  </div>;
}

/** A quiet line with its current value; pressing it opens its fields in place. They stay mounted, so what was typed stays. */
export function QuietLine({ label, value, open, onToggle, help, bad, children }: { label: string; value: string; open: boolean; onToggle: () => void; help?: string; bad?: boolean; children: ReactNode }) {
  return <div className="border-t">
    <button type="button" aria-expanded={open} data-help={help} onClick={onToggle} className="flex min-h-11 w-full items-center justify-between gap-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="shrink-0 text-sm font-medium">{label}</span>
      <span className={cn("flex min-w-0 items-center gap-1 text-sm", bad ? "text-destructive" : "text-muted-foreground")}><span className="truncate">{value}</span>
        <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0", open && "rotate-180")} /></span>
    </button>
    <div hidden={!open} className="pb-3">{children}</div>
  </div>;
}

export function Stepper({ locale, label, value, min, max, onChange }: { locale: Locale; label: string; value: number; min: number; max: number; onChange: (next: number) => void }) {
  return <div role="group" aria-label={label} className="flex items-center justify-between gap-3">
    <span className="text-sm font-medium">{label}</span>
    <span className="flex items-center gap-3">
      <Button type="button" variant="secondary" size="touch-icon" aria-label={text(locale, "One less", "أقل بواحد")} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus aria-hidden="true" /></Button>
      <span aria-live="polite" className="min-w-6 text-center text-base font-semibold tabular-nums">{value}</span>
      <Button type="button" variant="secondary" size="touch-icon" aria-label={text(locale, "One more", "أكثر بواحد")} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus aria-hidden="true" /></Button>
    </span>
  </div>;
}

/** The same question where a dialog cannot open over the window: a bar at the bottom of it. */
export function DiscardLine({ locale, onKeep, onDiscard }: { locale: Locale; onKeep: () => void; onDiscard: () => void }) {
  const question = text(locale, "Throw away what you typed?", "تتجاهل ما كتبته؟");
  return <div role="alertdialog" aria-label={question} className="grid shrink-0 gap-2 border-t bg-background px-4 py-3">
    <p className="font-semibold">{question}</p>
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" size="touch" autoFocus onClick={onKeep}>{text(locale, "Keep editing", "أكمل التعديل")}</Button>
      <Button type="button" variant="destructive" size="touch" onClick={onDiscard}>{text(locale, "Throw away", "تجاهل")}</Button>
    </div>
  </div>;
}

export function DiscardQuestion({ locale, open, onKeep, onDiscard }: { locale: Locale; open: boolean; onKeep: () => void; onDiscard: () => void }) {
  return <AlertDialog open={open} onOpenChange={(next) => { if (!next) onKeep(); }}>
    <AlertDialogContent dir={locale === "ar" ? "rtl" : "ltr"}>
      <AlertDialogHeader><AlertDialogTitle>{text(locale, "Throw away what you typed?", "تتجاهل ما كتبته؟")}</AlertDialogTitle></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>{text(locale, "Keep editing", "أكمل التعديل")}</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={onDiscard}>{text(locale, "Throw away", "تجاهل")}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}

// Owns the window the "voice" and "words" screens open from the bottom: its title, the close button and a scrolling
// body. Excludes what each window holds.
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import type { Locale } from "../../onboarding/types";

export function SetupSheet({ open, locale, title, onClose, children }: { open: boolean; locale: Locale; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent side="bottom" showCloseButton={false} aria-describedby={undefined} dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="mx-auto max-h-[92svh] w-full max-w-xl gap-0 rounded-t-2xl p-0">
        {open && (
          <div className="grid min-w-0 gap-3 overflow-y-auto p-4" data-setup-sheet>
            <div className="flex items-center justify-between gap-2">
              <SheetTitle className="text-lg font-semibold">{title}</SheetTitle>
              <Button type="button" variant="secondary" size="touch-icon" aria-label={locale === "ar" ? "إغلاق" : "Close"} onClick={onClose}><X aria-hidden="true" /></Button>
            </div>
            {children}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

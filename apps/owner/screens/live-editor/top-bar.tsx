// Owns the top of "See my page": the way back and the screen's name. What was saved and Publish are at the bottom, in the
// same bar as the lists (home/publish-bar.tsx). Excludes the page under it and the sample note.
import { ChevronLeft } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { pick, type Locale } from "./copy";

export function TopBar({ locale, onBack }: { locale: Locale; onBack: () => void }) {
  return (
    <header className="flex shrink-0 items-center gap-1 px-3 py-2">
      <Button type="button" variant="ghost" size="touch-icon" data-help="part.back" aria-label={pick(locale, "Back", "رجوع")} onClick={onBack}>
        <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
      </Button>
      <h1 className="text-lg font-semibold tracking-tight">{pick(locale, "See my page", "عرض صفحتي")}</h1>
    </header>
  );
}

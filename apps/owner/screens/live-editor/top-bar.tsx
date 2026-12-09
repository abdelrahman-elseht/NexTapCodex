// Owns the live editor top bar: page title, saved or preview state, language toggle, customer preview toggle, and whole-page publish.
// One row on every width; the preview toggle is icon-only on mobile. Excludes draft state and publishing logic; the screen passes state and handlers.
import { Eye } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { pick, type Locale } from "./copy";
import type { SaveStatus } from "./use-profile-draft";

export function TopBar({ locale, title, status, previewing, publishing, disabled, onToggleLocale, onTogglePreview, onPublish }: {
  locale: Locale;
  title: string;
  status: SaveStatus;
  previewing: boolean;
  publishing: boolean;
  disabled: boolean;
  onToggleLocale: () => void;
  onTogglePreview: () => void;
  onPublish: () => void;
}) {
  const savedText = status === "saving"
    ? pick(locale, "Saving…", "جارٍ الحفظ…")
    : status === "error"
      ? pick(locale, "Not saved yet", "لم يُحفظ بعد")
      : pick(locale, "Saved privately", "تم الحفظ بشكل خاص");
  const subtitle = previewing ? pick(locale, "Preview only. Taps do not edit.", "معاينة فقط. النقر لا يعدّل.") : savedText;
  const previewLabel = pick(locale, "Preview as customer", "معاينة كعميل");
  return (
    <header className="flex items-center gap-2 border-b px-3 py-2 md:px-4">
      <div className="grid min-w-0 flex-1">
        <h1 className="truncate text-base font-semibold tracking-tight md:text-lg">{title}</h1>
        <p role="status" aria-live="polite" className={cn("truncate text-xs", status === "error" ? "text-destructive" : "text-muted-foreground")}>
          {subtitle}
        </p>
      </div>
      <Button type="button" variant="outline" className="min-h-11 shrink-0 px-3" onClick={onToggleLocale} lang={locale === "en" ? "ar" : "en"}>
        {locale === "en" ? "العربية" : "English"}
      </Button>
      <Button
        type="button"
        variant={previewing ? "secondary" : "outline"}
        size="touch-icon"
        className="shrink-0"
        aria-pressed={previewing}
        aria-label={previewLabel}
        title={previewLabel}
        onClick={onTogglePreview}
      >
        <Eye aria-hidden="true" />
      </Button>
      <Button type="button" className="min-h-11 shrink-0" aria-label={pick(locale, "Publish whole page", "نشر الصفحة كاملة")} onClick={onPublish} disabled={disabled || publishing}>
        <span className="sm:hidden">{pick(locale, "Publish", "نشر")}</span>
        <span className="hidden sm:inline">{pick(locale, "Publish whole page", "نشر الصفحة كاملة")}</span>
      </Button>
    </header>
  );
}

// Owns the live editor top bar: page title, saved or view state, language toggle, the Edit / Customer view switch, and whole-page publish.
// One row on every width; the switch is icon-only on mobile. Excludes draft state and publishing logic; the screen passes state and handlers.
import { Eye, Pencil } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { PublishingLabel, publishingText } from "../../publish-feedback";
import { pick, type Locale } from "./copy";
import type { SaveStatus } from "./use-profile-draft";

/** Edit: the page with Edit pills and example content. Customer: the page exactly as customers will see it, with the unpublished changes. */
export type PreviewMode = "edit" | "customer";

export function TopBar({ locale, title, status, mode, publishing, disabled, onToggleLocale, onModeChange, onPublish }: {
  locale: Locale;
  title: string;
  status: SaveStatus;
  mode: PreviewMode;
  publishing: boolean;
  disabled: boolean;
  onToggleLocale: () => void;
  onModeChange: (mode: PreviewMode) => void;
  onPublish: () => void;
}) {
  const savedText = status === "saving"
    ? pick(locale, "Saving…", "جارٍ الحفظ…")
    : status === "error"
      ? pick(locale, "Not saved yet", "لم يُحفظ بعد")
      : pick(locale, "Saved privately", "تم الحفظ بشكل خاص");
  const subtitle = mode === "customer"
    ? pick(locale, "As customers will see it, with your unpublished changes", "كما سيراها العملاء، مع تعديلاتك غير المنشورة")
    : savedText;
  const modes = [
    { id: "edit" as const, Icon: Pencil, label: pick(locale, "Edit", "تعديل"), title: pick(locale, "Edit the page", "تعديل الصفحة") },
    { id: "customer" as const, Icon: Eye, label: pick(locale, "Customer view", "عرض العميل"), title: pick(locale, "See the page exactly as customers will", "شاهد الصفحة كما سيراها العملاء تمامًا") },
  ];
  return (
    <header className="flex items-center gap-2 border-b px-3 py-2 md:px-4">
      <div className="grid min-w-0 flex-1">
        <h1 dir="auto" className="truncate text-base font-semibold tracking-tight md:text-lg">{title}</h1>
        <p role="status" aria-live="polite" className={cn("truncate text-xs", status === "error" ? "text-destructive" : "text-muted-foreground")}>
          {subtitle}
        </p>
      </div>
      <Button type="button" variant="outline" className="min-h-11 shrink-0 px-3" onClick={onToggleLocale} lang={locale === "en" ? "ar" : "en"}>
        {locale === "en" ? "العربية" : "English"}
      </Button>
      <div role="group" aria-label={pick(locale, "Page view", "عرض الصفحة")} className="flex shrink-0 rounded-lg border p-0.5">
        {modes.map(({ id, Icon, label, title: hint }) => (
          <Button
            key={id}
            type="button"
            variant={mode === id ? "secondary" : "ghost"}
            className="min-h-10 min-w-10 gap-1.5 px-2.5"
            aria-pressed={mode === id}
            aria-label={hint}
            title={hint}
            data-mode={id}
            onClick={() => { if (mode !== id) onModeChange(id); }}
          >
            <Icon aria-hidden="true" />
            <span className="hidden sm:inline">{label}</span>
          </Button>
        ))}
      </div>
      <Button type="button" className="min-h-11 shrink-0" aria-label={publishing ? publishingText(locale) : pick(locale, "Publish whole page", "نشر الصفحة كاملة")} onClick={onPublish} disabled={disabled || publishing} aria-busy={publishing}>
        {publishing ? <PublishingLabel locale={locale} /> : <>
          <span className="sm:hidden">{pick(locale, "Publish", "نشر")}</span>
          <span className="hidden sm:inline">{pick(locale, "Publish whole page", "نشر الصفحة كاملة")}</span>
        </>}
      </Button>
    </header>
  );
}

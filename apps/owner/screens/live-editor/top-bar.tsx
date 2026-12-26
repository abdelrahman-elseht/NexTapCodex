// Owns the live editor top bar: page title, saved or view state, language toggle, the Edit / Customer view switch, and whole-page publish.
// The offers window can ring Publish: the rest of the screen dims, as in a lesson, until the next tap or key.
// One row where there is room; where the title would be squeezed (a phone, or a narrow window) the buttons go on a second
// row under it. The switch is icon-only on mobile. Excludes draft state and publishing logic; the screen passes state and handlers.
import { useEffect, useRef } from "react";
import { ChevronLeft, Eye, Pencil } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { PublishingLabel, publishingText } from "../../publish-feedback";
import { pick, type Locale } from "./copy";
import type { SaveStatus } from "./use-profile-draft";

/** Edit: the page with Edit pills and example content. Customer: the page exactly as customers will see it, with the unpublished changes. */
export type PreviewMode = "edit" | "customer";

export function TopBar({ locale, title, status, mode, publishing, publishState = "idle", disabled, onToggleLocale, onModeChange, onPublish, ringPublish, onRingDone, onBack }: {
  locale: Locale;
  title: string;
  status: SaveStatus;
  mode: PreviewMode;
  publishing: boolean;
  /** For the lessons: what the last Publish did. */
  publishState?: "idle" | "publishing" | "published" | "failed";
  disabled: boolean;
  onToggleLocale: () => void;
  onModeChange: (mode: PreviewMode) => void;
  onPublish: () => void;
  ringPublish?: boolean;
  onRingDone?: () => void;
  /** Back to the first screen. */
  onBack?: () => void;
}) {
  const publish = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!ringPublish) return;
    publish.current?.focus();
    const done = () => onRingDone?.();
    document.addEventListener("keydown", done);
    return () => document.removeEventListener("keydown", done);
  }, [ringPublish]);
  const savedText = status === "saving"
    ? pick(locale, "Saving…", "جارٍ الحفظ…")
    : status === "error"
      ? pick(locale, "Not saved yet", "لم يُحفظ بعد")
      : pick(locale, "Saved privately", "تم الحفظ بشكل خاص");
  const subtitle = mode === "customer"
    ? pick(locale, "As customers will see it, with your unpublished changes", "كما سيراها العملاء، مع تعديلاتك غير المنشورة")
    : savedText;
  const modes = [
    { id: "edit" as const, help: "pages.view.edit", Icon: Pencil, label: pick(locale, "Edit", "تعديل"), title: pick(locale, "Edit the page", "تعديل الصفحة") },
    { id: "customer" as const, help: "pages.view.customer", Icon: Eye, label: pick(locale, "Customer view", "عرض العميل"), title: pick(locale, "See the page exactly as customers will", "شاهد الصفحة كما سيراها العملاء تمامًا") },
  ];
  return (
    <header className="flex flex-wrap items-center gap-2 border-b px-3 py-2 md:px-4">
      {onBack && (
        <Button type="button" variant="ghost" size="touch-icon" className="shrink-0" data-help="part.back" aria-label={pick(locale, "Back", "رجوع")} onClick={onBack}>
          <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
      )}
      <div className="grid min-w-0 flex-[1_1_9rem]">
        <h1 dir="auto" className="truncate text-base font-semibold tracking-tight md:text-lg">{title}</h1>
        <p role="status" aria-live="polite" className={cn("truncate text-xs", status === "error" ? "text-destructive" : "text-muted-foreground")}>
          {subtitle}
        </p>
      </div>
      <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="outline" className="min-h-11 shrink-0 px-3" onClick={onToggleLocale} lang={locale === "en" ? "ar" : "en"}>
          {locale === "en" ? "العربية" : "English"}
        </Button>
        <div role="group" data-help="pages.view" aria-label={pick(locale, "Page view", "عرض الصفحة")} className="flex shrink-0 rounded-lg border p-0.5">
          {modes.map(({ id, help, Icon, label, title: hint }) => (
            <Button
              key={id}
              type="button"
              variant={mode === id ? "secondary" : "ghost"}
              className="min-h-10 min-w-10 gap-1.5 px-2.5"
              aria-pressed={mode === id}
              aria-label={hint}
              title={hint}
              data-mode={id}
              data-help={help}
              onClick={() => { if (mode !== id) onModeChange(id); }}
            >
              <Icon aria-hidden="true" />
              <span className="hidden sm:inline">{label}</span>
            </Button>
          ))}
        </div>
        {/* Takes the next tap, over the preview frame too (its own taps never reach this document). */}
        {ringPublish && <div aria-hidden="true" data-testid="publish-ring-catcher" className="fixed inset-0 z-[59]" onClick={onRingDone} />}
        <Button ref={publish} type="button" data-help="pages.publish" data-help-state={publishState} data-ring={ringPublish || undefined}
          className={cn("min-h-11 shrink-0 motion-reduce:transition-none", ringPublish && "relative z-[60] shadow-[0_0_0_6px_var(--background),0_0_0_200vmax_rgb(0_0_0/0.55)]")}
          aria-label={publishing ? publishingText(locale) : pick(locale, "Publish whole page", "نشر الصفحة كاملة")} onClick={() => { onRingDone?.(); onPublish(); }} disabled={disabled || publishing} aria-busy={publishing}>
          {publishing ? <PublishingLabel locale={locale} /> : <>
            <span className="sm:hidden">{pick(locale, "Publish", "نشر")}</span>
            <span className="hidden sm:inline">{pick(locale, "Publish whole page", "نشر الصفحة كاملة")}</span>
          </>}
        </Button>
      </div>
    </header>
  );
}

// Owns the sticky "N of cap selected" counter with its progress bar and the single plan-limit sentence.
// Excludes selection state; the container passes the counts. Copy is English and Arabic.
import { cn } from "@/apps/shared/utils";
import type { Locale } from "../catalog/catalog-model";

export function TrackingProgress({ locale, selected, cap }: { locale: Locale; selected: number; cap: number }) {
  const atCap = cap > 0 && selected >= cap;
  const percent = cap > 0 ? Math.min(100, (selected / cap) * 100) : 0;
  const counter = locale === "en" ? `${selected} of ${cap} selected` : `تم اختيار ${selected} من ${cap}`;
  const limit = cap === 0
    ? (locale === "en" ? "Your plan does not include tracking options." : "خطتك لا تتضمن خيارات التتبع.")
    : (locale === "en" ? "You have reached your plan's limit. Unselect an item to choose another." : "وصلت إلى حد خطتك. ألغِ تحديد عنصر لاختيار آخر.");
  return (
    <div className="sticky top-0 z-10 -mx-1 grid gap-2 bg-background/95 px-1 py-2 backdrop-blur supports-backdrop-filter:bg-background/80">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium" aria-live="polite">{counter}</p>
      </div>
      <div
        role="progressbar"
        aria-label={locale === "en" ? "Tracking limit used" : "حد التتبع المستخدم"}
        aria-valuemin={0}
        aria-valuemax={cap}
        aria-valuenow={selected}
        aria-valuetext={counter}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className={cn("h-full rounded-full transition-[width]", atCap ? "bg-destructive" : "bg-primary")} style={{ width: `${percent}%` }} />
      </div>
      {(atCap || cap === 0) && <p role="alert" className="text-sm text-muted-foreground">{limit}</p>}
    </div>
  );
}

// Owns the one line above the first section of Products that opens the Menu times page: the times' names, or "None, all
// day"; below tier 3, the app's locked note in its place.
import { ChevronLeft, ChevronRight } from "lucide-react";
import { FeatureLock, lockedTier, type PlanFeatureState } from "../../plan-features";
import { isSkip } from "@/workers/phase1-foundation/src/domain/special-menu-change";
import type { CatalogDraft, Locale } from "./catalog-model";

export function MenuTimesLine({ locale, plan, times, onOpen }: { locale: Locale; plan: PlanFeatureState | null | undefined; times: CatalogDraft["menuTimes"]; onOpen: () => void }) {
  if (plan === undefined) return null;
  const tier = lockedTier(plan, "menuTimes");
  if (tier !== null) return <div className="mt-3"><FeatureLock feature="menuTimes" tier={tier} locale={locale} /></div>;
  const names = (times ?? []).filter((time) => !isSkip(time)).map((time) => time.name[locale] || time.name.en || time.name.ar).join(locale === "en" ? ", " : "، ");
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;
  return <button type="button" data-help="catalog.menu-times" onClick={onOpen} className="mt-1 flex min-h-11 w-full items-center gap-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
    <span className="shrink-0 text-sm font-semibold">{locale === "en" ? "Menu times" : "أوقات القائمة"}</span>
    <span className="min-w-0 flex-1 truncate text-end text-sm text-muted-foreground">{names || (locale === "en" ? "None, all day" : "لا يوجد، طوال اليوم")}</span>
    <Next aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
  </button>;
}

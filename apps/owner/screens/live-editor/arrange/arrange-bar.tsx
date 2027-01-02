// Owns what the owner app draws around the pressed page: the line saying what a press does with Done, and the Undo line
// after a move, hide or show.
// Excludes the frame, bar and strips inside the page (the editor bridge) and saving (use-arrange.ts).
import { ChevronLeft } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { PreviewPanel } from "../bridge-messages";
import { TourButton } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import { listTitle } from "../editors/section-editor";
import type { SaveStatus } from "../use-profile-draft";
import type { LastMove } from "./use-arrange";

const PART_NAMES: Record<string, readonly [string, string]> = {
  services: ["Services", "الخدمات"],
  "top-picks": ["Top picks", "الاختيارات المميزة"],
  reviews: ["Reviews", "التقييمات"],
  about: ["About", "نبذة عنا"],
  gallery: ["Gallery", "معرض الصور"],
  "social-links": ["Social links", "روابط التواصل"],
  "opening-hours": ["Opening hours", "ساعات العمل"],
  branches: ["Locations", "الفروع"],
  faq: ["Questions", "الأسئلة"],
  "payment-options": ["Payment options", "طرق الدفع"],
};

export function ArrangeHeader({ locale, panel, emptyMenu, onBack, onProducts }: {
  locale: Locale;
  panel: PreviewPanel;
  /** The menu has no products, so there is nothing on it to press. */
  emptyMenu: boolean;
  onBack: () => void;
  onProducts?: (() => void) | undefined;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const noProducts = panel === "catalog" && emptyMenu;
  const line = panel === "home" ? t("Press a part to move or hide it", "اضغط على أي جزء لتحريكه أو إخفائه")
    : noProducts ? t("No products on your menu yet", "لا توجد منتجات في المنيو بعد")
      : panel === "catalog" ? t("Press a product to change it", "اضغط على أي منتج لتغييره")
        : t("Press a part to change it", "اضغط على أي جزء لتغييره");
  return (
    <header className="flex shrink-0 items-center gap-2 border-b px-3 py-2" data-testid="arrange-header">
      <Button type="button" variant="ghost" size="touch-icon" className="shrink-0" data-help="part.back" aria-label={t("Back", "رجوع")} onClick={onBack}>
        <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
      </Button>
      <div className="grid min-w-0 flex-1">
        <h1 data-help="tour.arrange.line" role="status" aria-live="polite" className="text-sm leading-snug font-semibold text-balance">{line}</h1>
        {noProducts && onProducts && (
          <Button type="button" variant="link" className="h-auto min-h-8 justify-start px-0 underline" onClick={onProducts}>{t("Add products", "أضف منتجات")}</Button>
        )}
      </div>
      <TourButton sub="page-arrange" />
      <Button type="button" data-help="tour.arrange.done" className="min-h-11 shrink-0 px-5 font-semibold" onClick={onBack}>{t("Done", "تم")}</Button>
    </header>
  );
}

/** What the last press did, with Undo, or that the page is not saved yet, whatever changed it. It sits above the bar at the
 *  bottom of the page. */
export function ArrangeToast({ locale, last, status, onUndo, onRetry }: {
  locale: Locale;
  last: LastMove | null;
  status: SaveStatus;
  onUndo: () => void;
  onRetry: () => void;
}) {
  const failed = status === "error";
  if (!last && !failed) return null;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const names = last ? PART_NAMES[last.section] : undefined;
  const part = names ? pick(locale, names[0], names[1]) : last ? listTitle(last.section, locale) : "";
  const done = !last ? "" : last.undone ? t("Undone", "تم التراجع")
    : last.action === "hide" ? t(`${part} is hidden`, `تم إخفاء «${part}»`)
      : last.action === "show" ? t(`${part} is shown`, `تم إظهار «${part}»`)
        : last.action === "move-up" ? t(`${part} moved up`, `تم تحريك «${part}» لأعلى`)
          : t(`${part} moved down`, `تم تحريك «${part}» لأسفل`);
  const action = failed ? { label: t("Try again", "حاول مرة أخرى"), press: onRetry } : !last || last.undone ? null : { label: t("Undo", "تراجع"), press: onUndo };
  return (
    // Keyed by what it says, so each press slides it in again.
    <div key={last ? `${last.section}-${last.action}-${last.undone}` : "unsaved"} className="absolute inset-x-3 bottom-36 z-10 flex min-h-12 animate-in items-center gap-3 rounded-xl bg-foreground px-4 text-sm font-semibold text-background shadow-lg duration-200 fade-in slide-in-from-bottom-2 motion-reduce:animate-none" data-testid="arrange-toast">
      <span role="status" className="min-w-0 flex-1 py-2">{failed ? t("Not saved yet", "لم يُحفظ بعد") : done}</span>
      {action && (
        <button type="button" className="min-h-11 shrink-0 px-1 font-semibold underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring" onClick={action.press}>{action.label}</button>
      )}
    </div>
  );
}

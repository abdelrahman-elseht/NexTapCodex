// The red "Late" badge for an order that waited past the owner's minutes without an answer. Words in English and Arabic;
// `onRed` is for the full-screen red ringing view, where a red badge would vanish. Whether an order is late: late.ts.
import { Badge } from "@/apps/shared/components/ui/badge";

export const lateWord = { en: "Late", ar: "متأخر" } as const;

export function LateBadge({ locale, onRed = false }: { locale: "en" | "ar"; onRed?: boolean }) {
  return <Badge data-testid="late-badge" data-help="tour.order.late" className={onRed ? "bg-white text-red-700" : "bg-red-600 text-white"}>{lateWord[locale]}</Badge>;
}

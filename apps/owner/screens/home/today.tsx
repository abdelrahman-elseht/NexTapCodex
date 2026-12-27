// Owns Home's card for today: the confirmed money, the orders and those still waiting; pressing it opens Order history.
// Without money (nothing confirmed, or unpriced orders) the order count is the big line.
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { money } from "../../order-history/server";
import { pathFor } from "../../ui";
import { ordersText, todayLine, type HomeSummary, type Locale } from "./texts";

export function HomeToday({ businessId, pageId, locale, today }: { businessId: string; pageId: string; locale: Locale; today: NonNullable<HomeSummary["today"]> }) {
  const amounts = Object.entries(today.money);
  return (
    <Link to={pathFor(businessId, pageId, "order-history")} data-help="tour.home.today" data-testid="home-today"
      className="flex min-w-0 items-center justify-between gap-3 rounded-xl border p-4 transition-colors hover:bg-muted/50 active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="grid min-w-0 gap-1">
        <span className="text-3xl font-semibold tracking-tight tabular-nums break-words">
          {amounts.length ? amounts.map(([currency, minor]) => money(minor, currency, locale)).join(" · ") : ordersText(today.orders, locale)}
        </span>
        <span className="text-sm text-muted-foreground">{todayLine(today, amounts.length > 0, locale)}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground rtl:rotate-180" />
    </Link>
  );
}

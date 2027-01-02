// The cashier screen's top line: who is signed in, the café, this phone's label and tables, and whether it will ring.
// The state is a button that opens More, where alerts and the ring are turned on. The "?" at the end shows the page's tour
// (help/topics/counter-tours.ts), or opens Help where there is none or an order waits (cashier-work.tsx).
import { CircleHelp } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { useCounterRing } from "../../counter-ring/store";
import { cn } from "@/apps/shared/utils";
import type { Alerts } from "./use-alerts";

export function CashierHeader({ ar, name, place, label, tables, alerts, onState, onHelp }: { ar: boolean; name?: string | undefined; place?: string | undefined;
  label?: string | null | undefined; tables?: string | null | undefined; /** Absent before a cashier signs in. */ alerts?: Alerts | undefined; onState: () => void; /** Absent before sign-in and in Help. */ onHelp?: (() => void) | undefined }) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const ring = useCounterRing();
  const off = alerts === "off" || alerts === "failed" || alerts === "blocked" || alerts === "ios";
  const state = off ? tr("Alerts off", "التنبيهات متوقفة") : ring.wanted ? tr("Ring on", "الرنين يعمل") : tr("Ring off", "الرنين متوقف");
  return (
    <header className="flex items-center justify-between gap-3 border-b px-4 py-2">
      <div className="min-w-0 py-1">
        <p className="text-base font-semibold break-words">{name ?? tr("Cashier mode", "وضع الكاشير")}</p>
        <p className="text-xs break-words text-muted-foreground">{[tables ? tr(`Tables ${tables}`, `الطاولات ${tables}`) : "", place, label].filter(Boolean).join(" · ")}</p>
      </div>
      {alerts !== undefined && <div className={cn("flex shrink-0 items-center gap-1", onHelp && "-me-3")}>
        <span data-help="tour.counter.ring" className="shrink-0">
        <button type="button" data-testid="ring-state" data-help={ring.wanted && ring.armed ? "counter.ring-on" : undefined} onClick={onState}
          className={cn("flex min-h-11 shrink-0 items-center gap-2 rounded-md px-1 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            off || !ring.wanted ? "text-destructive" : "text-muted-foreground")}>
          <span aria-hidden="true" className={cn("size-2 rounded-full", off || !ring.wanted ? "bg-destructive" : "bg-emerald-600")} />{state}
        </button>
        </span>
        {onHelp && <Button type="button" variant="ghost" size="touch-icon" data-help="tour.counter.help" data-testid="show-page" className="text-muted-foreground" aria-label={tr("Show me this page", "اعرض لي هذه الصفحة")} onClick={onHelp}>
          <CircleHelp aria-hidden="true" className="size-5" /></Button>}
      </div>}
    </header>
  );
}

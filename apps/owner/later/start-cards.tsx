// "Time to start": the booked orders staff should start on now, above whatever page is open, each with one button. A card stays until it is
// pressed on any staff phone, and turns red once its start is well past. Pressing it stops the ring.
import { useState } from "react";
import { AlarmClock } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { orderHeading } from "../screens/order-lines";
import { startBooked, type BookedRow } from "./store";
import { dueLine, lateLine, laterWords } from "./words";

/** Well past its start: the reminder has rung twice. */
export const LATE_AFTER_MS = 5 * 60_000;

export function StartCards({ due, now, ar, onStarted, onTouch }: { due: BookedRow[]; now: number; ar: boolean; onStarted?: (row: BookedRow) => void; /** Any press here: the ring has been heard. */ onTouch?: () => void }) {
  if (!due.length) return null;
  return <section aria-label={laterWords(ar).title} aria-live="assertive" className="mb-3 grid gap-2" data-testid="start-cards" onPointerDown={onTouch}>
    {due.map((row) => <StartCard key={row.id} row={row} now={now} ar={ar} onStarted={onStarted} />)}
  </section>;
}

function StartCard({ row, now, ar, onStarted }: { row: BookedRow; now: number; ar: boolean; onStarted: ((row: BookedRow) => void) | undefined }) {
  const t = laterWords(ar), locale = ar ? "ar" : "en", late = now - row.start >= LATE_AFTER_MS;
  const [error, setError] = useState<string | null>(null);
  const press = async () => {
    setError(null);
    onStarted?.(row);
    setError(await startBooked(row.id!));
  };
  return (
    <article className={cn("nx-rise grid gap-1.5 rounded-2xl border-2 p-4", late ? "border-destructive bg-destructive/5" : "border-foreground bg-amber-50 text-neutral-950")} data-testid="start-card" data-late={late || undefined}>
      <h2 className={cn("flex items-center gap-2 text-xl font-bold", late && "text-destructive")}><AlarmClock aria-hidden="true" className="size-6" />{t.title}</h2>
      <p className="text-base font-semibold break-words"><bdi>{orderHeading(row, locale)}</bdi></p>
      <p className="text-base font-semibold">{dueLine(row.due, now, locale)}</p>
      {/* each item apart (U+2068, U+2069), so an English name keeps its count beside it in an Arabic line */}
      <p className="text-sm break-words">{row.items.map((item) => `\u2068${item.q}× ${item.n}\u2069`).join(ar ? "، " : ", ")}</p>
      {late ? <p className="text-sm font-semibold text-destructive">{lateLine(row.start, now, locale)}</p>
        : <p className="text-sm">{row.mode === "delivery" ? t.onTime : t.readyOnTime}</p>}
      {error && <p role="alert" className="text-sm font-semibold text-destructive">{error === "order_not_booked" ? t.gone : t.notSaved}</p>}
      <Button type="button" size="touch-lg" variant={late ? "destructive" : "default"} className={cn("mt-1 w-full text-base", late && "bg-destructive text-white hover:bg-destructive/90")} data-testid="start-making" onClick={() => void press()}>{t.start}</Button>
    </article>
  );
}

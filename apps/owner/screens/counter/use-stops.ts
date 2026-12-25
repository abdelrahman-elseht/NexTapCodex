// Whether orders are stopped, for the line on Orders and the row in More. Read when a cashier signs in, when the page
// changes, and on return to the app; never on a timer. The card that changes it (order-stops/order-stops-card.tsx) hands
// its answer to `update`, so the row in More follows at once.
import { useEffect, useState } from "react";
import { counterStopsSource } from "../../order-stops/sources";
import { cardView, nextStopEnd, type OrderStopsAnswer } from "../../order-stops/texts";

export function useStops(base: string, onSignedOut: () => void, refreshKey: string) {
  const [answer, setAnswer] = useState<OrderStopsAnswer | null>(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    let current = true;
    const read = () => void counterStopsSource(base, onSignedOut).read().then((reply) => { if (current && "data" in reply && reply.data?.stops) setAnswer(reply.data); }, () => undefined);
    const shown = () => { if (document.visibilityState === "visible") read(); };
    read();
    document.addEventListener("visibilitychange", shown);
    return () => { current = false; document.removeEventListener("visibilitychange", shown); };
  }, [base, refreshKey]);
  // a stop that ends while on screen leaves by the clock
  useEffect(() => {
    const end = answer ? nextStopEnd(answer.stops, Date.now()) : null;
    if (end === null) return;
    const timer = setTimeout(() => setTick((tick) => tick + 1), Math.min(end - Date.now() + 500, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  });
  const view = answer ? cardView(answer, Date.now()) : null;
  const stopped = view?.kind === "lines" ? view.lines.filter((line) => line.stop) : [];
  return { answer, update: setAnswer, shown: Boolean(view && view.kind !== "hidden"), publishFirst: view?.kind === "publish_first", stopped };
}
export type Stops = ReturnType<typeof useStops>;

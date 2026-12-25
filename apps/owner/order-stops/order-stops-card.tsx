// The "Orders now" card on the owner's Home and Pager devices screens and on the cashier phone: one line per order type the
// live page offers, "Turn on" beside a stopped one, and "Stop orders" (stop-sheet.tsx). The state is read when the card
// appears and after a change, never on a timer; a stop that ends while it is on screen turns to Open by the phone's clock.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Frame } from "../ui";
import type { OrderStopsSource } from "./sources";
import { StopSheet } from "./stop-sheet";
import { cardView, copy, nextStopEnd, problemText, savedText, shortState, statusText, typeName,
  type Locale, type OrderStopsAnswer, type StopChange, type StopsProblem } from "./texts";

/** Without `publishHref` (the cashier phone) the card says the owner publishes. `frame` draws it as something other than a
 *  card, with its state in short words (the settings line on the pager devices screen). */
type Props = { locale: Locale; source: OrderStopsSource; publishHref?: string | undefined;
  frame?: (title: string, value: ReactNode, children: ReactNode) => ReactNode };
const card: NonNullable<Props["frame"]> = (title, _value, children) => <Frame title={title}>{children}</Frame>;

export function OrderStopsCard({ locale, source, publishHref, frame = card }: Props) {
  // The source is a new object on every render of the screen; only its key says the place changed.
  const latest = useRef(source);
  latest.current = source;
  const [state, setState] = useState<{ key: string; answer?: OrderStopsAnswer; problem?: StopsProblem } | null>(null);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<StopsProblem | null>(null);
  const [saved, setSaved] = useState<StopChange | null>(null);
  const [, setTick] = useState(0);
  const notice = useRef<HTMLParagraphElement>(null);
  const answer = state?.key === source.key ? state.answer : undefined;

  const read = async () => {
    const key = latest.current.key;
    const reply = await latest.current.read();
    if (latest.current.key !== key) return;
    setState("data" in reply ? { key, answer: reply.data } : { key, problem: reply.problem });
  };
  useEffect(() => { setState(null); setSaved(null); setFailed(null); void read(); }, [source.key]);

  // One timer to the next end; a phone that slept re-checks when the screen comes back. Neither asks the server.
  useEffect(() => {
    if (!answer) return;
    const redraw = () => setTick((value) => value + 1);
    // A stop that ended takes the "stopped" note with it.
    const ended = () => { setSaved(null); redraw(); };
    const end = nextStopEnd(answer.stops, Date.now());
    const timer = end === null ? undefined : window.setTimeout(ended, Math.min(end - Date.now() + 500, 2 ** 31 - 1));
    document.addEventListener("visibilitychange", redraw);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", redraw); };
  });

  // Turn on removes its own button, so focus moves to what was saved; after the sheet it returns to "Stop orders".
  useEffect(() => { if (saved?.action === "resume") notice.current?.focus(); }, [saved]);

  async function change(next: StopChange) {
    setBusy(true); setFailed(null); setSaved(null);
    const reply = await latest.current.change(next);
    if ("data" in reply) {
      setState({ key: latest.current.key, answer: reply.data }); setSheet(false); setSaved(next);
    } else {
      // Someone else changed it at the same moment, or the plan changed: read what is true now.
      if (reply.problem === "conflict" || reply.problem === "refused") await read();
      setFailed(reply.problem);
    }
    setBusy(false);
  }

  if (!state || state.key !== source.key) return null;
  const t = copy[locale];
  if (!answer) {
    if (state.problem === "gone" || state.problem === "refused") return null;
    return (
      <div data-testid="order-stops">
        {frame(t.title, t.notLoaded, (
          <div className="grid justify-items-start gap-3 text-sm">
            <p role="alert">{problemText(state.problem ?? "failed", locale, false)}</p>
            <Button type="button" variant="outline" size="touch" onClick={() => void read()}>{t.retry}</Button>
          </div>
        ))}
      </div>
    );
  }
  const view = cardView(answer, Date.now());
  if (view.kind === "hidden") return null;
  return (
    <div data-testid="order-stops">
      {frame(t.title, shortState(view, locale, answer.booking), (
        view.kind === "publish_first" ? (
          <div className="grid justify-items-start gap-3 text-sm" data-testid="order-stops-publish-first">
            <p>{publishHref ? t.publishFirst : t.ownerPublishes}</p>
            {publishHref && <Button size="touch" variant="outline" nativeButton={false} render={<Link to={publishHref} />}>{t.publish}</Button>}
          </div>
        ) : (
          <div className="grid gap-3">
            <ul className="grid gap-1">
              {view.lines.map(({ type, stop }) => (
                <li key={type} className="flex min-h-11 items-center justify-between gap-3" data-order-type={type} data-stopped={stop ? "yes" : "no"}>
                  <div className="grid min-w-0 gap-0.5 text-sm">
                    <span className="font-medium">{typeName(type, locale, answer.booking)}</span>
                    {stop && <span className="text-destructive">{statusText(stop, locale, answer.timezone)}</span>}
                  </div>
                  {stop ? (
                    <Button type="button" variant="outline" size="touch" className="min-w-16" disabled={busy}
                      aria-label={t.turnOnName(typeName(type, locale, answer.booking))} onClick={() => void change({ action: "resume", type })}>{t.turnOn}</Button>
                  ) : <Badge variant="secondary">{statusText(null, locale, answer.timezone)}</Badge>}
                </li>
              ))}
            </ul>
            {saved && <p ref={notice} tabIndex={-1} role="status" className="text-sm text-muted-foreground">{savedText(saved, locale, answer.booking)}</p>}
            {failed && !sheet && <p role="alert" className="text-sm text-destructive">{problemText(failed, locale, true)}</p>}
            {view.canStop && <>
              <Button type="button" variant="outline" size="touch" className="w-full" disabled={busy}
                onClick={() => { setFailed(null); setSheet(true); }}>{t.stop}</Button>
              <StopSheet open={sheet} onClose={() => { setSheet(false); setFailed(null); }} locale={locale} types={answer.orderTypes} booking={answer.booking}
                busy={busy} error={failed ? problemText(failed, locale, true) : ""} onStop={(next) => void change(next)} />
            </>}
          </div>
        )
      ))}
    </div>
  );
}

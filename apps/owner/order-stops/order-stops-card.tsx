// The "Orders now" card on the owner's Home and Pager devices screens and on the cashier phone: one line per order type the
// live page offers, "Turn on" beside a stopped one, and "Stop orders" (stop-sheet.tsx). The state is read when the card
// appears and after a change, never on a timer; a stop that ends while it is on screen turns to Open by the phone's clock.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Frame } from "../ui";
import type { OrderStopsSource } from "./sources";
import { StopSheet } from "./stop-sheet";
import { cardView, chipName, copy, lateArrivals, lateText, nextStopEnd, problemText, savedText, shortState, statusText, typeName,
  type Locale, type OrderStopsAnswer, type StopChange, type StopsProblem, type StopType } from "./texts";

/** Without `publishHref` (the cashier phone) the card says the owner publishes. `frame` draws it as something other than a
 *  card, with its state in short words (the settings line on the pager devices screen). `switches` is Home's short form:
 *  one button per order type, dark with a tick while open; pressing an open one opens the stop sheet, a stopped one turns on. */
type Props = { locale: Locale; source: OrderStopsSource; publishHref?: string | undefined; variant?: "switches" | undefined;
  frame?: (title: string, value: ReactNode, children: ReactNode, note?: ReactNode) => ReactNode };
const card: NonNullable<Props["frame"]> = (title, _value, children) => <Frame title={title}>{children}</Frame>;

export function OrderStopsCard({ locale, source, publishHref, variant, frame = card }: Props) {
  // The source is a new object on every render of the screen; only its key says the place changed.
  const latest = useRef(source);
  latest.current = source;
  const [state, setState] = useState<{ key: string; answer?: OrderStopsAnswer; problem?: StopsProblem } | null>(null);
  const [sheet, setSheet] = useState<StopType | boolean>(false);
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

  // The line about an order already on its way leaves by itself, without the "stopped" note.
  useEffect(() => {
    const late = answer ? lateArrivals(answer.stops, Date.now()) : null;
    if (!late) return;
    const timer = window.setTimeout(() => setTick((value) => value + 1), Math.max(0, Math.min(late.until - Date.now() + 500, 2 ** 31 - 1)));
    return () => window.clearTimeout(timer);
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
    if (variant === "switches") {
      return (
        <div data-testid="order-stops" data-variant="switches" className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p role="alert">{problemText(state.problem ?? "failed", locale, false)}</p>
          <Button type="button" variant="outline" size="touch" onClick={() => void read()}>{t.retry}</Button>
        </div>
      );
    }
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
  const late = lateArrivals(answer.stops, Date.now());
  const lateLine = late && <p data-testid="order-stops-late" className="text-sm text-muted-foreground">{lateText(late, locale, answer.timezone, answer.booking)}</p>;
  const stopSheet = view.kind === "lines" && view.canStop && (
    <StopSheet open={sheet !== false} initial={typeof sheet === "string" ? sheet : undefined} onClose={() => { setSheet(false); setFailed(null); }} locale={locale}
      types={answer.orderTypes} booking={answer.booking} timezone={answer.timezone} busy={busy} error={failed ? problemText(failed, locale, true) : ""} onStop={(next) => void change(next)} />
  );
  if (variant === "switches") {
    return (
      <div data-testid="order-stops" data-variant="switches" className="grid gap-2">
        {view.kind === "publish_first" ? (
          <div className="grid justify-items-start gap-2 text-sm" data-testid="order-stops-publish-first">
            <p className="text-muted-foreground">{publishHref ? t.publishFirst : t.ownerPublishes}</p>
            {publishHref && <Button size="touch" variant="outline" nativeButton={false} render={<Link to={publishHref} />}>{t.publish}</Button>}
          </div>
        ) : (<>
          <h2 className="text-sm text-muted-foreground">{t.taking}</h2>
          <div className="grid auto-cols-fr grid-flow-col gap-2">
            {view.lines.map(({ type, stop }) => {
              const name = chipName(type, locale, answer.booking);
              return (
                <Button key={type} type="button" size="touch" variant={stop ? "outline" : "default"} className="h-auto min-h-11 min-w-0 gap-1 px-1.5 whitespace-normal"
                  data-order-type={type} data-stopped={stop ? "yes" : "no"} disabled={busy || (!stop && !view.canStop)}
                  aria-label={stop ? t.chipStopped(name, statusText(stop, locale, answer.timezone)) : t.chipOpen(name)}
                  onClick={() => { setFailed(null); if (stop) void change({ action: "resume", type }); else setSheet(type); }}>
                  {!stop && <Check aria-hidden="true" />}{name}
                </Button>
              );
            })}
          </div>
          {view.lines.filter((line) => line.stop).map(({ type, stop }) => (
            <p key={type} className="text-sm text-destructive">{`${chipName(type, locale, answer.booking)}: ${statusText(stop, locale, answer.timezone)}`}</p>
          ))}
          {lateLine}
          <p role="status" className="sr-only">{busy ? t.saving : saved ? savedText(saved, locale, answer.booking) : ""}</p>
          {failed && sheet === false && <p role="alert" className="text-sm text-destructive">{problemText(failed, locale, true)}</p>}
          {stopSheet}
        </>)}
      </div>
    );
  }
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
            {lateLine}
            {saved && <p ref={notice} tabIndex={-1} role="status" className="text-sm text-muted-foreground">{savedText(saved, locale, answer.booking)}</p>}
            {failed && !sheet && <p role="alert" className="text-sm text-destructive">{problemText(failed, locale, true)}</p>}
            {view.canStop && <>
              <Button type="button" variant="outline" size="touch" className="w-full" disabled={busy}
                onClick={() => { setFailed(null); setSheet(true); }}>{t.stop}</Button>
              {stopSheet}
            </>}
          </div>
        )
      ), lateLine)}
    </div>
  );
}

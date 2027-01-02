// "Example orders" on the cashier phone (/owner/help/examples, and /owner/help/example-<case> for one), in its own lazy
// chunk: a list of cases under the names of the tabs, and one case, drawn by the real open order (../orders/) with a made-up
// order (cases.ts) and a yellow label that stays in sight. Its short tour (help/topics/example-tours.ts) starts by itself.
// An example can not be pressed: it is `inert`, and presses made any other way are stopped before they reach a button. That
// nothing is asked, sent or kept as it opens is Place.example (../orders/requests.ts). A real order closes this page
// (../cashier-work.tsx).
import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { startTour } from "../../../help/launcher";
import { EXAMPLE_IDS, exampleScreen, exampleTours, type ExampleId } from "../../../help/topics/example-tours";
import { BackButton, Row } from "../../help/parts";
import { HeldLine } from "../bottom-bar";
import { MadeOrder } from "../orders/made-order";
import { NewOrder } from "../orders/new-order";
import { casesIn, exampleOf, GROUPS } from "./cases";

const LIST = "/owner/help/examples", HOME = "/owner/";
const addressOf = (id: string) => `/owner/help/example-${id}`;
const titleOf = (id: ExampleId) => exampleTours[EXAMPLE_IDS.indexOf(id)]!.title;

export type ExamplesProps = { ar: boolean; /** The case on screen; undefined: the list. */ id: string | undefined; /** Stamps are on. */ stamps: boolean; lateMinutes: number; manager: boolean; pageTitle: string;
  /** The tour's Done on the last part: the case it was about, and a number that changes each time. */ finished: { id: string; n: number } | null };

export default function ExamplesPage({ ar, id, stamps, lateMinutes, manager, pageTitle, finished }: ExamplesProps) {
  const locale = ar ? "ar" : "en", has = { stamps, late: lateMinutes > 0 };
  const navigate = useNavigate(), { key } = useLocation();
  // ticked until this page is left: nothing of it is kept on the phone
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const last = useRef<string | undefined>(undefined);
  if (id) last.current = id;
  // an address opened first has nothing behind it
  const back = () => (key === "default" ? navigate(id ? LIST : HOME, { replace: true }) : navigate(-1));
  const handled = useRef(finished?.n);
  useEffect(() => {
    if (!finished || finished.n === handled.current || finished.id !== id) return;
    handled.current = finished.n;
    setSeen((before) => new Set(before).add(finished.id));
    back();
  }, [finished]);
  const heading = useCallback((node: HTMLHeadingElement | null) => {
    // back from a case: on its row, where the next one is
    const row = last.current && document.querySelector(`[data-example="${last.current}"]`)?.closest("a");
    if (!node) return;
    if (!id && row) { row.focus({ preventScroll: true }); row.scrollIntoView({ block: "center" }); return; }
    window.scrollTo(0, 0);
    node.focus({ preventScroll: true });
  }, [id]);

  if (id) {
    const known = EXAMPLE_IDS.find((one) => one === id);
    if (!known || !GROUPS.some((group) => casesIn(group.id, has).includes(known))) return <Navigate to={LIST} replace />;
    return (
      <section className="grid gap-2" data-testid="example-page">
        <div className="flex items-center gap-3"><BackButton locale={locale} onClick={back} /><h1 ref={heading} tabIndex={-1} className="min-w-0 text-base font-semibold focus:outline-none">{titleOf(known)[locale]}</h1></div>
        {/* above the dimmed page of a tour (help/tour/tour.css), and the bubble stays under it (data-help-top) */}
        <p data-help-top data-testid="example-label" className="sticky top-2 z-[63] justify-self-start rounded-lg bg-amber-200 px-3 py-1 text-sm font-semibold text-amber-950">{ar ? "مثال، ليس طلبًا حقيقيًا" : "Example, not a real order"}</p>
        <OneExample key={`${known} ${locale}`} id={known} ar={ar} stamps={stamps} lateMinutes={lateMinutes} manager={manager} pageTitle={pageTitle} />
      </section>
    );
  }
  return (
    <section className="grid gap-4" data-testid="example-list">
      <BackButton locale={locale} onClick={back} />
      <div className="grid gap-1">
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold tracking-tight focus:outline-none">{ar ? "أمثلة للطلبات" : "Example orders"}</h1>
        <p className="text-sm text-muted-foreground">{ar ? "اضغط على مثال لترى ماذا تضغط ومتى. لا يُرسل أي شيء." : "Press an example to see what to press and when. Nothing is sent."}</p>
      </div>
      {GROUPS.map((group) => {
        const ids = casesIn(group.id, has);
        return ids.length > 0 && <div key={group.id}>
          <h2 className="text-sm font-semibold text-muted-foreground">{group.name[locale]}</h2>
          <ul className="grid" data-example-group={group.id}>{ids.map((one) => (
            <Row key={one} to={addressOf(one)}><span data-example={one} className="flex items-center gap-2">{titleOf(one)[locale]}
              {seen.has(one) && <><Check aria-hidden="true" className="size-4 shrink-0 text-success" data-testid="example-seen" /><span className="sr-only">{ar ? "شاهدته" : "Seen"}</span></>}</span></Row>
          ))}</ul>
        </div>;
      })}
    </section>
  );
}

const stop = (event: SyntheticEvent) => { event.preventDefault(); event.stopPropagation(); };
const nothing = () => undefined;

function OneExample({ id, ar, stamps, lateMinutes, manager, pageTitle }: { id: ExampleId } & Pick<ExamplesProps, "ar" | "stamps" | "lateMinutes" | "manager" | "pageTitle">) {
  // one moment for the whole visit: an example does not grow older
  const [now] = useState(() => Date.now());
  const [{ entry, tab, kept }] = useState(() => exampleOf(id, { ar, now, stamps, lateMinutes }));
  useEffect(() => { startTour(exampleScreen(id)); }, [id]);
  // no address: nothing here belongs to the café's own orders
  const place = { base: "", ar, pageTitle, manager, loyalty: stamps, onSignedOut: nothing, example: { kept } };
  return (
    <div inert data-testid="example-order" onClickCapture={stop} onSubmitCapture={stop} onKeyDownCapture={stop} onPointerDownCapture={stop} onChangeCapture={stop}>
      {tab === "new" ? <NewOrder entry={entry} moved={false} again={0} place={place} now={now} lateMinutes={lateMinutes} onAnswered={nothing} />
        : <MadeOrder entry={entry} again={0} tab={tab} place={place} now={now} onAnswered={nothing} />}
      {entry.hold === "held" && <div className="mt-6"><HeldLine ar={ar} held={{ action: "done", payload: { order: entry.order! } }} onUndo={nothing} /></div>}
    </div>
  );
}

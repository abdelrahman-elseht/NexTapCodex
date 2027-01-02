// Owns the report page's five places and the way between them: plain text tabs that stay at the top, moved with the arrow keys
// too (the ARIA tabs pattern), the summary's rows, and Telegram's Back, which returns to the summary.
import { useEffect, useRef, type KeyboardEvent } from "react";
import type { ReportArea, ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import type { Locale } from "../order-history/sales-copy";
import { Busy, Late, Lost } from "./areas";
import { reportCopy } from "./copy";
import type { Ideas } from "./ideas";
import { sameAsLost } from "./ideas";
import type { Period, View } from "./numbers";
import { ring } from "./press";
import { Sales } from "./sales";
import { Suggestion, ToLost } from "./suggestion";
import { Summary } from "./summary";
import { onBack } from "./telegram";

export type Place = "summary" | ReportArea;
export const PLACES: readonly Place[] = ["summary", "sales", "lost", "late", "hours"];
type Shown = { answer: ReportPageAnswer; view: View; ideas: Ideas; locale: Locale; place: Place; onPlace: (place: Place) => void; onPeriod: (period: Period) => void; onLocale: () => void };

export function Places({ answer, view, ideas, locale, place, onPlace, onPeriod, onLocale }: Shown) {
  const t = reportCopy[locale], row = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null);
  const last = useRef(place), toIdea = useRef(false), away = place !== "summary";
  useEffect(() => away ? onBack(() => onPlace("summary")) : undefined, [away, onPlace]);
  useEffect(() => {
    if (last.current === place) return;
    last.current = place;
    window.scrollTo(0, 0);
    // what was pressed inside the page is gone with its place, so the keyboard goes on from the new one
    if (!row.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
    if (toIdea.current) document.querySelector("[data-report-idea]")?.scrollIntoView({ block: "center" });
    toIdea.current = false;
  }, [place]);
  const onKeyDown = (event: KeyboardEvent) => {
    const along = locale === "ar" ? "ArrowLeft" : "ArrowRight", back = locale === "ar" ? "ArrowRight" : "ArrowLeft", at = PLACES.indexOf(place), end = PLACES.length - 1;
    const to = event.key === along ? (at === end ? 0 : at + 1) : event.key === back ? (at ? at - 1 : end) : event.key === "Home" ? 0 : event.key === "End" ? end : null;
    if (to === null) return;
    event.preventDefault();
    (row.current?.children[to] as HTMLElement | undefined)?.focus();
    onPlace(PLACES[to]!);
  };
  const idea = place === "summary" ? null : ideas[place];
  return (
    <>
      <div ref={row} role="tablist" aria-label={t.places} onKeyDown={onKeyDown} className="sticky top-0 z-10 -mx-5 flex justify-between border-b bg-background px-5 @max-3xs:static @max-3xs:flex-wrap @max-3xs:justify-start @max-3xs:gap-x-5">
        {PLACES.map((each) => (
          <button key={each} type="button" role="tab" id={`tab-${each}`} aria-selected={each === place} aria-controls="report-place" tabIndex={each === place ? 0 : -1} onClick={() => onPlace(each)}
            className={`-mb-px min-h-11.5 min-w-11 @max-3xs:min-w-0 border-b-3 whitespace-nowrap ${ring} ${each === place ? "border-foreground font-semibold" : "border-transparent text-foreground/65"}`}>{t[each]}</button>
        ))}
      </div>
      <div ref={panel} role="tabpanel" id="report-place" tabIndex={0} aria-labelledby={`tab-${place}`} className={`rounded-sm ${ring}`} data-report-place={place}>
        {place === "summary" ? <Summary answer={answer} view={view} locale={locale} onPlace={onPlace} onLocale={onLocale} />
          : place === "sales" ? <Sales key={view.period} answer={answer} view={view} locale={locale} onPeriod={onPeriod} />
          : place === "lost" ? <Lost key={view.period} view={view} locale={locale} /> : place === "late" ? <Late key={view.period} view={view} locale={locale} /> : <Busy key={view.period} view={view} locale={locale} />}
        {place === "late" && sameAsLost(ideas) ? <ToLost idea={ideas.lost!} locale={locale} onOpen={() => { toIdea.current = true; onPlace("lost"); }} /> : idea && <Suggestion idea={idea} locale={locale} />}
      </div>
    </>
  );
}

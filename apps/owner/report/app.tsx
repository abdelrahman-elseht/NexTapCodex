// Owns the report page a café owner opens from Telegram: it reads once, says what happened when it cannot, and shows the chosen
// days: the summary and four areas (places.tsx), or a clear sentence when they have nothing to show. Numbers: numbers.ts.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { adviceCopy } from "../order-history/advice/copy";
import type { Locale } from "../order-history/sales-copy";
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { Fake } from "./areas";
import { date, reportCopy } from "./copy";
import { ideasOf } from "./ideas";
import { MoneyBars } from "./money-bars";
import { dayList, emptyOf, firstPeriod, isRange, tooOld, viewOf, type Period, type View } from "./numbers";
import { Places, type Place } from "./places";
import { answer as answerText, Press, quiet } from "./press";
import { readReport, type Loaded, type Refusal } from "./read";
import { Coming, Language } from "./summary";
import { firstLocale, openOwnerApp } from "./telegram";
import { Top } from "./top";

export function ReportApp() {
  const [locale, setLocale] = useState<Locale>(firstLocale);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const read = useCallback(() => { setLoaded(null); void readReport().then(setLoaded); }, []);
  useEffect(() => { void readReport().then(setLoaded); }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    document.title = reportCopy[locale].title;
  }, [locale]);
  return (
    <main className="@container mx-auto max-w-lg px-5 pb-8">
      {!loaded ? <Loading locale={locale} /> : "refused" in loaded ? <Refused why={loaded.refused} locale={locale} onRetry={read} />
        : <Report answer={loaded.answer} locale={locale} onLocale={() => setLocale(locale === "ar" ? "en" : "ar")} />}
    </main>
  );
}

function Report({ answer, locale, onLocale }: { answer: ReportPageAnswer; locale: Locale; onLocale: () => void }) {
  const [period, setPeriod] = useState<Period>(() => firstPeriod(answer, window.location.search));
  const [old, setOld] = useState(() => tooOld(answer, window.location.search));
  const choose = (next: Period) => { setOld(false); setPeriod(next); };
  const view = useMemo(() => viewOf(answer, period, locale), [answer, period, locale]);
  const ideas = useMemo(() => ideasOf(answer, view, locale), [answer, view, locale]);
  const [place, setPlace] = useState<Place>("summary");
  const empty = emptyOf(answer, view);
  const unread = (answer.failed ?? []).filter((day) => isRange(period) ? day >= (view.days[0]?.day ?? "") : day === period);
  return (
    <>
      <Top name={answer.cafe[locale]} period={empty === "new" ? null : period} days={dayList(answer)} today={answer.sales.today} locale={locale} onPeriod={choose} />
      {empty !== "new" && old && <p className={`pb-3 ${quiet}`} data-report-too-old>{reportCopy[locale].tooOld}</p>}
      {unread.length > 0 && <p role="alert" className="pb-3 text-destructive">{adviceCopy[locale].daysMissing(unread.map((day) => date(day, locale)).join(locale === "ar" ? "، " : ", "))}</p>}
      {empty ? <>{empty === "new" ? <><NewCafe locale={locale} /><Coming view={view} locale={locale} /></> : <Empty why={empty} answer={answer} view={view} locale={locale} onPeriod={choose} />}<Language locale={locale} onLocale={onLocale} /></>
        : <Places answer={answer} view={view} ideas={ideas} locale={locale} place={place} onPlace={setPlace} onPeriod={choose} onLocale={onLocale} />}
    </>
  );
}

/** Days with no order: why, then what still matters, and the other days to open. */
function Empty({ why, answer, view, locale, onPeriod }: { why: "range" | "today" | "closed" | "none"; answer: ReportPageAnswer; view: View; locale: Locale; onPeriod: (period: Period) => void }) {
  const t = reportCopy[locale];
  const help = why === "closed" ? t.closedDay : why === "none" && view.quiet?.by === "hours" ? t.openDay(view.quiet.open) : "";
  return (
    <section data-report-empty={why}>
      <h2 className={answerText}>{t.empty[why]}</h2>
      {help && <p className="mt-3">{help}</p>}
      <Fake view={view} locale={locale} />
      <MoneyBars key={view.period} answer={answer} view={view} locale={locale} onPeriod={onPeriod} />
      <Coming view={view} locale={locale} />
    </section>
  );
}

/** A café with no order yet: what the page will show, and when. */
function NewCafe({ locale }: { locale: Locale }) {
  const t = reportCopy[locale];
  return (
    <section data-report-empty="new">
      <h2 className={answerText}>{t.newCafe}</h2>
      <p className="mt-3">{t.newCafeHelp}</p>
      <ul className="mt-6 grid gap-5">{t.newCafeRows.map(([when, what]) => <li key={when}><p className={quiet}>{when}</p><p className="font-semibold">{what}</p></li>)}</ul>
    </section>
  );
}

function Loading({ locale }: { locale: Locale }) {
  return (
    <div role="status" aria-label={reportCopy[locale].loading} className="grid gap-5 pt-4 motion-safe:animate-pulse">
      {["h-6", "h-6", "mt-3 h-5 w-1/3", "h-14 w-3/4", "mt-3 h-12", "h-12", "h-12", "h-12"].map((shape, at) => <div key={at} className={`rounded-lg bg-muted ${shape}`} />)}
    </div>
  );
}

function Refused({ why, locale, onRetry }: { why: Refusal; locale: Locale; onRetry: () => void }) {
  const t = reportCopy[locale];
  const button: ReactNode = why === "failed" || why === "offline" || why === "busy" ? <Press className="mt-5" onClick={onRetry}>{t.retry}</Press>
    : why === "denied" ? <Press className="mt-5" onClick={() => openOwnerApp("/owner/")}>{t.openApp}</Press> : null;
  return (
    <section role="alert" className="py-16">
      <h1 className="text-2xl font-semibold">{t[why]}</h1>
      <p className="mt-2">{t[`${why}Help`]}</p>
      {button}
    </section>
  );
}

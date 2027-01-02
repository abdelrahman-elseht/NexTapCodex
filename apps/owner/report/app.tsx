// Owns the report page a café owner opens from Telegram: it reads once, says what happened when it cannot, and shows the chosen
// days: their money and four tabs (tabs.tsx), or a clear sentence when they have nothing to show. Numbers: numbers.ts.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { adviceCopy } from "../order-history/advice/copy";
import type { Locale } from "../order-history/sales-copy";
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { todoOf, Top, type Todo } from "./advice";
import { date, reportCopy } from "./copy";
import { dayList, emptyOf, firstPeriod, isRange, tooOld, viewOf, type Period, type View } from "./numbers";
import { Press } from "./press";
import { readReport, type Loaded, type Refusal } from "./read";
import { Coming, MoneyBars } from "./sales-tab";
import { Fake } from "./sections";
import { Tabs } from "./tabs";
import { firstLocale, openOwnerApp } from "./telegram";
import { CafeLine, Days, MoneyTop } from "./top";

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
    <main className="@container mx-auto max-w-lg px-4 pt-1 pb-8">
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
  const todo = useMemo(() => todoOf(answer, view.currency, locale), [answer, view.currency, locale]);
  const empty = emptyOf(answer, view);
  const unread = (answer.failed ?? []).filter((day) => isRange(period) ? day >= (view.days[0]?.day ?? "") : day === period);
  return (
    <>
      <CafeLine name={answer.cafe[locale]} locale={locale} onLocale={onLocale} />
      {empty !== "new" && <Days period={period} days={dayList(answer)} today={answer.sales.today} locale={locale} onPeriod={choose} />}
      {empty !== "new" && old && <p className="mb-2 text-center text-sm text-muted-foreground" data-report-too-old>{reportCopy[locale].tooOld}</p>}
      {unread.length > 0 && <p role="alert" className="my-2 text-sm text-destructive">{adviceCopy[locale].daysMissing(unread.map((day) => date(day, locale)).join(locale === "ar" ? "، " : ", "))}</p>}
      {empty === "new" ? <><NewCafe locale={locale} /><Coming view={view} locale={locale} /></>
        : empty ? <Empty why={empty} answer={answer} view={view} todo={todo} locale={locale} onPeriod={choose} />
        : (
          <>
            <MoneyTop view={view} locale={locale} />
            <Tabs answer={answer} view={view} todo={todo} locale={locale} onPeriod={choose} />
          </>
        )}
    </>
  );
}

/** Days with no order: why, then what still matters, and the other days to open. */
function Empty({ why, answer, view, todo, locale, onPeriod }: { why: "range" | "today" | "closed" | "none"; answer: ReportPageAnswer; view: View; todo: Todo; locale: Locale; onPeriod: (period: Period) => void }) {
  const t = reportCopy[locale];
  const help = why === "closed" ? t.closedDay : why === "none" && view.quiet?.by === "hours" ? t.openDay(view.quiet.open) : "";
  return (
    <>
      <section className="pt-3 pb-5" data-report-empty={why}>
        <p className="text-xl font-semibold">{t.empty[why]}</p>
        {help && <p className="mt-1 text-sm text-muted-foreground">{help}</p>}
        <Fake view={view} locale={locale} />
      </section>
      <Top answer={answer} view={view} todo={todo} locale={locale} />
      <Coming view={view} locale={locale} />
      <MoneyBars answer={answer} view={view} locale={locale} onPeriod={onPeriod} />
    </>
  );
}

/** A café with no order yet: what the page will show, and when. */
function NewCafe({ locale }: { locale: Locale }) {
  const t = reportCopy[locale];
  return (
    <section className="py-8" data-report-empty="new">
      <p className="text-xl font-semibold">{t.newCafe}</p>
      <p className="mt-1 text-muted-foreground">{t.newCafeHelp}</p>
      <ul className="mt-5 grid gap-4">{t.newCafeRows.map(([when, what]) => <li key={when}><p className="text-sm text-muted-foreground">{when}</p><p className="font-medium">{what}</p></li>)}</ul>
    </section>
  );
}

function Loading({ locale }: { locale: Locale }) {
  return (
    <div role="status" aria-label={reportCopy[locale].loading} className="grid gap-3 pt-3 motion-safe:animate-pulse">
      {["h-5 w-1/3", "h-11", "h-11 w-2/3 justify-self-center", "h-10 w-1/2", "h-44 rounded-xl", "h-14", "h-14", "h-14"].map((shape, at) => <div key={at} className={`rounded-lg bg-muted ${shape}`} />)}
    </div>
  );
}

function Refused({ why, locale, onRetry }: { why: Refusal; locale: Locale; onRetry: () => void }) {
  const t = reportCopy[locale];
  const button: ReactNode = why === "failed" || why === "offline" || why === "busy" ? <Press strong className="mt-4 w-full" onClick={onRetry}>{t.retry}</Press>
    : why === "denied" ? <Press strong className="mt-4 w-full" onClick={() => openOwnerApp("/owner/")}>{t.openApp}</Press> : null;
  return (
    <section role="alert" className="py-16">
      <h1 className="text-xl font-semibold">{t[why]}</h1>
      <p className="mt-1 text-muted-foreground">{t[`${why}Help`]}</p>
      {button}
    </section>
  );
}

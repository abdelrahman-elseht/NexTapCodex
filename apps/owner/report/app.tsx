// Owns the report page a café owner opens from Telegram: it reads once, says what happened when it cannot, and shows the chosen
// days in one of two looks (?look=a|b in dev, until one is chosen). Numbers: numbers.ts. Topics: sections.tsx.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { adviceCopy } from "../order-history/advice/copy";
import type { Locale } from "../order-history/sales-copy";
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { TodoBlock, todoOf } from "./advice";
import { date, reportCopy } from "./copy";
import { LookA } from "./look-a";
import { LookB } from "./look-b";
import { dayList, firstPeriod, isRange, viewOf, type Period } from "./numbers";
import { Press } from "./press";
import { readReport, type Loaded, type Refusal } from "./read";
import { firstLocale, openOwnerApp } from "./telegram";
import { CafeLine, Days, MoneyTop } from "./top";

const look = import.meta.env.DEV && new URLSearchParams(window.location.search).get("look") === "b" ? "b" : "a";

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
    <main className="mx-auto max-w-lg px-4 pt-1 pb-8">
      {!loaded ? <Loading locale={locale} /> : "refused" in loaded ? <Refused why={loaded.refused} locale={locale} onRetry={read} />
        : <Report answer={loaded.answer} locale={locale} onLocale={() => setLocale(locale === "ar" ? "en" : "ar")} />}
    </main>
  );
}

function Report({ answer, locale, onLocale }: { answer: ReportPageAnswer; locale: Locale; onLocale: () => void }) {
  const t = reportCopy[locale];
  const [period, setPeriod] = useState<Period>(() => firstPeriod(answer, window.location.search));
  const view = useMemo(() => viewOf(answer, period, locale), [answer, period, locale]);
  const todo = useMemo(() => todoOf(answer, view.currency, locale), [answer, view.currency, locale]);
  const Look = look === "b" ? LookB : LookA;
  const some = view.sum.orders > 0 || view.lost.orders > 0;
  const unread = (answer.failed ?? []).filter((day) => isRange(period) ? day >= (view.days[0]?.day ?? "") : day === period);
  return (
    <>
      <CafeLine name={answer.cafe[locale]} locale={locale} onLocale={onLocale} />
      <Days period={period} days={dayList(answer)} today={answer.sales.today} locale={locale} onPeriod={setPeriod} />
      {unread.length > 0 && <p role="alert" className="my-2 text-sm text-destructive">{adviceCopy[locale].daysMissing(unread.map((day) => date(day, locale)).join(locale === "ar" ? "، " : ", "))}</p>}
      {some ? (
        <>
          <MoneyTop view={view} locale={locale} />
          <Look answer={answer} view={view} todo={todo} locale={locale} onPeriod={setPeriod} />
        </>
      ) : (
        <>
          <p className="py-4 text-lg font-semibold">{isRange(period) ? t.noOrdersRange : t.noOrders}</p>
          {todo.first && <TodoBlock answer={answer} advice={todo.first} locale={locale} first />}
        </>
      )}
    </>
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
  const button: ReactNode = why === "failed" || why === "busy" ? <Press strong className="mt-4 w-full" onClick={onRetry}>{t.retry}</Press>
    : why === "denied" ? <Press strong className="mt-4 w-full" onClick={() => openOwnerApp("/owner/")}>{t.openApp}</Press> : null;
  return (
    <section role="alert" className="py-16">
      <h1 className="text-xl font-semibold">{t[why]}</h1>
      <p className="mt-1 text-muted-foreground">{t[`${why}Help`]}</p>
      {button}
    </section>
  );
}

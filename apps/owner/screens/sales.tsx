// Owner screen "Sales", the second view of Order history (docs/specs/ui-refactor/SALES_SCREEN.md): a range and a week day,
// money, orders and the change, money by day, the week's busy times, and rows that each open their own part. The open part
// is in the address (#sales/items), so the phone's Back button closes it. Numbers come from ../order-history/sales.ts; one
// read holds every range but "All", which is read when it is first pressed. "Page presses" (#sales/presses) is the one part
// that is not about orders: ../order-history/presses.tsx reads it, so it opens with no orders at all. The answer itself says
// what the plan has: without Pro it is a short one (ShortSalesPage), and a plan with no live orders is refused (FeatureLock).
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { EmptyState, LoadingState } from "@/apps/shared/data-state";
import type { ContextProps } from "../types";
import { arabicNames, bestWeekday, busiestSquare, cell, activeSteps, daysIn, isShort, itemMoneyBefore, lostCompared, moneyBars, moneySum, SALES_RANGES, soldIn, summarise, summaryBefore,
  SLOT_HOURS, WEEK, type SalesAnswer, type SalesData, type SalesRange, type ServerSalesDay, type Summary } from "../order-history/sales";
import { loadSales } from "../order-history/sales-read";
import { amounts, dayNames, hour, longDate, monthName, salesCopy, type Locale, type SalesCopy } from "../order-history/sales-copy";
import { money } from "../order-history/sales-money";
import { Answer, Bars, HourScale, Line, slotEnd, WeekGrid } from "../order-history/sales-charts";
import { HowPart, ItemPart, ItemsPart, LostPart, mostKind, OffersPart, ShortSalesPage } from "../order-history/sales-parts";
import RegularsPart from "../order-history/sales-regulars";
import { planRefused } from "../order-history/server";
import { defaultFeatureTiers, FeatureLock, lockedTier, ProLock, usePlanFeatures } from "../plan-features";
import { TONE_TEXT } from "../order-history/change";
import { Compared } from "../order-history/sales-compared";
import { adviceCopy } from "../order-history/advice/copy";
import AdvicePage, { ADVICE_VIEWS } from "../order-history/advice/page";
import { pathFor } from "../ui";
import { offerHash } from "./live-editor/editors/offer-start";
import PagePresses, { pressesCopy } from "../order-history/presses";

/** A read this young is used again when the page is shown again. */
const FRESH_MS = 60_000;
const DATES = 8, TOP = 3, SOLD = 8;
export type SalesCache = MutableRefObject<Map<string, { at: number; data: SalesAnswer }>>;

export default function Sales({ businessId, pageId, locale, cache, presses }: ContextProps & { cache: SalesCache; presses: boolean }) {
  const t = salesCopy[locale];
  const [range, setRange] = useState<SalesRange>("30");
  const [weekday, setWeekday] = useState<number | null>(null);
  /** The owner chose the days. Until then Regular customers covers all the days it can, as it does without Pro. */
  const [picked, setPicked] = useState(false);
  const all = range === "all";
  const key = `${pageId}${all ? "|all" : ""}`;
  const [loaded, setLoaded] = useState<{ key: string; data: SalesAnswer } | null>(() => cache.current.has(key) ? { key, data: cache.current.get(key)!.data } : null);
  const [failed, setFailed] = useState(false);
  /** The plan has no sales to read (tier 1). */
  const [refused, setRefused] = useState(false);
  // the app has read it already; it only names the tier on the row, the answers decide what shows
  const regularsTier = lockedTier(usePlanFeatures(businessId), "regulars");
  const wanted = useRef(key);
  wanted.current = key;
  const { hash, state } = useLocation();
  const [, part = "", ...rest] = hash.slice(1).split("/");
  // the presses are not about orders, so no orders are read for them
  const reads = part !== "presses";

  const read = useCallback(async (force = false) => {
    const kept = cache.current.get(key);
    if (kept) setLoaded({ key, data: kept.data });
    if (!force && kept && Date.now() - kept.at < FRESH_MS) return;
    setFailed(false);
    try {
      const data = await loadSales(businessId, pageId, all);
      cache.current.set(key, { at: Date.now(), data });
      if (wanted.current === key) { setRefused(false); setLoaded({ key, data }); }
    } catch (error) {
      if (wanted.current !== key) return;
      if (planRefused(error)) { cache.current.clear(); setLoaded(null); setRefused(true); } else setFailed(true);
    }
  }, [businessId, pageId, all, key, cache]);
  useEffect(() => { setFailed(false); if (reads) void read(); }, [read, reads]);
  useEffect(() => {
    const seen = () => { if (reads && document.visibilityState === "visible") void read(); };
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [read, reads]);

  const navigate = useNavigate();
  let itemKey = "";
  try { itemKey = decodeURIComponent(rest.join("/")); } catch { /* a broken address shows the list */ }
  const open = (next: string) => navigate({ hash: `sales/${next}` }, { state: { fromSales: true } });
  const back = (to: string) => (state as { fromSales?: boolean } | null)?.fromSales ? navigate(-1) : navigate({ hash: to }, { replace: true });
  useEffect(() => { window.scrollTo?.(0, 0); }, [part, itemKey]);

  // another branch's numbers are never shown while this one loads
  const answer = loaded && loaded.key.split("|")[0] === pageId ? loaded.data : null;
  const short = answer && isShort(answer) ? answer : null;
  const data = useMemo(() => !answer || isShort(answer) ? null : locale === "ar" ? arabicNames(answer) : answer, [answer, locale]);
  const stale = loaded?.key !== key;
  const days = useMemo(() => data ? daysIn(data, range, weekday) : [], [data, range, weekday]);
  const sum = useMemo(() => summarise(days, data?.today ?? ""), [days, data]);
  const currency = useMemo(() => data?.days.flatMap((day) => Object.keys(day.sales?.total ?? {}))[0] ?? "EGP", [data]);

  const error = failed && (
    <div role="alert" className="my-3 grid justify-items-start gap-2">
      <p className="text-sm text-destructive">{t.failed}</p>
      <Button type="button" variant="outline" onClick={() => void read(true)}>{t.retry}</Button>
    </div>
  );
  if (part === "presses") {
    return (
      <section data-sales-part={part}>
        <button type="button" className="min-h-11 text-sm text-muted-foreground" onClick={() => back("sales")}>
          <span aria-hidden="true">‹</span> {t.sales}
        </button>
        <h2 className="mb-3 text-2xl font-semibold tracking-tight">{pressesCopy[locale].title}</h2>
        <div data-help="tour.sales.presses"><PagePresses businessId={businessId} pageId={pageId} locale={locale} /></div>
      </section>
    );
  }
  // the last row of Sales, there with no orders too and when the orders cannot be read
  const pressesLine = presses ? <Line name={pressesCopy[locale].title} under={pressesCopy[locale].under} onPress={() => open("presses")} /> : null;
  const alone = pressesLine && <ul className="mt-6 border-t">{pressesLine}</ul>;
  const partNames: Record<string, string> = { items: t.items, offers: t.offers, lost: t.lost, how: t.how, regulars: t.regulars };
  const regularsRow = <Line name={t.regulars} under={t.regularsLine} value={regularsTier === null ? undefined : <span className="text-sm">{t.tier(regularsTier)}</span>} onPress={() => open("regulars")} />;
  if (refused || short) {
    const lock = refused ? <FeatureLock feature="cashierRing" tier={defaultFeatureTiers.cashierRing} locale={locale} /> : <ProLock feature="fullSales" locale={locale} />;
    if (part) return (
      <section data-sales-part={part}>
        <button type="button" className="min-h-11 text-sm text-muted-foreground" onClick={() => back("sales")}>
          <span aria-hidden="true">‹</span> {t.sales}
        </button>
        <h2 className="mb-3 text-2xl font-semibold tracking-tight">{part === "todo" ? adviceCopy[locale].title : partNames[part] ?? (part === "item" ? t.items : t.sales)}</h2>
        {part === "regulars" && short ? <RegularsPart businessId={businessId} pageId={pageId} range="all" today={short.today} weekday={null} currency="EGP" locale={locale} /> : lock}
      </section>
    );
    return short ? <>{error}<ShortSalesPage sales={short} locale={locale}>{regularsRow}{pressesLine}</ShortSalesPage></> : <>{lock}{alone}</>;
  }
  if (!data) return error ? <>{error}{alone}</> : <LoadingState />;

  if (part === "todo") {
    const view = ADVICE_VIEWS.find((each) => each === itemKey) ?? "";
    const words = adviceCopy[locale];
    return (
      <section data-sales-part="todo">
        <button type="button" className="min-h-11 text-sm text-muted-foreground" onClick={() => back(view ? "sales/todo" : "sales")}>
          <span aria-hidden="true">‹</span> {view ? words.title : t.sales}
        </button>
        <h2 className="mb-1 text-2xl font-semibold tracking-tight">{view ? { orders: words.neverTitle, message: words.stoppedTitle, once: words.onceTitle, busy: words.busyPage, unsold: words.unsoldTitle }[view] : words.title}</h2>
        {error}
        {/* the offers window is in the page editor, which opens it from the address */}
        <AdvicePage businessId={businessId} pageId={pageId} locale={locale} data={data} currency={currency} view={view}
          onOpen={(next) => open(`todo/${next}`)} onOffers={(start) => navigate(`${pathFor(businessId, pageId, "pages")}${offerHash(start)}`)}
          onPhones={() => navigate(pathFor(businessId, pageId, "pager-devices"))}
          onItem={(key) => { setRange("30"); setWeekday(null); open(`item/${encodeURIComponent(key)}`); }} />
      </section>
    );
  }
  if (part) {
    const title = part === "item" ? sum.items.get(itemKey)?.name ?? t.items
      : partNames[part] ?? t.sales;
    const before = part === "item" ? itemMoneyBefore(data, range, weekday, itemKey) : null;
    const itemsBefore = part === "items" && (range === "7" || range === "30") ? summaryBefore(data, range, weekday) : null;
    const itemNow = sum.items.get(itemKey)?.minor ?? 0;
    return (
      <section data-sales-part={part}>
        <button type="button" className="min-h-11 text-sm text-muted-foreground" onClick={() => back(part === "item" ? "sales/items" : "sales")}>
          <span aria-hidden="true">‹</span> {part === "item" ? t.items : t.sales}
        </button>
        <h2 className="mb-3 text-2xl font-semibold tracking-tight" dir="auto">{title}</h2>
        {error}
        {part === "items" && <ItemsPart sum={sum} currency={currency} locale={locale} menu={data.menu} showNever={range !== "today"} onItem={(next) => open(`item/${encodeURIComponent(next)}`)}
          before={itemsBefore} compared={range === "7" || range === "30" ? range : null} />}
        {part === "item" && <ItemPart sum={sum} currency={currency} locale={locale} itemKey={itemKey} changed={before && before > 0 ? Math.round((itemNow - before) / before * 100) : null} />}
        {part === "offers" && <OffersPart sum={sum} currency={currency} locale={locale} />}
        {part === "lost" && <LostPart sum={sum} currency={currency} locale={locale} compared={lostCompared(data, range, weekday)} />}
        {part === "how" && <HowPart sum={sum} currency={currency} locale={locale} />}
        {part === "regulars" && <RegularsPart businessId={businessId} pageId={pageId} range={picked ? range : "all"} today={data.today} weekday={weekday} currency={currency} locale={locale} />}
      </section>
    );
  }

  if (!data.since && !data.days.some((day) => day.orders > 0)) return <>{error}<EmptyState title={t.empty} description={t.emptyBody} />{alone}</>;

  const compared = range === "7" || range === "30" ? range : null;
  const before = compared ? summaryBefore(data, range, weekday) : null;
  const average = sum.priced ? amounts(Object.fromEntries(Object.entries(sum.money).map(([code, minor]) => [code, Math.round(minor / sum.priced)])), currency, locale) : "";
  const some = days.some((day) => day.orders > 0);
  // the days the headline counts and the list shows: any day an order came, one with none confirmed included
  const counted = days.filter((day) => day.orders > 0);
  // today is not over, so it is left out of the usual day when there are earlier ones; a day with no money on record too
  const withMoney = counted.filter((day) => day.sales);
  const whole = withMoney.filter((day) => day.day < data.today);
  const usualDays = whole.length ? whole : withMoney;
  const usual = usualDays.length ? Math.round(usualDays.reduce((total, day) => total + moneySum(day.sales?.total ?? {}), 0) / usualDays.length) : 0;

  return (
    <section data-sales-part="">
      <ul className="mb-3"><Line name={adviceCopy[locale].title} under={adviceCopy[locale].rowUnder} onPress={() => open("todo")} /></ul>
      <div className="grid grid-cols-4 gap-2" role="group" aria-label={t.rangeLabel} data-help="tour.orders.range">
        {SALES_RANGES.map((each) => (
          <Button key={each} type="button" className="h-11 px-1" variant={range === each ? "default" : "secondary"} aria-pressed={range === each} onClick={() => { setRange(each); setPicked(true); }}>{t.ranges[each]}</Button>
        ))}
      </div>
      {/* Arabic day names are whole words, so they take two rows of four; the English short ones fit in one. */}
      <div className={`mt-2 grid ${locale === "ar" ? "grid-cols-4 gap-2" : "grid-cols-[1.3fr_repeat(7,minmax(0,1fr))] gap-1"}`} role="group" aria-label={t.weekLabel}>
        {[null, ...WEEK].map((day) => (
          <Button key={day ?? "all"} type="button" className={`h-11 min-w-0 px-0 ${locale === "ar" ? "" : "text-xs"}`} variant={weekday === day ? "default" : "secondary"} aria-pressed={weekday === day} onClick={() => { setWeekday(day); setPicked(true); }}>
            {day === null ? t.all : dayNames[locale].button[day]}
          </Button>
        ))}
      </div>
      {error}
      {stale ? <>{!failed && <div className="mt-4"><LoadingState /></div>}{alone}</> : !some ? (
        <><p className="py-6 text-sm text-muted-foreground">{weekday === null ? t.emptyRange : t.emptyWeekday(weekday)}</p>{alone}</>
      ) : (
        <>
          <div className="mt-5">
            <p className="text-4xl font-semibold tracking-tight tabular-nums">{amounts(sum.money, currency, locale)}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {[weekday === null ? "" : t.weekdays(weekday, counted.length), t.confirmed(sum.orders), weekday === null && average ? t.average(average, sum.unpriced > 0) : ""].filter(Boolean).join(" · ")}
            </p>
            {weekday !== null && usual > 0 && <p className="text-sm text-muted-foreground">{t.usual(money(usual, currency, locale), weekday)}</p>}
            {compared && before && <Compared sum={sum} before={before} range={compared} currency={currency} locale={locale} />}
            {sum.unpriced > 0 && <p className="text-sm text-muted-foreground">{t.unpriced(sum.unpriced)}</p>}
          </div>
          {/* a new range or day starts with nothing pressed */}
          {weekday === null && range !== "today"
            ? <WholeWeek key={range} data={data} range={range} days={days} sum={sum} currency={currency} locale={locale} />
            : <OneDay key={`${range} ${weekday}`} data={data} weekday={weekday} days={days} sum={sum} currency={currency} locale={locale} />}
          <Rows sum={sum} t={t} currency={currency} locale={locale} onOpen={open} last={<>{regularsRow}{pressesLine}</>} />
        </>
      )}
    </section>
  );
}

type Shown = { data: SalesData; days: ServerSalesDay[]; sum: Summary; currency: string; locale: Locale };
const heading = "mt-6 mb-2 text-base font-semibold";

/** Money by day and the week's busy times. */
function WholeWeek({ data, range, days, sum, currency, locale }: Shown & { range: SalesRange }) {
  const t = salesCopy[locale];
  const [bar, setBar] = useState<string | null>(null);
  const [square, setSquare] = useState<string | null>(null);
  const { unit, bars } = moneyBars(data, range);
  const best = bestWeekday(days, data.today), busiest = busiestSquare(days);
  const name = (key: string, from: string) => unit === "month" ? monthName(key, locale) : unit === "week" ? t.weekOf(longDate(from, locale)) : longDate(from, locale);
  const pressed = bars.find((each) => each.key === bar);
  const slots = activeSteps(sum.byHour, SLOT_HOURS);
  const [chosenDay, chosenHour] = square ? square.split("-").map(Number) as [number, number] : [null, null];
  const chosen = chosenDay === null ? null : cell(days, chosenDay, chosenHour!);
  const sold = chosenDay === null ? [] : soldIn(summarise(days.filter((day) => new Date(`${day.day}T00:00:00Z`).getUTCDay() === chosenDay), data.today), chosenHour!).slice(0, SOLD);
  const sameDays = chosenDay === null ? 0 : days.filter((day) => day.orders > 0 && new Date(`${day.day}T00:00:00Z`).getUTCDay() === chosenDay).length;
  return (
    <>
      {bars.length > 1 && (
        <div>
          <h3 className={heading}>{t.moneyBy[unit]}</h3>
          {best !== null && <Answer>{t.bestDay(best)}</Answer>}
          <Bars label={t.moneyBy[unit]} chosen={bar} onChoose={setBar}
            bars={bars.map((each) => ({ key: each.key, value: each.money, label: `${name(each.key, each.from)}: ${money(each.money, currency, locale)}, ${t.count(each.orders)}` }))} />
          <p className="mt-2 min-h-5 text-sm text-muted-foreground" aria-live="polite">
            {pressed ? `${name(pressed.key, pressed.from)} · ${money(pressed.money, currency, locale)} · ${t.count(pressed.orders)}` : ""}
          </p>
        </div>
      )}
      {slots.length > 0 && (
        <div>
          <h3 className={heading}>{t.busy}</h3>
          {busiest && <Answer>{t.busiestSquare(busiest.weekday, hour(busiest.hour, locale), hour(slotEnd(busiest.hour), locale))}</Answer>}
          <p className="mb-2 text-sm text-muted-foreground">{t.busyHint}</p>
          <WeekGrid label={t.busy} locale={locale} slots={slots} chosen={square} onChoose={(key) => setSquare(square === key ? null : key)}
            count={(day, at) => cell(days, day, at).orders}
            name={(day, at, orders) => `${t.square(day, hour(at, locale), hour(slotEnd(at), locale))}: ${t.count(orders)}`} />
          {chosen && (
            <div className="mt-4" aria-live="polite" data-sales-square>
              <h4 className="text-lg font-semibold">{t.square(chosenDay!, hour(chosenHour!, locale), hour(slotEnd(chosenHour!), locale))}</h4>
              <p className="text-sm text-muted-foreground">{[t.weekdays(chosenDay!, sameDays), t.count(chosen.orders), amounts(chosen.money, currency, locale)].join(" · ")}</p>
              {sold.length ? (
                <>
                  <h3 className={heading}>{t.soldThen}</h3>
                  <ul>{sold.map((item) => <Line key={item.key} name={item.name} value={item.quantity} valueUnder={money(item.minor, currency, locale)} />)}</ul>
                  <p className="mt-2 text-sm text-muted-foreground">{t.itemMoney}</p>
                </>
              ) : <p className="py-3 text-sm text-muted-foreground">{t.nothingSold}</p>}
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** One week day (its dates, hours and top items), or today. */
function OneDay({ data, weekday, days, sum, currency, locale }: Shown & { weekday: number | null }) {
  const t = salesCopy[locale];
  const [date, setDate] = useState<string | null>(null);
  const [bar, setBar] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const dates = days.filter((day) => day.orders > 0).reverse();
  const hours = activeSteps(sum.byHour);
  const top = [...sum.items.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)).slice(0, TOP);
  const pressed = bar === null ? null : Number(bar);
  return (
    <>
      {weekday !== null && (
        <>
          <h3 className={heading}>{t.each(weekday)}</h3>
          <ul>
            {(all ? dates : dates.slice(0, DATES)).map((day) => (
              <Line key={day.day} name={longDate(day.day, locale)} under={t.confirmed(day.confirmed)} value={amounts(day.sales?.total ?? {}, currency, locale)}
                open={date === day.day} onPress={() => setDate(date === day.day ? null : day.day)}>
                {date === day.day && (
                  <ul className="ps-3 pb-2 text-sm">
                    {[...summarise([day], data.today).items.values()].sort((a, b) => b.quantity - a.quantity).slice(0, TOP)
                      .map((item) => <li key={item.key} className="flex justify-between gap-3 py-1"><span dir="auto">{item.name}</span><span className="tabular-nums">{item.quantity}</span></li>)}
                  </ul>
                )}
              </Line>
            ))}
          </ul>
          {!all && dates.length > DATES && <Button type="button" variant="outline" className="mt-3 h-11 w-full" onClick={() => setAll(true)}>{t.showAll}</Button>}
        </>
      )}
      {hours.length > 0 && (
        <>
          <h3 className={heading}>{weekday === null ? t.hoursToday : t.hoursOn(weekday)}</h3>
          <Answer>{t.busiestHour(hour(sum.byHour.indexOf(Math.max(...sum.byHour)), locale))}</Answer>
          <Bars label={weekday === null ? t.hoursToday : t.hoursOn(weekday)} chosen={bar} onChoose={setBar}
            bars={hours.map((at) => ({ key: String(at), value: sum.byHour[at]!, label: `${hour(at, locale)}: ${t.count(sum.byHour[at]!)}` }))} />
          <HourScale hours={hours} locale={locale} />
          <p className="mt-1 min-h-5 text-sm text-muted-foreground" aria-live="polite">
            {pressed === null ? "" : `${hour(pressed, locale)} · ${t.count(sum.byHour[pressed]!)} · ${amounts(sum.moneyByHour[pressed]!, currency, locale)}`}
          </p>
        </>
      )}
      {top.length > 0 && (
        <>
          <h3 className={heading}>{weekday === null ? t.topToday : t.topOn(weekday)}</h3>
          <Answer>{t.sells(top[0]!.name)}</Answer>
          <ul>{top.map((item) => <Line key={item.key} name={item.name} value={item.quantity} />)}</ul>
        </>
      )}
    </>
  );
}

function Rows({ sum, t, currency, locale, onOpen, last }: { sum: Summary; t: SalesCopy; currency: string; locale: Locale; onOpen: (part: string) => void; last: ReactNode }) {
  const first = [...sum.items.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))[0];
  const offer = sum.offers[0];
  const lost = sum.lost.cancelled.orders + sum.lost.waiting.orders;
  const lostMoney: Record<string, number> = {};
  for (const each of [sum.lost.cancelled.money, sum.lost.waiting.money]) for (const [code, minor] of Object.entries(each)) lostMoney[code] = (lostMoney[code] ?? 0) + minor;
  const lostAmounts = Object.entries(lostMoney).filter(([, minor]) => minor > 0).map(([code, minor]) => money(-minor, code || currency, locale, true)).join(" · ");
  const rows: Array<[string, string, string]> = [
    ["items", t.items, first ? t.sells(first.name) : t.noItems],
    ["offers", t.offers, offer ? t.offerMost(offer.name) : t.noOffers],
    ["lost", t.lost, lost ? t.lostLine(lost) : t.none],
    ["how", t.how, sum.orders ? t.mostKind[mostKind(sum)] : t.none],
  ];
  return (
    <ul className="mt-6 border-t">
      {rows.map(([part, name, under]) => <Line key={part} name={name} under={under} onPress={() => onOpen(part)}
        value={part === "lost" && moneySum(lostMoney) > 0 ? <span className={TONE_TEXT.bad}><bdi>{lostAmounts}</bdi></span> : undefined} />)}
      {last}
    </ul>
  );
}

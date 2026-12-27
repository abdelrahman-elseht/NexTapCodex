// Owns "Page presses" (docs/specs/ui-refactor/ANALYTICS_SCREEN.md): what people pressed or opened on the page in the last
// 30 days, from the nightly tap totals. Shown as a part of Sales (../screens/sales.tsx) and, where Sales cannot be reached,
// as its own screen (../screens/analytics.tsx). Every button and menu item is counted on tier 3 and 4 (analytics pack).
// The two reads happen only when the part is opened.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { ErrorState, LoadingState } from "@/apps/shared/data-state";
import { arCount, enCount } from "@/apps/shared/plural";
import { ownerGet } from "../api";
import { asError } from "../ui";
import type { ContextProps } from "../types";
import { labelFor, type TrackingOptions } from "../screens/tracking/tracking-model";
import { Answer, Line } from "./sales-charts";

type Locale = "en" | "ar";
export type PressesReport = {
  status?: string;
  /** With status "not_in_plan": the tier that includes the analytics pack. */
  requiredTier?: number;
  /** The newest local day in the nightly totals; null before the page's first night. */
  countedThrough?: string | null;
  report?: { actions?: Array<{ action: string; count: number }>; products?: Array<{ productId: string; count: number }> };
};
/** `gone`: no longer among the page's buttons or shown menu items. */
export type PressRow = { key: string; name: string; count: number; gone?: boolean };
export type Presses = { buttons: PressRow[]; items: PressRow[]; hasMenu: boolean; countedThrough: string | null };

/** 30 finished days: the server's last days end today, and today is never added up yet. */
export const PRESS_DAYS = 31;
const BUTTONS_SHOWN = 4, ITEMS_SHOWN = 3;

export const pressesCopy = {
  en: {
    title: "Page presses", under: "What people press on your page.", loading: "Loading page presses",
    range: "Last 30 days, up to yesterday", total: (n: number) => enCount(n, "press", "presses"), none: "No presses yet",
    onButtons: "On the buttons of your page. A press is not a call or a sale.",
    buttons: "Buttons", pressedMost: (name: string) => `${name} is pressed most.`,
    items: "Items opened", openedMost: (name: string) => `${name} is opened most.`,
    notSale: "Opened to look. This is not a sale.", noItems: "No item opened yet.",
    notPressed: "Not pressed", showAll: (n: number) => `Show all ${n}`,
    goneButton: "Removed button", goneItem: "Deleted or hidden item",
    empty: "No presses yet. Every button and menu item on your page is counted, and the numbers show here.",
    firstNight: "Presses are added up each night. The first numbers show the morning after your first presses.",
    counted: (date: string) => `Counted through ${date}. Today's presses show tomorrow morning.`,
    lockTitle: (tier: number) => `Tap counts come with tier ${tier}`,
    lockBody: "Tier 3 and 4 count every button and menu item on your page. Ask NexTap to change your plan.",
  },
  ar: {
    title: "الضغط على صفحتك", under: "ما يضغط عليه العملاء في صفحتك.", loading: "جارٍ تحميل الضغطات",
    range: "آخر 30 يومًا، حتى أمس", total: (n: number) => arCount(n, ["ضغطة واحدة", "ضغطتان", "ضغطات", "ضغطة"]), none: "لا ضغطات بعد",
    onButtons: "على أزرار صفحتك. الضغطة ليست مكالمة ولا عملية بيع.",
    buttons: "الأزرار", pressedMost: (name: string) => `الأكثر ضغطًا: «${name}».`,
    items: "أصناف فُتحت", openedMost: (name: string) => `الأكثر فتحًا: «${name}».`,
    notSale: "فُتح للمشاهدة، وليس معناه أنه بيع.", noItems: "لم يُفتح أي صنف بعد.",
    notPressed: "لم يُضغط", showAll: (n: number) => `عرض الكل (${n})`,
    goneButton: "زر محذوف", goneItem: "صنف محذوف أو مخفي",
    empty: "لا ضغطات بعد. كل زر وصنف في صفحتك يُحسب، وتظهر الأرقام هنا.",
    firstNight: "تُجمع الضغطات كل ليلة. تظهر أول الأرقام في الصباح التالي لأول ضغطات.",
    counted: (date: string) => `محسوبة حتى ${date}. تظهر ضغطات اليوم صباح الغد.`,
    lockTitle: (tier: number) => `عدّ الضغطات متاح من الباقة ${tier}`,
    lockBody: "الباقتان 3 و4 تعدّان كل زر وصنف في صفحتك. اطلب من NexTap تغيير باقتك.",
  },
} as const;

/** The report's counts under the names owners know, the most pressed first. */
export function pressRows(value: PressesReport, options: TrackingOptions, locale: Locale): Presses {
  const t = pressesCopy[locale];
  const names = new Map<string, string>();
  let hasMenu = false;
  for (const group of options.groups ?? []) for (const option of group.options) {
    hasMenu ||= option.kind === "product";
    names.set(`${option.kind === "product" ? "product" : "action"}:${option.id}`, labelFor(option.title ?? option.label, locale));
  }
  const row = (key: string, count: number, goneName: string): PressRow => {
    const name = names.get(key);
    return name ? { key, name, count } : { key, name: goneName, count, gone: true };
  };
  const most = (a: PressRow, b: PressRow) => b.count - a.count;
  return {
    buttons: (value.report?.actions ?? []).map((each) => row(`action:${each.action}`, each.count, t.goneButton)).sort(most),
    items: (value.report?.products ?? []).map((each) => row(`product:${each.productId}`, each.count, t.goneItem)).sort(most),
    hasMenu,
    countedThrough: value.countedThrough ?? null,
  };
}

/** The one row a sentence can call "most": not a tie, not zero, not one that is gone. */
function top(rows: readonly PressRow[]): PressRow | null {
  const [first, second] = rows;
  return first && first.count > 0 && !first.gone && second?.count !== first.count ? first : null;
}

function countedNote(countedThrough: string | null, locale: Locale): string {
  if (!countedThrough) return pressesCopy[locale].firstNight;
  const date = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", { month: "long", day: "numeric", timeZone: "UTC" })
    .format(Date.parse(`${countedThrough}T00:00:00Z`));
  return pressesCopy[locale].counted(date);
}

function Part({ title, answer, note, rows, shown, empty, locale }: {
  title: string; answer: string | null; note?: string; rows: readonly PressRow[]; shown: number; empty?: string; locale: Locale;
}) {
  const t = pressesCopy[locale];
  const [all, setAll] = useState(false);
  return (
    <>
      <h3 className="mt-6 mb-2 text-base font-semibold">{title}</h3>
      {answer && <Answer>{answer}</Answer>}
      {note && <p className="mb-1 text-sm text-muted-foreground">{note}</p>}
      {rows.length ? (
        <ul>
          {(all ? rows : rows.slice(0, shown)).map((row) => (
            <Line key={row.key} name={row.name} value={row.count || <span className="text-sm font-normal text-muted-foreground">{t.notPressed}</span>} />
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">{empty}</p>}
      {!all && rows.length > shown && <Button type="button" variant="outline" className="mt-3 h-11 w-full" onClick={() => setAll(true)}>{t.showAll(rows.length)}</Button>}
    </>
  );
}

export function PressesView({ presses, locale }: { presses: Presses; locale: Locale }) {
  const t = pressesCopy[locale];
  const { buttons, items, hasMenu, countedThrough } = presses;
  if (!buttons.length && !items.length && !hasMenu) return <p role="status" data-help="tour.stats.taps" className="text-sm text-muted-foreground">{t.empty}</p>;
  const total = buttons.reduce((sum, row) => sum + row.count, 0);
  const pressed = top(buttons), opened = top(items);
  return (
    <div data-testid="owner-presses" data-help="tour.stats.taps">
      <p className="text-sm text-muted-foreground">{t.range}</p>
      <p className="text-4xl font-semibold tracking-tight tabular-nums">{total ? t.total(total) : t.none}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t.onButtons}</p>
      {buttons.length > 0 && <Part title={t.buttons} answer={pressed && t.pressedMost(pressed.name)} rows={buttons} shown={BUTTONS_SHOWN} locale={locale} />}
      {(hasMenu || items.length > 0) && <Part title={t.items} answer={opened && t.openedMost(opened.name)} note={t.notSale} rows={items} shown={ITEMS_SHOWN} empty={t.noItems} locale={locale} />}
      <p data-testid="owner-presses-counted" className="mt-4 text-xs text-muted-foreground">{countedNote(countedThrough, locale)}</p>
    </div>
  );
}

/** Shown when the business's tier has no analytics pack. */
export function NotInPlan({ tier, locale }: { tier: number; locale: Locale }) {
  return <div role="status" data-testid="owner-analytics-not-in-plan" data-help="tour.stats.locked" className="grid gap-1 text-sm">
    <p className="font-medium">{pressesCopy[locale].lockTitle(tier)}</p>
    <p className="text-muted-foreground">{pressesCopy[locale].lockBody}</p>
  </div>;
}

type State = { key: string; presses?: Presses; requiredTier?: number; error?: Error };

/** The page's presses, read when first shown. `requiredTier` when the plan does not count them. */
export function usePresses({ businessId, pageId, locale }: ContextProps) {
  const key = `${businessId}/${pageId}/${locale}`;
  const [state, setState] = useState<State>({ key: "" });
  const wanted = useRef(key);
  wanted.current = key;
  const read = useCallback(async () => {
    setState({ key });
    const settle = (next: Omit<State, "key">) => { if (wanted.current === key) setState({ key, ...next }); };
    try {
      // The totals are kept per day in the café's time zone, so the server picks the days (job 7).
      const report = await ownerGet<PressesReport>(businessId, pageId, `/tracking/report?lastDays=${PRESS_DAYS}`);
      if (report.status === "not_in_plan") return settle({ requiredTier: report.requiredTier ?? 3 });
      if (report.status !== "available" || !report.report) throw new Error(locale === "en" ? "Something went wrong. Try again." : "حدث خطأ. حاول مرة أخرى.");
      // Names are only read when there are numbers to label. Without them nothing may be called deleted, so a failure is shown.
      settle({ presses: pressRows(report, await ownerGet<TrackingOptions>(businessId, pageId, "/tracking"), locale) });
    } catch (error) { settle({ error: asError(error) }); }
  }, [businessId, pageId, locale, key]);
  useEffect(() => { void read(); }, [read]);
  // another page's numbers are never shown while this one loads
  const current: State = state.key === key ? state : { key };
  return { ...current, retry: () => void read() };
}

export function PressesContent({ presses, requiredTier, error, retry, locale }: ReturnType<typeof usePresses> & { locale: Locale }) {
  if (error) return <ErrorState error={{ code: "analytics_unavailable", message: error.message }} onRetry={retry} />;
  if (requiredTier !== undefined) return <NotInPlan tier={requiredTier} locale={locale} />;
  return presses ? <PressesView presses={presses} locale={locale} /> : <LoadingState label={pressesCopy[locale].loading} />;
}

export default function PagePresses(props: ContextProps) {
  return <PressesContent {...usePresses(props)} locale={props.locale} />;
}

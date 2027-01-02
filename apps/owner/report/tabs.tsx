// Owns the report page's four tabs: each carries its number, and one topic at a time fills the page. What needs doing first is at
// the start of the first tab. The arrow keys move between them, along the writing (the ARIA tabs pattern).
import { useRef, useState, type KeyboardEvent } from "react";
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { TONE_TEXT } from "../order-history/change";
import { hour, type Locale } from "../order-history/sales-copy";
import { TodoBlock, topTodo, type Section, type Todo } from "./advice";
import { reportCopy } from "./copy";
import type { Period, View } from "./numbers";
import { SalesTab } from "./sales-tab";
import { Topic } from "./sections";

export const SECTIONS: readonly Section[] = ["sales", "lost", "late", "hours"];

export function Tabs({ answer, view, todo, locale, onPeriod }: { answer: ReportPageAnswer; view: View; todo: Todo; locale: Locale; onPeriod: (period: Period) => void }) {
  const t = reportCopy[locale], row = useRef<HTMLDivElement>(null);
  const [section, setSection] = useState<Section>("sales");
  const top = topTodo(view, todo), advice = todo.of[section];
  const tabs: Record<Section, [value: string, bad: boolean]> = {
    sales: [String(view.sum.orders), false],
    lost: [String(view.lost.orders), view.lost.orders > 0],
    late: [view.timed ? String(view.late.orders) : "–", view.late.orders > 0],
    hours: [view.sum.orders ? hour(view.sum.byHour.indexOf(Math.max(...view.sum.byHour)), locale) : "–", false],
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const along = locale === "ar" ? "ArrowLeft" : "ArrowRight", back = locale === "ar" ? "ArrowRight" : "ArrowLeft", at = SECTIONS.indexOf(section), last = SECTIONS.length - 1;
    const to = event.key === along ? (at === last ? 0 : at + 1) : event.key === back ? (at ? at - 1 : last) : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (to === null) return;
    event.preventDefault();
    setSection(SECTIONS[to]!);
    (row.current?.children[to] as HTMLElement | undefined)?.focus();
  };
  return (
    <>
      <div ref={row} role="tablist" aria-label={t.tabs} onKeyDown={onKeyDown} className="mt-3 grid grid-cols-4 gap-1 @max-3xs:grid-cols-2 rounded-xl bg-muted p-1">
        {SECTIONS.map((each) => {
          const [value, bad] = tabs[each], on = each === section;
          return (
            <button key={each} type="button" role="tab" id={`tab-${each}`} aria-selected={on} aria-controls="report-topic" tabIndex={on ? 0 : -1} onClick={() => setSection(each)}
              className={`grid min-h-13 content-center justify-items-center rounded-lg px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? "bg-primary text-primary-foreground" : ""}`}>
              <span className={`text-lg leading-6 font-semibold whitespace-nowrap tabular-nums ${bad && !on ? TONE_TEXT.bad : ""}`}>{value}</span>
              <span className={`text-xs ${on ? "" : "text-muted-foreground"}`}>{t[each]}</span>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id="report-topic" tabIndex={0} aria-labelledby={`tab-${section}`} className="mt-3 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" data-report-section={section}>
        {section === "sales" ? <SalesTab answer={answer} view={view} todo={todo} locale={locale} onPeriod={onPeriod} /> : <Topic key={section} section={section} view={view} locale={locale} />}
        {advice && (top === "pending" || advice.id !== top?.id) && <TodoBlock answer={answer} advice={advice} currency={view.currency} locale={locale} />}
      </div>
    </>
  );
}

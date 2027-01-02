// Owns look B of the report page, "four tabs": each tab carries its number, and one topic at a time fills the page, its drawing
// first and what to do under it. Nothing opens or closes.
import { useState } from "react";
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { TONE_TEXT } from "../order-history/change";
import { hour, type Locale } from "../order-history/sales-copy";
import { TodoBlock, type Section, type Todo } from "./advice";
import { reportCopy } from "./copy";
import type { Period, View } from "./numbers";
import { Good, say, SectionBody, SECTIONS, sentence } from "./sections";

export function LookB({ answer, view, todo, locale, onPeriod }: { answer: ReportPageAnswer; view: View; todo: Todo; locale: Locale; onPeriod: (period: Period) => void }) {
  const t = reportCopy[locale];
  const [section, setSection] = useState<Section>("sales");
  const said = say(section, view, locale), advice = todo.of[section];
  const tabs: Record<Section, [name: string, value: string, bad: boolean]> = {
    sales: [t.sales, String(view.sum.orders), false],
    lost: [t.lostTab, String(view.lost.orders), view.lost.orders > 0],
    late: [t.lateTab, view.timed ? String(view.late.orders) : "–", view.late.orders > 0],
    hours: [t.hoursTab, view.sum.orders ? hour(view.sum.byHour.indexOf(Math.max(...view.sum.byHour)), locale) : "–", false],
  };
  return (
    <>
      <div role="tablist" className="mt-4 grid grid-cols-4 gap-1 rounded-xl bg-muted p-1">
        {SECTIONS.map((each) => {
          const [name, value, bad] = tabs[each], on = each === section;
          return (
            <button key={each} type="button" role="tab" id={`tab-${each}`} aria-selected={on} aria-controls="report-topic" onClick={() => setSection(each)}
              className={`grid min-h-14 content-center justify-items-center rounded-lg px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? "bg-primary text-primary-foreground" : ""}`}>
              <span className={`text-lg leading-6 font-semibold whitespace-nowrap tabular-nums ${bad && !on ? TONE_TEXT.bad : ""}`}>{value}</span>
              <span className={`text-xs ${on ? "" : "text-muted-foreground"}`}>{name}</span>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id="report-topic" aria-labelledby={`tab-${section}`} className="mt-4" data-report-section={section}>
        <p className="mb-3 font-semibold">{said.good ? <Good>{said.under}</Good> : sentence(section, view, locale)}</p>
        <SectionBody key={section} section={section} answer={answer} view={view} locale={locale} onPeriod={onPeriod} />
        {advice && <TodoBlock answer={answer} advice={advice} locale={locale} />}
      </div>
    </>
  );
}

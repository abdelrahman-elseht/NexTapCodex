// Owns look A of the report page, "one short page": the one thing to do first, then four rows that already say their answer. A
// press opens a row where it is, one at a time.
import { useState } from "react";
import type { ReportPageAnswer } from "@/workers/phase1-foundation/src/domain/report-page";
import { TONE_TEXT } from "../order-history/change";
import type { Locale } from "../order-history/sales-copy";
import { TodoBlock, type Section, type Todo } from "./advice";
import type { Period, View } from "./numbers";
import { Arrow } from "./press";
import { Good, say, SectionBody, SECTIONS } from "./sections";

export function LookA({ answer, view, todo, locale, onPeriod }: { answer: ReportPageAnswer; view: View; todo: Todo; locale: Locale; onPeriod: (period: Period) => void }) {
  const [open, setOpen] = useState<Section | null>(null);
  return (
    <>
      {todo.first && <TodoBlock answer={answer} advice={todo.first} locale={locale} first />}
      <ul className="mt-2">
        {SECTIONS.map((section) => {
          const said = say(section, view, locale), advice = todo.of[section]?.id === todo.first?.id ? null : todo.of[section];
          // a row with nothing behind it is only its line
          const opens = section === "sales" || section === "hours" || said.bad || advice !== null, isOpen = opens && open === section;
          const row = (
            <>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-semibold">{said.name}</span>
                <span className="text-sm text-muted-foreground">{said.good ? <Good>{said.under}</Good> : said.under}</span>
              </span>
              {said.value !== null && (
                <span className="grid shrink-0 justify-items-end gap-0.5 tabular-nums">
                  <span className={`font-semibold ${said.bad ? TONE_TEXT.bad : ""}`}>{said.value}</span>
                  {said.valueUnder && <span className="text-sm text-muted-foreground"><bdi>{said.valueUnder}</bdi></span>}
                </span>
              )}
              <span className="w-4 shrink-0 text-muted-foreground">{opens && <Arrow down={!isOpen} up={isOpen} />}</span>
            </>
          );
          const layout = "flex min-h-16 w-full items-center gap-3 py-2.5 text-start";
          return (
            <li key={section} className="border-b last:border-b-0" data-report-section={section}>
              {opens ? <button type="button" className={`${layout} outline-none focus-visible:ring-2 focus-visible:ring-ring`} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : section)}>{row}</button> : <div className={layout}>{row}</div>}
              {isOpen && (
                <div className="pt-1 pb-5">
                  <SectionBody section={section} answer={answer} view={view} locale={locale} onPeriod={onPeriod} />
                  {advice && <TodoBlock answer={answer} advice={advice} locale={locale} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

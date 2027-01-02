// Owns the lines at the top of the Menu times page that say which menu guests get today and in the next two weeks, equal days together. Only
// with a special menu still to come or on; the days are the bot's too (workers/.../domain/special-menu-days.ts).
import type { MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { daysAhead, isOver, isSpecial, laterMenus, menusOf } from "@/workers/phase1-foundation/src/domain/special-menu-days";
import type { Locale } from "../catalog-model";
import { runsWords, spanWords, whenWords } from "./menu-words";
import { say, timeName } from "./words";

export function WhatRuns({ locale, times, date, on }: { /** Its tour part: not while a row is open. */ on: boolean; locale: Locale; times: readonly MenuTime[]; /** The café's day now. */ date: string }) {
  if (!times.some((time) => isSpecial(time) && !isOver(time, date))) return null;
  const lines = [{ key: "today", when: say(locale, "Today", "اليوم"), what: runsWords(menusOf(times, date), locale) },
    ...daysAhead(times, date, (menus) => runsWords(menus, locale)).map((run) => ({ key: run.from, when: spanWords(run, locale), what: run.what })),
    ...laterMenus(times, date).map((time) => ({ key: time.id, when: whenWords(time, locale), what: timeName(time, locale) }))];
  return <section data-testid="what-runs" aria-label={say(locale, "What guests see", "ما يراه العملاء")} className="grid gap-2 rounded-lg bg-muted p-3">
    <h2 className="text-sm font-semibold">{say(locale, "What guests see", "ما يراه العملاء")}</h2>
    <dl className="grid gap-1.5 text-sm">
      {lines.map(({ key, when, what }) => <div key={key} data-help={on && key === "today" ? "tour.times.runs" : undefined} className="grid grid-cols-2 gap-3"><dt className="min-w-0 break-words text-muted-foreground">{when}</dt><dd className="min-w-0 break-words font-medium">{what}</dd></div>)}
    </dl>
  </section>;
}

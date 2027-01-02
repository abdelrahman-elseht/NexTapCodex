// Owns one time's row on the Menu times page: its name, hours, days, sections and dates, and, opened, the hours, days and
// sections to change, its name and dates, and Delete. Read-only for a plan that sees the times and cannot change them.
import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import type { MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import type { CatalogCategory, Locale } from "../catalog-model";
import { QuietLine } from "../sheet-parts";
import { DayChips, RangeFields, TickChips } from "./time-fields";
import { datesWords, daysWords, hoursWords, listWords, say, timeName } from "./words";

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

type Props = {
  locale: Locale; time: MenuTime; categories: readonly CatalogCategory[];
  /** Items that follow this time by their own choice. */
  items: number;
  /** "Paused 8 Feb to 9 Mar", and what the opening hours say against it. */
  paused: string[]; warning: string;
  open: boolean; readOnly: boolean; /** The closed row is a part of the page's tour. */ marked: boolean; onToggle: () => void;
  onChange: (time: MenuTime) => void; onSection: (categoryId: string) => void; onEdit: () => void; onDelete: () => void;
};

export function TimeRow({ locale, time, categories, items, paused, warning, open, readOnly, marked, onToggle, onChange, onSection, onEdit, onDelete }: Props) {
  const [daysOpen, setDaysOpen] = useState(false);
  // A From and To picked the same: shown with why, and not saved.
  const [refused, setRefused] = useState<{ at: number; from: number; to: number } | null>(null);
  const name = timeName(time, locale);
  const sectionName = (category: CatalogCategory) => category.title[locale] || category.title.en || category.title.ar;
  const served = categories.filter((category) => category.times?.includes(time.id));
  const itemWords = !items ? "" : say(locale, `${items} ${items === 1 ? "item" : "items"}`, `المنتجات: ${items}`);
  const what = listWords([...served.map(sectionName), ...(itemWords ? [itemWords] : [])], locale) || say(locale, "No sections yet", "لا توجد أقسام بعد");
  const dates = datesWords(time.from, time.to, locale);
  const Chevron = open ? ChevronUp : ChevronDown;
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;
  const words = <span className="grid min-w-0 flex-1 gap-0.5">
    <span className="break-words text-base font-semibold">{name}</span>
    <span className="text-sm">{hoursWords(time, locale)} · {daysWords(time.days, locale)}</span>
    <span className="break-words text-sm text-muted-foreground">{what}{dates && ` · ${dates}`}</span>
    {paused.map((line) => <span key={line} className="text-sm font-medium">{line}</span>)}
    {warning && <span className="text-sm text-destructive">{warning}</span>}
  </span>;

  if (readOnly) return <div data-time={time.id} data-help={marked ? "tour.times.row" : undefined} className="flex border-t py-3">{words}</div>;
  return <div data-time={time.id} className="border-t">
    <button type="button" aria-expanded={open} data-testid="time-head" data-help={marked ? "tour.times.time" : undefined} onClick={onToggle} className="flex min-h-11 w-full items-center gap-3 py-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      {words}<Chevron aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </button>
    {open && <div className="grid grid-cols-[minmax(0,1fr)] gap-3 pb-3">
      <div data-help="tour.times.hours" className="grid gap-3">{time.hours.map(([from, to], at) => <RangeFields key={at} locale={locale} from={refused?.at === at ? refused.from : from} to={refused?.at === at ? refused.to : to}
        onChange={(nextFrom, nextTo) => {
          if (nextFrom === null || nextTo === null) return;
          if (nextFrom === nextTo) return setRefused({ at, from: nextFrom, to: nextTo });
          setRefused(null);
          onChange({ ...time, hours: time.hours.map((pair, index) => index === at ? [nextFrom, nextTo] : pair) });
        }} />)}</div>
      <QuietLine help="tour.times.days" label={say(locale, "Days", "الأيام")} value={daysWords(time.days, locale)} open={daysOpen} onToggle={() => setDaysOpen(!daysOpen)}>
        <DayChips locale={locale} days={time.days ?? ALL_DAYS} onChange={(days) => {
          const next = { ...time };
          if (days.length < 7) next.days = days; else delete next.days;
          onChange(next);
        }} />
      </QuietLine>
      <div data-help="tour.times.sections" className="grid gap-1.5">
        <span className="text-sm font-medium">{say(locale, "Sections", "الأقسام")}</span>
        {categories.length ? <TickChips label={say(locale, `Sections served at ${name}`, `الأقسام التي تُقدَّم في ${name}`)} items={categories.map((category) => ({ id: category.id, name: sectionName(category) }))}
          ticked={served.map((category) => category.id)} onToggle={onSection} />
          : <p className="text-sm text-muted-foreground">{say(locale, "Add a category on Products first.", "أضف فئة في «المنتجات» أولًا.")}</p>}
      </div>
      <button type="button" data-testid="time-edit" data-help="tour.times.edit" onClick={onEdit} className="flex min-h-11 w-full items-center justify-between gap-3 border-t text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="shrink-0 text-sm font-medium">{say(locale, "Name and dates", "الاسم والتاريخان")}</span>
        <span className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground"><span className="truncate">{dates}</span><Next aria-hidden="true" className="size-4 shrink-0" /></span>
      </button>
      <Button type="button" variant="ghost" size="touch" data-testid="time-delete" data-help="tour.times.delete" className="h-auto min-h-11 max-w-full justify-self-start whitespace-normal text-start text-destructive hover:text-destructive" onClick={onDelete}>
        {say(locale, `Delete ${name}`, `احذف ${name}`)}</Button>
    </div>}
  </div>;
}

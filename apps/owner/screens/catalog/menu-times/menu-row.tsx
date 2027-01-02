// Owns one special menu's row on the Menu times page: its days, hours and items, and, opened, Change (Use again for one that ended), leaving
// out a weekly one's next time, End now and Delete; and the line of a date a weekly time is left out on, with the way back.
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { arCount, enCount } from "@/apps/shared/plural";
import type { MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import type { Locale } from "../catalog-model";
import { modeWords, spanWords, whenWords } from "./menu-words";
import { dateWords, hoursWords, say, timeName } from "./words";

const skipSpan = (skip: MenuTime, locale: Locale) => spanWords({ from: skip.from ?? skip.to!, to: skip.to! }, locale);

/** "Not on Fri 8 Jan to Sat 9 Jan", and Bring it back. */
export function SkipLines({ locale, skips, onBack }: { locale: Locale; skips: readonly MenuTime[]; /** Absent: to read only. */ onBack?: ((skip: MenuTime) => void) | undefined }) {
  return skips.map((skip) => <div key={skip.id} data-skip={skip.id} className="flex flex-wrap items-center justify-between gap-x-3 pb-2">
    <span className="min-w-0 break-words text-sm font-medium">{say(locale, `Not on ${skipSpan(skip, "en")}`, `لا تعمل ${skipSpan(skip, "ar")}`)}</span>
    {onBack && <Button type="button" variant="outline" size="touch" data-testid="skip-back" onClick={() => onBack(skip)}>{say(locale, "Bring it back", "أعدها")}</Button>}
  </div>);
}

type Props = {
  locale: Locale; time: MenuTime; /** Items on it. */ items: number; over: boolean; open: boolean; readOnly: boolean; /** The closed row is a part of the page's tour. */ marked: boolean;
  skips: readonly MenuTime[]; /** The next dates it can be left out on. */ next: { from: string; to: string } | null;
  onToggle: () => void; onEdit: () => void; onSkip: () => void; onBack: (skip: MenuTime) => void; onEnd: () => void; onDelete: () => void;
};

export function MenuRow({ locale, time, items, over, open, readOnly, marked, skips, next, onToggle, onEdit, onSkip, onBack, onEnd, onDelete }: Props) {
  const Chevron = open ? ChevronUp : ChevronDown, name = timeName(time, locale);
  const count = say(locale, enCount(items, "item"), arCount(items, ["منتج واحد", "منتجان", "منتجات", "منتجًا"]));
  const words = <span className="grid min-w-0 flex-1 gap-0.5">
    <span className="break-words text-base font-semibold">{name}</span>
    <span className="text-sm">{over ? say(locale, `Ended ${dateWords(time.to!, "en")}`, `انتهت ${dateWords(time.to!, "ar")}`) : `${whenWords(time, locale)} · ${hoursWords(time, locale)}`}</span>
    <span className="break-words text-sm text-muted-foreground">{modeWords(Boolean(time.only), locale)} · {count}</span>
  </span>;
  const quiet = "h-auto min-h-11 max-w-full justify-self-start whitespace-normal text-start";
  return <div data-menu={time.id} className="border-t">
    {readOnly ? <div data-help={marked ? "tour.times.row" : undefined} className="flex py-3">{words}</div>
      : <button type="button" aria-expanded={open} data-testid="menu-head" data-help={!marked ? undefined : over ? "tour.times.ended" : "tour.times.menu"} onClick={onToggle} className="flex min-h-11 w-full items-center gap-3 py-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {words}<Chevron aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </button>}
    <SkipLines locale={locale} skips={skips} onBack={readOnly ? undefined : onBack} />
    {open && !readOnly && <div className="grid grid-cols-[minmax(0,1fr)] gap-1 pb-3">
      <Button type="button" variant="outline" size="touch" data-testid="menu-edit" data-help={over ? "tour.times.menu-again" : "tour.times.menu-change"} className="w-full font-semibold" onClick={onEdit}>{over ? say(locale, "Use again", "استخدمها مرة أخرى") : say(locale, "Change", "تغيير")}</Button>
      {!over && next && <Button type="button" variant="ghost" size="touch" data-testid="menu-skip" data-help="tour.times.menu-skip" className={quiet} onClick={onSkip}>{say(locale, `Leave out ${spanWords(next, "en")}`, `أوقفها ${spanWords(next, "ar")} فقط`)}</Button>}
      {!over && <Button type="button" variant="ghost" size="touch" data-testid="menu-end" data-help="tour.times.menu-end" className={quiet} onClick={onEnd}>{say(locale, "End now", "أنهها الآن")}</Button>}
      <Button type="button" variant="ghost" size="touch" data-testid="time-delete" data-help="tour.times.menu-delete" className={`${quiet} text-destructive hover:text-destructive`} onClick={onDelete}>{say(locale, `Delete ${name}`, `احذف ${name}`)}</Button>
    </div>}
  </div>;
}

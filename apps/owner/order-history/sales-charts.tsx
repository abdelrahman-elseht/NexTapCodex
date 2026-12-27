// Owns the Sales page's drawings: rows of bars, the week's busy-times grid and the plain list row every part uses. Flat,
// existing colour tokens only; the grid's shades are steps of the text colour, so both themes read. Each bar and square is a
// button with its value as its name.
import type { ReactNode } from "react";
import { hourName } from "@/apps/shared/clock";
import { dayNames, type Locale } from "./sales-copy";
import { SLOT_HOURS, WEEK } from "./sales";

export type Bar = { key: string; value: number; label: string };

/** A part's answer, in one plain sentence, before its numbers. */
export function Answer({ children }: { children: ReactNode }) {
  return <p className="mb-2 text-base font-medium" data-sales-answer>{children}</p>;
}

/** Bars from the reading side. The chosen one is dark, or the highest when none is chosen. */
export function Bars({ bars, chosen, onChoose, label }: { bars: readonly Bar[]; chosen: string | null; onChoose: (key: string) => void; label: string }) {
  const top = Math.max(0, ...bars.map((bar) => bar.value));
  const dark = chosen ?? bars.find((bar) => bar.value === top && top > 0)?.key;
  return (
    <div role="group" aria-label={label} className={`flex h-24 items-end ${bars.length > 24 ? "gap-px" : "gap-1"}`}>
      {bars.map((bar) => (
        <button key={bar.key} type="button" aria-label={bar.label} aria-pressed={chosen === bar.key} onClick={() => onChoose(bar.key)}
          className="flex h-full min-w-0 flex-1 items-end rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className={`w-full rounded-t-sm ${dark === bar.key ? "bg-foreground" : "bg-foreground/20"}`} style={{ height: `${top ? Math.max(bar.value ? 6 : 2, bar.value / top * 100) : 2}%` }} />
        </button>
      ))}
    </div>
  );
}

/** A few marks under hour bars, spread like the bars. */
export function HourScale({ hours, locale }: { hours: readonly number[]; locale: Locale }) {
  const step = Math.max(1, Math.ceil(hours.length / 4));
  const marks = hours.filter((_, index) => index % step === 0);
  return (
    <div className="mt-1 flex justify-between text-xs text-muted-foreground" aria-hidden="true">
      {marks.map((hour) => <span key={hour}>{hourName(hour, locale)}</span>)}
    </div>
  );
}

const SHADES = ["bg-muted", "bg-foreground/20", "bg-foreground/40", "bg-foreground/60", "bg-foreground/80", "bg-foreground"];

/** Week days across (Saturday first), two-hour steps down; darker means more orders. */
export function WeekGrid({ slots, count, chosen, onChoose, locale, label, name }: {
  slots: readonly number[]; count: (weekday: number, hour: number) => number; chosen: string | null; onChoose: (key: string) => void;
  locale: Locale; label: string; name: (weekday: number, hour: number, orders: number) => string;
}) {
  const top = Math.max(1, ...slots.flatMap((hour) => WEEK.map((day) => count(day, hour))));
  return (
    <div role="group" aria-label={label} className="grid grid-cols-[auto_repeat(7,minmax(0,1fr))] items-center gap-1">
      <span />
      {WEEK.map((day) => <span key={day} className={`text-center text-muted-foreground ${locale === "ar" ? "text-[10px]" : "text-xs"}`} aria-hidden="true">{dayNames[locale].head[day]}</span>)}
      {slots.map((hour) => [
        <span key={`h${hour}`} className="pe-1 text-xs whitespace-nowrap text-muted-foreground" aria-hidden="true">{hourName(hour, locale)}</span>,
        ...WEEK.map((day) => {
          const orders = count(day, hour), key = `${day}-${hour}`;
          return (
            <button key={key} type="button" aria-label={name(day, hour, orders)} aria-pressed={chosen === key} onClick={() => onChoose(key)} data-orders={orders}
              className={`h-8 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring ${SHADES[orders ? Math.max(1, Math.ceil(orders / top * 5)) : 0]} ${chosen === key ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : ""}`} />
          );
        }),
      ])}
    </div>
  );
}

export const slotEnd = (hour: number) => (hour + SLOT_HOURS) % 24;

/** One line of a list: a name, a quiet line under it and a number at the end. Pressable when `onPress` is given. */
export function Line({ name, under, value, valueUnder, onPress, open, children }: {
  name: ReactNode; under?: ReactNode; value?: ReactNode; valueUnder?: ReactNode; onPress?: (() => void) | undefined; open?: boolean | undefined; children?: ReactNode;
}) {
  const body = (
    <>
      <span className="grid min-w-0">
        <span className="break-words font-semibold" dir="auto">{name}</span>
        {under && <span className="text-sm text-muted-foreground">{under}</span>}
      </span>
      {(value !== undefined || onPress) && (
        <span className="flex shrink-0 items-center gap-2">
          <span className="grid justify-items-end tabular-nums">
            {value !== undefined && <span className="font-semibold">{value}</span>}
            {valueUnder && <span className="text-sm text-muted-foreground">{valueUnder}</span>}
          </span>
          {onPress && open === undefined && <span aria-hidden="true" className="text-muted-foreground">›</span>}
        </span>
      )}
    </>
  );
  const layout = "flex min-h-12 w-full items-center justify-between gap-3 py-2 text-start";
  return (
    <li className="border-b">
      {onPress ? <button type="button" className={layout} aria-expanded={open} onClick={onPress}>{body}</button> : <div className={layout}>{body}</div>}
      {children}
    </li>
  );
}

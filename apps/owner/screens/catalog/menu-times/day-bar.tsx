// Owns the drawing of the day as a bar: a track for each time with its stretches, the hours the café is closed hatched,
// an empty stretch in red, and the hours under it. Logical positions, so it reads right to left in Arabic.
import type { CSSProperties } from "react";
import { cn } from "@/apps/shared/utils";
import type { Locale } from "../catalog-model";
import type { Range } from "./day";
import { say } from "./words";

export type BarRow = { id: string; name: string; pieces: Range[]; paused: boolean; dim: boolean };

const stripes = (color: string): CSSProperties => ({ backgroundImage: `repeating-linear-gradient(135deg, ${color} 0 2px, transparent 2px 5px)` });
const hour = (minute: number, locale: Locale) => {
  const at = Math.floor(minute / 60) % 24;
  return `${at % 12 || 12} ${at < 12 ? say(locale, "AM", "ص") : say(locale, "PM", "م")}`;
};

/** The hours written under the bar: both ends, and round hours between that have room. */
export function barHours([from, to]: Range): number[] {
  const span = to - from, step = span > 18 * 60 ? 6 * 60 : 4 * 60, between: number[] = [];
  for (let at = Math.ceil(from / step) * step; at < to; at += step) if (at - from > span * 0.14 && to - at > span * 0.14) between.push(at);
  return [from, ...between, to];
}

export function DayBar({ locale, axis, rows, closed, gaps, label }: { locale: Locale; axis: Range; rows: BarRow[]; closed: Range[]; gaps: Range[]; label: string }) {
  const [from, to] = axis;
  const percent = (minutes: number) => `${(minutes / (to - from)) * 100}%`;
  const place = ([start, end]: Range): CSSProperties => ({ insetInlineStart: percent(start - from), width: percent(end - start) });
  const marks = barHours(axis);
  return <div role="img" aria-label={label} data-testid="day-bar" className="grid gap-1.5">
    {rows.map((row) => <div key={row.id} data-bar={row.id} className="flex items-center gap-2">
      <span className={cn("w-18 shrink-0 truncate text-xs font-medium", row.dim && "text-muted-foreground")}>{row.name}</span>
      <div className="relative h-6 min-w-0 flex-1 overflow-hidden rounded-md bg-muted">
        {closed.map((piece) => <span key={piece[0]} data-closed="" className="absolute inset-y-0 opacity-50" style={{ ...place(piece), ...stripes("var(--muted-foreground)") }} />)}
        {gaps.map((piece) => <span key={piece[0]} data-gap="" className="absolute inset-y-0 bg-destructive/35" style={place(piece)} />)}
        {row.paused ? row.pieces.slice(0, 1).map((piece) => <span key={piece[0]} data-paused="" className="absolute inset-y-0 flex min-w-fit items-center justify-center rounded-md border border-dashed border-foreground bg-background px-1.5 text-[11px] leading-none"
          style={{ ...place(piece), insetInlineStart: `min(${percent(piece[0] - from)}, calc(100% - 4.5rem))` }}>{say(locale, "Paused", "متوقف")}</span>)
          : row.pieces.map((piece) => <span key={piece[0]} data-stretch="" className={cn("absolute inset-y-0 rounded-md", row.dim ? "bg-foreground/25" : "bg-foreground")} style={place(piece)} />)}
        {!row.paused && row.pieces.flatMap((piece) => closed.flatMap(([start, end]) => Math.max(start, piece[0]) < Math.min(end, piece[1])
          ? [<span key={`${piece[0]}-${start}`} className="absolute inset-y-0" style={{ ...place([Math.max(start, piece[0]), Math.min(end, piece[1])]), ...stripes("var(--background)") }} />] : []))}
      </div>
    </div>)}
    <div className="flex gap-2">
      <span className="w-18 shrink-0" />
      <div className="relative h-4 min-w-0 flex-1 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
        {marks.map((minute, at) => at === 0 ? <span key={minute} className="absolute start-0">{hour(minute, locale)}</span>
          : at === marks.length - 1 ? <span key={minute} className="absolute end-0">{hour(minute, locale)}</span>
          : <span key={minute} className="absolute flex w-0 justify-center" style={{ insetInlineStart: percent(minute - from) }}><span className="shrink-0">{hour(minute, locale)}</span></span>)}
      </div>
    </div>
  </div>;
}

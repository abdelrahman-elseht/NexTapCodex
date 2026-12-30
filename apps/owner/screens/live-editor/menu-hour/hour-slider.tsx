// Owns "See the menu at", over "See my page" on a page with menu times: the hour slider, the day picker when the menu differs by day,
// and "Now". It only posts the chosen moment to the preview frame (public/profile-assets/editor/menu-times-preview.js), at most once a
// frame: no request and no reload. Leaving the screen gives the preview the real clock back. Loaded lazily by the live editor.
import { useEffect, useRef, useState } from "react";
import { cn } from "@/apps/shared/utils";
import type { HoursContent } from "@/apps/owner/screens/catalog/menu-times/day";
import { clockWords, datesWords, dayName, say } from "@/apps/owner/screens/catalog/menu-times/words";
import type { PreviewCommand, PreviewMoment } from "../bridge-messages";
import type { Locale } from "../copy";
import { cafeNow, previewDays, sliderEnds, weekdayOf, type PreviewDay } from "./days";
import type { PreviewMenu } from "./preview-menu";

type Props = {
  locale: Locale;
  /** The times on the loaded preview; a new object at each load of the frame. */
  menu: PreviewMenu;
  hours: HoursContent;
  post: (command: PreviewCommand) => void;
};

export default function HourSlider({ locale, menu, hours, post }: Props) {
  const [chosen, setChosen] = useState<{ day: string; minute: number } | null>(null);
  const now = cafeNow(menu.zone, hours);
  const days = previewDays(menu.times, now.date);
  const day = days.find((one) => one.key === chosen?.day) ?? days[0]!;
  const [from, to] = sliderEnds(hours, menu.times, day.date);
  const minute = Math.min(to, Math.max(from, chosen?.minute ?? now.minute));
  const at: PreviewMoment | null = chosen ? { date: day.date, minute } : null;
  const title = say(locale, "See the menu at", "شاهد القائمة في الساعة");
  const said = clockWords(chosen ? minute : now.minute, locale);

  const latest = useRef({ at, post });
  latest.current = { at, post };
  const frame = useRef(0);
  /** The preview is showing a chosen moment, not the real clock. */
  const held = useRef(false);
  useEffect(() => {
    if (!latest.current.at && !held.current) return;
    frame.current ||= requestAnimationFrame(() => {
      frame.current = 0;
      held.current = latest.current.at !== null;
      latest.current.post({ type: "nextap-editor:menu-at", at: latest.current.at });
    });
  }, [at?.date, at?.minute, menu]);
  useEffect(() => () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (held.current) latest.current.post({ type: "nextap-editor:menu-at", at: null });
  }, []);

  const dayWords = (one: PreviewDay) => one.key === "today" ? say(locale, "Today", "اليوم")
    : one.key === "normal" ? say(locale, "Normal days", "الأيام العادية")
      : one.from ? datesWords(one.from, one.to, locale) : dayName(weekdayOf(one.date), locale);

  return (
    <div data-testid="menu-hour" className="grid shrink-0 grid-cols-[minmax(0,1fr)] border-y px-3 pt-2 md:px-1">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-sm font-semibold">{title}</span>
        <bdi className="shrink-0 text-lg font-semibold tabular-nums">{said}</bdi>
      </div>
      {days.length > 1 && (
        <div role="group" aria-label={say(locale, "Which day", "أي يوم")} className="mt-1 flex gap-1 overflow-x-auto rounded-xl bg-muted p-1">
          {days.map((one) => (
            <button key={one.key} type="button" aria-pressed={one.key === day.key} onClick={() => setChosen({ day: one.key, minute })}
              className={cn("min-h-11 min-w-11 shrink-0 grow rounded-lg px-2 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50", one.key === day.key && "bg-foreground text-background")}>
              {dayWords(one)}
            </button>
          ))}
        </div>
      )}
      <input type="range" dir={locale === "ar" ? "rtl" : "ltr"} min={from} max={to} step={15} value={minute} aria-label={title} aria-valuetext={said}
        onChange={(event) => setChosen({ day: day.key, minute: Number(event.target.value) })}
        className="h-11 w-full cursor-pointer rounded-lg accent-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
      <div className="-mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <bdi>{clockWords(from, locale)}</bdi>
        <button type="button" onClick={() => setChosen(null)}
          className="min-h-11 min-w-11 rounded-lg px-2 font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          {say(locale, "Now", "الآن")}
        </button>
        <bdi>{clockWords(to, locale)}</bdi>
      </div>
    </div>
  );
}

// Owns "Does this change today's hours?" under the announcement text: No, Closed today, or Different hours today, saved as
// today's special date in the same draft save as the announcement (today-hours.ts). A special date that was already there when
// the editor opened is shown, and "No" removes it only after the owner says so.
import { wallTime } from "@/apps/shared/clock";
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { Segmented } from "./controls";
import { todayIn, timezoneOf, type SpecialRow } from "./hours-model";
import { TimePair } from "./hours-editor";
import { answerOf, lastNightUntil, pageShowsSpecialDates, rangeAroundToday, startingRow, todayRow, withDates, withoutToday, withToday, type TodayAnswer } from "./today-hours";

/** A YYYY-MM-DD date as the owner reads it, with Latin digits like the time boxes. */
function dayName(date: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" })
    .format(new Date(`${date}T00:00:00Z`));
}

function hoursWords(row: SpecialRow, locale: Locale): string {
  if (!row.open) return pick(locale, "closed all day", "مقفول طول اليوم");
  const from = wallTime(row.start, locale), to = wallTime(row.end, locale);
  return pick(locale, `open ${from} to ${to}`, `مفتوح من ${from} لـ ${to}`);
}

export function TodayHoursQuestion({ locale, model, onChange, now }: { locale: Locale; model: ProfileModel; onChange: (next: ProfileModel) => void; now?: Date | undefined }) {
  // Read once when the editor opens: the date, and the special dates as they were saved.
  const [opened] = useState(() => {
    const at = now ?? new Date(), timezone = timezoneOf(model);
    return { at, timezone, today: todayIn(timezone, at) };
  });
  // What "No" goes back to: the special dates as they were saved, less a date the owner has since said to remove.
  const [before, setBefore] = useState(model.openingExceptions);
  const [asking, setAsking] = useState(false);
  const { at, timezone, today } = opened;
  const row = todayRow(model, today);
  const saved = todayRow(withDates(model, before), today);
  const range = rangeAroundToday(model, today);
  const night = lastNightUntil(model, today, timezone, at);
  const [full, setFull] = useState(false);
  const write = (next: SpecialRow) => {
    const changed = withToday(model, next);
    setFull(!changed);
    if (changed) onChange(changed);
  };
  const choose = (answer: TodayAnswer) => {
    if (answer === answerOf(row) && (answer !== "none" || !saved)) return;
    setAsking(false);
    setFull(false);
    if (answer === "none") {
      // Undo what this editor did today; a date that was there before stays until the owner says to remove it.
      onChange(withDates(model, before));
      setAsking(Boolean(saved));
      return;
    }
    const day = row ?? startingRow(model, today, timezone, at);
    write(answer === "closed" ? { ...day, open: false } : saved?.open ? saved : startingRow(model, today, timezone, at));
  };
  const remove = () => {
    const next = withoutToday(model, today);
    setBefore(next.openingExceptions);
    setAsking(false);
    onChange(next);
  };
  const question = pick(locale, "Does this change today's hours?", "ده بيغيّر مواعيد النهارده؟");
  return (
    <section className="grid gap-3 rounded-xl border p-3 max-[359px]:p-2" aria-label={question} data-testid="today-hours">
      <div className="grid gap-1">
        <h3 className="text-sm font-medium">{question}</h3>
        <p className="text-xs text-muted-foreground">{pick(locale, `Today is ${dayName(today, locale)}.`, `النهارده ${dayName(today, locale)}.`)}</p>
      </div>
      <Segmented<TodayAnswer> label={question} value={answerOf(row)} onChange={choose} options={[
        { value: "none", label: pick(locale, "No", "لأ") },
        { value: "closed", label: pick(locale, "Closed today", "مقفول النهارده") },
        { value: "hours", label: pick(locale, "Different hours today", "مواعيد مختلفة النهارده") },
      ]} />
      {row?.open && <TimePair locale={locale} label={pick(locale, "Today", "النهارده")} start={row.start} end={row.end} onChange={(patch) => write({ ...row, ...patch })} />}
      {asking && saved && (
        <div role="alert" className="grid gap-2 rounded-lg bg-muted p-3 text-sm">
          <p>{pick(locale, `Today already had a special date: ${hoursWords(saved, locale)}. Remove it?`, `النهارده كان ليه يوم خاص من قبل: ${hoursWords(saved, locale)}. تشيله؟`)}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={remove}>{pick(locale, "Remove it", "شيله")}</Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setAsking(false)}>{pick(locale, "Keep it", "سيبه")}</Button>
          </div>
        </div>
      )}
      {range && (
        <p className="text-xs text-muted-foreground">{pick(locale,
          `Today is also inside your special dates ${range.from} to ${range.to} (${hoursWords(range, locale)}). A choice here changes today only.`,
          `النهارده كمان جوه الأيام الخاصة من ${range.from} لـ ${range.to} (${hoursWords(range, locale)}). اختيارك هنا بيغيّر النهارده بس.`)}</p>
      )}
      {night && (
        <p className="text-xs text-muted-foreground">{pick(locale,
          `Last night's hours still run until ${wallTime(night, locale)}. A choice here is for the day that starts today.`,
          `مواعيد امبارح لسه شغالة لحد ${wallTime(night, locale)}. اختيارك هنا لليوم اللي بيبدأ النهارده.`)}</p>
      )}
      {full && <p role="alert" className="text-sm text-destructive">{pick(locale, "Your special dates are full. Remove old ones in Opening hours.", "الأيام الخاصة وصلت للحد الأقصى. شيل القديم من ساعات العمل.")}</p>}
      {row && !pageShowsSpecialDates(model) && (
        <p role="alert" className="text-sm text-destructive">{pick(locale, "Your page has no opening hours yet, so this will not show. Add them in Opening hours.", "صفحتك لسه مافيهاش مواعيد، فالتغيير ده مش هيظهر. ضيفها من ساعات العمل.")}</p>
      )}
      <p className="text-xs text-muted-foreground">{pick(locale, "Guests see this after you publish. Change it later in Opening hours.", "العملاء هيشوفوا ده بعد النشر. وتقدر تغيّره بعدين من ساعات العمل.")}</p>
    </section>
  );
}

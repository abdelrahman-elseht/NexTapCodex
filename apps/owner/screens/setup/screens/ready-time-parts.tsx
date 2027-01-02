// Owns the drawn pieces of the "ready-time" screen of the new setup: the worked example, one question's row of times with
// "Other", and the window of the two limits against fake orders. Excludes their state (ready-time.tsx,
// ready-time-settings.ts).
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { ringCopy } from "@/apps/owner/counter-ring/copy";
import { plainDigits } from "@/apps/owner/number-text";
import { readyInMinutes } from "@/workers/phase1-foundation/src/domain/late-order";
import type { Lang } from "./menu-model";
import type { ReadyCopy } from "./ready-time-copy";
import { BOUNDS, typedValue, type Key, type TimedItem } from "./ready-time-model";
import type { ReadySettings } from "./ready-time-settings";
import { SetupSheet } from "./setup-sheet";
import { chipClass } from "./times-sheets";

/** Two of the owner's items with their times and, where there is a countdown, what a guest with both is told. */
export function Example({ t, items, countdown }: { t: ReadyCopy; items: TimedItem[]; countdown: { extra: number; untimed: number } | null }) {
  const longest = items.at(-1)?.minutes ?? null;
  const total = countdown && readyInMinutes(longest, countdown.extra, countdown.untimed);
  return (
    <div className="grid gap-1 rounded-2xl bg-muted px-4 py-3" data-example data-help="tour.setup.ready-time.example">
      {items.map((item, index) => (
        <p key={item.name + index} className={cn("flex items-baseline justify-between gap-3 text-[15px]", index === items.length - 1 && "font-semibold")}>
          <span className="min-w-0 break-words"><bdi>{item.name}</bdi></span><span className="shrink-0">{t.minutes(item.minutes)}</span>
        </p>
      ))}
      {!items.length && <p className="text-[15px]">{t.noItems}</p>}
      {countdown && (
        <p className="mt-1 flex items-center justify-between gap-3 border-t border-dashed border-muted-foreground/40 pt-2" data-total>
          <span className="text-sm text-muted-foreground">{items.length ? t.longest(countdown.extra) : t.everyOrder}</span>
          <b className="shrink-0 text-2xl">{total ? t.minutes(total) : t.noCountdown}</b>
        </p>
      )}
      {!countdown && !items.length && <p className="text-sm text-muted-foreground">{t.addLater}</p>}
    </div>
  );
}

/** A number of minutes: the usual ones to press, and "Other" to type one. */
export function Question({ t, name, title, note, chips, chipText, settings, off }: {
  t: ReadyCopy; name: Key; title: string; note?: string; chips: readonly number[]; chipText: (n: number) => string; settings: ReadySettings;
  /** A last chip that is not a number of minutes. */ off?: { value: number; label: string };
}) {
  const value = settings.values![name]!;
  const typed = settings.typed[name];
  const listed = chips.includes(value) || off?.value === value;
  const [asked, setAsked] = useState(false);
  // no "Other" beside a chip that turns the question off: its own saved times are chips already
  const other = !off && (asked || typed !== undefined || !listed);
  const wrong = typed !== undefined && typedValue(name, typed) === null;
  const [min, max] = BOUNDS[name];
  const press = (next: number) => { setAsked(false); settings.choose(name, next); };
  const chip = (on: boolean) => cn(chipClass(on), "min-w-12 px-3");
  return (
    <section className="grid gap-1.5" data-question={name}>
      <h2 className="text-sm font-semibold text-muted-foreground" id={`setup-ready-${name}`}>{title}</h2>
      <div role="group" aria-labelledby={`setup-ready-${name}`}
        data-help={name === "extra" ? "tour.setup.ready-time.extra" : name === "untimed" ? "tour.setup.ready-time.untimed" : "tour.setup.ready-time.red"} className="flex flex-wrap gap-1.5">
        {chips.map((n) => <button key={n} type="button" aria-pressed={!other && value === n} data-chip={n} onClick={() => press(n)} className={chip(!other && value === n)}>{chipText(n)}</button>)}
        {off ? <button type="button" aria-pressed={value === off.value} data-chip={off.value} onClick={() => press(off.value)} className={chip(value === off.value)}>{off.label}</button>
          : <button type="button" aria-pressed={other} data-chip="other" onClick={() => setAsked(true)} className={chip(other)}>{t.other}</button>}
      </div>
      {other && (
        <div className="flex items-center gap-2">
          <Input autoFocus={asked} inputMode="numeric" autoComplete="off" dir="ltr" aria-label={t.otherBox(title)} aria-invalid={wrong || undefined}
            className="h-11 w-24 text-base tabular-nums" value={typed ?? String(value)}
            onChange={(event) => settings.type(name, plainDigits(event.target.value))} onBlur={() => void settings.flush()}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
          <span className="text-sm text-muted-foreground">{t.unit}</span>
        </div>
      )}
      {wrong && other && <p role="alert" className="text-sm text-destructive">{t.wrong(min, max)}</p>}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </section>
  );
}

export function LimitsSheet({ t, locale, open, settings, onClose }: { t: ReadyCopy; locale: Lang; open: boolean; settings: ReadySettings; onClose: () => void }) {
  const words = ringCopy[locale];
  const field = (name: "table" | "gap", title: string, help: string, unit: (n: number) => string, invalid: string) => {
    const typed = settings.typed[name];
    const wrong = typed !== undefined && typedValue(name, typed) === null;
    return (
      <div className="grid gap-1.5 text-sm">
        <label htmlFor={`setup-limit-${name}`} className="font-medium">{title}</label>
        <p className="text-muted-foreground">{help}</p>
        <div className="flex items-center gap-2">
          <Input id={`setup-limit-${name}`} inputMode="numeric" autoComplete="off" dir="ltr" aria-invalid={wrong || undefined} className="h-11 w-24 text-base tabular-nums"
            value={typed ?? String(settings.values?.[name] ?? "")} onChange={(event) => settings.type(name, plainDigits(event.target.value))} />
          <span className="text-muted-foreground">{unit(Number(typed ?? settings.values?.[name]))}</span>
        </div>
        {wrong && <p role="alert" className="text-destructive">{invalid}</p>}
      </div>
    );
  };
  // leaving the window saves what can be saved; what cannot stays typed
  const leave = () => { void settings.flush(); onClose(); };
  return (
    <SetupSheet open={open} locale={locale} title={t.limits} onClose={leave}>
      <form className="grid gap-4" noValidate onSubmit={(event) => { event.preventDefault(); leave(); }}>
        {field("table", words.tableWaitingTitle, words.tableWaitingHelp, () => words.tableWaitingUnit, words.tableWaitingInvalid)}
        {field("gap", words.phoneGapTitle, words.phoneGapHelp, words.phoneGapUnit, words.phoneGapInvalid)}
        <Button type="submit" size="touch-lg" className="w-full text-base font-semibold">{t.done}</Button>
      </form>
    </SetupSheet>
  );
}

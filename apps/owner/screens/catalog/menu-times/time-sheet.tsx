// Owns the New time window: the ready-made times first, then the form filled in; the same form changes a time's name,
// hours, days and dates. It only makes the time: the screen that opens it saves it.
import { useEffect, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { MAX_MENU_TIME_NAME, type MenuTime } from "@/workers/phase1-foundation/src/domain/menu-times";
import { TourButton } from "@/apps/owner/ui";
import type { Locale } from "../catalog-model";
import { BottomSheet, DiscardQuestion, QuietLine, SheetFrame, useFocusWrong } from "../sheet-parts";
import { newTimeId, nextRamadan, PRESETS, type Preset } from "./model";
import type { TypedMenu } from "./menu-form";
import { DayChips, RangeFields, TickChips } from "./time-fields";
import { datesWords, rangeWords, say, timeName } from "./words";

type Form = { en: string; ar: string; hours: Array<[number | null, number | null]>; days: number[]; from: string; to: string; stops: string[] };
/** A window closed with something typed and not saved; `id` null is a new time. */
type TypedTime = { id: string | null; form: Form; start: string };
/** What the window holds: a time's form, or a special menu's (menu-sheet.tsx). */
export type Typed = TypedTime | TypedMenu;
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

const formOf = (time: MenuTime): Form => ({ en: time.name.en ?? "", ar: time.name.ar ?? "", hours: time.hours.map(([from, to]) => [from, to]),
  days: time.days ?? ALL_DAYS, from: time.from ?? "", to: time.to ?? "", stops: time.stops ?? [] });

/** A ready-made time, or an empty one. Iftar and Suhoor start on the next Ramadan; Iftar stops breakfast, if there is one. */
export function presetForm(preset: Preset | null, times: readonly MenuTime[], today: string): Form {
  const dates = preset?.dated ? nextRamadan(today) : null;
  const breakfast = PRESETS[0]!.name;
  return { en: preset?.name.en ?? "", ar: preset?.name.ar ?? "", hours: [preset ? [...preset.hours] : [null, null]], days: ALL_DAYS, from: dates?.from ?? "", to: dates?.to ?? "",
    stops: preset?.key === "iftar" && dates ? times.filter((time) => time.name.en === breakfast.en || time.name.ar === breakfast.ar).map((time) => time.id) : [] };
}

/** What stops the form, or null. `box` marks the field. */
export function formProblem(form: Form, pageLanguage: Locale | undefined, locale: Locale): { box: "name" | "hours" | "dates"; words: string } | null {
  const named = pageLanguage ? form[pageLanguage].trim() : form.en.trim() || form.ar.trim();
  if (!named) return { box: "name", words: (pageLanguage ?? locale) === "en" ? say(locale, "Name it in English.", "اكتب الاسم بالإنجليزية.") : say(locale, "Name it in Arabic.", "اكتب الاسم بالعربية.") };
  if (form.hours.some(([from, to]) => from === null || to === null)) return { box: "hours", words: say(locale, "Choose From and To.", "اختر وقت البداية والنهاية.") };
  if (form.hours.some(([from, to]) => from === to)) return { box: "hours", words: "" };
  if (form.from && form.to && form.from > form.to) return { box: "dates", words: say(locale, "The last day is before the first day.", "آخر يوم قبل أول يوم.") };
  return null;
}

/** The time the form describes; `others` are the times it may stop, which only a time with dates does. `base`: the time it changes, which keeps
 *  what the form does not ask. */
export function timeOfForm(form: Form, id: string, others: readonly MenuTime[], base: MenuTime | null): MenuTime {
  const en = form.en.trim(), ar = form.ar.trim();
  const stops = form.from || form.to ? form.stops.filter((one) => others.some((time) => time.id === one)) : [];
  return { id, name: { ...(en ? { en } : {}), ...(ar ? { ar } : {}) }, ...(form.days.length < 7 || base?.days?.length === 7 ? { days: form.days } : {}), hours: form.hours as Array<[number, number]>,
    ...(form.from ? { from: form.from } : {}), ...(form.to ? { to: form.to } : {}), ...(stops.length ? { stops } : {}), ...(base?.only ? { only: true } : {}) };
}

type Props = {
  locale: Locale; pageLanguage: Locale | undefined; today: string;
  /** The menu's times. */
  times: readonly MenuTime[];
  /** Null: a new one, picked from the ready-made list first. */
  time: MenuTime | null;
  onSave: (time: MenuTime) => void; onClose: () => void; onDirty?: ((dirty: boolean) => void) | undefined;
  typed?: RefObject<Typed | null> | undefined;
};

export function TimeSheet({ locale, pageLanguage, today, times, time, onSave, onClose, onDirty, typed }: Props) {
  const [left] = useState(() => typed?.current && "form" in typed.current && typed.current.id === (time?.id ?? null) ? typed.current : null);
  const [form, setForm] = useState<Form | null>(() => left ? left.form : time ? formOf(time) : null);
  const [start, setStart] = useState(() => left ? left.start : JSON.stringify(form));
  const [datesOpen, setDatesOpen] = useState(() => Boolean(form?.from || form?.to));
  const [problem, setProblem] = useState<{ box: "name" | "hours" | "dates"; words: string } | null>(null);
  const [asked, setAsked] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const boxes = useFocusWrong(asked);
  const dirty = form !== null && JSON.stringify(form) !== start;
  useEffect(() => { onDirty?.(dirty); }, [dirty]);
  useEffect(() => () => onDirty?.(false), []);
  useEffect(() => { if (typed) typed.current = dirty ? { id: time?.id ?? null, form, start } : null; }, [form, start]);
  // Saved, or thrown away: nothing is kept. Back alone leaves it for next time.
  const done = () => { if (typed) typed.current = null; onClose(); };

  const others = times.filter((one) => one.id !== time?.id);
  const close = () => { if (dirty) setLeaving(true); else done(); };
  const title = time ? timeName(time, locale) : say(locale, "New time", "وقت جديد");
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;

  function pick(preset: Preset | null) {
    const next = presetForm(preset, others, today);
    setForm(next); setStart(JSON.stringify(next)); setDatesOpen(Boolean(preset?.dated));
  }
  const change = (patch: Partial<Form>) => { setProblem(null); setForm((now) => now && { ...now, ...patch }); };
  function save() {
    if (!form) return;
    if (time && !dirty) return done();
    const found = formProblem(form, pageLanguage, locale);
    if (found) { setProblem(found); if (found.box === "dates") setDatesOpen(true); setAsked((count) => count + 1); return; }
    onSave(timeOfForm(form, time?.id ?? newTimeId(), others, time));
    done();
  }

  const language = pageLanguage ?? locale;
  return <BottomSheet locale={locale} onClose={close}>
    <SheetFrame locale={locale} title={title} onClose={close} tour={<TourButton sub="catalog-menu-time" />}
      footer={form && <>
        {problem?.words && <p role="alert" className="text-sm text-destructive">{problem.words}</p>}
        <Button type="button" size="touch-lg" data-testid="time-save" data-help="tour.time.save" className="w-full text-base font-semibold" onClick={save}>{say(locale, "Save", "حفظ")}</Button>
      </>}>
      {!form ? <div className="grid">
        <p className="pb-2 text-sm text-muted-foreground">{say(locale, "Pick one, then change anything.", "اختر واحدًا ثم غيّر ما تريد.")}</p>
        {PRESETS.map((preset) => <button key={preset.key} type="button" data-preset={preset.key} data-help={preset.key === "breakfast" ? "tour.time.preset" : preset.key === "iftar" ? "tour.time.dated" : undefined} onClick={() => pick(preset)}
          className="flex min-h-12 items-center gap-3 border-b py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="grid min-w-0 flex-1">
            <span className="text-sm font-semibold">{preset.name[locale]}</span>
            <span className="text-xs text-muted-foreground">{rangeWords(preset.hours[0], preset.hours[1], locale)}{preset.dated && ` · ${say(locale, "between two dates", "بين تاريخين")}`}</span>
          </span>
          <Next aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </button>)}
        <button type="button" data-preset="own" data-help="tour.time.own" onClick={() => pick(null)} className="flex min-h-12 items-center gap-3 border-b py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="min-w-0 flex-1 text-sm font-semibold">{say(locale, "Your own", "وقت من اختيارك")}</span>
          <Plus aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </div> : <div ref={boxes} className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div data-help="tour.time.name" className="grid gap-4">{([language, language === "en" ? "ar" : "en"] as const).map((lang) => <label key={lang} className="grid gap-1 text-sm font-medium">
          {lang === "en" ? say(locale, "Name in English", "الاسم بالإنجليزية") : say(locale, "Name in Arabic", "الاسم بالعربية")}
          <Input dir={lang === "ar" ? "rtl" : "ltr"} lang={lang} data-name={lang} maxLength={MAX_MENU_TIME_NAME} value={form[lang]} className="h-11"
            aria-invalid={problem?.box === "name" && lang === language ? true : undefined} onChange={(event) => change({ [lang]: event.target.value })} />
        </label>)}</div>
        <div data-help="tour.time.hours" className="grid gap-4">{form.hours.map(([from, to], at) => <RangeFields key={at} locale={locale} from={from} to={to}
          onChange={(nextFrom, nextTo) => change({ hours: form.hours.map((pair, index) => index === at ? [nextFrom, nextTo] : pair) })} />)}</div>
        <div data-help="tour.time.days" className="grid gap-1.5">
          <span className="text-sm font-medium">{say(locale, "Days", "الأيام")}</span>
          <DayChips locale={locale} days={form.days} onChange={(days) => change({ days })} />
        </div>
        <QuietLine help="tour.time.dates" label={say(locale, "Only between two dates", "بين تاريخين فقط")} value={datesWords(form.from, form.to, locale) || say(locale, "No", "لا")}
          open={datesOpen} onToggle={() => setDatesOpen(!datesOpen)} bad={problem?.box === "dates"}>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <div className="grid grid-cols-2 gap-2">
              {(["from", "to"] as const).map((key) => <label key={key} className="grid min-w-0 gap-1 text-sm font-medium">
                {key === "from" ? say(locale, "First day", "أول يوم") : say(locale, "Last day", "آخر يوم")}
                <Input type="date" dir="ltr" data-date={key} className="h-11 w-full min-w-0 px-2" value={form[key]} min={key === "to" ? form.from || undefined : undefined}
                  aria-invalid={problem?.box === "dates" ? true : undefined} onChange={(event) => change({ [key]: event.target.value })} />
              </label>)}
            </div>
            {(form.from || form.to) && <Button type="button" variant="ghost" size="touch" className="justify-self-start" onClick={() => change({ from: "", to: "" })}>{say(locale, "Clear the dates", "امسح التاريخين")}</Button>}
            {(form.from || form.to) && others.length > 0 && <div data-help="tour.time.stops" className="grid gap-1.5">
              <span className="text-sm font-medium">{say(locale, "Stop these on those days", "أوقف هذه في تلك الأيام")}</span>
              <TickChips label={say(locale, "Stop these on those days", "أوقف هذه في تلك الأيام")} items={others.map((one) => ({ id: one.id, name: timeName(one, locale) }))} ticked={form.stops}
                onToggle={(id) => change({ stops: form.stops.includes(id) ? form.stops.filter((one) => one !== id) : [...form.stops, id] })} />
            </div>}
          </div>
        </QuietLine>
      </div>}
    </SheetFrame>
    <DiscardQuestion locale={locale} open={leaving} onKeep={() => setLeaving(false)} onDiscard={done} />
  </BottomSheet>;
}

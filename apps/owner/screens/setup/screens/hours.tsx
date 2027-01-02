// The "hours" screen of the new setup (piece C of docs/specs/ui-refactor/ONBOARDING.md): "When are you open?". The real
// hours part of the page, the days the times are for (several at once), when they open and close or that they are closed,
// the week in one line, holidays and the clock. Times are saved as they are set. Excludes the rules (hours-pick.ts); the
// time boxes and the holidays are the page editor's hours window, the picture and the time zones its own parts.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, Globe, Moon, PartyPopper } from "lucide-react";
import { zoneWords } from "@/apps/shared/clock";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { pick } from "@/apps/owner/screens/live-editor/copy";
import { Switch } from "@/apps/owner/screens/live-editor/editors/controls";
import { pickTimezone } from "@/apps/owner/screens/live-editor/editors/hours-days";
import { SpecialDates, TimeBoxes } from "@/apps/owner/screens/live-editor/editors/hours-editor";
import { DAY_NAMES, DEFAULT_TIMEZONE, specialRowsFrom, specialRowsProblem, type DayRow } from "@/apps/owner/screens/live-editor/editors/hours-model";
import { cityName, findZones, timeIn } from "@/apps/owner/screens/live-editor/look/zones";
import { PagePicture } from "@/apps/owner/screens/live-editor/picture/page-picture";
import type { PictureCut } from "@/apps/owner/screens/live-editor/picture/picture-html";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { useReading } from "../reading";
import { openingScheduleData } from "@/workers/phase1-foundation/src/profile-ui/site/opening-schedule";
import { PAGE_PARTS } from "@/apps/owner/screens/live-editor/picture/page-parts";
import { useSetup, useStepFrame } from "../step";
import { firstPick, halfSet, longDayLine, restLine, SATURDAY_FIRST, valueOf, weekLine, writeHours, type DayPick } from "./hours-pick";
import { SetupRow } from "./setup-row";

/** The page's hours band alone, without the room it keeps on the page. */
const HOURS_CUT: PictureCut = {
  target: PAGE_PARTS.hours,
  head: false,
  adjust: (doc) => {
    // the cut keeps a top bar that carries icon drawings (the language switch), so it is hidden here
    doc.querySelector<HTMLElement>(PAGE_PARTS.bar)?.style.setProperty("display", "none");
    const band = doc.querySelector<HTMLElement>(PAGE_PARTS.hours);
    if (band) { band.style.minHeight = "0"; band.style.paddingBottom = "14px"; }
  },
};

/** What the page's own script offers (public/profile-assets/site/open-status.js), loaded inside the picture. */
type OpenStatus = { state: (data: unknown, at: number) => unknown; words: (state: unknown, lang: string) => { line: string } };

const hoursKey = (model: ProfileModel) => JSON.stringify([model.openingHours, model.openingWeek?.intervals ?? null]);

export default function Screen() {
  const { locale, ctx, businessId, pageId, model, update, fields, setFields, confirm } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const { hoursHint } = useReading();
  const [chosen, setChosen] = useState<DayPick>(() => firstPick(model));
  const [open, setOpen] = useState<"special" | "clock" | null>(null);
  const [query, setQuery] = useState("");
  const [hint, setHint] = useState("");
  // Days that are not picked stay as `base` has them; `written` tells this screen's own saves from hours that arrive
  // meanwhile (photos still being read), which start the screen again.
  const base = useRef(model);
  const written = useRef(hoursKey(model));
  const key = hoursKey(model);
  useEffect(() => {
    if (key === written.current) return;
    written.current = key;
    base.current = model;
    setChosen(firstPick(model));
  }, [key, model]);

  /** Shows the pick and saves what it makes. `settle`: a time was set, so these hours are the ones to come back to. */
  function apply(next: DayPick, settle: boolean) {
    setChosen(next);
    setHint("");
    let saved: ProfileModel = model;
    update((current) => {
      saved = writeHours(current, base.current, next);
      written.current = hoursKey(saved);
      if (settle) base.current = saved;
      return saved;
    });
    setFields((now) => ({ ...now, hours: !saved.openingHours.length ? "empty" : now.hours === "empty" ? "ok" : now.hours }));
  }
  const pickDays = (days: number[]) => apply({
    days: [...days].sort((a, b) => a - b),
    value: chosen.days.length ? chosen.value : valueOf(base.current, days[0] ?? 0),
  }, false);
  const press = (day: number) => pickDays(chosen.days.includes(day) ? chosen.days.filter((each) => each !== day) : [...chosen.days, day]);
  const every = chosen.days.length === 7;
  const retime = (patch: Partial<DayRow>) => apply({ days: chosen.days, value: { ...chosen.value, ...patch } }, true);

  const special = specialRowsFrom(model);
  const specialProblem = specialRowsProblem(special, locale);
  const timezone = model.openingWeek?.timezone || model.cafeTimeZone || DEFAULT_TIMEZONE;
  const arrange = useCallback((doc: Document) => {
    const script = (doc.defaultView as (Window & { SiteOpenStatus?: OpenStatus }) | null)?.SiteOpenStatus;
    const data = openingScheduleData(model as unknown as Parameters<typeof openingScheduleData>[0]);
    const line = doc.querySelector("[data-open-line]");
    if (script && data && line) line.textContent = script.words(script.state(data, Date.now()), doc.documentElement.lang).line;
  }, [model]);
  const zones = useMemo(() => (open === "clock" ? findZones(query, timezone) : []), [open, query, timezone]);

  useStepFrame({
    hint,
    onPrimary: () => {
      if (specialProblem) { setOpen("special"); setHint(specialProblem); return false; }
      if (halfSet(chosen)) { setHint(t("Set both times: opens and closes.", "حدّد الوقتين: الفتح والإغلاق.")); return false; }
      confirm(["hours"]);
      return true;
    },
  });

  const chip = (on: boolean) => cn("min-h-12 min-w-0 rounded-xl px-0.5 text-[0.8125rem] outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95 motion-reduce:transition-none",
    on ? "bg-foreground font-semibold text-background" : "bg-muted");

  return (
    <div className="grid gap-3">
      <h1 className="text-2xl font-semibold">{t("When are you open?", "متى تفتحون؟")}</h1>
      {model.openingHours.length ? (
        <PagePicture businessId={businessId} pageId={pageId} locale={locale} model={model} cut={HOURS_CUT} testId="setup-hours-picture" help="list.picture"
          title={t("Opening hours on your page", "مواعيد العمل في صفحتك")} maxHeight="none" arrange={arrange} />
      ) : (
        <p className="rounded-2xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          {hoursHint
            ? <span data-hours-hint>{t("Your posts say:", "في منشوراتك:")} <bdi className="font-semibold text-foreground">{hoursHint}</bdi></span>
            : t("Your hours show here, as guests see them.", "تظهر مواعيدك هنا كما يراها العملاء.")}
        </p>
      )}

      <section className="grid gap-2" aria-label={t("These times are for", "هذه المواعيد لأيام")}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">{t("These times are for", "هذه المواعيد لأيام")}</h2>
          {fields.hours === "unsure" && <span className="text-xs text-muted-foreground" data-from-posts>{t("From your posts", "من منشوراتك")}</span>}
        </div>
        <div role="group" data-help="tour.setup.hours.days" aria-label={t("Days", "الأيام")} className="grid grid-cols-3 gap-1.5 min-[360px]:grid-cols-4">
          {SATURDAY_FIRST.map((day) => (
            <button key={day} type="button" data-day={day} aria-pressed={chosen.days.includes(day)} className={chip(chosen.days.includes(day))} onClick={() => press(day)}>{DAY_NAMES[locale][day]}</button>
          ))}
          <button type="button" data-all-days aria-pressed={every} className={cn(chip(false), "border border-dashed border-muted-foreground/50 bg-background font-semibold")}
            onClick={() => pickDays(every ? [] : [0, 1, 2, 3, 4, 5, 6])}>{t("All days", "كل الأيام")}</button>
        </div>
      </section>

      {restLine(model, chosen.days, locale) && <p className="text-sm text-muted-foreground" data-rest>{restLine(model, chosen.days, locale)}</p>}
      {!chosen.days.length && <p role="status" className="text-sm text-muted-foreground">{t("Press the days first.", "اختر الأيام أولًا.")}</p>}
      {chosen.days.length > 0 && chosen.value.open && <div data-help="tour.setup.hours.times"><TimeBoxes locale={locale} of="" pen say={longDayLine(chosen.value, locale)} start={chosen.value.start} end={chosen.value.end} onChange={retime} /></div>}

      <div>
        {chosen.days.length > 0 && (
          <SetupRow icon={Moon} title={t("Closed these days", "مغلق في هذه الأيام")} testId="closed" help="tour.setup.hours.closed"
            end={<Switch label={t("Closed these days", "مغلق في هذه الأيام")} checked={!chosen.value.open} onCheckedChange={(closed) => retime({ open: !closed })} />} />
        )}
        <SetupRow icon={CalendarDays} title={t("Your week", "أسبوعك")} sub={weekLine(model, locale)} testId="week" />
        <SetupRow icon={PartyPopper} title={t("Holiday or special day", "إجازة أو يوم خاص")} testId="special" help="tour.setup.hours.special"
          sub={special.length ? t(`${special.length} added`, `المضاف: ${special.length}`) : t("None", "لا يوجد")} open={open === "special"} onPress={() => setOpen(open === "special" ? null : "special")}>
          <SpecialDates locale={ctx.locale} model={model} timezone={timezone} onChange={(next) => { setHint(""); update(() => next); }} />
        </SetupRow>
        <SetupRow icon={Globe} title={t("Clock", "التوقيت")} sub={zoneWords(timezone, locale)} testId="clock" help="tour.setup.hours.clock" open={open === "clock"} onPress={() => { setQuery(""); setOpen(open === "clock" ? null : "clock"); }}>
          <Input type="search" dir="auto" aria-label={t("Type a city", "اكتب اسم مدينة")} placeholder={t("Type a city", "اكتب اسم مدينة")} value={query} className="h-12 text-base" onChange={(event) => setQuery(event.target.value)} />
          {!zones.length && <p role="status" className="text-center text-sm text-muted-foreground">{t("No city with this name. Try the biggest city near you.", "لا توجد مدينة بهذا الاسم. جرّب أكبر مدينة قريبة منك.")}</p>}
          <ul className="grid max-h-64 grid-cols-1 gap-1 overflow-y-auto">
            {zones.map((zone) => (
              <li key={zone} className="grid">
                <button type="button" data-zone={zone} aria-pressed={zone === timezone} onClick={() => { update((current) => pickTimezone(current, zone)); setOpen(null); }}
                  className={cn("flex min-h-12 items-center gap-3 rounded-xl px-3 text-start", zone === timezone ? "bg-foreground text-background" : "active:bg-muted")}>
                  <span className="min-w-0 flex-1 truncate font-semibold">{cityName(zone, locale)}</span>
                  <span className="shrink-0 text-sm tabular-nums">{timeIn(zone, locale)}</span>
                  {zone === timezone && <Check aria-hidden="true" className="size-4 shrink-0" />}
                </button>
              </li>
            ))}
          </ul>
        </SetupRow>
      </div>
    </div>
  );
}

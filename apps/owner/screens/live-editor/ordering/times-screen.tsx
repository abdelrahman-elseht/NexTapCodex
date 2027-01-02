// Owns "When do you take orders?": while open, day and night or chosen times, for all the order types together or one of
// them, with the times as they fall on a real day. Saved on Done and on leaving. Excludes loading and writing
// (use-order-modes.ts) and the working out (../editors/order-times-model.ts).
import { useEffect, useRef, useState } from "react";
import { DayRows } from "../editors/hours-editor";
import { DAY_NAMES, rowsOfWeek, weekOf, type DayRow } from "../editors/hours-model";
import { dayLine, MAX_BUFFER, minutes, PLAN_TYPE, preview, timesToSave, typeTimes, weekFromHours, WEEKDAY_NAMES, type TypeTimes } from "../editors/order-times-model";
import { Buffer } from "../editors/order-types-form";
import { arMinutes } from "@/workers/phase1-foundation/src/domain/arabic-minutes";
import type { OwnerOrderModes } from "@/workers/phase1-foundation/src/domain/order-modes";
import type { OrderStops } from "@/workers/phase1-foundation/src/domain/order-stops";
import type { OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";
import { TourButton } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import { useCloseWarning, useLeaveAsk } from "../leave-ask";
import { useSaveOnPageLeave } from "../use-save-on-page-leave";
import type { ProfileModel } from "../profile-model";
import { ChoiceCard, ValueLine } from "../question-screen/answers";
import { QuestionScreen, type SaveState } from "../question-screen/question-screen";
import { MODES, type Mode } from "./charges";
import { modeWord } from "./words";

type Who = Mode | "all";
const NOTHING = {} as ProfileModel;

/** The same choice and margins, whatever the typed form. */
const same = (a: TypeTimes, b: TypeTimes) => JSON.stringify(timesToSave({}, { onsite: a })) === JSON.stringify(timesToSave({}, { onsite: b }));

/** Help's marker on the first day. */
const DAY = { help: "tour.order-times.day" } as const;

/** The "Order times" line: one answer when every type on the page has the same one. */
export function timesValue(locale: Locale, on: readonly Mode[], times: OrderTimes): string {
  const forms = on.map((mode) => typeTimes(times[mode]));
  const first = forms[0];
  if (!first) return "";
  if (!forms.every((form) => same(form, first))) return pick(locale, "Different for each", "تختلف حسب الطريقة");
  if (first.kind === "always") return pick(locale, "Day and night", "ليلًا ونهارًا");
  if (first.kind === "own") return pick(locale, "Chosen times", "مواعيد محددة");
  return first.start === "0" && first.stop === "0" ? pick(locale, "While you are open", "أثناء ساعات العمل")
    : pick(locale, "While you are open, with a margin", "أثناء ساعات العمل، مع مهلة");
}

export function TimesScreen({ locale, data, on, times, stops, save, onSave, onBack, onOpenHours }: {
  locale: Locale; data: OwnerOrderModes; on: Mode[]; times: OrderTimes; stops: OrderStops; save: SaveState;
  onSave: (next: OrderTimes) => Promise<boolean>; onBack: () => void; onOpenHours: () => void;
}) {
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [forms, setForms] = useState<Partial<Record<Mode, TypeTimes>>>(() => Object.fromEntries(on.map((mode) => [mode, typeTimes(times[mode])])));
  const [chosen, setChosen] = useState<Who>(() => {
    const first = typeTimes(times[on[0]!]);
    return on.every((mode) => same(typeTimes(times[mode]), first)) ? "all" : on[0]!;
  });
  const [buffersOpen, setBuffersOpen] = useState(false);
  const [now] = useState(() => new Date());
  const who: Who = on.length < 2 ? on[0]! : chosen;
  const targets = who === "all" ? on : [who];
  const lead = forms[targets[0]!] ?? typeTimes(undefined);
  const agreed = targets.every((mode) => same(forms[mode] ?? typeTimes(undefined), lead));
  const next = timesToSave(times, forms);
  const changed = next === null || JSON.stringify(next) !== JSON.stringify(times);

  const change = (patch: Partial<TypeTimes>) => setForms((current) => ({
    ...current, ...Object.fromEntries(targets.map((mode) => [mode, { ...(current[targets[0]!] ?? lead), ...patch }])),
  }));

  const pending = useRef<OrderTimes | null>(null);
  pending.current = changed ? next : null;
  const write = useRef(onSave);
  write.current = onSave;
  const sent = useRef(false);
  useEffect(() => () => { if (pending.current && !sent.current) void write.current(pending.current); }, []);
  useSaveOnPageLeave(() => pending.current && !sent.current && write.current(pending.current));
  const leave = useLeaveAsk({ open: true, visit: 1, working: NOTHING }, NOTHING, locale, onBack);
  useEffect(() => { if (next === null) leave.typed(); else leave.stored(); });
  useCloseWarning(() => changed);

  const { plan, emptied, hasHours } = preview(data, next ?? times, now);
  const rows = lead.kind === "own" ? rowsOfWeek(lead.week ?? []) : [];
  const updateDay = (index: number, patch: Partial<DayRow>) => change({ week: weekOf(rows.map((row, position) => (position === index ? { ...row, ...patch } : row))) });
  const arabic = (typed: string) => { const n = minutes(typed); return n === null ? typed : arMinutes(n); };
  const margins = [
    lead.start !== "0" && t(`Starts ${lead.start} min ${lead.startSide} opening`, `يبدأ ${lead.startSide === "after" ? "بعد" : "قبل"} الفتح بـ ${arabic(lead.start)}`),
    lead.stop !== "0" && t(`Stops ${lead.stop} min ${lead.stopSide} closing`, `يتوقف ${lead.stopSide === "after" ? "بعد" : "قبل"} الإغلاق بـ ${arabic(lead.stop)}`),
  ].filter(Boolean).join(t(", ", "، "));
  const name = who === "all" ? "" : modeWord(locale, who, data.booking);

  return (
    <>
      <QuestionScreen locale={locale} testId="page-ordering-times" corner={<TourButton sub="page-ordering-times" />} onBack={leave.request} title={t("When do you take orders?", "متى تستقبل الطلبات؟")} save={save}
        onDone={async () => {
          if (next === null) return false;
          sent.current = true;
          const ok = changed ? await onSave(next) : true;
          if (ok) onBack(); else sent.current = false;
          return ok;
        }}
        foot={agreed && lead.kind === "hours" ? (
          <div>
            <ValueLine help="tour.order-times.margin" label={t("Start or stop a bit earlier or later", "ابدأ أو أوقف قبل أو بعد بقليل")} value={margins || t("No", "لا")} open={buffersOpen} onPress={() => setBuffersOpen(!buffersOpen)} />
            {buffersOpen && (
              <div className="grid gap-3 pb-3">
                <Buffer locale={locale} name={name || t("Orders", "الطلبات")} label={t("Start", "البداية")} value={lead.start} side={lead.startSide}
                  sides={[["after", t("after opening", "بعد الفتح")], ["before", t("before opening", "قبل الفتح")]]} onValue={(start) => change({ start })} onSide={(startSide) => change({ startSide })} />
                <Buffer locale={locale} name={name || t("Orders", "الطلبات")} label={t("Stop", "النهاية")} value={lead.stop} side={lead.stopSide}
                  sides={[["before", t("before closing", "قبل الإغلاق")], ["after", t("after closing", "بعد الإغلاق")]]} onValue={(stop) => change({ stop })} onSide={(stopSide) => change({ stopSide })} />
                {next === null && <p role="alert" className="text-sm text-destructive">{t(`Minutes are a number from 0 to ${MAX_BUFFER}.`, `الدقائق رقم من 0 إلى ${MAX_BUFFER}.`)}</p>}
              </div>
            )}
          </div>
        ) : undefined}>
        {on.length > 1 && (
          <div role="radiogroup" data-help="tour.order-times.which" aria-label={t("Which orders", "أي طلبات")} className="flex flex-wrap gap-2">
            {(["all", ...MODES.filter((mode) => on.includes(mode))] as Who[]).map((value) => (
              <button key={value} type="button" role="radio" aria-checked={who === value} onClick={() => setChosen(value)}
                className={`min-h-11 rounded-full border px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${who === value ? "border-foreground bg-foreground text-background" : "bg-background"}`}>
                {value === "all" ? t("All", "الكل") : modeWord(locale, value, data.booking)}
              </button>
            ))}
          </div>
        )}
        {!agreed && <p role="status" className="text-sm text-muted-foreground">{t("Different for each now. A choice here sets all of them.", "المواعيد تختلف حسب الطريقة الآن. الاختيار هنا يطبَّق عليها كلها.")}</p>}
        <div role="radiogroup" aria-label={t("When do you take orders?", "متى تستقبل الطلبات؟")} className="grid gap-2" data-help="order.times">
          <ChoiceCard role="radio" help="tour.order-times.open" on={agreed && lead.kind === "hours"} label={t("While we are open", "أثناء ساعات العمل")} onPress={() => change({ kind: "hours" })} />
          <ChoiceCard role="radio" help="tour.order-times.always" on={agreed && lead.kind === "always"} label={t("Day and night", "ليلًا ونهارًا")} onPress={() => change({ kind: "always" })} />
          <ChoiceCard role="radio" help="tour.order-times.own" on={agreed && lead.kind === "own"} label={t("Chosen times", "مواعيد محددة")}
            onPress={() => change({ kind: "own", week: lead.week ?? weekFromHours(data.hours) })} />
        </div>
        {!hasHours && (
          <div role="status" className="grid gap-2 rounded-xl border border-amber-500 p-3 text-sm">
            <p>{t("No opening hours yet, so orders are accepted at any time until you add them.", "لا توجد ساعات عمل بعد، لذلك تُقبل الطلبات في أي وقت إلى أن تضيفها.")}</p>
            <button type="button" className="min-h-11 justify-self-start underline underline-offset-4" onClick={onOpenHours}>{t("Add opening hours", "أضف ساعات العمل")}</button>
          </div>
        )}
        {agreed && lead.kind === "own" && <DayRows locale={locale} dayNames={DAY_NAMES[locale]} rows={rows} onUpdate={updateDay} of={name || t("Orders", "الطلبات")} dayHelp={DAY.help} />}
        {agreed && lead.kind === "own" && !lead.week?.length && (
          <p role="status" className="text-sm font-medium text-destructive">{t("No day is on, so guests cannot order at all.", "لا يوجد يوم مفعّل، فلن يستطيع العملاء الطلب أبدًا.")}</p>
        )}
        <ul className="grid gap-1 text-sm text-muted-foreground">
          {targets.map((mode, index) => (
            <li key={mode} data-help={index === 0 ? "tour.order-times.result" : undefined} data-day-line="">
              {dayLine(locale, modeWord(locale, mode, data.booking), plan, mode, now)}
              {stops[PLAN_TYPE[mode]] && <span className="font-semibold text-destructive"> {t("Stopped now.", "متوقف الآن.")}</span>}
              {(emptied[mode]?.length ?? 0) > 0 && (
                <span role="status" className="block font-medium text-destructive">
                  {t("This leaves no time for orders on ", "لا يبقى وقت للطلبات يوم ")}{emptied[mode]!.map((day) => WEEKDAY_NAMES[locale][day]).join(t(", ", " ويوم "))}
                </span>
              )}
            </li>
          ))}
        </ul>
        {who === "all" && on.length > 1 && lead.kind === "own" && <p className="text-xs text-muted-foreground">{t("These times are used for every way people order.", "هذه المواعيد لكل طرق الطلب.")}</p>}
        <ul className="grid gap-1 text-xs text-muted-foreground">
          {targets.includes("onsite") && !data.liveOrders && <li>{t("On your plan a table order only shows a code to your waiter, so times do not block it.", "في باقتك طلب الطاولة يُظهر رمزًا للنادل فقط، فلا تمنعه المواعيد.")}</li>}
          {targets.includes("pickup") && <li>{data.booking
            ? t("A booking is judged by the time the guest picks, not by when they send it. With no time, it is accepted.", "الحجز يُحسب بالموعد الذي يختاره العميل، لا بوقت إرساله. وإن لم يختر موعدًا يُقبل.")
            : t("Pickup is judged by the pickup time the guest picks, not by when they send.", "الاستلام يُحسب بموعد الاستلام الذي يختاره العميل، لا بوقت الإرسال.")}</li>}
          <li>{t("A day marked closed closes every way, even day and night. “Stop orders” does too.", "اليوم المعلَّم مغلقًا يوقف كل الطرق حتى لو ليلًا ونهارًا، وكذلك «إيقاف الطلبات».")}</li>
        </ul>
      </QuestionScreen>
      {leave.question}
    </>
  );
}

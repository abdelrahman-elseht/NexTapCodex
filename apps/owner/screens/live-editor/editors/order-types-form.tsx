// Owns what "Order types and times" draws: one card per offered type (on or off, and when it takes orders), the line that
// shows the result on a real day, and the plain facts that close a type whatever is chosen. Excludes loading and saving
// (order-modes-editor.tsx) and the working out (order-times-model.ts).
import { useId, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { arMinuteWord } from "@/workers/phase1-foundation/src/domain/arabic-minutes";
import type { OwnerOrderModes } from "@/workers/phase1-foundation/src/domain/order-modes";
import type { OrderStops } from "@/workers/phase1-foundation/src/domain/order-stops";
import { pick, type Locale } from "../copy";
import { DAY_NAMES, rowsOfWeek, weekOf, type DayRow } from "./hours-model";
import { DayRows } from "./hours-editor";
import { dayLine, minutes, modeName, openAt, ORDER_MODES, PLAN_TYPE, preview, timesToSave, typeTimes, weekFromHours, WEEKDAY_NAMES,
  type OrderMode, type Side, type TimesKind, type TypeTimes } from "./order-times-model";

const selectClass = "h-11 w-full min-w-0 rounded-md border bg-background px-3 text-base";
// wraps under the number where the words would be cut off (a 320 px phone)
const sideClass = `${selectClass} flex-1 basis-40`;
const note = "text-sm text-muted-foreground";

const KINDS: Array<[TimesKind | "off", string, string]> = [
  ["hours", "Follows opening hours", "حسب مواعيد العمل"],
  ["own", "Its own times", "مواعيد خاصة"],
  ["always", "Always on", "مفعّل دائمًا"],
  ["off", "Off", "متوقف"],
];

export function Buffer({ locale, name, label, value, side, sides, onValue, onSide }: {
  locale: Locale; name: string; label: string; value: string; side: Side; sides: Array<[Side, string]>;
  onValue: (value: string) => void; onSide: (side: Side) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id={id} inputMode="numeric" dir="ltr" autoComplete="off" aria-label={`${name}: ${label}, ${pick(locale, "minutes", "بالدقائق")}`}
          aria-invalid={minutes(value) === null} className="h-11 w-16 shrink-0 text-center text-base" value={value} onChange={(event) => onValue(event.target.value)} />
        <span className={note}>{pick(locale, "min", arMinuteWord(minutes(value) ?? 0))}</span>
        <select className={sideClass} aria-label={`${name}: ${label}, ${sides.map(([, word]) => word).join(pick(locale, " or ", " أو "))}`} value={side} onChange={(event) => onSide(event.target.value as Side)}>
          {sides.map(([key, word]) => <option key={key} value={key}>{word}</option>)}
        </select>
      </div>
    </div>
  );
}

function HoursBuffers({ locale, name, times, onChange }: { locale: Locale; name: string; times: TypeTimes; onChange: (patch: Partial<TypeTimes>) => void }) {
  const [open, setOpen] = useState(() => times.start !== "0" || times.stop !== "0");
  const id = useId();
  return (
    <div className="grid gap-2">
      <Button type="button" variant="ghost" className="min-h-11 h-auto justify-self-start whitespace-normal px-0 text-start underline underline-offset-4" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {pick(locale, "Start or stop earlier or later", "ابدأ أو أوقف مبكرًا أو متأخرًا")}
      </Button>
      {open && (
        <div id={id} className="grid gap-3">
          <Buffer locale={locale} name={name} label={pick(locale, "Start", "يبدأ")} value={times.start} side={times.startSide}
            sides={[["after", pick(locale, "after opening", "بعد الفتح")], ["before", pick(locale, "before opening", "قبل الفتح")]]}
            onValue={(start) => onChange({ start })} onSide={(startSide) => onChange({ startSide })} />
          <Buffer locale={locale} name={name} label={pick(locale, "Stop", "يتوقف")} value={times.stop} side={times.stopSide}
            sides={[["before", pick(locale, "before closing", "قبل الإغلاق")], ["after", pick(locale, "after closing", "بعد الإغلاق")]]}
            onValue={(stop) => onChange({ stop })} onSide={(stopSide) => onChange({ stopSide })} />
        </div>
      )}
    </div>
  );
}

export type OrderTypesFormProps = {
  locale: Locale;
  data: OwnerOrderModes;
  selected: OrderMode[];
  forms: Partial<Record<OrderMode, TypeTimes>>;
  /** The running "Stop orders", when the screen could read them. */
  stops: OrderStops;
  now: Date;
  /** The type whose switch-off was refused, being the last one on. */
  lastOn: OrderMode | null;
  onTurn: (mode: OrderMode, on: boolean) => void;
  onTimes: (mode: OrderMode, patch: Partial<TypeTimes>) => void;
  onOpenHours?: (() => void) | undefined;
};

export function OrderTypesForm({ locale, data, selected, forms, stops, now, lastOn, onTurn, onTimes, onOpenHours }: OrderTypesFormProps) {
  const offered = ORDER_MODES.filter((mode) => data.presetOrderModes.includes(mode));
  // While a number is not valid, the lines keep the stored times.
  const { plan, emptied, hasHours } = preview(data, timesToSave(data.orderTimes, forms) ?? data.orderTimes, now);
  const names = (mode: OrderMode) => modeName(locale, mode, data.booking);
  const unavailable = ORDER_MODES.filter((mode) => !data.presetOrderModes.includes(mode)).map(names).join(pick(locale, ", ", "، "));
  if (!offered.length) return <p className={note}>{pick(locale, "This business type offers no order types.", "هذا النوع من النشاط ليس فيه أنواع طلب.")}</p>;
  return (
    <div className="grid gap-3">
      {!hasHours && (
        <div role="status" className="grid gap-2 rounded-xl border border-amber-500 p-3 text-sm">
          <p>{pick(locale, "No opening hours yet, so orders are accepted at any time until you add them.", "لا توجد مواعيد عمل بعد، لذلك تُقبل الطلبات في أي وقت حتى تضيفها.")}</p>
          {onOpenHours && (
            <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={onOpenHours}>
              {pick(locale, "Add opening hours", "أضف مواعيد العمل")}
            </Button>
          )}
        </div>
      )}
      {offered.map((mode) => {
        const name = names(mode);
        const on = selected.includes(mode);
        const times = forms[mode] ?? typeTimes(data.orderTimes[mode]);
        const stopped = Boolean(stops[PLAN_TYPE[mode]]);
        const open = openAt(plan, mode, now);
        const days = emptied[mode] ?? [];
        const rows = times.kind === "own" ? rowsOfWeek(times.week ?? []) : [];
        const change = (patch: Partial<TypeTimes>) => onTimes(mode, patch);
        const updateDay = (index: number, patch: Partial<DayRow>) => change({ week: weekOf(rows.map((row, position) => (position === index ? { ...row, ...patch } : row))) });
        return (
          <section key={mode} aria-label={name} className="grid gap-2 rounded-xl border p-3 max-[359px]:p-2" data-order-type={mode}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">{name}</h3>
              {on && (
                <span className={cn("rounded-full px-3 py-0.5 text-xs font-semibold", !stopped && open ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800")}>
                  {stopped ? pick(locale, "Stopped", "متوقف") : open ? pick(locale, "Open now", "مفتوح الآن") : pick(locale, "Closed now", "مغلق الآن")}
                </span>
              )}
            </div>
            <select className={selectClass} aria-label={`${name}: ${pick(locale, "when it takes orders", "متى يستقبل الطلبات")}`} value={on ? times.kind : "off"}
              onChange={(event) => {
                const value = event.target.value as TimesKind | "off";
                if (value === "off") return onTurn(mode, false);
                if (!on) onTurn(mode, true);
                change({ kind: value, ...(value === "own" && !times.week ? { week: weekFromHours(data.hours) } : {}) });
              }}>
              {KINDS.map(([value, english, arabic]) => <option key={value} value={value}>{pick(locale, english, arabic)}</option>)}
            </select>
            {lastOn === mode && <p role="alert" className="text-sm text-destructive">{pick(locale, "Keep at least one order type on.", "اترك نوع طلب واحدًا على الأقل مفعّلًا.")}</p>}
            {!on && <p className={note}>{pick(locale, "Guests cannot choose it on your page.", "لا يستطيع العملاء اختياره من صفحتك.")}</p>}
            {on && mode === "onsite" && !data.liveOrders && (
              <p className={note}>{pick(locale, "On your plan a table order only shows a code to your waiter, so times do not block it.", "في باقتك يعرض طلب الطاولة رمزًا للنادل فقط، لذلك لا توقفه المواعيد.")}</p>
            )}
            {on && <p className={note} data-day-line="">{dayLine(locale, name, plan, mode, now)}</p>}
            {on && times.kind === "hours" && hasHours && <HoursBuffers locale={locale} name={name} times={times} onChange={change} />}
            {on && times.kind === "own" && <DayRows locale={locale} dayNames={DAY_NAMES[locale]} rows={rows} onUpdate={updateDay} of={name} />}
            {on && times.kind === "own" && !times.week?.length && (
              <p role="status" className="text-sm font-medium text-destructive">{pick(locale, "No day is on, so guests cannot order it at all.", "لا يوجد يوم مفعّل، لذلك لن يستطيع أحد طلبه.")}</p>
            )}
            {on && days.length > 0 && (
              <p role="status" className="text-sm font-medium text-destructive">
                {pick(locale, "This leaves no time for orders on ", "بهذا لا يبقى وقت للطلبات يوم ")}{days.map((day) => WEEKDAY_NAMES[locale][day]).join(pick(locale, ", ", " ويوم "))}
              </p>
            )}
            {on && mode === "pickup" && (
              <p className={note}>{data.booking
                ? pick(locale, "A booking is judged by the time the guest picks, not by when they send it. With no time, it is accepted.", "يُحسب الحجز بالموعد الذي يختاره العميل، لا بوقت إرساله. وإذا لم يحدد موعدًا يُقبل.")
                : pick(locale, "Pickup is judged by the pickup time the guest picks, not by when they send.", "يُحسب الاستلام بموعد الاستلام الذي يختاره العميل، لا بوقت الإرسال.")}</p>
            )}
          </section>
        );
      })}
      {unavailable && <p className={note}>{pick(locale, `Not offered for this business type: ${unavailable}.`, `غير متاح لهذا النوع من النشاط: ${unavailable}.`)}</p>}
      <ul className="grid gap-1 text-sm text-muted-foreground">
        <li>{pick(locale, "A day marked closed closes every type, even Always on.", "اليوم المحدد كمغلق يوقف كل الأنواع، حتى المفعّل دائمًا.")}</li>
        <li>{pick(locale, "Stop orders closes a type too, even Always on.", "«إيقاف الطلبات» يوقف النوع أيضًا، حتى لو كان مفعّلًا دائمًا.")}</li>
        <li>{pick(locale, "Guests see this after you publish.", "يرى العملاء هذا بعد النشر.")}</li>
      </ul>
    </div>
  );
}

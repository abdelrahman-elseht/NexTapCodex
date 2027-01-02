// The "ways" screen of the new setup (piece L of docs/specs/ui-refactor/ONBOARDING.md): "How do people get their order?".
// The three ways as cards (several, at least one), the number of tables, the delivery price or free, and when orders are
// taken. Every choice is saved as it is made. It is the built Ordering screen made short: its order types and times
// (use-order-ways.ts), its charges and the staff phones screen's table count. Excludes the chosen times window
// (ways-times.tsx), the rules (ways-model.ts) and the bill (bill.tsx).
import { useContext, useEffect, useRef, useState } from "react";
import { CalendarDays, Check, Clock, Minus, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { cn } from "@/apps/shared/utils";
import { plainBox } from "@/apps/owner/number-text";
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import type { OrderTimes } from "@/workers/phase1-foundation/src/domain/order-times";
import { setDeliveryFee, typedAmount } from "../../live-editor/ordering/charges";
import { OrderIcon } from "../../live-editor/ordering/icons";
import { modeWord } from "../../live-editor/ordering/words";
import { currencyLabel, pageCurrency } from "../../live-editor/editors/currency";
import type { OrderMode, TimesKind } from "../../live-editor/editors/order-times-model";
import { StepsContext, useSetup, useStepFrame } from "../step";
import { NumberBox } from "./orders-box";
import { useTypedNumber } from "./orders-typed";
import { SetupRow } from "./setup-row";
import { useOrderWays } from "./use-order-ways";
import { sharedClose, sharedKind, weekOfWay, weekWords, withKind, withStop } from "./ways-model";
import { useTableCount } from "./ways-tables";
import { ChosenTimes } from "./ways-times";

/** Minutes before closing offered for "stop a bit before closing". */
const STOPS = [0, 15, 30, 45, 60];
/** Delivery and pick up are sent by WhatsApp; guests do not see them without one (site-cart-settings.ts). */
const HANDOFF = /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//;

export default function Screen() {
  const { locale, businessId, pageId, plan, model, update } = useSetup();
  const { openSteps } = useContext(StepsContext);
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const ways = useOrderWays();
  const { data, on, offered, times } = ways;
  const [lastOn, setLastOn] = useState(false);
  const [open, setOpen] = useState<"stop" | null>(null);
  const [hint, setHint] = useState("");

  // Tables are asked where the plan rings a phone for them and guests order at a table.
  const tablesShown = plan.ringing && on.includes("onsite");
  const tables = useTableCount(businessId, pageId, tablesShown);

  const currency = pageCurrency(model);
  const charges = (model.orderCharges as OrderCharges | undefined) ?? {};
  const fee = charges.delivery?.deliveryFeeMinor;
  const price = useTypedNumber({
    businessId, pageId, field: "delivery", stored: fee ? String(fee / 100) : "",
    read: (text) => { const value = typedAmount(text); return value === null ? null : value === undefined ? "" : String(value / 100); },
    write: (text) => update((page) => ({ ...page, orderCharges: setDeliveryFee((page.orderCharges as OrderCharges | undefined) ?? {}, typedAmount(text) ?? undefined) })),
  });

  // no number, or 0, is free; a refused one is neither
  const free = !price.bad && !typedAmount(price.text);

  // The chosen times being changed in the window; written when the window or the screen is left.
  const [sheet, setSheet] = useState<OrderTimes | null>(null);
  const draftTimes = useRef<OrderTimes | null>(null);
  const holdTimes = (next: OrderTimes | null) => { draftTimes.current = next; setSheet(next); };
  const change = useRef(ways.change);
  change.current = ways.change;
  const shownTimes = useRef(times);
  shownTimes.current = times;
  const commitTimes = () => {
    const next = draftTimes.current;
    if (next && JSON.stringify(next) !== JSON.stringify(shownTimes.current)) { shownTimes.current = next; void change.current({ orderTimes: next }); }
  };
  const leaving = useRef(commitTimes);
  leaving.current = commitTimes;
  useEffect(() => () => leaving.current(), []);

  useStepFrame({
    hint,
    // the drawing has no "do it later" here; a screen that could not load still has the way past
    ...(ways.loadError && !data ? {} : { skip: null }),
    disabled: !data,
    keep: () => { commitTimes(); if (tablesShown) void tables.save(); },
    onPrimary: async () => {
      setHint("");
      price.commit();
      if (price.bad && on.includes("delivery")) { setHint(t("Check the delivery price.", "راجع سعر التوصيل.")); return false; }
      if (tablesShown && !(await tables.save())) { setHint(tables.bad ? t("Check the number of tables.", "راجع عدد الطاولات.") : t("The number of tables was not saved. Try again.", "لم يُحفظ عدد الطاولات. حاول مرة أخرى.")); return false; }
      commitTimes();
      if (!(await ways.saved())) { setHint(t("This was not saved. Try again.", "لم يُحفظ. حاول مرة أخرى.")); return false; }
      return true;
    },
  });

  const title = <h1 className="text-2xl font-semibold text-balance">{t("How do people get their order?", "كيف يستلم العملاء طلباتهم؟")}</h1>;
  if (!data) {
    return (
      <div className="grid gap-3">
        {title}
        {ways.loadError ? (
          <div role="alert" className="grid gap-2 text-sm">
            <p className="text-destructive">{ways.loadError}</p>
            <Button type="button" variant="outline" size="touch" onClick={() => void ways.reload()}>{t("Try again", "حاول مرة أخرى")}</Button>
          </div>
        ) : <LoadingState />}
      </div>
    );
  }

  const booking = data.booking;
  const notes: Record<OrderMode, string> = {
    onsite: t("They type the table number", "يكتب رقم الطاولة"),
    delivery: t("Sent on WhatsApp", "يصلك على واتساب"),
    pickup: booking ? t("They pick a time", "يختار الموعد") : t("They choose when to come", "يختار وقت الاستلام"),
  };
  function turn(mode: OrderMode) {
    const next = on.includes(mode) ? on.filter((each) => each !== mode) : [...on, mode];
    if (!next.length) { setLastOn(true); return; }
    setLastOn(false);
    setHint("");
    void ways.change({ orderModes: data!.presetOrderModes.filter((each) => next.includes(each)) });
  }

  const kind = sharedKind(times, on);
  const pickKind = (next: TimesKind) => {
    const made = withKind(times, on, next, { openingHours: model.openingHours, ...(model.openingWeek ? { openingWeek: model.openingWeek } : {}), ...(model.openingExceptions ? { openingExceptions: model.openingExceptions } : {}) });
    if (JSON.stringify(made) !== JSON.stringify(times)) void ways.change({ orderTimes: made });
    if (next === "own") holdTimes(made);
  };
  const stop = sharedClose(times, on);
  const stopWords = (minutes: number | null) => minutes === null ? t("Different for each", "يختلف حسب الطريقة") : minutes === 0 ? t("No", "لا")
    : minutes < 0 ? t(`${-minutes} minutes before`, `قبله بـ ${-minutes} دقيقة`) : t(`Takes orders ${minutes} minutes after closing`, `يستقبل الطلبات ${minutes} دقيقة بعد الإغلاق`);
  const noHours = !model.openingHours.length && !model.openingWeek?.intervals?.length;
  const heading = (words: string) => <h2 className="text-sm font-semibold text-muted-foreground">{words}</h2>;
  const failure = ways.state.status === "error" ? ways.state : null;

  return (
    <div className="grid gap-3" data-ways>
      <div className="grid gap-1">
        {title}
        <p className="text-sm text-muted-foreground">{t("Press every way you offer.", "اضغط على كل طريقة تقدمها.")}</p>
      </div>

      <div className="grid gap-2">
        <div role="group" data-help="tour.setup.ways.ways" aria-label={t("Ways to order", "طرق الطلب")} className="grid auto-cols-fr grid-flow-col gap-2">
          {offered.map((mode) => {
            const chosen = on.includes(mode);
            return (
              <button key={mode} type="button" data-way={mode} aria-pressed={chosen} onClick={() => turn(mode)}
                className={cn("relative flex min-w-0 flex-col items-center gap-1.5 rounded-2xl border-2 px-1 pt-7 pb-2 text-center outline-none transition-transform focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.98] motion-reduce:transition-none",
                  chosen ? "border-foreground" : "border-border")}>
                <span aria-hidden="true" className={cn("absolute end-1.5 top-1.5 grid size-6 place-content-center rounded-md", chosen ? "bg-foreground text-background" : "border-2 border-input")}>
                  {chosen && <Check className="size-4" strokeWidth={3} />}
                </span>
                <span aria-hidden="true" className="flex size-10 items-center justify-center [&>svg]:max-h-9 [&>svg]:w-9"><OrderIcon mode={mode} /></span>
                <span className="text-[15px] leading-tight font-semibold">{modeWord(locale, mode, booking)}</span>
                <span className="text-xs leading-snug text-muted-foreground">{notes[mode]}</span>
              </button>
            );
          })}
        </div>
        {lastOn && <p role="alert" className="text-sm text-destructive">{t("Keep at least one on.", "اترك طريقة واحدة على الأقل.")}</p>}
        {(on.includes("delivery") || (on.includes("pickup") && !booking)) && !HANDOFF.test((model.contact.whatsapp ?? "").trim()) && (
          <div role="status" className="grid gap-2 rounded-xl border border-amber-500 p-3 text-sm" data-no-whatsapp>
            <p>{t("Delivery and pick up come on WhatsApp. Guests do not see them until your page has a WhatsApp number.", "طلبات التوصيل والاستلام تصل على واتساب، ولن يراها العملاء حتى تضيف رقم واتساب إلى صفحتك.")}</p>
            <Button type="button" variant="outline" size="touch" className="justify-self-start" onClick={openSteps}>{t("All steps: Numbers, place, pay", "كل الخطوات: الأرقام والمكان والدفع")}</Button>
          </div>
        )}
        {failure && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
            <span>{failure.message}</span>
            {failure.retry && <Button type="button" variant="outline" size="touch" onClick={failure.retry}>{t("Try again", "حاول مرة أخرى")}</Button>}
          </div>
        )}
      </div>

      {tablesShown && tables.status !== "off" && (
        <section className="grid gap-1.5" aria-label={t("Tables", "الطاولات")} data-tables>
          {heading(t("Tables", "الطاولات"))}
          {tables.status === "load-error" ? (
            <div className="grid gap-2 text-sm">
              <p role="alert" className="text-destructive">{t("The number of tables could not load.", "تعذّر تحميل عدد الطاولات.")}</p>
              <Button type="button" variant="outline" size="touch" className="justify-self-start" onClick={tables.reload}>{t("Try again", "حاول مرة أخرى")}</Button>
            </div>
          ) : (
            <div data-help="tour.setup.ways.tables" className="flex min-h-14 items-center gap-2 rounded-xl border-2 border-input py-1 ps-3 pe-1.5">
              <label htmlFor="setup-tables" className="min-w-0 flex-1 text-base font-semibold">{t("How many tables?", "كم طاولة لديك؟")}</label>
              <div className="flex shrink-0 items-center gap-1">
                <Button type="button" variant="secondary" size="touch-icon" aria-label={t("One table less", "طاولة أقل")} disabled={tables.status !== "ready" || !tables.text} onClick={() => tables.step(-1)}><Minus aria-hidden="true" /></Button>
                <input id="setup-tables" data-testid="setup-tables" dir="ltr" inputMode="numeric" enterKeyHint="done" autoComplete="off" maxLength={3} disabled={tables.status !== "ready"}
                  value={tables.text} placeholder={t("Any", "أي")} aria-invalid={tables.bad}
                  className="h-11 w-12 rounded-lg bg-transparent text-center text-lg font-semibold outline-none placeholder:text-sm placeholder:font-normal focus-visible:ring-3 focus-visible:ring-ring/50"
                  onChange={(event) => { setHint(""); tables.type(plainBox(event.currentTarget)); }} onBlur={() => void tables.save()}
                  onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
                <Button type="button" variant="secondary" size="touch-icon" aria-label={t("One table more", "طاولة أكثر")} disabled={tables.status !== "ready"} onClick={() => tables.step(1)}><Plus aria-hidden="true" /></Button>
              </div>
            </div>
          )}
          {tables.bad && <p role="alert" className="text-sm text-destructive">{t("A number from 1 to 500.", "رقم من 1 إلى 500.")}</p>}
          {tables.failed && <p role="alert" className="text-sm text-destructive">{t("Not saved. Press Continue to try again.", "لم يُحفظ. اضغط «متابعة» للمحاولة مرة أخرى.")}</p>}
          {tables.status === "ready" && !tables.text && <p className="text-xs text-muted-foreground">{t("Empty: guests can type any table number.", "فارغ: يمكن للعميل كتابة أي رقم طاولة.")}</p>}
          {tables.clipped > 0 && <p role="status" className="text-xs text-muted-foreground">{t("Some phones' tables were trimmed to fit.", "تم تقليص طاولات بعض الهواتف.")}</p>}
        </section>
      )}

      {on.includes("delivery") && (
        <section className="grid justify-items-start gap-2" aria-label={t("Delivery", "التوصيل")}>
          {heading(t("Delivery", "التوصيل"))}
          <div data-help="tour.setup.ways.price" className="w-full">
            <NumberBox testId="setup-delivery-price" label={t("Delivery price", "سعر التوصيل")} unit={currencyLabel(currency, locale)} value={price.text}
              error={price.bad ? t("Enter a number in the allowed range.", "أدخل رقمًا ضمن الحد المسموح.") : undefined} onType={(text) => { setHint(""); price.type(text); }} onDone={price.commit} />
          </div>
          <button type="button" aria-pressed={free} data-free-delivery data-help="tour.setup.ways.free"
            className={cn("min-h-11 rounded-xl px-4 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50", free ? "bg-foreground font-semibold text-background" : "bg-muted")}
            onClick={() => { price.type(""); price.commit(); }}>{t("Free delivery", "التوصيل مجانًا")}</button>
        </section>
      )}

      {on.length > 0 && (
        <section className="grid gap-2" aria-label={t("Order times", "مواعيد الطلب")}>
          {heading(t("When do you take orders?", "متى تستقبل الطلبات؟"))}
          <div role="radiogroup" data-help="tour.setup.ways.times" aria-label={t("When do you take orders?", "متى تستقبل الطلبات؟")} className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
            {([["hours", t("While open", "أثناء العمل")], ["always", t("Day and night", "ليلًا ونهارًا")], ["own", t("Chosen times", "مواعيد محددة")]] as const).map(([value, words]) => (
              <button key={value} type="button" role="radio" aria-checked={kind === value} data-times={value} onClick={() => pickKind(value)}
                className={cn("min-h-12 min-w-0 rounded-lg px-1 text-sm leading-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50", kind === value ? "bg-foreground font-semibold text-background" : "")}>{words}</button>
            ))}
          </div>
          {kind === null && <p role="status" className="text-sm text-muted-foreground">{t("Each way has its own times now. A choice here sets all of them.", "لكل طريقة مواعيدها الآن. الاختيار هنا يطبَّق عليها كلها.")}</p>}
          {kind === "hours" && noHours && <p role="status" className="text-sm text-muted-foreground">{t("No opening hours yet, so orders are taken at any time.", "لا توجد مواعيد عمل بعد، لذلك تُستقبل الطلبات في أي وقت.")}</p>}
          <div>
            {kind === "own" && (
              <SetupRow icon={CalendarDays} title={t("Your chosen times", "مواعيدك المحددة")} testId="chosen" help="tour.setup.ways.chosen" onPress={() => holdTimes(times)}
                sub={on.every((way) => JSON.stringify(weekOfWay(times, way)) === JSON.stringify(weekOfWay(times, on[0]!))) ? weekWords(weekOfWay(times, on[0]!), locale) : t("Different for each", "تختلف حسب الطريقة")} />
            )}
            {kind === "hours" && !noHours && (
              <SetupRow icon={Clock} title={t("Stop a bit before closing", "أوقف قبل الإغلاق بقليل")} testId="stop" help="tour.setup.ways.stop" sub={stopWords(stop)} open={open === "stop"} onPress={() => setOpen(open === "stop" ? null : "stop")}>
                <div role="radiogroup" aria-label={t("Stop a bit before closing", "أوقف قبل الإغلاق بقليل")} className="flex flex-wrap gap-2">
                  {[...new Set([...STOPS, ...(stop !== null && stop < 0 ? [-stop] : [])])].sort((a, b) => a - b).map((minutes) => (
                    <button key={minutes} type="button" role="radio" aria-checked={stop === 0 - minutes} data-stop={minutes}
                      className={cn("min-h-11 rounded-xl px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50", stop === 0 - minutes ? "bg-foreground font-semibold text-background" : "bg-muted")}
                      onClick={() => { void ways.change({ orderTimes: withStop(times, on, minutes) }); setOpen(null); }}>{minutes ? t(`${minutes} min`, `${minutes} دقيقة`) : t("No", "لا")}</button>
                  ))}
                </div>
              </SetupRow>
            )}
          </div>
        </section>
      )}

      <ChosenTimes locale={locale} open={sheet !== null} ways={on} booking={booking} times={sheet ?? times}
        onChange={holdTimes} onClose={() => { commitTimes(); holdTimes(null); }} />
    </div>
  );
}

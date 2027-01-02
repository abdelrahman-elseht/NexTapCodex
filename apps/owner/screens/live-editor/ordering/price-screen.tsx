// Owns the three money questions under ordering: how much is delivery, do you add tax, do you add table service. The bill
// on top shows the answer; a press saves at once, a typed number when its box is left or on Done. Only what the owner
// changes is written, so a saved tax or service value stays as it is (charges.ts). Excludes the order type cards and times.
import { useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { plainBox } from "@/apps/owner/number-text";
import { DEFAULT_SERVICE, DEFAULT_TAX } from "@/apps/owner/screens/onboarding/cart";
import { TourButton } from "@/apps/owner/ui";
import { pick } from "../copy";
import { Chips, Segmented } from "../editors/controls";
import { CURRENCY_CHOICES, CURRENCY_NAMES, currencyLabel, pageCurrency, withCurrency } from "../editors/currency";
import type { EditorContext } from "../editors/photo-picker";
import { useCloseWarning, useLeaveAsk } from "../leave-ask";
import { useSaveOnPageLeave } from "../use-save-on-page-leave";
import type { ProfileModel } from "../profile-model";
import { ChoiceCard, TextBox, ValueLine } from "../question-screen/answers";
import { QuestionScreen, type SaveState } from "../question-screen/question-screen";
import { Bill } from "./bill";
import { MODES, removeTax, serviceOf, setDeliveryFee, setService, setTax, taxNumbers, taxedModes, toggleTax, typedAmount, typedPercent, type Mode, type ServiceForm } from "./charges";
import { modeList, modeWord } from "./words";

type What = "delivery" | "tax" | "service";
const SHOWN = { open: true, visit: 1 };

export function PriceScreen({ ctx, what, on, booking, model, save, settle, state, trouble, onBack }: {
  ctx: EditorContext; what: What; on: Mode[]; booking: boolean; model: ProfileModel;
  save: (next: ProfileModel) => Promise<boolean>; settle: (current: ProfileModel) => Promise<boolean>; state: SaveState; trouble?: React.ReactNode; onBack: () => void;
}) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const charges = (model.orderCharges as OrderCharges | undefined) ?? {};
  const currency = pageCurrency(model);
  const unit = currencyLabel(currency, locale);
  const egypt = currency === "EGP";
  const taxed = taxedModes(charges, on);
  const taxes = taxNumbers(charges, on);
  const service = serviceOf(charges);

  const storedText = () => what === "delivery" ? (charges.delivery?.deliveryFeeMinor ? String(charges.delivery.deliveryFeeMinor / 100) : "")
    : what === "tax" ? (taxes.length ? String(taxes[0]) : "")
      : service ? String(service.form === "flat" ? service.value / 100 : service.value) : "";
  const [text, setText] = useState(storedText);
  /** "Yes" pressed with no number to start from (a currency with no usual rate): the box waits for one. */
  const [waiting, setWaiting] = useState(false);
  const [form, setForm] = useState<ServiceForm>(() => service?.form ?? "percent");
  const [typed, setTyped] = useState(false);
  const [open, setOpen] = useState<"currency" | "modes" | null>(null);
  const model_ = useRef(model);
  model_.current = model;

  const read = (value: string, as: ServiceForm = form) => (what === "delivery" || (what === "service" && as === "flat") ? typedAmount : typedPercent)(value);
  const bad = read(text) === null;
  const error = bad ? t("Enter a number in the allowed range.", "أدخل رقمًا ضمن الحد المسموح.") : undefined;

  function write(next: OrderCharges, more: Partial<ProfileModel> = {}) {
    const whole = { ...model_.current, ...more, orderCharges: next } as ProfileModel;
    model_.current = whole;
    return save(whole);
  }
  const current = () => (model_.current.orderCharges as OrderCharges | undefined) ?? {};

  /** What the typed number would make of the charges; null while it is not a number. */
  function applied(base: OrderCharges, value: string, as: ServiceForm = form): OrderCharges | null {
    const number = read(value, as);
    if (number === null) return null;
    if (what === "delivery") return setDeliveryFee(base, number);
    if (what === "service") return setService(base, as, number);
    // An emptied box or 0 is no charge, as in every number box.
    return number === undefined ? removeTax(base) : setTax(base, number, on);
  }

  // Another phone's version was taken, or a press changed the charges: the box follows what the page holds now.
  useEffect(() => {
    if (typed) return;
    if (service) setForm(service.form);
    setText(storedText());
  }, [JSON.stringify(charges)]);

  /** Saves what was typed; true when nothing is left unsaved. A save the server did not take stays in the page on screen
   *  and is sent again from there. */
  async function saveTyped(): Promise<boolean> {
    if (!typed) return settle(model_.current);
    const next = applied(current(), text);
    if (!next) return false;
    setTyped(false);
    setWaiting(false);
    if (JSON.stringify(next) === JSON.stringify(current())) return settle(model_.current);
    return write(next);
  }
  const leaving = useRef(() => {});
  leaving.current = () => { if (typed) void saveTyped(); };
  // The phone's own Back leaves without the box losing focus first. A save that failed is not sent again from here.
  useEffect(() => () => { leaving.current(); }, []);
  useSaveOnPageLeave(() => leaving.current());
  const leave = useLeaveAsk({ ...SHOWN, working: model }, model, locale, onBack);
  useEffect(() => { if (typed && bad) leave.typed(); else leave.stored(); });
  useCloseWarning(() => typed);

  function type(value: string) { setText(value); setTyped(true); }

  // The bill follows what is being typed, and keeps the last good number while the box holds a wrong one.
  const drawn = (typed && applied(charges, text)) || charges;
  const billMode: Mode = what === "delivery" ? "delivery" : what === "service" ? "onsite"
    : MODES.find((mode) => taxed.includes(mode)) ?? MODES.find((mode) => on.includes(mode)) ?? "delivery";

  const box = (id: string, label: string, suffix: string) => (
    <TextBox id={id} help={`field.${id}`} label={label} error={error} inputMode="decimal" dir="ltr" enterKeyHint="done" value={text} autoComplete="off"
      placeholder={suffix} autoFocus={waiting} onChange={(event) => type(plainBox(event.currentTarget))} onBlur={() => void saveTyped()}
      onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
  );

  const note = (words: string) => egypt && (
    <p className="flex gap-2 rounded-xl bg-muted p-3 text-sm"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span>{words}</span></p>
  );

  const currencyLine = (
    <div>
      <ValueLine help="field.page-currency" label={t("Currency", "العملة")} value={`${CURRENCY_NAMES[currency][locale]} (${unit})`} open={open === "currency"} onPress={() => setOpen(open === "currency" ? null : "currency")} />
      {open === "currency" && (
        <div className="grid gap-1 pb-3">
          <select id="page-currency" aria-label={t("Currency", "العملة")} className="h-11 rounded-md border bg-background px-3 text-base" value={currency}
            onChange={(event) => { const next = withCurrency(model_.current, event.target.value as typeof currency); model_.current = next; void save(next); }}>
            {CURRENCY_CHOICES.map((code) => <option key={code} value={code}>{`${CURRENCY_NAMES[code][locale]} (${currencyLabel(code, locale)})`}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">{t("Used for every price on your page. Amounts are not converted.", "تُستخدم لكل الأسعار في صفحتك. لا يتم تحويل المبالغ.")}</p>
        </div>
      )}
    </div>
  );

  let title: string, question: React.ReactNode, lines: React.ReactNode = null;
  if (what === "delivery") {
    const free = !charges.delivery?.deliveryFeeMinor && !typed;
    title = t("How much is delivery?", "كم سعر التوصيل؟");
    question = (
      <div className="grid gap-2">
        <div data-help="tour.price.box">{box("charge-delivery-fee", t(`Delivery price (${unit})`, `سعر التوصيل (${unit})`), "0")}</div>
        <ChoiceCard help="tour.price.free" on={free} label={t("Free delivery", "التوصيل مجاني")} onPress={() => { setText(""); setTyped(false); void write(setDeliveryFee(current(), undefined)); }} />
      </div>
    );
  } else {
    const isTax = what === "tax";
    const yes = waiting || (isTax ? taxed.length > 0 : service !== null);
    const usual = egypt ? (isTax ? DEFAULT_TAX : form === "percent" ? DEFAULT_SERVICE : undefined) : undefined;
    const now = isTax ? (taxes.length ? `${taxes.join("% / ")}%` : "") : service ? (service.form === "percent" ? `${service.value}%` : `${service.value / 100} ${unit}`) : "";
    title = isTax ? t("Do you add tax?", "هل تضيف ضريبة؟") : t("Do you add table service?", "هل تضيف خدمة على الطاولة؟");
    const answerNo = () => { setWaiting(false); setTyped(false); setText(""); void write(isTax ? removeTax(current()) : setService(current(), form, undefined)); };
    const answerYes = () => {
      if (yes) return;
      if (usual === undefined) { setWaiting(true); return; }
      setText(String(usual));
      setTyped(false);
      void write(isTax ? setTax(current(), usual, on) : setService(current(), form, usual));
    };
    question = (
      <div role="radiogroup" aria-label={title} className="grid gap-2">
        <ChoiceCard role="radio" help="tour.price.no" on={!yes} label={t("No", "لا")} onPress={answerNo} />
        <ChoiceCard role="radio" help="tour.price.yes" on={yes} label={now ? t(`Yes, ${now}`, `نعم، ${now}`) : usual !== undefined ? t(`Yes, ${usual}%`, `نعم، ${usual}%`) : t("Yes", "نعم")} onPress={answerYes}>
          {yes && (
            <div className="grid gap-2 px-1 pb-1">
              {!isTax && (
                <Segmented label={t("Percent or one amount", "نسبة أم مبلغ ثابت")} value={form}
                  options={[{ value: "percent", label: "%" }, { value: "flat", label: unit }]}
                  onChange={(next) => {
                    // The number stays; it is read as a percent or as an amount from now.
                    setForm(next);
                    const value = applied(current(), text, next);
                    if (value && read(text, next) !== undefined) { setTyped(false); void write(value); } else setTyped(true);
                  }} />
              )}
              {box(isTax ? "charge-tax" : "charge-onsite-service",
                isTax ? t("Tax (%)", "الضريبة (%)") : form === "percent" ? t("Service (%)", "الخدمة (%)") : t(`Service (${unit})`, `الخدمة (${unit})`), "0")}
            </div>
          )}
        </ChoiceCard>
      </div>
    );
    if (isTax && taxed.length > 0) {
      lines = (
        <div>
          <ValueLine help="ordering.tax-on" label={t("Tax on", "الضريبة على")} value={modeList(locale, taxed, booking)} open={open === "modes"} onPress={() => setOpen(open === "modes" ? null : "modes")} />
          {open === "modes" && (
            <div className="pb-3">
              <Chips label={t("Tax applies to", "تُطبَّق الضريبة على")} selected={taxed} options={MODES.filter((mode) => on.includes(mode)).map((mode) => ({ value: mode, label: modeWord(locale, mode, booking) }))}
                // Taking the last one off is "No".
                onToggle={(mode) => { const next = toggleTax(current(), mode, on); if (!taxedModes(next, on).length) setText(""); void write(next); }} />
            </div>
          )}
        </div>
      );
    }
  }

  return (
    <>
      <QuestionScreen locale={locale} testId={`page-ordering-${what}`} corner={<TourButton sub="page-ordering-price" />} onBack={leave.request} title={title} save={state} trouble={trouble}
        picture={<Bill locale={locale} unit={unit} mode={billMode} charges={drawn} lit={what} booking={booking} />}
        onDone={async () => { if (bad) return false; const ok = await saveTyped(); if (ok) onBack(); return ok; }}
        foot={<>{lines}{currencyLine}</>}>
        <div data-help="order.charges" className="grid gap-3">
          {question}
          {what === "tax" && taxes.length > 1 && (
            <p className="text-sm text-muted-foreground">{t(`Your order types hold different numbers (${taxes.join("%, ")}%). A new number replaces them all.`, `طرق الطلب عندك بها أرقام مختلفة (${taxes.join("%، ")}%). الرقم الجديد يحل محلها كلها.`)}</p>
          )}
          {what === "tax" && note(t("14% is Egypt's VAT rate. Add it only if your business is registered for VAT. Ask your accountant.", "14% هي ضريبة القيمة المضافة في مصر. أضفها فقط إذا كان نشاطك مسجلًا في الضريبة، واسأل محاسبك."))}
          {what === "service" && note(t("12% is common, not a legal rate. Only licensed tourist places are clearly allowed to charge it.", "12% نسبة شائعة وليست محددة بقانون. المسموح له بوضوح هو المنشآت السياحية المرخصة فقط."))}
        </div>
      </QuestionScreen>
      {leave.question}
    </>
  );
}

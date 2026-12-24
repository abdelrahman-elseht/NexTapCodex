// Owns the order charges editor (with the checkout offers editor, order-deals-editor.tsx, under it): the page currency (every price on the page), tax (applied to the order types the owner picks, default all enabled ones), on-site service as a percent or a flat amount, and the delivery fee, with a 100-unit example per enabled order type.
// Excludes saving the profile (the screen commits the profile model) and the total math (Worker calculateOrderCharges). Storage stays per order type (orderCharges.onsite/delivery/pickup).
import { useEffect, useState } from "react";
import { calculateOrderCharges, type OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { Input } from "@/apps/shared/components/ui/input";
import { ownerGet } from "@/apps/owner/api";
import { plainDigits, readHundredths } from "@/apps/owner/number-text";
import { pick, type Locale } from "../copy";
import type { ProfileModel } from "../profile-model";
import { Chips, Field, Segmented } from "./controls";
import { OrderDealsEditor } from "./order-deals-editor";
import { CURRENCY_CHOICES, CURRENCY_NAMES, currencyLabel, pageCurrency, withCurrency } from "./currency";
import type { EditorProps } from "./types";

type Mode = "onsite" | "delivery" | "pickup";
type Texts = { tax: string; service: string; deliveryFee: string };
type Key = keyof Texts;
/** On-site service is one of two forms: a percent of the subtotal, or a flat amount. */
type ServiceForm = "percent" | "flat";

const ORDER: Mode[] = ["onsite", "delivery", "pickup"];
const LABELS: Record<Mode, [string, string]> = { onsite: ["On-site", "في المكان"], delivery: ["Delivery", "توصيل"], pickup: ["Pickup", "استلام"] };
const EXAMPLE_MINOR = 10_000;
const MAX_FEE_MINOR = 100_000_000;

/** Removes absent keys so the stored object matches the Worker's optional-field shape. */
function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined && entry !== null && (typeof entry !== "object" || Object.keys(entry).length > 0))) as T;
}

/** A typed percent: undefined for no charge (empty or 0), null when it is not a percent up to 100. */
function parsePercent(text: string): number | undefined | null {
  const value = readHundredths(text);
  return value === null || value === 0 ? undefined : value !== undefined && value <= 10_000 ? value / 100 : null;
}

/** A typed amount in the page currency, as minor units. Same no charge and invalid rules as parsePercent. */
function parseFee(text: string): number | undefined | null {
  const value = readHundredths(text);
  return value === null || value === 0 ? undefined : value !== undefined && value <= MAX_FEE_MINOR ? value : null;
}

/** Whether the field holds something that is neither a charge nor "no charge". */
const badCharge = (texts: Texts, key: Key, serviceForm: ServiceForm) =>
  (key === "deliveryFee" || (key === "service" && serviceForm === "flat") ? parseFee : parsePercent)(texts[key]) === null;

/** Builds the stored charges; tax lands on each chosen order type, service on on-site (percent or flat), the fee on delivery. Null when a field is invalid. */
function composeCharges(texts: Texts, taxModes: Mode[], serviceForm: ServiceForm): OrderCharges | null {
  if ((["tax", "service", "deliveryFee"] as const).some((key) => badCharge(texts, key, serviceForm))) return null;
  const tax = parsePercent(texts.tax);
  const service = serviceForm === "flat" ? parseFee(texts.service) : parsePercent(texts.service);
  const fee = parseFee(texts.deliveryFee);
  return compact({
    onsite: compact({
      taxPercent: taxModes.includes("onsite") ? tax ?? undefined : undefined,
      servicePercent: serviceForm === "percent" ? service ?? undefined : undefined,
      serviceFeeMinor: serviceForm === "flat" ? service ?? undefined : undefined,
    }),
    delivery: compact({ taxPercent: taxModes.includes("delivery") ? tax ?? undefined : undefined, deliveryFeeMinor: fee ?? undefined }),
    pickup: compact({ taxPercent: taxModes.includes("pickup") ? tax ?? undefined : undefined }),
  }) as OrderCharges;
}

function textsFrom(charges: OrderCharges): Texts {
  const taxed = ORDER.map((mode) => charges[mode]?.taxPercent).find((value) => value !== undefined);
  const flat = charges.onsite?.serviceFeeMinor;
  const percent = charges.onsite?.servicePercent;
  return {
    tax: taxed === undefined ? "" : String(taxed),
    service: flat !== undefined ? String(flat / 100) : percent === undefined ? "" : String(percent),
    deliveryFee: charges.delivery?.deliveryFeeMinor === undefined ? "" : String(charges.delivery.deliveryFeeMinor / 100),
  };
}

function serviceFormFrom(charges: OrderCharges): ServiceForm {
  return charges.onsite?.serviceFeeMinor !== undefined ? "flat" : "percent";
}

const money = (minor: number, locale: Locale, unit: string) =>
  `${(minor / 100).toLocaleString(locale === "ar" ? "ar-EG" : "en-US", { maximumFractionDigits: 2 })} ${unit}`;

export function OrderChargesEditor(props: EditorProps) {
  const { ctx, model, onChange } = props;
  const { locale } = ctx;
  const currency = pageCurrency(model);
  const unit = currencyLabel(currency, locale);
  const stored = (model.orderCharges as OrderCharges | undefined) ?? {};
  const [enabled, setEnabled] = useState<Mode[]>(ORDER);
  const [texts, setTexts] = useState<Texts>(() => textsFrom(stored));
  const [serviceForm, setServiceForm] = useState<ServiceForm>(() => serviceFormFrom(stored));
  const [taxChoice, setTaxChoice] = useState<Mode[] | null>(() => {
    const saved = ORDER.filter((mode) => stored[mode]?.taxPercent !== undefined);
    return saved.length ? saved : null;
  });
  const invalidMessage = pick(locale, "Enter a number in the allowed range.", "أدخل رقمًا ضمن الحد المسموح.");

  useEffect(() => {
    let cancelled = false;
    ownerGet<{ orderModes: Mode[] }>(ctx.businessId, ctx.pageId, "/order-modes")
      .then((value) => { if (!cancelled) setEnabled(ORDER.filter((mode) => value.orderModes.includes(mode))); })
      .catch(() => undefined);
    return () => { cancelled = true; };
    // Loads once per opened editor; the screen remounts it for each open.
  }, []);

  // Tax defaults to every enabled order type until the owner picks some.
  const taxModes = (taxChoice ?? enabled).filter((mode) => enabled.includes(mode));

  function commit(next: Texts, modes: Mode[], form: ServiceForm) {
    const charges = composeCharges(next, modes, form);
    if (charges) onChange({ ...model, orderCharges: charges } as ProfileModel);
  }

  function edit(key: Key, text: string) {
    const next = { ...texts, [key]: text };
    setTexts(next);
    commit(next, taxModes, serviceForm);
  }

  // Switching the form keeps the typed number; the stored amount is that number as a percent or in the page currency.
  function chooseServiceForm(form: ServiceForm) {
    setServiceForm(form);
    commit(texts, taxModes, form);
  }

  function toggleTax(mode: Mode) {
    const next = taxModes.includes(mode) ? taxModes.filter((entry) => entry !== mode) : ORDER.filter((entry) => entry === mode || taxModes.includes(entry));
    setTaxChoice(next);
    commit(texts, next, serviceForm);
  }

  // null while a box holds a wrong number: the example then says so, since totals without the charges would be untrue
  const charges = composeCharges(texts, taxModes, serviceForm);
  const errorFor = (key: Key) => (badCharge(texts, key, serviceForm) ? invalidMessage : undefined);
  const label = (mode: Mode) => pick(locale, LABELS[mode][0], LABELS[mode][1]);

  const percentField = (key: Key, id: string, text: string) => (
    <Field id={id} label={text} {...(errorFor(key) ? { error: errorFor(key)! } : {})}>
      <Input id={id} inputMode="decimal" value={texts[key]} aria-invalid={Boolean(errorFor(key))} onChange={(event) => edit(key, plainDigits(event.target.value))} className="min-h-11" />
    </Field>
  );

  return (
    <div className="grid gap-4" data-help="order.charges">
      <Field id="page-currency" label={pick(locale, "Currency", "العملة")} hint={pick(locale, "Used for every price on your page. Amounts are not converted.", "تُستخدم لكل الأسعار في صفحتك. لا يتم تحويل المبالغ.")}>
        <select
          id="page-currency"
          className="h-11 rounded-md border bg-background px-3 text-base"
          value={currency}
          onChange={(event) => onChange(withCurrency(model, event.target.value as typeof currency))}
        >
          {CURRENCY_CHOICES.map((code) => <option key={code} value={code}>{`${CURRENCY_NAMES[code][locale]} (${currencyLabel(code, locale)})`}</option>)}
        </select>
      </Field>
      <Chips
        label={pick(locale, "Tax applies to", "تُطبَّق الضريبة على")}
        selected={taxModes}
        options={enabled.map((mode) => ({ value: mode, label: label(mode) }))}
        onToggle={toggleTax}
      />
      {percentField("tax", "charge-tax", pick(locale, "Tax (%)", "الضريبة (%)"))}
      {enabled.includes("onsite") && (
        <>
          <Segmented
            label={pick(locale, "On-site service", "خدمة المكان")}
            value={serviceForm}
            options={[
              { value: "percent", label: pick(locale, "Percent (%)", "نسبة (%)") },
              { value: "flat", label: pick(locale, `Flat amount (${unit})`, `مبلغ ثابت (${unit})`) },
            ]}
            onChange={chooseServiceForm}
          />
          <Field id="charge-onsite-service" label={serviceForm === "flat"
            ? pick(locale, `Service fee (${unit}), on-site only`, `رسوم الخدمة (${unit})، في المكان فقط`)
            : pick(locale, "Service (%), on-site only", "الخدمة (%)، في المكان فقط")}
            {...(errorFor("service") ? { error: errorFor("service")! } : {})}>
            <Input id="charge-onsite-service" inputMode="decimal" value={texts.service} aria-invalid={Boolean(errorFor("service"))} onChange={(event) => edit("service", plainDigits(event.target.value))} className="min-h-11" />
          </Field>
        </>
      )}
      {enabled.includes("delivery") && (
        <Field id="charge-delivery-fee" label={pick(locale, `Delivery fee (${unit})`, `رسوم التوصيل (${unit})`)} {...(errorFor("deliveryFee") ? { error: errorFor("deliveryFee")! } : {})}>
          <Input id="charge-delivery-fee" inputMode="decimal" value={texts.deliveryFee} aria-invalid={Boolean(errorFor("deliveryFee"))} onChange={(event) => edit("deliveryFee", plainDigits(event.target.value))} className="min-h-11" />
        </Field>
      )}
      <div className="grid gap-1 rounded-lg bg-muted p-3 text-sm" aria-live="polite">
        <p className="font-medium">{pick(locale, `Example: an order of ${money(EXAMPLE_MINOR, locale, unit)}`, `مثال: طلب بقيمة ${money(EXAMPLE_MINOR, locale, unit)}`)}</p>
        {!charges && enabled.length > 0 && <p className="text-muted-foreground">{pick(locale, "Fix the number in red to see the totals.", "صحّح الرقم المحدد بالأحمر لترى الإجمالي.")}</p>}
        {charges && enabled.map((mode) => {
          const example = calculateOrderCharges([{ amountMinor: EXAMPLE_MINOR }], charges[mode] ?? {});
          return <p key={mode} className="tabular-nums">{label(mode)}: {pick(locale, "total", "الإجمالي")} {money(example.totalMinor, locale, unit)}</p>;
        })}
        {enabled.length === 0 && <p className="text-muted-foreground">{pick(locale, "Turn on an order type to add charges.", "فعّل نوع طلب لإضافة الرسوم.")}</p>}
      </div>
      <OrderDealsEditor {...props} />
    </div>
  );
}

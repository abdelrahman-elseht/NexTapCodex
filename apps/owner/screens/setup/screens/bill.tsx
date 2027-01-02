// The "bill" screen of the new setup (piece L of docs/specs/ui-refactor/ONBOARDING.md): "What is added to the bill?".
// A guest's own order summary, then tax (off to start, with its note), table service, which orders pay tax and the
// currency. Each is saved as it is pressed or typed. It is the built Ordering screen's money questions made short: the
// same stored charges and rules. Excludes the picture (bill-picture.tsx) and the order types (ways.tsx).
import { useMemo, useRef, useState } from "react";
import { Banknote, Check, ConciergeBell, Info, ListChecks, Pencil, Percent } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { stableJson } from "@/apps/owner/autosave";
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { DEFAULT_SERVICE, DEFAULT_TAX } from "../../onboarding/cart";
import { useBrowserPreview } from "../../onboarding/browser-preview";
import type { ProfileModel } from "../../live-editor/profile-model";
import { withDemoGuard } from "../../onboarding/demo-guard";
import { Switch } from "../../live-editor/editors/controls";
import { CURRENCY_CHOICES, CURRENCY_NAMES, currencyLabel, pageCurrency, withCurrency } from "../../live-editor/editors/currency";
import { Bill } from "../../live-editor/ordering/bill";
import { MODES, removeTax, serviceOf, setService, setTax, taxNumbers, taxedModes, toggleTax, typedAmount, typedPercent, type ServiceForm } from "../../live-editor/ordering/charges";
import { modeList, modeWord } from "../../live-editor/ordering/words";
import { useSetup, useStepFrame } from "../step";
import { BillPicture } from "./bill-picture";
import { NumberBox } from "./orders-box";
import { useTypedNumber } from "./orders-typed";
import { SetupRow } from "./setup-row";
import { SetupSheet } from "./setup-sheet";
import { useOrderWays } from "./use-order-ways";

/** Stands in on the picture for a page with no number yet, so the bill of a delivery order can be drawn. */
const PICTURE_WHATSAPP = "https://wa.me/201000000000";

export default function Screen() {
  const { locale, businessId, pageId, model, update } = useSetup();
  const t = (en: string, ar: string) => (locale === "ar" ? ar : en);
  const ways = useOrderWays();
  const on = ways.on;
  const booking = ways.data?.booking ?? false;
  const charges = (model.orderCharges as OrderCharges | undefined) ?? {};
  const currency = pageCurrency(model);
  const unit = currencyLabel(currency, locale);
  const egypt = currency === "EGP";
  const taxed = taxedModes(charges, on);
  const taxes = taxNumbers(charges, on);
  const service = serviceOf(charges);
  const [sheet, setSheet] = useState<"tax" | "service" | "modes" | "currency" | null>(null);
  /** The box of a charge with no usual number waits for one, the switch already pressed. */
  const [waiting, setWaiting] = useState(false);
  const [form, setFormState] = useState<ServiceForm>(service?.form ?? "percent");
  const formNow = useRef(service?.form ?? form);
  formNow.current = service?.form ?? form;

  const write = (change: (charges: OrderCharges) => OrderCharges) => update((page) => ({ ...page, orderCharges: change((page.orderCharges as OrderCharges | undefined) ?? {}) }));

  const tax = useTypedNumber({
    businessId, pageId, field: "tax", ready: Boolean(ways.data), stored: taxes.length ? String(taxes[0]) : "",
    read: (text) => { const value = typedPercent(text); return typeof value === "number" ? String(value) : null; },
    write: (text) => { const value = typedPercent(text); if (typeof value === "number") write((now) => setTax(now, value, on)); },
  });
  const amount = (text: string): number | null => { const value = (formNow.current === "flat" ? typedAmount : typedPercent)(text); return typeof value === "number" ? value : null; };
  const extra = useTypedNumber({
    businessId, pageId, field: "service", stored: service ? String(service.form === "flat" ? service.value / 100 : service.value) : "",
    read: (text) => { const value = amount(text); return value === null ? null : String(formNow.current === "flat" ? value / 100 : value); },
    write: (text) => { const value = amount(text); if (value !== null) write((now) => setService(now, formNow.current, value)); },
  });

  function turnTax(next: boolean) {
    tax.forget();
    setWaiting(false);
    if (!next) { write(removeTax); return; }
    if (egypt) write((now) => setTax(now, DEFAULT_TAX, on));
    else { setWaiting(true); setSheet("tax"); }
  }
  function turnService(next: boolean) {
    extra.forget();
    setWaiting(false);
    if (!next) { write((now) => setService(now, formNow.current, undefined)); return; }
    const usual = egypt && formNow.current === "percent" ? DEFAULT_SERVICE : undefined;
    if (usual === undefined) setWaiting(true); else write((now) => setService(now, "percent", usual));
    setSheet("service");
  }
  function setForm(next: ServiceForm) {
    formNow.current = next;
    setFormState(next);
    if (extra.text) { extra.type(extra.text); extra.commit(); }
  }
  function closeSheet() {
    // a good number goes on the page, a refused one is dropped and the page keeps what it had; an emptied box or 0 is no charge
    if (sheet === "tax") { tax.commit(); if (taxes.length && typedPercent(tax.text) === undefined) write(removeTax); }
    if (sheet === "service") { extra.commit(); if (service && typedPercent(extra.text) === undefined) write((now) => setService(now, formNow.current, undefined)); }
    tax.forget();
    extra.forget();
    setWaiting(false);
    setSheet(null);
  }

  const mode = on.includes("delivery") ? "delivery" : on.includes("onsite") ? "onsite" : "pickup";
  const pictureModel = useMemo(() => {
    const whatsapp = (model.contact.whatsapp ?? "").trim();
    return { ...model, orderModes: [mode], orderCharges: charges, contact: { ...model.contact, whatsapp: /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(whatsapp) ? whatsapp : PICTURE_WHATSAPP } } as ProfileModel;
  }, [model, mode, charges]);
  const browser = useBrowserPreview({ active: true, model: pictureModel, businessId, pageId });
  const context = browser.context;
  const key = context && ways.data ? `${locale}:${stableJson(pictureModel)}` : "";
  const html = useMemo(() => {
    if (!key || !context?.catalog) return null;
    const page = browser.draw({ viewer: locale });
    return page ? withDemoGuard(page) : null;
  }, [key, context]);

  useStepFrame({ primary: t("The bill is right", "الحساب صحيح") });

  const plain = <Bill locale={locale} unit={unit} mode={mode} charges={charges} lit={taxed.includes(mode) ? "tax" : mode === "delivery" ? "delivery" : "service"} booking={booking} />;
  const subtitle = mode === "delivery" ? t("A delivery order, as your guest sees it.", "طلب توصيل كما يراه العميل.")
    : mode === "onsite" ? t("A table order, as your guest sees it.", "طلب على الطاولة كما يراه العميل.")
      : booking ? t("A booking, as your guest sees it.", "طلب حجز كما يراه العميل.") : t("A pick up order, as your guest sees it.", "طلب استلام كما يراه العميل.");
  const taxOn = taxed.length > 0;
  const taxNumber = taxes.length ? `${taxes.join("% / ")}%` : egypt ? `${DEFAULT_TAX}%` : "";
  const taxTitle = taxOn && taxNumber ? t(`Tax ${taxNumber}`, `ضريبة ${taxNumber}`) : t("Tax", "الضريبة");
  const usualTax = egypt && taxes.length === 1 && taxes[0] === DEFAULT_TAX;
  const serviceValue = !service ? t("None", "لا يوجد") : service.form === "percent" ? `${service.value}%` : `${service.value / 100} ${unit}`;
  const note = (words: string) => (
    <p className="flex gap-2 rounded-xl bg-muted p-3 text-sm"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span>{words}</span></p>
  );
  // the most the Ordering screen takes, and worth a second look
  const doubles = (percent: number | null | undefined) => percent === 100 && (
    <p role="status" className="text-sm font-medium text-amber-700" data-tax-warning>{t("A 100% tax doubles every bill. Check the number.", "ضريبة 100% تضاعف كل حساب. راجع الرقم.")}</p>
  );
  const vatNote = egypt && note(t("Add it only if your business is registered for VAT. Ask your accountant.", "أضفها فقط إذا كان نشاطك مسجلًا في الضريبة، واسأل محاسبك."));
  const done = <Button type="button" size="touch-lg" className="w-full text-base font-semibold" data-sheet-done onClick={closeSheet}>{t("Done", "تم")}</Button>;
  const range = (bad: boolean, text: string) => (bad && text && typedPercent(text) !== undefined ? t("Enter a number in the allowed range.", "أدخل رقمًا ضمن الحد المسموح.") : undefined);

  return (
    <div className="grid gap-3" data-bill>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold text-balance">{t("What is added to the bill?", "ماذا يُضاف على الحساب؟")}</h1>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>

      {browser.failed || (context && !context.catalog) || (browser.ready && key && html === null) ? plain : <BillPicture html={html} label={t("A guest's bill", "حساب العميل")} fallback={plain} />}

      {!ways.data ? (
        ways.loadError && (
          <div role="alert" className="grid gap-2 text-sm">
            <p className="text-destructive">{ways.loadError}</p>
            <Button type="button" variant="outline" size="touch" onClick={() => void ways.reload()}>{t("Try again", "حاول مرة أخرى")}</Button>
          </div>
        )
      ) : (
        <div>
          <SetupRow icon={Percent} title={taxTitle} testId="tax" help="tour.setup.bill.tax"
            sub={!taxOn ? t("Not added", "لا تُضاف") : usualTax ? t("Egypt's VAT rate", "ضريبة القيمة المضافة") : t("Added to the bill", "تُضاف على الحساب")}
            end={(
              <span className="flex shrink-0 items-center gap-1">
                {taxOn && <button type="button" aria-label={t("Change the tax", "غيّر الضريبة")} data-edit-tax onClick={() => setSheet("tax")} className="grid size-11 place-content-center rounded-[10px] border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"><Pencil aria-hidden="true" className="size-4" /></button>}
                <Switch label={t("Add tax", "أضف الضريبة")} checked={taxOn} onCheckedChange={turnTax} />
              </span>
            )} />
          {doubles(taxes.find((each) => each === 100))}
          {egypt && <div className="py-1.5">{vatNote}</div>}
          {on.includes("onsite") && (
            <div className="flex items-center gap-2 border-b" data-row="service" data-help="tour.setup.bill.service">
              <div className="min-w-0 flex-1 [&>[data-row]]:border-b-0">
                <SetupRow icon={ConciergeBell} title={t("Table service", "خدمة الطاولة")} sub={serviceValue} testId="service-open" onPress={() => setSheet("service")} end={<span />} />
              </div>
              <Switch label={t("Table service", "خدمة الطاولة")} checked={service !== null} onCheckedChange={turnService} />
            </div>
          )}
          {taxOn && on.length > 1 && (
            <SetupRow icon={ListChecks} title={t("Which orders pay tax?", "أي الطلبات عليها ضريبة؟")} testId="taxed" help="tour.setup.bill.taxed" onPress={() => setSheet("modes")}
              sub={taxed.length === on.length ? t("All orders", "كل الطلبات") : modeList(locale, taxed, booking)} />
          )}
          <SetupRow icon={Banknote} title={t("Currency", "العملة")} testId="currency" help="tour.setup.bill.currency" sub={CURRENCY_NAMES[currency][locale]} onPress={() => setSheet("currency")} />
        </div>
      )}

      <SetupSheet open={sheet === "tax"} locale={locale} title={t("Tax", "الضريبة")} onClose={closeSheet}>
        <NumberBox testId="setup-tax" label={t("Tax", "الضريبة")} unit="%" value={tax.text} placeholder="0" error={range(tax.bad, tax.text)} onType={tax.type} onDone={tax.commit} />
        {taxes.length > 1 && <p className="text-sm text-muted-foreground">{t("Your order types hold different numbers. A new number replaces them all.", "طرق الطلب عندك بها أرقام مختلفة. الرقم الجديد يحل محلها كلها.")}</p>}
        {doubles(typedPercent(tax.text))}
        {vatNote}
        {done}
      </SetupSheet>

      <SetupSheet open={sheet === "service"} locale={locale} title={t("Table service", "خدمة الطاولة")} onClose={closeSheet}>
        <div className="flex min-h-14 items-center justify-between gap-3 rounded-xl border-2 border-input ps-3 pe-1.5">
          <span className="font-semibold">{t("Add it to table orders", "أضفها على طلبات الطاولة")}</span>
          <Switch label={t("Add it to table orders", "أضفها على طلبات الطاولة")} checked={service !== null || waiting} onCheckedChange={turnService} />
        </div>
        {(service !== null || waiting) && (
          <>
            <p className="text-sm font-semibold text-muted-foreground">{t("How much?", "كم؟")}</p>
            <div role="radiogroup" aria-label={t("How much?", "كم؟")} className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
              {([["percent", t("Percent", "نسبة")], ["flat", t("One amount", "مبلغ ثابت")]] as const).map(([value, words]) => (
                <button key={value} type="button" role="radio" aria-checked={formNow.current === value} data-form={value} onClick={() => setForm(value)}
                  className={cn("min-h-12 rounded-lg text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50", formNow.current === value ? "bg-foreground font-semibold text-background" : "")}>{words}</button>
              ))}
            </div>
            <NumberBox testId="setup-service" label={t("Service", "الخدمة")} unit={formNow.current === "percent" ? "%" : unit} value={extra.text} error={range(extra.bad, extra.text)} onType={extra.type} onDone={extra.commit} />
            {egypt && formNow.current === "percent" && note(t("12% is common, not a legal rate. Only licensed tourist places are clearly allowed to charge it.", "12% نسبة شائعة وليست محددة بقانون. المسموح له بوضوح هو المنشآت السياحية المرخصة فقط."))}
          </>
        )}
        {done}
      </SetupSheet>

      <SetupSheet open={sheet === "modes"} locale={locale} title={t("Which orders pay tax?", "أي الطلبات عليها ضريبة؟")} onClose={closeSheet}>
        <div role="group" aria-label={t("Tax applies to", "تُطبَّق الضريبة على")} className="flex flex-wrap gap-2">
          {MODES.filter((each) => on.includes(each)).map((each) => (
            <button key={each} type="button" aria-pressed={taxed.includes(each)} data-taxed={each} onClick={() => write((now) => toggleTax(now, each, on))}
              className={cn("min-h-11 rounded-xl px-4 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50", taxed.includes(each) ? "bg-foreground font-semibold text-background" : "bg-muted")}>
              {modeWord(locale, each, booking)}
            </button>
          ))}
        </div>
        {done}
      </SetupSheet>

      <SetupSheet open={sheet === "currency"} locale={locale} title={t("Currency", "العملة")} onClose={closeSheet}>
        <div role="radiogroup" aria-label={t("Currency", "العملة")} className="grid">
          {CURRENCY_CHOICES.map((code) => (
            <button key={code} type="button" role="radio" aria-checked={code === currency} data-currency={code}
              onClick={() => { update((page) => withCurrency(page, code)); closeSheet(); }}
              className="flex min-h-12 items-center justify-between gap-3 border-b text-start outline-none last:border-b-0 focus-visible:ring-3 focus-visible:ring-ring/50">
              <span className={cn(code === currency && "font-semibold")}>{CURRENCY_NAMES[code][locale]} ({currencyLabel(code, locale)})</span>
              {code === currency && <Check aria-hidden="true" className="size-4 shrink-0" />}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t("Used for every price on your page. Amounts are not converted.", "تُستخدم لكل الأسعار في صفحتك. لا يتم تحويل المبالغ.")}</p>
      </SetupSheet>
    </div>
  );
}

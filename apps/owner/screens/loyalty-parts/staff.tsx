// Owns the Loyalty screen's Staff tab (docs/specs/ui-refactor/LOYALTY_SCREEN.md): one line per person, turned-off people
// under one closed line, "Add a cashier", the cashier phones and "Make this phone a cashier phone"; and which of its pages
// is open (a person, adding one, this phone). Requests go to routes/owner-loyalty.ts; rules live in the Worker.
import { useEffect, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { ownerPath, ownerPost, ownerRequest } from "../../api";
import { setCounterPhone } from "../../counter-mode";
import { useTakesTableOrders } from "../../table-orders";
import type { ContextProps } from "../../types";
import { Line, SubHead, type LoyaltyView, type Saved } from "./bits";
import { say } from "./errors";
import { AddPage, PersonPage } from "./staff-pages";
import { AskSheet, jobWords, type Cashier, type Phone } from "./staff-shared";

type Props = ContextProps & {
  settings: { cashiers: Cashier[]; phones: Phone[] }; extras: boolean; reload: () => Promise<unknown>;
  view: LoyaltyView | null; person: string | null; openView: (view: LoyaltyView, person?: string) => void; back: () => void; drop: () => void; tell: (saved: Saved | null) => void;
};

/** extras: tier 4 staff extras (waiter tables, more staff and phones). */
export function Staff({ businessId, pageId, locale, settings, extras, reload, view, person, openView, back, drop, tell }: Props) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [showOff, setShowOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The cashier phone waiting for a yes before it is turned off (O-37): after it, that phone opens the whole owner app.
  const [asking, setAsking] = useState<Phone | null>(null);
  const [phoneLabel, setPhoneLabel] = useState("");
  // For the lessons: what each thing last did, told after its page has closed too.
  const [state, setState] = useState({ add: "idle", "turn-off": "idle", tables: "idle", pin: "idle", counter: "idle", phone: "idle" });
  const report = (what: keyof typeof state, next: string) => setState((now) => ({ ...now, [what]: next }));
  // Waiter tables only on a page with on-site orders; elsewhere every staff member is a cashier for every order.
  const takesTableOrders = useTakesTableOrders(businessId, pageId);
  const waiterTables = extras && takesTableOrders === true;
  const opened = view === "person" ? settings.cashiers.find((one) => one.id === person) : undefined;
  const adrift = view === "person" && !opened;
  useEffect(() => { if (adrift) drop(); }, [adrift]);
  // A page starts with nothing done on it, so a lesson waits for the next save, not an earlier one.
  useEffect(() => { if (view === "person" || view === "add" || view === "phone") setState({ add: "idle", "turn-off": "idle", tables: "idle", pin: "idle", counter: "idle", phone: "idle" }); }, [view, person]);

  const active = settings.cashiers.filter((one) => one.active);
  const off = settings.cashiers.filter((one) => !one.active);
  const hasManager = active.some((one) => one.role === "manager");
  // For the lessons: what is missing, so they offer to add it first.
  const staffMark = settings.cashiers.length > 0 ? {} : { help: "loyalty.no-staff" as const };
  const managerMark = hasManager ? {} : { help: "loyalty.no-manager" as const };
  const phonesMark = settings.phones.length > 0 ? {} : { help: "loyalty.no-phones" as const };

  const phoneName = (phone: Phone) => phone.label ?? tr("Counter phone", "هاتف كاشير");

  const turnOffPhone = async (phone: Phone) => {
    setBusy(true); setError(null); report("phone", "saving");
    try {
      await ownerRequest(ownerPath(businessId, pageId, `/loyalty/counter-phones/${encodeURIComponent(phone.id)}`), { method: "DELETE" });
      await reload(); report("phone", "saved");
      tell({ title: tr("Turned off", "تم الإيقاف"), line: tr("Cashier mode is off on that phone.", "تم إيقاف وضع الكاشير على ذلك الهاتف.") });
    } catch (caught) { report("phone", "failed"); setError(say(caught, ar, "phones")); }
    finally { setBusy(false); }
  };
  const turnOnHere = () => {
    setBusy(true); setError(null); report("counter", "saving");
    ownerPost(businessId, pageId, "/loyalty/counter-phones", { label: phoneLabel.trim() || null })
      .then(() => { report("counter", "saved"); setCounterPhone(true); window.location.replace("/owner/"); })
      .catch((caught: unknown) => { report("counter", "failed"); setError(say(caught, ar, "phones")); setBusy(false); });
  };

  const reports = <>
    <span hidden data-help-report="loyalty.add-cashier" data-help-state={state.add} />
    <span hidden data-help-report="loyalty.turn-off" data-help-state={state["turn-off"]} />
    <span hidden data-help-report="loyalty.tables-input" data-help-state={state.tables} />
    <span hidden data-help-report="loyalty.pin-input" data-help-state={state.pin} />
    <span hidden data-help-report="loyalty.counter-on" data-help-state={state.counter} />
    <span hidden data-help-report="loyalty.phone-off-confirm" data-help-state={state.phone} />
  </>;

  if (opened) {
    return <>{reports}<PersonPage key={opened.id} businessId={businessId} pageId={pageId} locale={locale} person={opened} all={settings.cashiers} waiterTables={waiterTables} noTables={takesTableOrders === false} reload={reload} back={back} tell={tell}
      report={(what, next) => report(what, next)} /></>;
  }
  if (view === "add") {
    return <>{reports}<AddPage businessId={businessId} pageId={pageId} locale={locale} waiterTables={waiterTables} reload={reload} back={back} tell={tell} report={(next) => report("add", next)} /></>;
  }
  if (view === "phone") {
    return (
      <div className="nx-open grid content-start gap-4" data-testid="loyalty-phone">
        {reports}
        <SubHead ar={ar} title={tr("Make this phone a cashier phone", "اجعل هذا الهاتف هاتف كاشير")} onBack={back} />
        <p className="text-sm">{tr("The phone then shows only orders and stamps, and gets order alerts for whoever signs in there: a waiter only for their own tables. Menu, offers and publishing stay hidden until a manager's PIN is entered.",
          "يعرض الهاتف بعدها الطلبات والأختام فقط، ويستلم تنبيهات الطلبات لمن سجّل الدخول عليه: النادل لطاولاته فقط. وتبقى القائمة والعروض والنشر مخفية حتى يُدخل المدير رقمه السري.")}</p>
        <p className="text-sm text-muted-foreground">{tr("For a staff phone, open /owner/staff on it once.", "لهاتف الموظف، افتح ‎/owner/staff‎ عليه مرة واحدة.")}</p>
        <label className="grid gap-1 text-sm font-semibold">{tr("Phone name (you can leave it empty)", "اسم الهاتف (يمكن تركه فارغًا)")}
          <Input className="h-12" value={phoneLabel} maxLength={40} placeholder={tr("Front counter", "الكاشير الأمامي")} onChange={(event) => setPhoneLabel(event.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="button" size="touch-lg" className="h-auto w-full text-base whitespace-normal" data-help="loyalty.counter-on" disabled={busy} onClick={turnOnHere}>{tr("Turn on cashier mode on this phone", "شغّل وضع الكاشير على هذا الهاتف")}</Button>
      </div>
    );
  }

  const personLine = (cashier: Cashier) => (
    <li key={cashier.id} data-help="loyalty.cashier" data-help-item={cashier.id}>
      <Line name={cashier.name} value={jobWords(cashier, ar)} onClick={() => { tell(null); openView("person", cashier.id); }} />
    </li>
  );
  return (
    <div className="grid gap-3" data-help="loyalty.cashiers">
      {reports}
      {settings.cashiers.length === 0 ? (
        <div className="grid gap-2 py-6 text-center" data-help={staffMark.help}>
          <p className="text-lg font-semibold">{tr("No cashiers yet", "لا يوجد كاشير بعد")}</p>
          <p className="text-sm text-muted-foreground">{tr("A cashier signs in with a PIN to stamp cards and see orders. Start with a manager: only a manager's PIN can leave cashier mode.",
            "يسجّل الكاشير الدخول برقم سري ليختم البطاقات ويرى الطلبات. ابدأ بمدير: رقم المدير فقط يُخرج الهاتف من وضع الكاشير.")}</p>
        </div>
      ) : (
        <div>
          <ul data-help="loyalty.staff">{active.map(personLine)}</ul>
          {off.length > 0 && <>
            <button type="button" aria-expanded={showOff} onClick={() => setShowOff(!showOff)} className="flex min-h-14 w-full items-center justify-between border-b text-sm text-muted-foreground">
              <span>{tr(`Turned off (${off.length})`, `المتوقفون (${off.length})`)}</span><ChevronDown aria-hidden="true" className={cn("size-5 transition-transform", showOff && "rotate-180")} />
            </button>
            {showOff && <ul>{off.map(personLine)}</ul>}
          </>}
        </div>
      )}
      <Button type="button" size="touch-lg" className="w-full text-base" data-help="loyalty.add-open" onClick={() => { tell(null); openView("add"); }}><Plus aria-hidden="true" />{tr("Add a cashier", "إضافة كاشير")}</Button>
      {!extras && <p className="text-sm text-muted-foreground">{tr("Your plan has one cashier, one manager and one cashier phone. More staff, waiter tables and more phones come with tier 4.",
        "باقتك فيها كاشير واحد ومدير واحد وهاتف كاشير واحد. عدد أكبر من الموظفين وطاولات النُدُل وهواتف أكثر متوفرة في الباقة ٤.")}</p>}
      <div data-help={phonesMark.help}>
        <h2 className="border-b pt-2 pb-1 text-sm text-muted-foreground">{tr("Cashier phones", "هواتف الكاشير")}</h2>
        {settings.phones.length > 0 && (
          <ul data-help="loyalty.phones">
            {settings.phones.map((phone) => (
              <li key={phone.id} className="flex min-h-14 items-center justify-between gap-3 border-b py-2 text-sm">
                <span className="min-w-0"><span className="block font-medium break-words">{phoneName(phone)}</span>
                  {phone.cashierName && <span className="block text-muted-foreground">{tr(`Signed in: ${phone.cashierName}`, `مسجّل الدخول: ${phone.cashierName}`)}</span>}</span>
                <Button type="button" variant="secondary" size="touch" disabled={busy} data-help="loyalty.phone-off" onClick={() => setAsking(phone)}>{tr("Turn off", "إيقاف")}</Button>
              </li>
            ))}
          </ul>
        )}
        <div data-help={managerMark.help}>
          <Line name={tr("Make this phone a cashier phone", "اجعل هذا الهاتف هاتف كاشير")} data-help="loyalty.counter-mode" disabled={!hasManager}
            value={hasManager ? tr("It shows only orders and stamps", "يعرض الطلبات والأختام فقط") : tr("Add a manager first", "أضف مديرًا أولًا")}
            onClick={() => { tell(null); setError(null); openView("phone"); }} />
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {asking && <AskSheet locale={locale} help="loyalty.phone-off-confirm" busy={busy} onClose={() => setAsking(null)}
        title={tr(`Turn off cashier mode on “${phoneName(asking)}”?`, `إيقاف وضع الكاشير على «${phoneName(asking)}»؟`)}
        line={tr("That phone stops getting order alerts. If your account is still signed in on it, whoever holds it can use your whole app.",
          "لن تصل تنبيهات الطلبات إلى ذلك الهاتف. وإذا كان حسابك لا يزال مفتوحًا عليه، يستطيع من يمسكه استخدام تطبيقك كله.")}
        yes={tr("Turn off", "إيقاف")} no={tr("Keep on", "إبقاؤه")}
        onYes={() => { const phone = asking; setAsking(null); void turnOffPhone(phone); }} />}
    </div>
  );
}

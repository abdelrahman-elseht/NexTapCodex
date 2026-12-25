// Owns the Loyalty screen's Cashiers part: cashiers and waiters with their PINs and tables, and turning cashier mode on for
// this phone or off for another. Moved from ../loyalty.tsx as it was: its new look is not picked yet
// (docs/specs/ui-refactor/LOYALTY_SCREEN.md). Requests go to routes/owner-loyalty.ts; rules live in the Worker.
import { useState, type ReactNode } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { ownerPath, ownerPost, ownerRequest } from "../../api";
import { setCounterPhone } from "../../counter-mode";
import { useTakesTableOrders } from "../../table-orders";
import type { ContextProps } from "../../types";
import { typedDigits } from "../counter/counter-api";
import { say, type Spot } from "./errors";
import { pinOk } from "./rules";

/** tables: a waiter's tables ("1-5,8"); null for a cashier who takes every table. */
export type Cashier = { id: string; name: string; role: "cashier" | "manager"; active: boolean; lockedUntil: string | null; tables?: string | null };
export type Phone = { id: string; label: string | null; cashierName: string | null; createdAt: string };

/** extras: tier 4 staff extras (waiter tables, more staff and phones). */
export function Cashiers({ businessId, pageId, locale, settings, extras, reload }: ContextProps & { settings: { cashiers: Cashier[]; phones: Phone[] }; extras: boolean; reload: () => Promise<unknown> }) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [notice, setNotice] = useState<{ at: Spot; text: ReactNode } | null>(null);
  const [error, setErrorAt] = useState<{ at: Spot; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // For the lessons: what the cashier "Add" button and the others last did.
  const [helpState, setHelpState] = useState({ add: "idle", active: "idle", pin: "idle", tables: "idle", counter: "idle", phone: "idle" });
  // the only active manager, while "Turn off" on them waits for a yes
  const [confirmOff, setConfirmOff] = useState<string | null>(null);
  const [newCashier, setNewCashier] = useState({ name: "", role: "cashier" as Cashier["role"], pin: "", tables: "" });
  const [tablesFor, setTablesFor] = useState<{ id: string; tables: string } | null>(null);
  const [pinFor, setPinFor] = useState<{ id: string; pin: string } | null>(null);
  const [phoneLabel, setPhoneLabel] = useState("");
  // Waiter tables only on a page with on-site orders; elsewhere every staff member is a cashier for every order.
  const takesTableOrders = useTakesTableOrders(businessId, pageId);
  const waiterTables = extras && takesTableOrders === true;

  const act = async (work: () => Promise<unknown>, done: ReactNode, at: Spot) => {
    setBusy(true); setErrorAt(null); setNotice(null);
    try { await work(); setNotice({ at, text: done }); await reload(); return true; } catch (caught) { setErrorAt({ at, text: say(caught, ar, at) }); return false; } finally { setBusy(false); }
  };
  // Each part shows its own result under it, so the owner sees it next to the button they pressed.
  const errorAt = (at: Spot) => (error?.at === at ? <p role="alert" className="text-sm text-destructive">{error.text}</p>
    : notice?.at === at ? <p role="status" className="text-sm">{notice.text}</p> : null);
  const field = "grid gap-1 text-sm";
  const report = (button: keyof typeof helpState, work: Promise<boolean>) => {
    setHelpState((now) => ({ ...now, [button]: "saving" }));
    return work.then((ok) => { setHelpState((now) => ({ ...now, [button]: ok ? "saved" : "failed" })); return ok; });
  };
  const managerMark = settings.cashiers.some((cashier) => cashier.active && cashier.role === "manager") ? {} : { help: "loyalty.no-manager" };
  const staffMark = settings.cashiers.length > 0 ? {} : { help: "loyalty.no-staff" };
  const phonesMark = settings.phones.length > 0 ? {} : { help: "loyalty.no-phones" };
  const onlyManager = (cashier: Cashier) => cashier.active && cashier.role === "manager"
    && settings.cashiers.filter((one) => one.active && one.role === "manager").length === 1;
  const turnOnOff = (cashier: Cashier) => { setConfirmOff(null); void report("active", act(() => ownerRequest(ownerPath(businessId, pageId, `/loyalty/cashiers/${encodeURIComponent(cashier.id)}`),
    { method: "PATCH", body: JSON.stringify({ active: !cashier.active }) }), cashier.active ? tr("Cashier turned off.", "تم إيقاف الكاشير.") : tr("Cashier turned on.", "تم تشغيل الكاشير."), "cashiers")); };
  const newPinBad = newCashier.pin.length > 0 && !pinOk(newCashier.pin);
  return (
    <div className="grid gap-5">
      <section data-help="loyalty.cashiers" data-help-report="loyalty.pin-save" data-help-state={helpState.pin} className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Cashiers", "الكاشير")}>
        <h2 className="font-semibold" data-help={staffMark.help} data-help-report="loyalty.tables-save" data-help-state={helpState.tables}>{tr("Cashiers and PINs", "الكاشير والأرقام السرية")}</h2>
        <p className="text-sm text-muted-foreground">{tr("Each cashier signs in on the counter phone with a 4 to 6 digit PIN. A manager's PIN also takes a phone out of cashier mode.",
          "كل كاشير يسجّل الدخول على هاتف الكاشير برقم سري من ٤ إلى ٦ أرقام. رقم المدير يُخرج الهاتف من وضع الكاشير أيضًا.")}</p>
        {!extras && <p className="text-sm text-muted-foreground">{tr("Your plan has one cashier, one manager and one cashier phone. More staff, waiter tables and more phones come with tier 4.",
          "باقتك فيها كاشير واحد ومدير واحد وهاتف كاشير واحد. عدد أكبر من الموظفين وطاولات الويتر وهواتف أكثر متوفرة في الباقة ٤.")}</p>}
        <ul className="grid gap-2" data-help="loyalty.staff" data-help-state={helpState.active}>
          {settings.cashiers.map((cashier) => (
            <li key={cashier.id} data-help="loyalty.cashier" data-help-item={cashier.id} className="grid gap-2 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={cashier.active ? "font-medium" : "text-muted-foreground line-through"}>{cashier.name} · {cashier.role === "manager" ? tr("Manager", "مدير") : cashier.tables ? tr("Waiter", "ويتر") : tr("Cashier", "كاشير")}
                  {cashier.tables && <span className="font-normal text-muted-foreground"> · {tr("Tables", "طاولات")} <span dir="ltr">{cashier.tables}</span></span>}</span>
                <span className="flex gap-1">
                  {waiterTables && <Button type="button" size="sm" variant="outline" onClick={() => setTablesFor({ id: cashier.id, tables: cashier.tables ?? "" })}>{tr("Tables", "الطاولات")}</Button>}
                  <Button type="button" size="sm" variant="outline" onClick={() => setPinFor({ id: cashier.id, pin: "" })}>{tr("New PIN", "رقم جديد")}</Button>
                  <Button type="button" size="sm" variant="ghost" disabled={busy || (confirmOff === cashier.id && onlyManager(cashier))} onClick={() => (onlyManager(cashier) ? setConfirmOff(cashier.id) : turnOnOff(cashier))}>
                    {cashier.active ? tr("Turn off", "إيقاف") : tr("Turn on", "تشغيل")}</Button>
                </span>
              </div>
              {confirmOff === cashier.id && onlyManager(cashier) && <div className="grid gap-2">
                <p role="alert">{tr("This is your only manager. Without one, no PIN can take a phone out of cashier mode.", "هذا مديرك الوحيد. بدونه لا يستطيع أي رقم سري إخراج الهاتف من وضع الكاشير.")}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => turnOnOff(cashier)}>{tr("Turn off anyway", "إيقاف على أي حال")}</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setConfirmOff(null)}>{tr("Keep", "إبقاء")}</Button>
                </div>
              </div>}
              {cashier.lockedUntil && Date.parse(cashier.lockedUntil) > Date.now() && <p className="text-xs">{tr("Locked after wrong PINs. Setting a new PIN unlocks.", "مقفول بعد محاولات خاطئة. الرقم الجديد يفتحه.")}</p>}
              {waiterTables && tablesFor?.id === cashier.id && (
                <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void report("tables", act(() => ownerRequest(ownerPath(businessId, pageId, `/loyalty/cashiers/${encodeURIComponent(cashier.id)}`),
                  { method: "PATCH", body: JSON.stringify({ tables: tablesFor.tables.trim() || null }) }), tr("Tables saved.", "تم حفظ الطاولات."), "cashiers")).then((ok) => { if (ok) setTablesFor(null); }); }}>
                  <Input data-help="loyalty.tables-input" className="max-w-48" dir="ltr" value={tablesFor.tables} maxLength={100} placeholder="1-5, 8" aria-label={tr("Tables", "الطاولات")}
                    onChange={(event) => setTablesFor({ id: cashier.id, tables: event.target.value })} />
                  <Button type="submit" data-help="loyalty.tables-save" disabled={busy}>{tr("Save", "حفظ")}</Button>
                  <span className="basis-full text-xs text-muted-foreground">{tr("Leave empty for every table. A phone signed in as this person gets order alerts for these tables only.", "اتركها فارغة لكل الطاولات. الهاتف المسجّل باسم هذا الشخص تصله تنبيهات طلبات هذه الطاولات فقط.")}</span>
                </form>
              )}
              {pinFor?.id === cashier.id && (
                <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); if (!pinOk(pinFor.pin)) return; void report("pin", act(() => ownerRequest(ownerPath(businessId, pageId, `/loyalty/cashiers/${encodeURIComponent(cashier.id)}`),
                  { method: "PATCH", body: JSON.stringify({ pin: typedDigits(pinFor.pin).trim() }) }), tr("PIN changed.", "تم تغيير الرقم السري."), "cashiers")).then((ok) => { if (ok) setPinFor(null); }); }}>
                  <Input data-help="loyalty.pin-input" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pinFor.pin} aria-label={tr("New PIN", "رقم جديد")}
                    onChange={(event) => setPinFor({ id: cashier.id, pin: event.target.value })} />
                  <Button type="submit" data-help="loyalty.pin-save" disabled={busy || !pinOk(pinFor.pin)}>{tr("Save", "حفظ")}</Button>
                  {pinFor.pin.length > 0 && !pinOk(pinFor.pin) && <span className="basis-full text-xs text-destructive">{tr("The PIN is 4 to 6 digits.", "الرقم السري من ٤ إلى ٦ أرقام.")}</span>}
                </form>
              )}
            </li>
          ))}
        </ul>
        <form className={waiterTables ? "grid gap-2 sm:grid-cols-[1fr_auto_8rem_7rem_auto] sm:items-end" : "grid gap-2 sm:grid-cols-[1fr_auto_8rem_auto] sm:items-end"} onSubmit={(event) => { event.preventDefault();
          if (!pinOk(newCashier.pin) || !newCashier.name.trim()) return;
          void report("add", act(() => ownerPost(businessId, pageId, "/loyalty/cashiers", { ...newCashier, name: newCashier.name.trim(), pin: typedDigits(newCashier.pin).trim(), tables: waiterTables ? newCashier.tables.trim() || null : null }), tr("Cashier added.", "تمت إضافة الكاشير."), "cashiers"))
            .then((ok) => { if (ok) setNewCashier({ name: "", role: "cashier", pin: "", tables: "" }); }); }}>
          <label data-help="loyalty.new-name" className={field}>{tr("Name", "الاسم")}<Input value={newCashier.name} maxLength={40} onChange={(event) => setNewCashier({ ...newCashier, name: event.target.value })} /></label>
          <label data-help="loyalty.new-role" className={field}>{tr("Role", "الدور")}
            <select className="h-8 rounded-lg border bg-transparent px-2 text-sm" value={newCashier.role} onChange={(event) => setNewCashier({ ...newCashier, role: event.target.value as Cashier["role"] })}>
              <option value="cashier">{tr("Cashier", "كاشير")}</option><option value="manager">{tr("Manager", "مدير")}</option>
            </select></label>
          <label data-help="loyalty.new-pin" className={field}>{tr("PIN", "الرقم السري")}<Input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={newCashier.pin} aria-invalid={newPinBad ? true : undefined} onChange={(event) => setNewCashier({ ...newCashier, pin: event.target.value })} /></label>
          {waiterTables && <label className={field}>{tr("Tables (waiter)", "طاولات (للويتر)")}<Input dir="ltr" value={newCashier.tables} maxLength={100} placeholder="1-5" onChange={(event) => setNewCashier({ ...newCashier, tables: event.target.value })} /></label>}
          <Button type="submit" data-help="loyalty.add-cashier" data-help-state={helpState.add} disabled={busy || !newCashier.name.trim() || !pinOk(newCashier.pin)}>{tr("Add", "إضافة")}</Button>
          {newPinBad && <span className="text-xs text-destructive sm:col-span-5">{tr("The PIN is 4 to 6 digits.", "الرقم السري من ٤ إلى ٦ أرقام.")}</span>}
        </form>
        {errorAt("cashiers")}
      </section>

      <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Cashier mode", "وضع الكاشير")}>
        <h2 className="font-semibold" data-help={phonesMark.help} data-help-report="loyalty.phones" data-help-state={helpState.phone}>{tr("Cashier mode", "وضع الكاشير")}</h2>
        <p data-help={managerMark.help} className="text-sm text-muted-foreground">{tr("On a staff phone, open /owner/staff once (or turn on cashier mode here). The phone then shows only orders and stamps, and gets order alerts for whoever signs in there: a waiter only for their own tables. Menu, offers and publishing stay hidden until a manager's PIN is entered.",
          "على هاتف الموظف، افتح ‎/owner/staff‎ مرة واحدة (أو شغّل وضع الكاشير هنا). بعدها يعرض الهاتف الطلبات والأختام فقط، ويستلم تنبيهات الطلبات لمن سجّل الدخول عليه: النادل لطاولاته فقط. وتبقى القائمة والعروض والنشر مخفية حتى يُدخل المدير رقمه السري.")}</p>
        <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); setBusy(true); setErrorAt(null);
          setHelpState((now) => ({ ...now, counter: "saving" }));
          ownerPost(businessId, pageId, "/loyalty/counter-phones", { label: phoneLabel.trim() || null })
            .then(() => { setHelpState((now) => ({ ...now, counter: "saved" })); setCounterPhone(true); window.location.replace("/owner/"); })
            .catch((caught: unknown) => { setHelpState((now) => ({ ...now, counter: "failed" })); setErrorAt({ at: "phones", text: say(caught, ar, "phones") }); setBusy(false); }); }}>
          <Input className="max-w-56" value={phoneLabel} maxLength={40} placeholder={tr("Phone name, e.g. Front counter", "اسم الهاتف، مثل الكاشير الأمامي")} onChange={(event) => setPhoneLabel(event.target.value)} />
          <Button type="submit" data-help="loyalty.counter-mode" data-help-state={helpState.counter} disabled={busy}>{tr("Turn on cashier mode on this phone", "شغّل وضع الكاشير على هذا الهاتف")}</Button>
        </form>
        {settings.phones.length > 0 && (
          <ul className="grid gap-2 text-sm" data-help="loyalty.phones" data-help-state={helpState.phone}>
            {settings.phones.map((phone) => (
              <li key={phone.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
                <span>{phone.label ?? tr("Counter phone", "هاتف كاشير")}{phone.cashierName ? ` · ${phone.cashierName}` : ""}</span>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void report("phone", act(() => ownerRequest(ownerPath(businessId, pageId, `/loyalty/counter-phones/${encodeURIComponent(phone.id)}`), { method: "DELETE" }),
                  tr("Cashier mode turned off on that phone.", "تم إيقاف وضع الكاشير على ذلك الهاتف."), "phones"))}>{tr("Turn off", "إيقاف")}</Button>
              </li>
            ))}
          </ul>
        )}
        {errorAt("phones")}
      </section>
    </div>
  );
}

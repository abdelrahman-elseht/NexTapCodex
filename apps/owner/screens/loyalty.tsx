// Owns the owner's "Loyalty stamps" screen: the program (on/off, stamps per free item, wording, minutes between stamps,
// a cashier's daily cap), cashiers and their PINs, turning cashier mode on for this phone or off for another, the daily
// view, and removing a guest's card on request. Requests go to routes/owner-loyalty.ts; rules live in the Worker.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { ownerGet, ownerPath, ownerPost, ownerPut, ownerRequest, OwnerConflictError } from "../api";
import { setCounterPhone } from "../counter-mode";
import { asError, PageHeader } from "../ui";
import type { ContextProps } from "../types";
import type { Program } from "./counter/counter-api";

type Cashier = { id: string; name: string; role: "cashier" | "manager"; active: boolean; lockedUntil: string | null };
type Phone = { id: string; label: string | null; cashierName: string | null; createdAt: string };
type Settings = { program: Program; cashiers: Cashier[]; phones: Phone[] };
type Summary = { days: Array<{ day: string; stamps: number; rewards: number; undone: number }>; cashiers: Array<{ name: string; stamps: number; rewards: number; undone: number }>; cards: number };

const codes: Record<string, [string, string]> = {
  cashier_name_taken: ["Another cashier has this name.", "يوجد كاشير آخر بهذا الاسم."],
  cashier_pin_taken: ["Another cashier uses this PIN. Pick a different one.", "كاشير آخر يستخدم هذا الرقم السري. اختر رقمًا آخر."],
  manager_pin_required: ["Add a manager first: only a manager's PIN can take a phone out of cashier mode.", "أضف مديرًا أولًا: رقم المدير السري فقط يُخرج الهاتف من وضع الكاشير."],
  too_many_cashiers: ["You can have up to 50 cashiers.", "الحد الأقصى ٥٠ كاشير."],
  too_many_counter_phones: ["Up to 20 phones can be in cashier mode.", "الحد الأقصى ٢٠ هاتفًا في وضع الكاشير."],
  loyalty_not_configured: ["Loyalty stamps are not set up on the server yet.", "أختام الولاء غير مُعدّة على الخادم بعد."],
  invalid_request: ["Check the values: PINs are 4 to 6 digits.", "راجع القيم: الرقم السري من ٤ إلى ٦ أرقام."],
  invalid_phone: ["Check the phone number.", "راجع رقم الهاتف."],
  card_not_found: ["No card with this phone number.", "لا توجد بطاقة بهذا الرقم."],
};
function say(error: unknown, ar: boolean): string {
  const code = error instanceof OwnerConflictError ? error.code : (error as { code?: string } | null)?.code ?? "";
  const pair = codes[code];
  return pair ? pair[ar ? 1 : 0] : asError(error).message;
}

export default function LoyaltySettings({ businessId, pageId, locale }: ContextProps) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [program, setProgram] = useState<Program | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [newCashier, setNewCashier] = useState({ name: "", role: "cashier" as Cashier["role"], pin: "" });
  const [pinFor, setPinFor] = useState<{ id: string; pin: string } | null>(null);
  const [phoneLabel, setPhoneLabel] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  const load = async () => {
    try {
      const [loaded, daily] = await Promise.all([ownerGet<Settings>(businessId, pageId, "/loyalty/settings"), ownerGet<Summary>(businessId, pageId, "/loyalty/summary?days=14")]);
      setSettings(loaded); setProgram(loaded.program); setSummary(daily);
    } catch (caught) { setError(say(caught, ar)); }
  };
  useEffect(() => { void load(); }, [businessId, pageId]);

  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true); setError(""); setNotice("");
    try { await work(); setNotice(done); await load(); } catch (caught) { setError(say(caught, ar)); } finally { setBusy(false); }
  };
  const field = "grid gap-1 text-sm";
  if (!settings || !program) {
    return <div data-testid="owner-main" data-page="owner-loyalty"><PageHeader title={tr("Loyalty stamps", "أختام الولاء")} description="" />{error ? <p role="alert">{error}</p> : <p className="text-sm text-muted-foreground">{tr("Loading…", "جارٍ التحميل…")}</p>}</div>;
  }
  const number = (key: keyof Program, value: string) => setProgram({ ...program, [key]: Number(value) });
  return (
    <div data-testid="owner-main" data-page="owner-loyalty" className="grid gap-5">
      <PageHeader title={tr("Loyalty stamps", "أختام الولاء")}
        description={tr("Guests collect stamps by phone number at the counter. No SMS is sent; only the last 3 digits are shown to cashiers.",
          "يجمع الضيوف الأختام برقم الهاتف عند الكاشير. لا تُرسل رسائل؛ يرى الكاشير آخر ٣ أرقام فقط.")} />
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Program", "البرنامج")}>
        <h2 className="font-semibold">{tr("Program", "البرنامج")}</h2>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={program.enabled} onChange={(event) => setProgram({ ...program, enabled: event.target.checked })} />{tr("Stamps are on", "الأختام مفعّلة")}</label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={field}>{tr("Stamps for one free item", "أختام لكل هدية")}<Input type="number" min={2} max={20} value={program.stampsNeeded} onChange={(event) => number("stampsNeeded", event.target.value)} /></label>
          <label className={field}>{tr("Minutes between stamps on one card", "دقائق بين ختمين لنفس البطاقة")}<Input type="number" min={0} max={1440} value={program.cooldownMinutes} onChange={(event) => number("cooldownMinutes", event.target.value)} /></label>
          <label className={field}>{tr("Free item (English)", "الهدية (بالإنجليزية)")}<Input value={program.rewardEn} maxLength={60} onChange={(event) => setProgram({ ...program, rewardEn: event.target.value })} /></label>
          <label className={field}>{tr("Free item (Arabic)", "الهدية (بالعربية)")}<Input value={program.rewardAr} maxLength={60} dir="rtl" onChange={(event) => setProgram({ ...program, rewardAr: event.target.value })} /></label>
          <label className={field}>{tr("Most stamps one cashier can give a day", "أقصى أختام لكاشير في اليوم")}<Input type="number" min={1} max={2000} value={program.cashierDailyCap} onChange={(event) => number("cashierDailyCap", event.target.value)} /></label>
        </div>
        <Button type="button" className="justify-self-start" disabled={busy} onClick={() => void act(() => ownerPut(businessId, pageId, "/loyalty/settings", program), tr("Program saved.", "تم حفظ البرنامج."))}>{tr("Save program", "حفظ البرنامج")}</Button>
      </section>

      <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Cashiers", "الكاشير")}>
        <h2 className="font-semibold">{tr("Cashiers and PINs", "الكاشير والأرقام السرية")}</h2>
        <p className="text-sm text-muted-foreground">{tr("Each cashier signs in on the counter phone with a 4 to 6 digit PIN. A manager's PIN also takes a phone out of cashier mode.",
          "كل كاشير يسجّل الدخول على هاتف الكاشير برقم سري من ٤ إلى ٦ أرقام. رقم المدير يُخرج الهاتف من وضع الكاشير أيضًا.")}</p>
        <ul className="grid gap-2">
          {settings.cashiers.map((cashier) => (
            <li key={cashier.id} className="grid gap-2 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={cashier.active ? "font-medium" : "text-muted-foreground line-through"}>{cashier.name} · {cashier.role === "manager" ? tr("Manager", "مدير") : tr("Cashier", "كاشير")}</span>
                <span className="flex gap-1">
                  <Button type="button" size="sm" variant="outline" onClick={() => setPinFor({ id: cashier.id, pin: "" })}>{tr("New PIN", "رقم جديد")}</Button>
                  <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => ownerRequest(ownerPath(businessId, pageId, `/loyalty/cashiers/${encodeURIComponent(cashier.id)}`),
                    { method: "PATCH", body: JSON.stringify({ active: !cashier.active }) }), cashier.active ? tr("Cashier turned off.", "تم إيقاف الكاشير.") : tr("Cashier turned on.", "تم تشغيل الكاشير."))}>
                    {cashier.active ? tr("Turn off", "إيقاف") : tr("Turn on", "تشغيل")}</Button>
                </span>
              </div>
              {cashier.lockedUntil && Date.parse(cashier.lockedUntil) > Date.now() && <p className="text-xs">{tr("Locked after wrong PINs. Setting a new PIN unlocks.", "مقفول بعد محاولات خاطئة. الرقم الجديد يفتحه.")}</p>}
              {pinFor?.id === cashier.id && (
                <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void act(() => ownerRequest(ownerPath(businessId, pageId, `/loyalty/cashiers/${encodeURIComponent(cashier.id)}`),
                  { method: "PATCH", body: JSON.stringify({ pin: pinFor.pin }) }), tr("PIN changed.", "تم تغيير الرقم السري.")).then(() => setPinFor(null)); }}>
                  <Input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pinFor.pin} aria-label={tr("New PIN", "رقم جديد")}
                    onChange={(event) => setPinFor({ id: cashier.id, pin: event.target.value })} />
                  <Button type="submit" disabled={busy}>{tr("Save", "حفظ")}</Button>
                </form>
              )}
            </li>
          ))}
        </ul>
        <form className="grid gap-2 sm:grid-cols-[1fr_auto_8rem_auto] sm:items-end" onSubmit={(event) => { event.preventDefault();
          void act(() => ownerPost(businessId, pageId, "/loyalty/cashiers", newCashier), tr("Cashier added.", "تمت إضافة الكاشير.")).then(() => setNewCashier({ name: "", role: "cashier", pin: "" })); }}>
          <label className={field}>{tr("Name", "الاسم")}<Input value={newCashier.name} maxLength={40} onChange={(event) => setNewCashier({ ...newCashier, name: event.target.value })} /></label>
          <label className={field}>{tr("Role", "الدور")}
            <select className="h-8 rounded-lg border bg-transparent px-2 text-sm" value={newCashier.role} onChange={(event) => setNewCashier({ ...newCashier, role: event.target.value as Cashier["role"] })}>
              <option value="cashier">{tr("Cashier", "كاشير")}</option><option value="manager">{tr("Manager", "مدير")}</option>
            </select></label>
          <label className={field}>{tr("PIN", "الرقم السري")}<Input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={newCashier.pin} onChange={(event) => setNewCashier({ ...newCashier, pin: event.target.value })} /></label>
          <Button type="submit" disabled={busy || !newCashier.name.trim() || newCashier.pin.length < 4}>{tr("Add", "إضافة")}</Button>
        </form>
      </section>

      <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Cashier mode", "وضع الكاشير")}>
        <h2 className="font-semibold">{tr("Cashier mode", "وضع الكاشير")}</h2>
        <p className="text-sm text-muted-foreground">{tr("On the counter phone, connect it in Pager devices first, then turn on cashier mode here. The phone then shows only orders and stamps; menu, offers and publishing are hidden until a manager's PIN is entered.",
          "على هاتف الكاشير، اربطه من أجهزة الاستدعاء أولًا، ثم شغّل وضع الكاشير هنا. بعدها يعرض الهاتف الطلبات والأختام فقط؛ وتختفي القائمة والعروض والنشر حتى يُدخل المدير رقمه السري.")}</p>
        <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); setBusy(true); setError("");
          ownerPost(businessId, pageId, "/loyalty/counter-phones", { label: phoneLabel.trim() || null })
            .then(() => { setCounterPhone(true); window.location.replace("/owner/"); })
            .catch((caught: unknown) => { setError(say(caught, ar)); setBusy(false); }); }}>
          <Input className="max-w-56" value={phoneLabel} maxLength={40} placeholder={tr("Phone name, e.g. Front counter", "اسم الهاتف، مثل الكاشير الأمامي")} onChange={(event) => setPhoneLabel(event.target.value)} />
          <Button type="submit" disabled={busy}>{tr("Turn on cashier mode on this phone", "شغّل وضع الكاشير على هذا الهاتف")}</Button>
        </form>
        {settings.phones.length > 0 && (
          <ul className="grid gap-2 text-sm">
            {settings.phones.map((phone) => (
              <li key={phone.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
                <span>{phone.label ?? tr("Counter phone", "هاتف كاشير")}{phone.cashierName ? ` · ${phone.cashierName}` : ""}</span>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void act(() => ownerRequest(ownerPath(businessId, pageId, `/loyalty/counter-phones/${encodeURIComponent(phone.id)}`), { method: "DELETE" }),
                  tr("Cashier mode turned off on that phone.", "تم إيقاف وضع الكاشير على ذلك الهاتف."))}>{tr("Turn off", "إيقاف")}</Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {summary && (
        <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Last 14 days", "آخر ١٤ يومًا")}>
          <h2 className="font-semibold">{tr("Last 14 days", "آخر ١٤ يومًا")}</h2>
          <p className="text-sm text-muted-foreground">{tr(`${summary.cards} guest cards in total.`, `إجمالي بطاقات الضيوف: ${summary.cards}.`)}</p>
          {summary.days.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-start text-muted-foreground"><th className="text-start font-normal">{tr("Day", "اليوم")}</th><th className="text-start font-normal">{tr("Stamps", "الأختام")}</th><th className="text-start font-normal">{tr("Free items", "الهدايا")}</th><th className="text-start font-normal">{tr("Undone", "مُلغاة")}</th></tr></thead>
              <tbody>{summary.days.map((day) => <tr key={day.day}><td dir="ltr" className="text-start">{day.day}</td><td>{day.stamps}</td><td>{day.rewards}</td><td>{day.undone}</td></tr>)}</tbody>
            </table>
          ) : <p className="text-sm">{tr("No stamps yet.", "لا توجد أختام بعد.")}</p>}
          {summary.cashiers.length > 0 && <p className="text-sm">{summary.cashiers.map((cashier) => tr(`${cashier.name}: ${cashier.stamps} stamps, ${cashier.rewards} free items`, `${cashier.name}: ${cashier.stamps} أختام، ${cashier.rewards} هدايا`)).join(" · ")}</p>}
        </section>
      )}

      <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={tr("Remove a guest", "حذف ضيف")}>
        <h2 className="font-semibold">{tr("Remove a guest", "حذف ضيف")}</h2>
        <p className="text-sm text-muted-foreground">{tr("When a guest asks, delete their card, stamps and history. This cannot be undone.", "عند طلب الضيف، احذف بطاقته وأختامه وسجله. لا يمكن التراجع.")}</p>
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-56" type="tel" inputMode="tel" dir="ltr" value={guestPhone} onChange={(event) => { setGuestPhone(event.target.value); setConfirmRemove(false); }} aria-label={tr("Guest's phone number", "رقم هاتف الضيف")} />
          {confirmRemove ? (
            <Button type="button" variant="destructive" disabled={busy} onClick={() => void act(() => ownerPost(businessId, pageId, "/loyalty/remove-guest", { phone: guestPhone }),
              tr("Guest removed.", "تم حذف الضيف.")).then(() => { setGuestPhone(""); setConfirmRemove(false); })}>{tr("Yes, delete the card", "نعم، احذف البطاقة")}</Button>
          ) : (
            <Button type="button" variant="outline" disabled={!guestPhone.trim()} onClick={() => setConfirmRemove(true)}>{tr("Remove", "حذف")}</Button>
          )}
        </div>
      </section>
    </div>
  );
}

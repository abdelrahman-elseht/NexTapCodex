// Owns a person's own page on the Staff tab (name, job, tables, new PIN, turn off or on) and "Add a cashier". Name, job
// and tables save by themselves with "Saved" and Undo. Same requests as before (routes/owner-loyalty.ts).
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { ownerPost } from "../../api";
import type { ContextProps } from "../../types";
import { typedDigits } from "../counter/counter-api";
import { SubHead, type Saved } from "./bits";
import { say } from "./errors";
import { pinOk } from "./rules";
import { AskSheet, JobChoice, onlyManager, patchCashier, PinSheet, type Cashier, type Role } from "./staff-shared";

type Shared = ContextProps & { waiterTables: boolean; reload: () => Promise<unknown>; back: () => void; tell: (saved: Saved | null) => void };
const label = "grid gap-1 text-sm font-semibold";
const enter = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === "Enter") event.currentTarget.blur(); };
const tablesHint = (ar: boolean) => ar ? "اتركها فارغة لكل الطاولات. مع تحديد طاولات يصبح نادلًا وتصله تنبيهاتها فقط."
  : "Leave empty for every table. With tables, they are a waiter and hear only these tables.";
const noManagerLine = (ar: boolean) => ar ? "بدون مدير لا يستطيع أي رقم سري إخراج الهاتف من وضع الكاشير." : "Without a manager, no PIN can take a phone out of cashier mode.";

export function PersonPage({ businessId, pageId, locale, person, all, waiterTables, noTables, reload, back, tell, report }: Shared & {
  person: Cashier; noTables: boolean; all: Cashier[]; report: (what: "turn-off" | "tables" | "pin", state: string) => void;
}) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [name, setName] = useState(person.name);
  const [tables, setTables] = useState(person.tables ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ at: "name" | "job" | "tables" | "active"; text: string } | null>(null);
  const [asking, setAsking] = useState<"off" | "cashier" | null>(null);
  const [pinOpen, setPinOpen] = useState(false);

  type Change = Parameters<typeof patchCashier>[3];
  const change = async (at: "name" | "job" | "tables" | "active", body: Change, before: Change | null, line: string): Promise<boolean> => {
    setBusy(true); setError(null);
    try {
      await patchCashier(businessId, pageId, person.id, body);
      await reload();
      tell({ title: tr("Saved", "تم الحفظ"), line, ...(before ? { action: { label: tr("Undo", "تراجع"), run: () => void undo(before) } } : {}) });
      return true;
    } catch (caught) { setError({ at, text: say(caught, ar, "cashiers") }); return false; }
    finally { setBusy(false); }
  };
  const undo = async (before: Change) => {
    try {
      await patchCashier(businessId, pageId, person.id, before);
      if (before.name !== undefined) setName(before.name);
      if (before.tables !== undefined) setTables(before.tables ?? "");
      await reload();
      tell({ title: tr("Undone", "تم التراجع"), line: "" });
    } catch (caught) { tell({ failed: true, title: tr("Not undone", "لم يتم التراجع"), line: say(caught, ar, "cashiers") }); }
  };
  const saveName = () => {
    const next = name.trim();
    if (!next) { setName(person.name); return; }
    if (next !== person.name) void change("name", { name: next }, { name: person.name }, tr(`The name is now ${next}.`, `الاسم الآن ${next}.`));
  };
  const saveTables = () => {
    const next = tables.trim() || null;
    if (next === (person.tables ?? null)) return;
    report("tables", "saving");
    void change("tables", { tables: next }, { tables: person.tables ?? null }, next ? tr(`${person.name} works on tables ${next}.`, `${person.name} يعمل على الطاولات ${next}.`)
      : tr(`${person.name} works on every table.`, `${person.name} يعمل على كل الطاولات.`)).then((ok) => report("tables", ok ? "saved" : "failed"));
  };
  const setRole = (role: Role) => change("job", { role }, { role: person.role }, role === "manager" ? tr(`${person.name} is a manager now.`, `${person.name} مدير الآن.`)
    : tr(`${person.name} is a cashier now.`, `${person.name} كاشير الآن.`));
  const setActive = (active: boolean) => {
    report("turn-off", "saving");
    void change("active", { active }, { active: person.active }, active ? tr(`${person.name} can sign in again.`, `يمكن لـ ${person.name} تسجيل الدخول من جديد.`)
      : tr(`${person.name} can't sign in now.`, `لا يمكن لـ ${person.name} تسجيل الدخول الآن.`)).then((ok) => report("turn-off", ok ? "saved" : "failed"));
  };
  const failed = (at: "name" | "job" | "tables" | "active") => error?.at === at && <p role="alert" className="text-sm font-normal text-destructive">{error.text}</p>;

  return (
    <div className="nx-open grid content-start gap-4" data-testid="loyalty-person">
      <SubHead ar={ar} title={person.name} onBack={back} />
      {noTables && <span className="sr-only" data-help="loyalty.no-tables" />}
      <label className={label}>{tr("Name", "الاسم")}
        <Input className="h-12" value={name} maxLength={40} aria-invalid={error?.at === "name" || undefined} onChange={(event) => { setName(event.target.value); setError(null); }} onBlur={saveName} onKeyDown={enter} />
        {failed("name")}
      </label>
      <div className="grid gap-1">
        <p className="text-sm font-semibold">{tr("Job", "الوظيفة")}</p>
        <JobChoice ar={ar} value={person.role} disabled={busy} onChange={(role) => { if (role === "cashier" && onlyManager(person, all)) setAsking("cashier"); else void setRole(role); }} />
        {failed("job")}
      </div>
      {waiterTables && (
        <label className={label}>{tr("Tables", "الطاولات")}
          <Input data-help="loyalty.tables-input" className="h-12" dir="ltr" value={tables} maxLength={100} placeholder="1-5, 8" onChange={(event) => { setTables(event.target.value); setError(null); }} onBlur={saveTables} onKeyDown={enter} />
          <span className="font-normal text-muted-foreground">{tablesHint(ar)}</span>
          {failed("tables")}
        </label>
      )}
      <div className="grid gap-1">
        <p className="text-sm font-semibold">{tr("PIN", "الرقم السري")}</p>
        <Button type="button" variant="secondary" size="touch-lg" className="w-full text-base" data-help="loyalty.pin-open" onClick={() => setPinOpen(true)}>{tr("Give a new PIN", "رقم سري جديد")}</Button>
      </div>
      <div className="grid gap-2 pt-2">
        <Button type="button" variant="secondary" size="touch-lg" className="h-auto w-full text-base whitespace-normal" data-help="loyalty.turn-off" disabled={busy}
          onClick={() => { if (person.active && onlyManager(person, all)) setAsking("off"); else setActive(!person.active); }}>
          {person.active ? tr(`Turn off ${person.name}`, `إيقاف ${person.name}`) : tr(`Turn on ${person.name}`, `تشغيل ${person.name}`)}</Button>
        <p className="text-center text-sm text-muted-foreground">{person.active ? tr("They can't sign in until you turn them on again.", "لا يمكنه تسجيل الدخول حتى تشغّله من جديد.")
          : tr("They are turned off and can't sign in.", "متوقف ولا يمكنه تسجيل الدخول.")}</p>
        {failed("active")}
      </div>
      {asking && <AskSheet locale={locale} busy={busy} onClose={() => setAsking(null)} line={noManagerLine(ar)}
        title={asking === "off" ? tr("Turn off your only manager?", "إيقاف مديرك الوحيد؟") : tr("Make your only manager a cashier?", "تحويل مديرك الوحيد إلى كاشير؟")}
        yes={asking === "off" ? tr("Turn off anyway", "إيقاف على أي حال") : tr("Change anyway", "تغيير على أي حال")} no={asking === "off" ? tr("Keep on", "إبقاؤه") : tr("Keep as manager", "إبقاؤه مديرًا")}
        onYes={() => { const what = asking; setAsking(null); if (what === "off") setActive(false); else void setRole("cashier"); }} />}
      {pinOpen && <PinSheet businessId={businessId} pageId={pageId} locale={locale} person={person} onClose={() => setPinOpen(false)}
        onSaved={async () => { setPinOpen(false); report("pin", "saved"); await reload(); tell({ title: tr("Saved", "تم الحفظ"), line: tr(`New PIN saved. Tell it to ${person.name}.`, `تم حفظ الرقم الجديد. أخبر ${person.name} به.`) }); }} />}
    </div>
  );
}

export function AddPage({ businessId, pageId, locale, waiterTables, reload, back, tell, report }: Shared & { report: (state: string) => void }) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [draft, setDraft] = useState({ name: "", role: "cashier" as Role, pin: "", tables: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = draft.name.trim();
  const pinBad = draft.pin.length > 0 && !pinOk(draft.pin);
  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!name || !pinOk(draft.pin) || busy) return;
    setBusy(true); setError(null); report("saving");
    try {
      await ownerPost(businessId, pageId, "/loyalty/cashiers", { name, role: draft.role, pin: typedDigits(draft.pin).trim(), tables: waiterTables ? draft.tables.trim() || null : null });
      await reload(); report("saved");
      tell({ title: tr("Added", "تمت الإضافة"), line: tr(`${name} can sign in now.`, `يمكن لـ ${name} تسجيل الدخول الآن.`) });
      back();
    } catch (caught) { report("failed"); setError(say(caught, ar, "cashiers")); setBusy(false); }
  };
  return (
    <form className="nx-open grid content-start gap-4" data-testid="loyalty-add" onSubmit={(event) => void add(event)}>
      <SubHead ar={ar} title={tr("Add a cashier", "إضافة كاشير")} onBack={back} />
      <label data-help="loyalty.new-name" className={label}>{tr("Name", "الاسم")}
        <Input className="h-12" value={draft.name} maxLength={40} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
      <div data-help="loyalty.new-role" className="grid gap-1">
        <p className="text-sm font-semibold">{tr("Job", "الوظيفة")}</p>
        <JobChoice ar={ar} value={draft.role} onChange={(role) => setDraft({ ...draft, role })} />
        {draft.role === "manager" && <p className="text-sm text-muted-foreground">{tr("A manager's PIN also takes a phone out of cashier mode.", "رقم المدير السري يُخرج الهاتف من وضع الكاشير أيضًا.")}</p>}
      </div>
      {waiterTables && (
        <label className={label}>{tr("Tables", "الطاولات")}
          <Input className="h-12" dir="ltr" value={draft.tables} maxLength={100} placeholder="1-5, 8" onChange={(event) => setDraft({ ...draft, tables: event.target.value })} />
          <span className="font-normal text-muted-foreground">{tablesHint(ar)}</span></label>
      )}
      <label data-help="loyalty.new-pin" className={label}>{tr("PIN for the cashier phone", "الرقم السري لهاتف الكاشير")}
        <Input className="h-12" type="password" inputMode="numeric" autoComplete="new-password" dir="ltr" maxLength={6} value={draft.pin} aria-invalid={pinBad || undefined} onChange={(event) => setDraft({ ...draft, pin: event.target.value })} />
        <span className={pinBad ? "font-normal text-destructive" : "font-normal text-muted-foreground"}>{tr("4 to 6 numbers", "من ٤ إلى ٦ أرقام")}</span></label>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" size="touch-lg" className="h-auto w-full text-base whitespace-normal" data-help="loyalty.add-cashier" disabled={busy || !name || !pinOk(draft.pin)}>
        {name ? tr(`Add ${name}`, `إضافة ${name}`) : tr("Add", "إضافة")}</Button>
    </form>
  );
}

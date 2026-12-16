// Owns the owner app's "Choose what to keep" card (owner, Dec 16, Job 8 item 9): shown on Loyalty stamps / Cashier phone
// and Pager devices only while the business is over its plan's staff limits after a move below tier 4. The owner picks
// one counter phone, cashier, manager and connected phone; Confirm removes the rest in one request. Rules and limits live
// in the Worker (domain/staff-plan-keep.ts, routes/owner-loyalty.ts keep-staff); this file holds the card and its copy.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { ownerGet, ownerPost, ownerRequestErrorCode } from "./api";
import { asError } from "./ui";
import type { KeepChoice, StaffOverPlan } from "@/workers/phase1-foundation/src/domain/staff-plan-keep";

type Group = "counterPhones" | "cashiers" | "managers" | "devices";
const groups: Group[] = ["counterPhones", "cashiers", "managers", "devices"];

const en = {
  title: "Choose what to keep",
  intro: "Your plan keeps one counter phone, one cashier PIN, one manager PIN and one connected phone. Until you choose, only the first of each works.",
  counterPhones: "Counter phone",
  cashiers: "Cashier",
  managers: "Manager",
  devices: "Connected phone",
  unnamedPhone: "Phone",
  added: "Added",
  next: "Keep these",
  warning: "The others will be removed. If you move back to tier 4, they do not come back: connect the phones and set the PINs again.",
  confirm: "Remove the rest",
  back: "Back",
  done: "Done. The others were removed.",
  errors: {
    keep_over_plan_limit: "Keep one of each.",
    manager_pin_required: "Keep a manager: only a manager's PIN takes the counter phone out of cashier mode.",
    staff_within_plan: "Nothing to remove: your plan covers what you have.",
    staff_not_found: "Something changed meanwhile. Reload the page and choose again.",
  } as Record<string, string>,
};

const copy: Record<"en" | "ar", typeof en> = {
  en,
  ar: {
    title: "اختر ما تحتفظ به",
    intro: "باقتك فيها هاتف كاشير واحد ورقم سري لكاشير واحد ورقم سري لمدير واحد وهاتف مرتبط واحد. حتى تختار، يعمل الأول من كل نوع فقط.",
    counterPhones: "هاتف الكاشير",
    cashiers: "الكاشير",
    managers: "المدير",
    devices: "الهاتف المرتبط",
    unnamedPhone: "هاتف",
    added: "أضيف في",
    next: "احتفظ بهذه",
    warning: "سيُحذف الباقي. لو رجعت إلى الباقة ٤ لن يعود: اربط الهواتف واضبط الأرقام السرية من جديد.",
    confirm: "احذف الباقي",
    back: "رجوع",
    done: "تم. حُذف الباقي.",
    errors: {
      keep_over_plan_limit: "احتفظ بواحد من كل نوع.",
      manager_pin_required: "احتفظ بمدير: رقم المدير السري فقط يُخرج هاتف الكاشير من وضع الكاشير.",
      staff_within_plan: "لا شيء للحذف: باقتك تغطي ما لديك.",
      staff_not_found: "تغيّر شيء في الأثناء. أعد تحميل الصفحة واختر من جديد.",
    },
  },
};

const overLimit = (staff: StaffOverPlan, group: Group) => staff[group].length > 1;

/** Loads the business's staff and shows the card only while it is over the plan; onDone lets the screen reload its lists. */
export function KeepWithinPlan({ businessId, pageId, locale, onDone }: { businessId: string; pageId: string; locale: "en" | "ar"; onDone?: () => void }) {
  const t = copy[locale];
  const [staff, setStaff] = useState<StaffOverPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    setStaff(null); setDone(false); setError(null);
    // a collaborator (owner only) or a failed read shows no card: the Worker keeps today's limits meanwhile
    ownerGet<StaffOverPlan>(businessId, pageId, "/loyalty/keep-staff").then(setStaff, () => setStaff(null));
  }, [businessId, pageId]);
  const confirm = async (keep: KeepChoice) => {
    setBusy(true); setError(null);
    try {
      await ownerPost(businessId, pageId, "/loyalty/keep-staff", keep);
      setDone(true); setStaff(null); onDone?.();
    } catch (caught) {
      setError(t.errors[ownerRequestErrorCode(caught)] ?? asError(caught).message);
    } finally { setBusy(false); }
  };
  if (done) return <p role="status" className="text-sm">{t.done}</p>;
  if (!staff?.over) return null;
  return <KeepWithinPlanView staff={staff} locale={locale} busy={busy} error={error} onConfirm={(keep) => void confirm(keep)} />;
}

/** The card itself: one choice per list over the plan, the oldest picked first (the one that works today). */
export function KeepWithinPlanView({ staff, locale, busy, error, onConfirm }: { staff: StaffOverPlan; locale: "en" | "ar"; busy: boolean; error: string | null; onConfirm: (keep: KeepChoice) => void }) {
  const t = copy[locale];
  const shown = groups.filter((group) => overLimit(staff, group));
  const [picked, setPicked] = useState<Partial<Record<Group, string>>>(() => Object.fromEntries(shown.map((group) => [group, staff[group][0]!.id])));
  const [confirming, setConfirming] = useState(false);
  if (!staff.over) return null;
  const ids = (list: Group[]) => list.flatMap((group) => (overLimit(staff, group) ? [picked[group]].filter((id): id is string => !!id) : staff[group].map((item) => item.id)));
  const keep: KeepChoice = { counterPhones: ids(["counterPhones"]), staff: ids(["cashiers", "managers"]), devices: ids(["devices"]) };
  const day = (at: string) => new Date(at).toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" });
  return (
    <section className="grid gap-3 rounded-xl border bg-card p-4" aria-label={t.title} data-testid="keep-within-plan">
      <h2 className="font-semibold">{t.title}</h2>
      <p className="text-sm text-muted-foreground">{t.intro}</p>
      {shown.map((group) => (
        <fieldset key={group} className="grid gap-2 text-sm">
          <legend className="font-medium">{t[group]}</legend>
          {staff[group].map((item) => (
            <label key={item.id} className="flex items-start gap-2">
              <input type="radio" name={`keep-${group}`} className="mt-1 size-4 shrink-0" checked={picked[group] === item.id} disabled={busy || confirming}
                onChange={() => setPicked({ ...picked, [group]: item.id })} />
              <span>{item.label ?? t.unnamedPhone}<span className="block text-muted-foreground">{t.added} {day(item.createdAt)}</span></span>
            </label>
          ))}
        </fieldset>
      ))}
      <p className="text-sm font-medium">{t.warning}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {confirming ? <>
          <Button type="button" variant="destructive" disabled={busy} onClick={() => onConfirm(keep)}>{t.confirm}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirming(false)}>{t.back}</Button>
        </> : <Button type="button" disabled={busy} onClick={() => setConfirming(true)}>{t.next}</Button>}
      </div>
    </section>
  );
}

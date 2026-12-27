// Owns what the Staff tab's parts share: a person as the screen reads them, the change request, the job choice, the sheet
// that asks before the only manager goes or a cashier phone is turned off, the PIN sheet, and the locked-cashier box shown above every tab (L-3).
import { useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { SheetTitle } from "@/apps/shared/components/ui/sheet";
import { clockTime, zoneWords } from "@/apps/shared/clock";
import { cn } from "@/apps/shared/utils";
import { ownerPath, ownerRequest } from "../../api";
import type { Anchor } from "../../help/anchors";
import { BottomSheet } from "../catalog/sheet-parts";
import { PinPad } from "../counter/pin-pad";
import type { Saved } from "./bits";
import { say } from "./errors";

/** tables: a waiter's tables ("1-5,8"); null for a cashier who takes every table. */
export type Cashier = { id: string; name: string; role: "cashier" | "manager"; active: boolean; lockedUntil: string | null; tables?: string | null };
export type Phone = { id: string; label: string | null; cashierName: string | null; createdAt: string };
export type Role = Cashier["role"];

export const patchCashier = (businessId: string, pageId: string, id: string, body: Partial<{ name: string; role: Role; tables: string | null; active: boolean; pin: string }>) =>
  ownerRequest(ownerPath(businessId, pageId, `/loyalty/cashiers/${encodeURIComponent(id)}`), { method: "PATCH", body: JSON.stringify(body) });

export const jobWords = (cashier: Cashier, ar: boolean): ReactNode => cashier.role === "manager" ? (ar ? "مدير" : "Manager")
  : cashier.tables ? <>{ar ? "نادل · طاولات" : "Waiter · tables"} <bdi dir="ltr">{cashier.tables}</bdi></> : ar ? "كاشير" : "Cashier";

export const onlyManager = (cashier: Cashier, all: Cashier[]) => cashier.active && cashier.role === "manager"
  && all.filter((one) => one.active && one.role === "manager").length === 1;

export const isLocked = (cashier: Cashier, now = Date.now()) => cashier.active && !!cashier.lockedUntil && Date.parse(cashier.lockedUntil) > now;

export function JobChoice({ ar, value, disabled, onChange }: { ar: boolean; value: Role; disabled?: boolean; onChange: (role: Role) => void }) {
  return (
    <div role="radiogroup" aria-label={ar ? "الوظيفة" : "Job"} className="grid grid-cols-2 gap-2">
      {(["cashier", "manager"] as const).map((role) => (
        <button key={role} type="button" role="radio" aria-checked={value === role} disabled={disabled} onClick={() => { if (value !== role) onChange(role); }}
          className={cn("min-h-12 rounded-lg px-2 text-sm font-medium transition-transform active:scale-[0.98]", value === role ? "bg-primary text-primary-foreground" : "bg-muted")}>
          {role === "manager" ? (ar ? "مدير" : "Manager") : ar ? "كاشير" : "Cashier"}
        </button>
      ))}
    </div>
  );
}

export function AskSheet({ locale, title, line, yes, no, busy, onYes, onClose, help }: { locale: "en" | "ar"; title: string; line: string; yes: string; no: string; busy: boolean; onYes: () => void; onClose: () => void; /** Lesson marker on the yes button. */ help?: Anchor }) {
  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <div className="grid gap-3 px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <SheetTitle className="text-lg font-semibold">{title}</SheetTitle>
        <p className="text-sm" role="alert">{line}</p>
        <Button type="button" variant="destructive" size="touch-lg" className="w-full text-base" data-help={help} disabled={busy} onClick={onYes}>{yes}</Button>
        <Button type="button" variant="secondary" size="touch-lg" className="w-full text-base" onClick={onClose}>{no}</Button>
      </div>
    </BottomSheet>
  );
}

export function PinSheet({ businessId, pageId, locale, person, onClose, onSaved }: { businessId: string; pageId: string; locale: "en" | "ar"; person: Cashier; onClose: () => void; onSaved: () => void | Promise<unknown> }) {
  const ar = locale === "ar";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [state, setState] = useState("idle");
  const save = async (pin: string) => {
    setBusy(true); setMessage(""); setState("saving");
    try { await patchCashier(businessId, pageId, person.id, { pin }); setState("saved"); await onSaved(); }
    catch (caught) { setState("failed"); setMessage(say(caught, ar, "cashiers")); }
    finally { setBusy(false); }
  };
  return (
    <BottomSheet locale={locale} onClose={onClose}>
      <div className="px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" data-help="loyalty.pin-input" data-help-state={state}>
        <SheetTitle className="sr-only">{ar ? `رقم سري جديد لـ ${person.name}` : `New PIN for ${person.name}`}</SheetTitle>
        <PinPad ar={ar} title={ar ? `رقم سري جديد لـ ${person.name}` : `New PIN for ${person.name}`}
          note={ar ? `من ٤ إلى ٦ أرقام. أخبر ${person.name} به. ويفتح القفل الآن.` : `4 to 6 numbers. Tell it to ${person.name}. It also unlocks them now.`}
          ok={ar ? "حفظ الرقم" : "Save PIN"} message={message} busy={busy} onCancel={onClose} onSubmit={save} />
      </div>
    </BottomSheet>
  );
}

/** A cashier locked by wrong PINs, above the tabs so no tab hides it. The time is the café's. */
export function LockedStaff({ businessId, pageId, locale, cashiers, timezone, reload, tell }: {
  businessId: string; pageId: string; locale: "en" | "ar"; cashiers: Cashier[]; timezone?: string | undefined; reload: () => Promise<unknown>; tell: (saved: Saved | null) => void;
}) {
  const ar = locale === "ar";
  const [pinFor, setPinFor] = useState<Cashier | null>(null);
  return (
    <>
      {cashiers.filter((cashier) => isLocked(cashier)).map((cashier) => {
        const until = clockTime(cashier.lockedUntil!, locale, timezone);
        return (
          <div key={cashier.id} role="alert" className="grid gap-2 rounded-xl border border-destructive p-3" data-testid="loyalty-locked">
            <p className="flex items-center gap-2 font-semibold text-destructive"><Lock aria-hidden="true" className="size-4 shrink-0" />
              {ar ? `${cashier.name} مقفول حتى ${until}` : `${cashier.name} is locked until ${until}`}</p>
            <p className="text-sm text-muted-foreground">{ar ? "كُتب رقم سري خاطئ مرات كثيرة." : "A wrong PIN was typed too many times."}{timezone ? ` ${zoneWords(timezone, locale)}.` : ""}</p>
            <Button type="button" size="touch" className="w-full" onClick={() => setPinFor(cashier)}>{ar ? "رقم سري جديد" : "Give a new PIN"}</Button>
          </div>
        );
      })}
      {pinFor && <PinSheet businessId={businessId} pageId={pageId} locale={locale} person={pinFor} onClose={() => setPinFor(null)}
        onSaved={async () => { const name = pinFor.name; setPinFor(null); await reload(); tell({ title: ar ? "تم الحفظ" : "Saved", line: ar ? `تم حفظ الرقم الجديد. أخبر ${name} به.` : `New PIN saved. Tell it to ${name}.` }); }} />}
    </>
  );
}

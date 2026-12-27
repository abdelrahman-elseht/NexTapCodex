// Owns the cashiers, managers and waiters on the "people" screen of the new setup: the read of them, the window that adds
// one and the window that changes one. The requests are the Loyalty screen's Staff tab's (routes/owner-loyalty.ts); what
// sends and undoes is the screen's (people.tsx). Excludes the rules (people-model.ts).
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { cn } from "@/apps/shared/utils";
import { ownerGet } from "@/apps/owner/api";
import type { Locale } from "../../onboarding/types";
import { pinOk } from "../../loyalty-parts/rules";
import { JobChoice, onlyManager, type Cashier, type Role } from "../../loyalty-parts/staff-shared";
import { CHIP_LIMIT, chipCount, firstJob, hasTable, NAME_LIMIT, takenJobs, toggleTable, type AddTyped, type EditTyped } from "./people-model";
import { PinBoxes } from "./people-parts";
import type { PeopleCopy } from "./people-copy";
import { SetupSheet } from "./setup-sheet";

export function useStaff(businessId: string, pageId: string, wanted: boolean) {
  const [staff, setStaff] = useState<Cashier[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      const view = await ownerGet<{ cashiers: Cashier[] }>(businessId, pageId, "/loyalty/settings");
      setStaff(view.cashiers);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [businessId, pageId]);
  useEffect(() => { if (wanted) void reload(); }, [wanted, reload]);
  return { staff, failed, reload };
}

/** How many tables the page has, for the chips; null when no number is set or it cannot be read. */
export function useTables(businessId: string, pageId: string, wanted: boolean): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    ownerGet<{ tableCount: number | null }>(businessId, pageId, "/pager/subscriptions")
      .then((result) => { if (current) setCount(result.tableCount ?? null); }, () => undefined);
    return () => { current = false; };
  }, [businessId, pageId, wanted]);
  return count;
}

const label = "grid gap-1 text-sm font-semibold";

/** The box stops at the limit (a longer paste is cut there), so it says why. */
function NameBox({ t, value, onChange }: { t: PeopleCopy; value: string; onChange: (name: string) => void }) {
  return (
    <div className="grid gap-1">
      <label className={label}>{t.name}
        <Input className="h-12 text-base" value={value} maxLength={NAME_LIMIT} autoComplete="off" onChange={(event) => onChange(event.target.value)} />
      </label>
      {value.length >= NAME_LIMIT && <p role="status" className="text-sm text-muted-foreground">{t.nameFull}</p>}
    </div>
  );
}

function Tables({ t, value, count, onChange }: { t: PeopleCopy; value: string; count: number | null; onChange: (text: string) => void }) {
  const [more, setMore] = useState(0);
  const chips = chipCount(value, count, more);
  return (
    <div className="grid gap-1.5" data-tables>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-semibold">{t.tables}</span>
        <span className="text-xs text-muted-foreground">{t.everyTable}</span>
      </div>
      {chips <= CHIP_LIMIT ? (
        <div role="group" aria-label={t.tables} className="flex flex-wrap gap-1.5" dir="ltr">
          {Array.from({ length: chips }, (_, index) => index + 1).map((table) => {
            const on = hasTable(value, table);
            return (
              <button key={table} type="button" aria-pressed={on} data-table={table} onClick={() => onChange(toggleTable(value, table))}
                className={cn("min-h-11 min-w-11 rounded-xl px-2 text-sm transition-transform active:scale-95 motion-reduce:transition-none", on ? "bg-foreground font-semibold text-background" : "bg-muted")}>{table}</button>
            );
          })}
          {count === null && chips < CHIP_LIMIT && (
            <button type="button" data-more-tables onClick={() => setMore(more + 1)} dir="auto"
              className="min-h-11 min-w-11 rounded-xl bg-muted px-3 text-sm transition-transform active:scale-95 motion-reduce:transition-none">{t.moreTables}</button>
          )}
        </div>
      ) : (
        <Input className="h-12" dir="ltr" aria-label={t.tables} value={value} maxLength={100} placeholder="1-5, 8" onChange={(event) => onChange(event.target.value)} />
      )}
      <p className="text-sm text-muted-foreground">{t.waiter}</p>
    </div>
  );
}

type Shared = { t: PeopleCopy; locale: Locale; waiterTables: boolean; tableCount: number | null; extras: boolean; active: Cashier[] };

/** The PIN is never kept anywhere: it is typed again if the window is left before "Add". */
export function AddStaffSheet({ t, locale, waiterTables, tableCount, extras, active, open, typed, onType, onAdd, onClose }: Shared & {
  open: boolean; typed: AddTyped | undefined; onType: (next: AddTyped) => void;
  /** Says why it was refused; null when added. */
  onAdd: (person: { name: string; role: Role; pin: string; tables: string | null }) => Promise<string | null>; onClose: () => void;
}) {
  const value = typed ?? { name: "", role: null, tables: "" };
  const role = value.role ?? firstJob(active, extras);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (!open) { setPin(""); setError(""); setBusy(false); } }, [open]);
  const name = value.name.trim();
  const full = takenJobs(active, extras).includes(role);
  const ready = Boolean(name) && pinOk(pin) && !full && !busy;
  async function add(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setBusy(true); setError("");
    const refused = await onAdd({ name, role, pin, tables: waiterTables ? value.tables.trim() || null : null });
    if (refused !== null) { setError(refused); setBusy(false); }
  }
  return (
    <SetupSheet open={open} locale={locale} title={extras ? t.addWaiter : t.add} onClose={onClose}>
      <form className="grid gap-4" data-add-staff onSubmit={(event) => void add(event)}>
        <NameBox t={t} value={value.name} onChange={(next) => { setError(""); onType({ ...value, name: next }); }} />
        <div className="grid gap-1">
          <p className="text-sm font-semibold">{t.job}</p>
          <JobChoice ar={locale === "ar"} value={role} onChange={(next) => { setError(""); onType({ ...value, role: next }); }} />
          {full && <p role="status" className="text-sm text-muted-foreground">{t.jobTaken[role]}</p>}
        </div>
        {waiterTables && <Tables t={t} value={value.tables} count={tableCount} onChange={(tables) => { setError(""); onType({ ...value, tables }); }} />}
        <PinBoxes label={t.pin} value={pin} onChange={(next) => { setError(""); setPin(next); }} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" size="touch-lg" className="w-full text-base" data-add disabled={!ready}>{t.addIt}</Button>
      </form>
    </SetupSheet>
  );
}

export function EditStaffSheet({ t, locale, waiterTables, tableCount, extras, active, person, typed, onType, onDone, onTurnOff, onClose }: Shared & {
  person: Cashier | null; typed: EditTyped | null; onType: (next: EditTyped) => void;
  /** "Done": says why it was refused; null when saved. */
  onDone: (pin: string) => Promise<string | null>; onTurnOff: () => Promise<string | null>; onClose: () => void;
}) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sure, setSure] = useState(false);
  useEffect(() => { setPin(""); setError(""); setSure(false); setBusy(false); }, [person?.id]);
  const only = person !== null && onlyManager(person, active);
  const value = typed;
  const taken = person && value && value.role !== person.role && takenJobs(active.filter((one) => one.id !== person.id), extras).includes(value.role);
  const pinBad = pin.length > 0 && !pinOk(pin);

  async function run(work: () => Promise<string | null>) {
    setBusy(true); setError("");
    const refused = await work();
    if (refused !== null) setError(refused);
    setBusy(false);
  }
  return (
    <SetupSheet open={person !== null} locale={locale} title={person?.name ?? ""} onClose={onClose}>
      {person && value && (
        <form className="grid gap-4" data-edit-staff onSubmit={(event) => { event.preventDefault(); if (pinBad) setError(t.pinShort); else void run(() => onDone(pin)); }}>
          <NameBox t={t} value={value.name} onChange={(next) => { setError(""); onType({ ...value, name: next }); }} />
          <div className="grid gap-1">
            <p className="text-sm font-semibold">{t.job}</p>
            <JobChoice ar={locale === "ar"} value={value.role} disabled={busy} onChange={(role) => { setError(""); onType({ ...value, role }); }} />
            {taken ? <p role="status" className="text-sm text-muted-foreground">{t.jobTaken[value.role]}</p>
              : only && value.role === "cashier" ? <p role="status" className="text-sm text-destructive">{t.noManager}</p> : null}
          </div>
          {waiterTables && <Tables t={t} value={value.tables} count={tableCount} onChange={(tables) => { setError(""); onType({ ...value, tables }); }} />}
          <PinBoxes label={t.newPin} value={pin} onChange={(next) => { setError(""); setPin(next); }} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" size="touch-lg" className="w-full text-base" data-done disabled={busy || Boolean(taken)}>{t.done}</Button>
          {only && sure && <p role="alert" className="text-center text-sm text-destructive">{t.noManager}</p>}
          <Button type="button" variant="link" size="touch" className="justify-self-center text-destructive" data-turn-off disabled={busy}
            onClick={() => { if (only && !sure) setSure(true); else void run(onTurnOff); }}>{only && sure ? t.turnOffAnyway : t.turnOff(person.name)}</Button>
        </form>
      )}
    </SetupSheet>
  );
}

// Owns the "ready in" block of the options step: one row per menu section with its time (10 to 45 minutes), red and marked as a suggestion until the owner
// confirms or changes it, and each section's items to give one a time of its own. Excludes the rules (prep-times.ts) and the state (use-options.ts).
import { Button } from "@/apps/shared/components/ui/button";
import { PREP_MINUTES } from "@/workers/phase1-foundation/src/domain/prep-time";
import { INPUT_CLASS } from "../check-card";
import type { OnboardingCopy } from "../copy";
import type { PrepRow } from "../prep-times";

type Props = { t: OnboardingCopy; rows: PrepRow[]; onMinutes: (key: string, minutes: number) => void; onConfirm: (key: string) => void; onItem: (key: string, id: string, minutes: number | null) => void };
const SELECT_CLASS = `${INPUT_CLASS} border border-input bg-background`;
/** The offered times, plus a time already stored on an item that is not one of them, so a select never shows a wrong value. */
const choices = (current: number) => (PREP_MINUTES as readonly number[]).includes(current) ? [...PREP_MINUTES] : [...PREP_MINUTES, current].sort((a, b) => a - b);

export function PrepTimes({ t, rows, onMinutes, onConfirm, onItem }: Props) {
  const p = t.options.prep;
  if (!rows.length) return null;
  return (
    <section aria-label={p.title} data-prep-times className="grid gap-2">
      <h2 className="text-[15px] font-semibold">{p.title}</h2>
      <p className="text-sm text-muted-foreground">{p.hint}</p>
      {rows.map((row) => (
        <div key={row.key} data-prep-row={row.key} data-confirmed={row.confirmed} className={`grid gap-2 rounded-xl border p-3 ${row.confirmed ? "bg-card" : "border-red-300 bg-red-50"}`}>
          <div className="flex items-center gap-2">
            <span className="flex-1 text-sm font-medium">{row.title}</span>
            <select aria-label={`${p.title}: ${row.title}`} value={row.minutes} className={`${SELECT_CLASS} w-32`} onChange={(event) => onMinutes(row.key, Number(event.target.value))}>
              {choices(row.minutes).map((minutes) => <option key={minutes} value={minutes}>{p.minutes(minutes)}</option>)}
            </select>
          </div>
          {!row.confirmed && (
            <div className="flex items-center gap-2">
              <span className="flex-1 text-sm text-red-700">{p.suggested}</span>
              <Button type="button" size="touch" variant="outline" onClick={() => onConfirm(row.key)}>{p.confirm}</Button>
            </div>
          )}
          <details>
            <summary className="min-h-11 cursor-pointer py-2 text-sm text-muted-foreground">{p.items(row.items.length)}</summary>
            <div className="grid gap-2">
              {row.items.map((item) => (
                <div key={item.id} className="flex items-center gap-2">
                  <span className="flex-1 truncate text-sm">{item.name}</span>
                  <select aria-label={`${p.title}: ${item.name}`} value={row.overrides[item.id] ?? "same"} className={`${SELECT_CLASS} w-32`}
                    onChange={(event) => onItem(row.key, item.id, event.target.value === "same" ? null : Number(event.target.value))}>
                    <option value="same">{p.sameAsSection}</option>
                    {choices(row.overrides[item.id] ?? row.minutes).map((minutes) => <option key={minutes} value={minutes}>{p.minutes(minutes)}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </details>
        </div>
      ))}
    </section>
  );
}

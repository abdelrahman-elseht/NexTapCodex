// Owns the drawn pieces the "people" screen shares: a section's heading, one person's line with its pencil, the Undo line,
// the PIN's six boxes and the role cards. Excludes what they change.
import type { ReactNode } from "react";
import { Check, Pencil } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { typedDigits } from "../../counter/counter-api";
import type { Role as HelperRole } from "../../team/model";
import { initial } from "./people-model";
import type { PeopleCopy } from "./people-copy";

export function Heading({ title, how }: { title: string; how: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 pt-1">
      <h2 className="min-w-0 text-sm font-semibold text-muted-foreground">{title}</h2>
      <span className="shrink-0 text-xs text-muted-foreground">{how}</span>
    </div>
  );
}

export function PersonLine({ letter, name, sub, warn, label, onPress, email }: {
  /** Whose first letter stands for them. */
  letter: string; name: string; sub: ReactNode; warn?: string | undefined; label: string; onPress: () => void;
  /** The name is an email address: it reads left to right in both languages. */
  email?: boolean;
}) {
  return (
    <li className="flex min-h-14 items-center gap-3 border-b py-1.5" data-person={name}>
      <span aria-hidden="true" className="grid size-11 shrink-0 place-content-center rounded-full bg-muted font-semibold">{initial(letter)}</span>
      <span className="grid min-w-0 flex-1 text-start">
        <span className="font-semibold break-all"><bdi {...(email ? { dir: "ltr" } : {})}>{name}</bdi></span>
        <span className="text-sm break-words text-muted-foreground">{sub}</span>
        {warn && <span role="status" className="text-sm text-destructive">{warn}</span>}
      </span>
      <Button type="button" variant="outline" size="touch-icon" data-help="tour.setup.people.edit" aria-label={label} onClick={onPress}><Pencil aria-hidden="true" /></Button>
    </li>
  );
}

export type Undo = { words: string; run?: (() => void) | undefined; bad?: boolean };

export function UndoLine({ undo, label }: { undo: Undo | null; label: string }) {
  if (!undo) return null;
  return (
    <div role={undo.bad ? "alert" : "status"} data-undo className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-muted px-3 py-1 text-sm">
      <span className={cn("min-w-0 break-words", undo.bad && "text-destructive")}>{undo.words}</span>
      {undo.run && <Button type="button" variant="ghost" size="touch" className="shrink-0 font-semibold" onClick={undo.run}>{label}</Button>}
    </div>
  );
}

/** Six boxes over one hidden number box: four are needed, two more may be used. */
export function PinBoxes({ label, value, onChange, bad }: { label: string; value: string; onChange: (pin: string) => void; bad?: string | undefined }) {
  return (
    <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5 text-sm font-semibold">
      <span>{label}</span>
      <span className="relative flex justify-center gap-1.5" dir="ltr">
        {Array.from({ length: 6 }, (_, index) => (
          <span key={index} aria-hidden="true" data-pin-box={index < value.length ? "on" : "off"}
            className={cn("flex h-12 max-w-11 min-w-0 flex-1 items-center justify-center rounded-xl text-2xl", index < value.length || index < 4 ? "border-2" : "border-2 border-dashed", index < value.length && "border-foreground")}>
            {index < value.length ? "•" : ""}
          </span>
        ))}
        <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={value} aria-invalid={bad ? true : undefined} data-pin
          onChange={(event) => onChange(typedDigits(event.target.value).replace(/\D/g, "").slice(0, 6))}
          className="peer absolute inset-0 w-full cursor-text opacity-0" />
        <span aria-hidden="true" className="pointer-events-none absolute -inset-1 rounded-2xl peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50" />
      </span>
      {bad && <span role="alert" className="font-normal text-destructive">{bad}</span>}
    </label>
  );
}

const ROLE_ORDER = ["admin", "menu", "look"] as const;

/** The three ready-made roles. Without `onPick` they only say what each can do. */
export function RoleCards({ t, value, onPick }: { t: PeopleCopy; value?: HelperRole | null; onPick?: (role: HelperRole) => void }) {
  return (
    <div className="grid gap-2" {...(onPick ? { role: "radiogroup", "aria-label": t.what } : {})}>
      {ROLE_ORDER.map((role) => {
        const words = (
          <span className="grid min-w-0 flex-1 text-start">
            <span className="font-semibold">{t.roles[role].name}</span>
            <span className="text-sm text-muted-foreground">{t.roles[role].does}</span>
          </span>
        );
        if (!onPick) return <div key={role} data-role-card={role} className="flex min-h-14 items-center rounded-xl bg-muted px-3 py-2">{words}</div>;
        const on = value === role;
        return (
          <button key={role} type="button" role="radio" aria-checked={on} data-role-card={role} onClick={() => onPick(role)}
            className={cn("flex min-h-14 items-center gap-3 rounded-xl border px-3 py-2 transition-transform active:scale-[0.99] motion-reduce:transition-none", on && "border-2 border-foreground")}>
            {words}
            <span aria-hidden="true" className={cn("flex size-6 shrink-0 items-center justify-center rounded-md border", on && "border-foreground bg-foreground text-background")}>{on && <Check className="size-4" />}</span>
          </button>
        );
      })}
    </div>
  );
}

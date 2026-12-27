// Owns the pencil box of a number on the "ways" and "bill" screens: its name, the number and its unit. Excludes what the
// number means and its saving.
import { useId, useRef } from "react";
import { Pencil } from "lucide-react";
import { cn } from "@/apps/shared/utils";
import { plainBox } from "@/apps/owner/number-text";

export function NumberBox({ label, unit, value, onType, onDone, error, placeholder = "0", testId }: {
  label: string; unit: string; value: string; onType: (text: string) => void; onDone?: () => void; error?: string | undefined; placeholder?: string; testId: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="grid gap-1">
      <div className={cn("flex min-h-14 items-center gap-2 rounded-xl border-2 py-1 ps-3 pe-2 focus-within:border-foreground", error ? "border-destructive" : "border-input")}
        onClick={() => input.current?.focus()}>
        <span className="grid min-w-0 flex-1">
          <label htmlFor={id} className="text-xs text-muted-foreground">{label}</label>
          <span className="flex items-baseline gap-1 text-base font-semibold">
            <input ref={input} id={id} data-testid={testId} dir="ltr" inputMode="decimal" enterKeyHint="done" autoComplete="off" value={value} placeholder={placeholder} maxLength={12}
              aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} className="h-6! min-h-0! min-w-0 bg-transparent p-0 font-semibold outline-none placeholder:font-normal"
              style={{ width: `${Math.max(value.length || placeholder.length, 1) + 0.5}ch` }}
              onChange={(event) => onType(plainBox(event.currentTarget))} onBlur={onDone}
              onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
            <span>{unit}</span>
          </span>
        </span>
        <span aria-hidden="true" className="grid size-10 shrink-0 place-content-center rounded-[10px] border"><Pencil className="size-4" /></span>
      </div>
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

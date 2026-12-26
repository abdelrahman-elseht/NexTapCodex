// The "Stop orders" sheet: what stops, until when, and one button that names what it does. With more than one order type
// nothing is chosen for "what", so a hurried tap cannot stop them all; with one type there is nothing to ask.
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { cn } from "@/apps/shared/utils";
import { copy, durations, durationText, stopButtonText, typeName, type Locale, type OrderStopType, type StopChange, type StopDuration, type StopType } from "./texts";

type Props = { locale: Locale; timezone: string; types: OrderStopType[]; booking: boolean; busy: boolean; error: string; onStop: (change: StopChange) => void;
  /** Chosen already when the sheet opens: Home's switch for one order type. */
  initial?: StopType | undefined };

export function StopSheet({ open, onClose, ...props }: Props & { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next && !props.busy) onClose(); }}>
      <SheetContent side="bottom" showCloseButton={false} className="max-h-[92dvh] gap-0 overflow-y-auto rounded-t-2xl" data-testid="order-stop-sheet">
        <StopForm {...props} onClose={onClose} />
      </SheetContent>
    </Sheet>
  );
}

/** The sheet's content, a fresh choice each time it opens. */
export function StopForm({ locale, timezone, types, booking, busy, error, initial, onStop, onClose }: Props & { onClose: () => void }) {
  const t = copy[locale];
  const only = types.length === 1 ? types[0]! : null;
  const [type, setType] = useState<StopType | null>(only ?? initial ?? null);
  const [duration, setDuration] = useState<StopDuration>("30_minutes");
  return (
    <form className="mx-auto grid w-full max-w-md gap-4 p-4" onSubmit={(event) => { event.preventDefault(); if (type) onStop({ action: "stop", type, duration }); }}>
      <SheetTitle className="text-base font-semibold">{t.stop}</SheetTitle>
      {!only && (
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="mb-2 text-sm text-muted-foreground">{t.what}</legend>
          {(["all", ...types] as StopType[]).map((each) => (
            <Choice key={each} name="stop-type" value={each} checked={type === each} label={typeName(each, locale, booking)} onPick={() => setType(each)} />
          ))}
        </fieldset>
      )}
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm text-muted-foreground">{t.howLong}</legend>
        {durations.map((each) => (
          <Choice key={each.id} name="stop-duration" value={each.id} checked={duration === each.id} label={durationText(each, locale, timezone)} onPick={() => setDuration(each.id)} />
        ))}
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="grid gap-1">
        <Button type="submit" size="touch-lg" className="w-full text-base" disabled={busy || !type}>{busy ? t.saving : stopButtonText(type, locale, booking)}</Button>
        <Button type="button" variant="ghost" size="touch" className="w-full" disabled={busy} onClick={onClose}>{t.cancel}</Button>
      </div>
    </form>
  );
}

/** A large radio button: the input keeps the keyboard and screen reader behaviour, its label is what is seen and tapped. */
function Choice({ name, value, checked, label, onPick }: { name: string; value: string; checked: boolean; label: string; onPick: () => void }) {
  return (
    <label className="relative grid cursor-pointer">
      <input type="radio" name={name} value={value} checked={checked} onChange={onPick} className="peer sr-only" />
      <span className={cn("grid min-h-12 place-items-center rounded-lg border px-2 py-2 text-center text-sm font-medium",
        "peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50", checked && "border-2 border-primary bg-muted")}>{label}</span>
    </label>
  );
}

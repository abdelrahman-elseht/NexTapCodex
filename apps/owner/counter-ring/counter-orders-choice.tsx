// The owner's choice for this branch: counter mode rings on a loop for every order, or only for table orders so the
// cashier can focus on the dining room. Saved on the server (page_counter_settings), so every counter phone of the branch
// follows it; a cashier-mode phone can't change it. Orders that don't ring still come as a normal notification and are
// kept in order history.
import { useState } from "react";
import { ringCopy } from "./copy";

export function CounterOrdersChoice({ locale, ringRemote, onSave }: {
  locale: "en" | "ar"; ringRemote: boolean | null; onSave: (ringRemote: boolean) => Promise<boolean>;
}) {
  const t = ringCopy[locale];
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (ringRemote === null) return null;
  const choose = async (value: boolean) => {
    if (busy || value === ringRemote) return;
    setBusy(true); setFailed(false);
    const ok = await onSave(value).catch(() => false);
    setBusy(false);
    if (!ok) setFailed(true);
  };
  const option = (value: boolean, label: string, help: string) => (
    <label className="flex cursor-pointer items-start gap-2">
      <input type="radio" name="counter-orders" className="mt-1 size-4 shrink-0" checked={ringRemote === value} disabled={busy}
        onChange={() => void choose(value)} />
      <span className="grid gap-0.5"><span className="font-medium">{label}</span><span className="text-muted-foreground">{help}</span></span>
    </label>
  );
  return (
    <fieldset className="grid gap-2 border-t pt-3 text-sm" data-testid="counter-orders-choice">
      <legend className="mb-1 font-medium">{t.ringsFor}</legend>
      {option(true, t.ringAll, t.ringAllHelp)}
      {option(false, t.ringTables, t.ringTablesHelp)}
      {failed && <p role="alert" className="text-destructive">{t.notSaved}</p>}
    </fieldset>
  );
}

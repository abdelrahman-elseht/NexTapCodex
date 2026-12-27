// The countdown's time for an order where no item has a "Ready in" (per business, 1 to 120 minutes, 15 by default), with its
// on/off: off is saved as 0 and those orders get no countdown. The tick saves at once, a typed number on Save. Loaded and saved
// by ready-buffer-choice.tsx; the rule is domain/late-order.ts (readyInMinutes).
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Checkbox } from "@/apps/shared/components/ui/checkbox";
import { Input } from "@/apps/shared/components/ui/input";
import { plainDigits, readWhole } from "../number-text";
import { arMinuteWord } from "@/workers/phase1-foundation/src/domain/arabic-minutes";
import { DEFAULT_READY_MAX, DEFAULT_READY_MIN, DEFAULT_READY_MINUTES, DEFAULT_READY_OFF } from "@/workers/phase1-foundation/src/domain/late-order";

const copy = {
  ar: { title: "وقت التجهيز للأصناف التي ليس لها وقت", help: "يُستخدم عندما لا يكون لأي صنف في الطلب وقت «جاهز خلال». هذا هو الوقت كله، دون الدقائق الإضافية.", on: "اعرض عدّادًا لهذه الطلبات", off: "العدّاد متوقف لهذه الطلبات. لا يرى العميل ولا الفريق أي وقت.", unit: arMinuteWord, save: "حفظ", saved: "تم الحفظ", invalid: "اكتب رقمًا من 1 إلى 120.", failed: "لم يُحفظ. حاول مرة أخرى." },
  en: { title: "Time when no item has a ‘Ready in’", help: "Used when nothing in the order has a ‘Ready in’ time. It is the whole time: the extra minutes are not added.", on: "Show a countdown for these orders", off: "Off: guests and staff see no countdown for these orders.", unit: () => "minutes", save: "Save", saved: "Saved", invalid: "Type a number from 1 to 120.", failed: "Not saved. Try again." },
};

/** A typed time for orders with no item time: whole minutes 1 to 120, else null. */
export const parseDefaultReady = (typed: string): number | null => {
  const value = readWhole(typed);
  return typeof value === "number" && value >= DEFAULT_READY_MIN && value <= DEFAULT_READY_MAX ? value : null;
};
/** What the tick saves: off, or on with the number in the box (15 when the box holds none). */
export const defaultReadyForTick = (on: boolean, typed: string): number => on ? parseDefaultReady(typed) ?? DEFAULT_READY_MINUTES : DEFAULT_READY_OFF;

export function DefaultReadyChoice({ locale, initial, onSave }: { locale: "en" | "ar"; initial: number; onSave: (minutes: number) => Promise<boolean> }) {
  const t = copy[locale];
  const [saved, setSaved] = useState(initial);
  const [typed, setTyped] = useState(String(initial || DEFAULT_READY_MINUTES));
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed" | "invalid">("idle");
  const on = saved !== DEFAULT_READY_OFF;
  const save = async (value: number) => {
    setState("busy");
    if (!await onSave(value)) { setState("failed"); return; }
    setSaved(value); if (value !== DEFAULT_READY_OFF) setTyped(String(value)); setState("saved");
  };
  const minutes = parseDefaultReady(typed);
  return (
    <form className="grid gap-2 border-t pt-3 text-sm" data-testid="default-ready-choice" data-busy={on && minutes !== saved ? "" : undefined} noValidate
      onSubmit={(event) => { event.preventDefault(); if (minutes === null) setState("invalid"); else void save(minutes); }}>
      <p className="font-medium">{t.title}</p>
      <p id="default-ready-help" className="text-muted-foreground">{t.help}</p>
      <label className="flex min-h-11 cursor-pointer items-center gap-3">
        <Checkbox className="size-6 rounded-md" checked={on} disabled={state === "busy"}
          onCheckedChange={(next) => void save(defaultReadyForTick(Boolean(next), typed))} />
        {t.on}
      </label>
      {on ? <div className="flex flex-wrap items-center gap-2">
        <Input inputMode="numeric" autoComplete="off" dir="ltr" aria-label={t.title}
          aria-describedby="default-ready-help" className="h-11 w-24 text-base tabular-nums" value={typed} onChange={(event) => { setTyped(plainDigits(event.target.value)); setState("idle"); }} />
        <span className="text-muted-foreground">{t.unit(Number(typed))}</span>
        <Button type="submit" size="touch" variant={minutes === saved ? "secondary" : "default"} disabled={state === "busy" || minutes === saved}>{t.save}</Button>
      </div> : <p className="text-muted-foreground">{t.off}</p>}
      {state === "saved" && <p role="status" className="text-muted-foreground">{t.saved}</p>}
      {state === "invalid" && <p role="alert" className="text-destructive">{t.invalid}</p>}
      {state === "failed" && <p role="alert" className="text-destructive">{t.failed}</p>}
    </form>
  );
}

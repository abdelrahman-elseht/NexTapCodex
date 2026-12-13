// The owner's late-order wait on the Pager devices screen: how many minutes an incoming order may wait for Confirm or
// Ignore before the cashier screen marks it Late. Saved per business (the Worker keeps 1 to 240, default 5). The rule is
// domain/late-order.ts; the badge is late-badge.tsx.
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { LATE_MINUTES_MAX, LATE_MINUTES_MIN, parseLateMinutes } from "@/workers/phase1-foundation/src/domain/late-order";
import { ownerPath, ownerRequest } from "../api";
import { ringCopy } from "./copy";
import { rememberLateMinutes } from "./late";

export function LateMinutesChoice({ locale, businessId, pageId }: { locale: "en" | "ar"; businessId: string; pageId: string }) {
  const t = ringCopy[locale];
  const path = ownerPath(businessId, pageId, "/late-orders");
  const [saved, setSaved] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed" | "invalid">("idle");
  useEffect(() => {
    let current = true;
    setSaved(null);
    void ownerRequest<{ minutes: number }>(path).then((answer) => {
      const minutes = parseLateMinutes(answer.minutes);
      if (current && minutes !== null) { setSaved(minutes); setTyped(String(minutes)); }
    }).catch(() => undefined);
    return () => { current = false; };
  }, [path]);
  if (saved === null) return null;
  const minutes = parseLateMinutes(/^\d{1,3}$/.test(typed.trim()) ? Number(typed) : NaN);
  const save = async () => {
    if (minutes === null) { setState("invalid"); return; }
    setState("busy");
    try {
      await ownerRequest<{ minutes: number }>(path, { method: "PUT", body: JSON.stringify({ minutes }), headers: { "content-type": "application/json" } });
      setSaved(minutes); rememberLateMinutes(businessId, minutes); setState("saved");
    } catch { setState("failed"); }
  };
  return (
    <form className="grid gap-2 border-t pt-3 text-sm" data-testid="late-minutes-choice" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <label htmlFor="late-minutes" className="font-medium">{t.lateTitle}</label>
      <p className="text-muted-foreground">{t.lateHelp}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="late-minutes" type="number" inputMode="numeric" min={LATE_MINUTES_MIN} max={LATE_MINUTES_MAX} step={1} dir="ltr" aria-label={t.lateLabel}
          className="h-11 w-24 text-base tabular-nums" value={typed} onChange={(event) => { setTyped(event.target.value); setState("idle"); }} />
        <span className="text-muted-foreground">{t.lateUnit}</span>
        <Button type="submit" size="touch" variant="secondary" disabled={state === "busy" || minutes === saved}>{t.lateSave}</Button>
        {state === "saved" && <span role="status" className="text-muted-foreground">{t.lateSaved}</span>}
      </div>
      {state === "invalid" && <p role="alert" className="text-destructive">{t.lateInvalid}</p>}
      {state === "failed" && <p role="alert" className="text-destructive">{t.notSaved}</p>}
    </form>
  );
}

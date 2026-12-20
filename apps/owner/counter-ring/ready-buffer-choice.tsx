// The owner's countdown buffer on the Pager devices screen: minutes added to the longest prep time of an order's items
// when the guest's "being prepared" countdown starts at the confirm (default 5, 0 to 60). Saved per business through
// PUT /ready-buffer and read with GET /late-orders. The countdown rule is domain/late-order.ts (readyInMinutes).
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { READY_BUFFER_MAX, READY_BUFFER_MIN } from "@/workers/phase1-foundation/src/domain/late-order";
import { ownerPath, ownerRequest } from "../api";

const copy = {
  ar: { title: "دقائق إضافية لعدّاد التجهيز", help: "تُضاف إلى أطول وقت تحضير في الطلب، ويرى الضيف العدّاد بعد التأكيد.", unit: "دقيقة", save: "حفظ", saved: "تم الحفظ", invalid: "اكتب رقمًا من 0 إلى 60.", failed: "لم يُحفظ. حاول مرة أخرى." },
  en: { title: "Extra minutes for the ready countdown", help: "Added to the longest prep time in the order. The guest sees the countdown after you confirm.", unit: "minutes", save: "Save", saved: "Saved", invalid: "Type a number from 0 to 60.", failed: "Not saved. Try again." },
};

const parseBuffer = (typed: string): number | null => {
  if (!/^\d{1,2}$/.test(typed.trim())) return null;
  const value = Number(typed);
  return value >= READY_BUFFER_MIN && value <= READY_BUFFER_MAX ? value : null;
};

export function ReadyBufferChoice({ locale, businessId, pageId }: { locale: "en" | "ar"; businessId: string; pageId: string }) {
  const t = copy[locale];
  const readPath = ownerPath(businessId, pageId, "/late-orders");
  const savePath = ownerPath(businessId, pageId, "/ready-buffer");
  const [saved, setSaved] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed" | "invalid">("idle");
  useEffect(() => {
    let current = true;
    setSaved(null);
    void ownerRequest<{ readyBufferMinutes?: number }>(readPath).then((answer) => {
      const minutes = typeof answer.readyBufferMinutes === "number" ? answer.readyBufferMinutes : null;
      if (current && minutes !== null) { setSaved(minutes); setTyped(String(minutes)); }
    }).catch(() => undefined);
    return () => { current = false; };
  }, [readPath]);
  if (saved === null) return null;
  const minutes = parseBuffer(typed);
  const save = async () => {
    if (minutes === null) { setState("invalid"); return; }
    setState("busy");
    try {
      await ownerRequest<{ minutes: number }>(savePath, { method: "PUT", body: JSON.stringify({ minutes }), headers: { "content-type": "application/json" } });
      setSaved(minutes); setState("saved");
    } catch { setState("failed"); }
  };
  return (
    <form className="grid gap-2 border-t pt-3 text-sm" data-testid="ready-buffer-choice" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <label htmlFor="ready-buffer" className="font-medium">{t.title}</label>
      <p className="text-muted-foreground">{t.help}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="ready-buffer" type="number" inputMode="numeric" min={READY_BUFFER_MIN} max={READY_BUFFER_MAX} step={1} dir="ltr" aria-label={t.title}
          className="h-11 w-24 text-base tabular-nums" value={typed} onChange={(event) => { setTyped(event.target.value); setState("idle"); }} />
        <span className="text-muted-foreground">{t.unit}</span>
        <Button type="submit" size="touch" variant="secondary" disabled={state === "busy" || minutes === saved}>{t.save}</Button>
        {state === "saved" && <span role="status" className="text-muted-foreground">{t.saved}</span>}
      </div>
      {state === "invalid" && <p role="alert" className="text-destructive">{t.invalid}</p>}
      {state === "failed" && <p role="alert" className="text-destructive">{t.failed}</p>}
    </form>
  );
}

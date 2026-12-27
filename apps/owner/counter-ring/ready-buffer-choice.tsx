// The owner's countdown settings on the Pager devices screen, saved per business through GET and PUT /ready-buffer
// (routes/owner-late-orders.ts): the minutes added to the longest prep time of an order's items (default 5, 0 to 60), and the
// whole time for an order where no item has one (default-ready-choice.tsx). The rule is domain/late-order.ts (readyInMinutes).
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { arMinuteWord } from "@/workers/phase1-foundation/src/domain/arabic-minutes";
import { READY_BUFFER_MAX, READY_BUFFER_MIN } from "@/workers/phase1-foundation/src/domain/late-order";
import { ownerPath, ownerRequest } from "../api";
import { plainDigits, readWhole } from "../number-text";
import { DefaultReadyChoice } from "./default-ready-choice";
import { SettingLine, type LineState } from "../setting-line";

const copy = {
  ar: { line: "وقت التجهيز", title: "دقائق إضافية لعدّاد التجهيز", help: "تُضاف إلى أطول وقت «جاهز خلال» بين أصناف الطلب. يرى العميل الوقت بعد التأكيد.", unit: arMinuteWord, save: "حفظ", saved: "تم الحفظ", invalid: "اكتب رقمًا من 0 إلى 60.", failed: "لم يُحفظ. حاول مرة أخرى." },
  en: { line: "Ready time", title: "Extra minutes for the ready countdown", help: "Added to the longest ‘Ready in’ time in the order. The guest sees the minutes left after you confirm.", unit: () => "minutes", save: "Save", saved: "Saved", invalid: "Type a number from 0 to 60.", failed: "Not saved. Try again." },
};

const parseBuffer = (typed: string): number | null => {
  const value = readWhole(typed);
  return typeof value === "number" && value >= READY_BUFFER_MIN && value <= READY_BUFFER_MAX ? value : null;
};

export function ReadyBufferChoice({ locale, businessId, pageId, line }: { locale: "en" | "ar"; businessId: string; pageId: string; line: LineState }) {
  const t = copy[locale];
  const path = ownerPath(businessId, pageId, "/ready-buffer");
  const [saved, setSaved] = useState<number | null>(null);
  const [untimed, setUntimed] = useState<number | null>(null);
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed" | "invalid">("idle");
  useEffect(() => {
    let current = true;
    setSaved(null); setUntimed(null);
    void ownerRequest<{ minutes?: number; defaultMinutes?: number }>(path).then((answer) => {
      const minutes = typeof answer.minutes === "number" ? answer.minutes : null;
      if (current && minutes !== null) { setSaved(minutes); setTyped(String(minutes)); setUntimed(answer.defaultMinutes ?? null); }
    }).catch(() => undefined);
    return () => { current = false; };
  }, [path]);
  if (saved === null) return null;
  const minutes = parseBuffer(typed);
  const put = (body: { minutes: number } | { defaultMinutes: number }) =>
    ownerRequest(path, { method: "PUT", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
  const save = async () => {
    if (minutes === null) { setState("invalid"); return; }
    setState("busy");
    try {
      await put({ minutes });
      setSaved(minutes); setState("saved");
    } catch { setState("failed"); }
  };
  const unit = locale === "en" ? "min" : arMinuteWord(saved);
  return (
    <SettingLine id="ready" name={t.line} value={<span><bdi dir="ltr">+{saved}</bdi> {unit}</span>} {...line}>
    <div className="grid gap-3">
      <form className="grid gap-2 text-sm" data-testid="ready-buffer-choice" data-busy={minutes !== saved ? "" : undefined} onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label htmlFor="ready-buffer" className="font-medium">{t.title}</label>
        <p className="text-muted-foreground">{t.help}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Input id="ready-buffer" inputMode="numeric" autoComplete="off" dir="ltr" aria-label={t.title}
            className="h-11 w-24 text-base tabular-nums" value={typed} onChange={(event) => { setTyped(plainDigits(event.target.value)); setState("idle"); }} />
          <span className="text-muted-foreground">{t.unit(Number(typed))}</span>
          <Button type="submit" size="touch" variant={minutes === saved ? "secondary" : "default"} disabled={state === "busy" || minutes === saved}>{t.save}</Button>
          {state === "saved" && <span role="status" className="text-muted-foreground">{t.saved}</span>}
        </div>
        {state === "invalid" && <p role="alert" className="text-destructive">{t.invalid}</p>}
        {state === "failed" && <p role="alert" className="text-destructive">{t.failed}</p>}
      </form>
      {untimed !== null && <DefaultReadyChoice key={path} locale={locale} initial={untimed}
        onSave={async (defaultMinutes) => { try { await put({ defaultMinutes }); return true; } catch { return false; } }} />}
    </div>
    </SettingLine>
  );
}

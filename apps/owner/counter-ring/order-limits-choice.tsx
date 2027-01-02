// The owner's two guest-order limits on the Pager devices screen, under the late-order minutes: how many orders one table
// can have waiting at once (1 to 20, default 3) and minutes before the same phone can send another order (0 to 30, default
// 2; 0 means no wait). Saved per business with one Save. Limits: workers/phase1-foundation/src/domain/order-limits.ts;
// route: PUT /order-limits (routes/owner-order-limits.ts).
import { useEffect, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { parsePhoneGapMinutes, parseTableWaitingMax, type OrderLimits } from "@/workers/phase1-foundation/src/domain/order-limits";
import { ownerPath, ownerRequest } from "../api";
import { plainDigits, readWhole } from "../number-text";
import { SettingLine, type LineState } from "../setting-line";
import { ringCopy } from "./copy";

const typedNumber = (text: string) => readWhole(text) ?? Number.NaN;

export function OrderLimitsChoice({ locale, businessId, pageId, line }: { locale: "en" | "ar"; businessId: string; pageId: string; line: LineState }) {
  const t = ringCopy[locale];
  const path = ownerPath(businessId, pageId, "/order-limits");
  const [saved, setSaved] = useState<OrderLimits | null>(null);
  const [typedTable, setTypedTable] = useState("");
  const [typedGap, setTypedGap] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "saved" | "failed" | "invalid">("idle");
  useEffect(() => {
    let current = true;
    setSaved(null);
    void ownerRequest<OrderLimits>(path).then((answer) => {
      const tableWaitingMax = parseTableWaitingMax(answer.tableWaitingMax);
      const phoneGapMinutes = parsePhoneGapMinutes(answer.phoneGapMinutes);
      if (!current || tableWaitingMax === null || phoneGapMinutes === null) return;
      setSaved({ tableWaitingMax, phoneGapMinutes }); setTypedTable(String(tableWaitingMax)); setTypedGap(String(phoneGapMinutes));
    }).catch(() => undefined);
    return () => { current = false; };
  }, [path]);
  if (saved === null) return null;
  const tableWaitingMax = parseTableWaitingMax(typedNumber(typedTable));
  const phoneGapMinutes = parsePhoneGapMinutes(typedNumber(typedGap));
  const unchanged = tableWaitingMax === saved.tableWaitingMax && phoneGapMinutes === saved.phoneGapMinutes;
  const edit = (set: (value: string) => void) => (event: { target: { value: string } }) => { set(plainDigits(event.target.value)); setState("idle"); };
  const save = async () => {
    if (tableWaitingMax === null || phoneGapMinutes === null) { setState("invalid"); return; }
    setState("busy");
    try {
      await ownerRequest<OrderLimits>(path, { method: "PUT", body: JSON.stringify({ tableWaitingMax, phoneGapMinutes }), headers: { "content-type": "application/json" } });
      setSaved({ tableWaitingMax, phoneGapMinutes }); setState("saved");
    } catch { setState("failed"); }
  };
  const value = locale === "ar" ? `${saved.tableWaitingMax} لكل طاولة` : `${saved.tableWaitingMax} per table`;
  return (
    <SettingLine id="limits" name={t.limitsTitle} value={value} data-help="tour.pager.limits" {...line}>
    <form className="grid gap-3 text-sm" data-testid="order-limits-choice" data-help="pager.limits" data-busy={unchanged ? undefined : ""} onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <div className="grid gap-2">
        <label htmlFor="table-waiting-max" className="font-medium">{t.tableWaitingTitle}</label>
        <p className="text-muted-foreground">{t.tableWaitingHelp}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Input id="table-waiting-max" inputMode="numeric" autoComplete="off" dir="ltr"
            className="h-11 w-24 text-base tabular-nums" value={typedTable} onChange={edit(setTypedTable)} />
          <span className="text-muted-foreground">{t.tableWaitingUnit}</span>
        </div>
        {state === "invalid" && tableWaitingMax === null && <p role="alert" className="text-destructive">{t.tableWaitingInvalid}</p>}
      </div>
      <div className="grid gap-2">
        <label htmlFor="phone-gap-minutes" className="font-medium">{t.phoneGapTitle}</label>
        <p className="text-muted-foreground">{t.phoneGapHelp}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Input id="phone-gap-minutes" inputMode="numeric" autoComplete="off" dir="ltr"
            className="h-11 w-24 text-base tabular-nums" value={typedGap} onChange={edit(setTypedGap)} />
          <span className="text-muted-foreground">{t.phoneGapUnit(Number(typedGap))}</span>
        </div>
        {state === "invalid" && phoneGapMinutes === null && <p role="alert" className="text-destructive">{t.phoneGapInvalid}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="touch" variant={unchanged ? "secondary" : "default"} disabled={state === "busy" || unchanged}>{t.limitsSave}</Button>
        {state === "saved" && <span role="status" className="text-muted-foreground">{t.limitsSaved}</span>}
      </div>
      {state === "failed" && <p role="alert" className="text-destructive">{t.notSaved}</p>}
    </form>
    </SettingLine>
  );
}

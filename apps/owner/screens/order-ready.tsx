// Owns staff's side of the guest's pager on an order card (owner, Dec 20): the countdown the guest sees (the order's
// longest item preparation time plus the owner's buffer, from this phone's confirm; red and negative once it runs out),
// the Ready button that turns the guest's page green and notifies their phone, and, for a pickup or delivery guest with a
// number, the WhatsApp message staff send themselves. The marks live on this phone (order-history/ready-marks.ts); the
// server's routes are routes/order-confirm.ts answerOrder ("ready").
import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { whatsappLink } from "./guest-card-share";
import { countdownText, readyLeft, readyMessage, type ReadyMark } from "../order-history/ready-marks";

type ReadyOrder = { mode?: "delivery" | "pickup"; name: string; phone?: string; orderNo?: number; readyInMinutes?: number };

/** The countdown, ticking each second while it shows; nothing when the order has none on this phone. */
export function ReadyCountdown({ ar, order, mark }: { ar: boolean; order: ReadyOrder; mark: ReadyMark }) {
  const [now, setNow] = useState(() => Date.now());
  const left = readyLeft(order, mark, now);
  useEffect(() => {
    if (left === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [left === null]);
  if (left === null) return null;
  return (
    <span className={`text-sm font-semibold tabular-nums ${left < 0 ? "text-destructive" : "text-muted-foreground"}`} dir="ltr"
      aria-label={ar ? "الوقت المتبقي للتجهيز" : "Time left to ready"}>{countdownText(left)}</span>
  );
}

/** Ready on a confirmed order, then what the guest was told. `onReady` answers false when the server refused it. */
export function ReadyControls({ ar, order, mark, onReady }: { ar: boolean; order: ReadyOrder; mark: ReadyMark; onReady: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ready = Boolean(mark.readyAt);
  const chat = order.phone && order.mode ? whatsappLink(order.phone, readyMessage(ar, order)) : null;
  const press = async () => {
    if (busy) return;
    setBusy(true); setFailed(false);
    const ok = await onReady().catch(() => false);
    setBusy(false);
    if (!ok) setFailed(true);
  };
  return (
    <div className="grid gap-2 rounded-md border p-3" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">{ready ? (ar ? "الطلب جاهز، وتم إبلاغ الضيف." : "Ready. The guest was told.") : (ar ? "قيد التحضير" : "Being prepared")}</p>
        {!ready && <ReadyCountdown ar={ar} order={order} mark={mark} />}
      </div>
      {!ready && <Button type="button" size="touch" className="w-full bg-emerald-700 text-white hover:bg-emerald-800" disabled={busy} onClick={() => void press()}>
        {ar ? "جاهز" : "Ready"}</Button>}
      {chat && <a className={buttonVariants({ size: "sm", variant: "outline", className: "justify-self-start" })} href={chat} target="_blank" rel="noreferrer">
        {order.mode === "delivery" ? (ar ? "إرسال \"في الطريق\" على واتساب" : "Send \"on its way\" on WhatsApp") : (ar ? "إرسال \"جاهز\" على واتساب" : "Send \"ready\" on WhatsApp")}</a>}
      {failed && <p role="alert" className="text-sm text-destructive">{ar ? "لم يُحفظ. حاول مرة أخرى." : "Not saved. Try again."}</p>}
    </div>
  );
}

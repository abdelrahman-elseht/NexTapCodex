// Owns what staff do with an order after Confirm, on its card (order-page.tsx) and in the list of orders being made
// (order-history/made-orders.tsx): Ready, which tells the guest, and Cancel, which also takes the order's stamp back (owner, Dec 20 and 22). After
// Ready staff read what really reached the guest, and a guest with a number has a WhatsApp button with the words typed in; staff
// press send there. The rules are the Worker's (routes/order-made.ts); each screen passes its own requests (madeCalls).
import { useEffect, useState } from "react";
import { Button, buttonVariants } from "@/apps/shared/components/ui/button";
import { absoluteProfileUrl } from "@/apps/shared/qr/profile-qr-files";
import { cn } from "@/apps/shared/utils";
import { whatsappLink } from "./guest-card-share";
import { mainButton } from "./counter/orders/main-button";
import { giftMark, readGift, setOrderGift } from "../order-gift/store";
import type { PagerOrder } from "./pager-order";
import { customerWords } from "./order-words";

/** `told`: the guest's phone has a notification on its way. `open`: their page was on screen in the last minute, so it rings.
 * `received`: the guest already said they have it, so nothing was sent. */
export type ReadyAnswer = { told: boolean; open: boolean; received?: boolean; /** How long ago, in ms, they said so. */ receivedAge?: number } | { error: string };
export type CancelAnswer = { stampsRemoved: number; stampsKept: number } | { error: string };
/** What has become of an order, asked as its card opens (the Worker's domain/order-book-made.ts StaffView). */
export type OrderNow = { state: "waiting" | "confirmed" | "ignored" | "cancelled"; by?: string; cancelledBy?: "guest" | "staff";
  stamped?: boolean; ready?: boolean; received?: boolean; receivedAge?: number };
/** `check` answers null when the Worker could not say (offline, an order it no longer holds, an older Worker): the card stays as it is. */
export type MadeCalls = { ready: (orderId: string) => Promise<ReadyAnswer>; cancel: (orderId: string) => Promise<CancelAnswer>;
  check?: (orderId: string) => Promise<OrderNow | null> };

/** "The guest has it", with how long ago when the Worker says (order-history/store.ts counts back from it). */
const gotIt = (raw: { received?: unknown; receivedAge?: unknown }) => raw.received !== true ? {}
  : { received: true, ...(typeof raw.receivedAge === "number" && raw.receivedAge > 0 ? { receivedAge: raw.receivedAge } : {}) };

function orderNow(value: unknown): OrderNow | null {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const state = (["waiting", "confirmed", "ignored", "cancelled"] as const).find((one) => one === raw.state);
  if (!state) return null;
  return { state, ...(typeof raw.by === "string" && raw.by ? { by: raw.by.slice(0, 40) } : {}), ...(state === "cancelled" ? { cancelledBy: raw.cancelledBy === "staff" ? "staff" as const : "guest" as const } : {}),
    ...(raw.stamped === true ? { stamped: true } : {}), ...(raw.ready === true ? { ready: true } : {}), ...gotIt(raw) };
}

/** The requests over one screen's POST, which answers the reply or an error code. `base` is where that screen's orders are. */
export function madeCalls(base: string, post: (path: string, body: object) => Promise<{ data: unknown } | { error: string }>): MadeCalls {
  const at = (orderId: string) => `${base}/${encodeURIComponent(orderId)}`;
  return {
    check: async (orderId) => {
      const since = giftMark(orderId);
      const answer = await post(at(orderId), { action: "check" });
      if ("error" in answer) return null;
      const order = (answer.data as { order?: unknown } | undefined)?.order, read = orderNow(order);
      // an ignored or cancelled order names its gift only when staff put one on it; without one, what was heard stays
      if (read && (read.state === "waiting" || read.state === "confirmed" || readGift(order).gift)) setOrderGift(orderId, order, since);
      return read;
    },
    ready: async (orderId) => {
      const answer = await post(at(orderId), { action: "ready" });
      const data = "data" in answer ? answer.data as { told?: unknown; open?: unknown; received?: unknown; receivedAge?: unknown } | undefined : undefined;
      return "error" in answer ? answer : { told: data?.told === true, open: data?.open === true, ...gotIt(data ?? {}) };
    },
    cancel: async (orderId) => {
      const answer = await post(`${at(orderId)}/cancel`, {});
      const data = "data" in answer ? answer.data as { stampsRemoved?: unknown; stampsKept?: unknown } | undefined : undefined;
      return "error" in answer ? answer : { stampsRemoved: Number(data?.stampsRemoved) || 0, stampsKept: Number(data?.stampsKept) || 0 };
    },
  };
}

const history = () => import("../order-history/store");

/** The WhatsApp words for a guest whose order is ready. A guest at a table gets the same as one who collects it (owner, Dec 22).
 * `guestPage`, the branch's public address, is the last line, so the guest opens their order with a tap (owner, Dec 30). */
export function readyMessage(ar: boolean, order: Pick<PagerOrder, "mode" | "name">, guestPage?: string | null): string {
  const hello = order.name ? (ar ? `أهلًا ${order.name}، ` : `Hi ${order.name}, `) : ar ? "أهلًا، " : "Hi, ";
  const words = order.mode === "delivery" ? (ar ? "طلبك جاهز وسيخرج مع المندوب." : "your order is ready and going out for delivery.") : ar ? "طلبك جاهز." : "your order is ready.";
  return hello + words + (guestPage ? `\n${absoluteProfileUrl(guestPage)}` : "");
}

/** What reached the guest, in words staff can act on. */
export function readyText(answer: { told: boolean; open: boolean }, ar: boolean, order: Pick<PagerOrder, "mode" | "phone">): string {
  if (answer.open) return ar ? "جاهز. صفحة العميل مفتوحة وترن الآن." : "Ready. The guest's page is open and ringing.";
  if (answer.told) return ar ? "جاهز. أُرسل إشعار إلى هاتف العميل." : "Ready. A notification was sent to the guest's phone.";
  const closed = ar ? "جاهز، لكن صفحة العميل مغلقة الآن، فلم يصله تنبيه. سيراه عندما يفتحها." : "Ready, but the guest's page is closed, so no alert reached them. They'll see it when they open it.";
  return `${closed} ${order.phone ? (ar ? "أرسل له على واتساب." : "Send them a WhatsApp.") : (ar ? "نادِ اسمه أو أوصل الطلب إلى طاولته." : "Call their name or take it to their table.")}`;
}

/** Minutes left on the guest's countdown, or null when the order has none. Negative once it passed. */
export const minutesLeft = (order: Pick<PagerOrder, "readyInMinutes"> & { doneAt?: number }, now: number): number | null =>
  order.readyInMinutes && order.doneAt ? Math.ceil((order.doneAt + order.readyInMinutes * 60_000 - now) / 60_000) : null;

/** Ready for one order: the request, its answer, and the mark on this phone. */
export function useReady(order: Pick<PagerOrder, "id">, ready: MadeCalls["ready"] | undefined) {
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<ReadyAnswer | null>(null);
  const press = async () => {
    if (!order.id || !ready || busy) return;
    setBusy(true);
    const result = await ready(order.id).catch(() => ({ error: "offline" }));
    setBusy(false); setAnswer(result);
    if (!("error" in result)) void history().then((store) => result.received ? store.markKeptFromWorker({ received: [order.id!], receivedAges: { [order.id!]: result.receivedAge ?? 0 } }) : store.markKeptReady(order.id!)).catch(() => undefined);
  };
  return { busy, press, done: answer && !("error" in answer) ? answer : null, error: answer && "error" in answer ? answer.error : null };
}

export const readyProblem = (error: string, ar: boolean): string => error === "order_not_confirmed"
  ? (ar ? "هذا الطلب غير مؤكد أو ملغي." : "This order is not confirmed, or it was cancelled.") : ar ? "لم يُحفظ. حاول مرة أخرى." : "Not saved. Try again.";

/** The Ready button, then what reached the guest; "Picked up by customer" once the guest has it. */
export function ReadyStep({ ar, order, ready, readyAt, gotAt, cashier, guestPage }: { ar: boolean; order: PagerOrder; ready: MadeCalls["ready"]; /** Marked before. */ readyAt?: number | undefined;
  /** The branch's public address, for the WhatsApp words. */ guestPage?: string | null | undefined;
  /** The guest said they have it. */ gotAt?: number | undefined; /** The cashier's open order: a full-width button that says "customer". */ cashier?: boolean }) {
  const { busy, press, done, error } = useReady(order, ready);
  const got = Boolean(gotAt || done?.received);
  const chat = !got && (done || readyAt) && order.phone ? whatsappLink(order.phone, readyMessage(ar, order, guestPage)) : null;
  return (
    <div className="grid gap-2" aria-live="polite">
      {got ? <p className="text-sm font-medium">{ar ? "استلمه العميل." : "Picked up by customer."}</p> : done ? <p className="text-sm font-medium">{readyText(done, ar, order)}</p>
        : readyAt ? <p className="text-sm font-medium">{ar ? "جاهز، لم يُستلم بعد." : "Ready, not collected yet."}</p>
        : cashier ? <Button type="button" size="touch-lg" className={mainButton} data-testid="cashier-ready" data-help="tour.order.ready" disabled={busy} onClick={() => void press()}>{ar ? "جاهز، أخبر العميل" : "Ready, tell the customer"}</Button>
        : <Button type="button" className="justify-self-start" disabled={busy} onClick={() => void press()}>{ar ? "جاهز، نبّه العميل" : "Ready, tell the guest"}</Button>}
      {chat && <a className={cn(buttonVariants({ size: "sm", variant: done && !done.open && !done.told ? "default" : "outline", className: "justify-self-start" }))} href={chat} target="_blank" rel="noreferrer">
        {ar ? "إرسال \"طلبك جاهز\" على واتساب" : "Send \"your order is ready\" on WhatsApp"}</a>}
      {error && <p role="alert" className="text-sm text-destructive">{readyProblem(error, ar)}</p>}
    </div>
  );
}

function cancelProblem(error: string, ar: boolean): string {
  const messages: Record<string, [string, string]> = {
    order_not_confirmed: ["Only a confirmed order can be cancelled here. Use Ignore for one you did not confirm.", "يمكن إلغاء الطلب المؤكد فقط من هنا. استخدم تجاهل لطلب لم تؤكده."],
    order_cancelled: ["The guest already cancelled this order.", "ألغى العميل هذا الطلب بالفعل."],
    order_not_found: ["This order can no longer be cancelled. Orders can be cancelled for 24 hours.", "لم يعد ممكنًا إلغاء هذا الطلب. يمكن إلغاء الطلبات خلال 24 ساعة."],
  };
  return messages[error]?.[ar ? 1 : 0] ?? (ar ? "لم يتم الإلغاء. حاول مرة أخرى." : "Not cancelled. Try again.");
}

/** What became of the order's stamp after a cancel. */
export const cancelledText = (answer: { stampsRemoved: number; stampsKept: number }, ar: boolean): string => answer.stampsKept > 0
  ? (ar ? "تم إلغاء الطلب. لم يُسحب الختم لأن بطاقة العميل تغيّرت بعده. يمكن للمالك تعديل العدد من الولاء." : "Order cancelled. The stamp stays, because the guest's card changed after it. The owner can fix the count in Loyalty.")
  : answer.stampsRemoved > 0 ? (ar ? "تم إلغاء الطلب وسحب ختمه." : "Order cancelled and its stamp taken back.") : ar ? "تم إلغاء الطلب." : "Order cancelled.";

/** Cancel, a question first, then what became of the stamp. `onCancelled` lets the card drop its stamp buttons. */
export function CancelStep({ ar, order, cancel, onCancelled, cashier, page }: { ar: boolean; order: PagerOrder; cancel: MadeCalls["cancel"];
  onCancelled: (answer: { stampsRemoved: number; stampsKept: number }) => void; cashier?: boolean; /** The order's own page: the same plain red text as the cashier's. */ page?: boolean }) {
  const size = cashier || page ? "touch" : "sm";
  const say = cashier ? customerWords : (value: string) => value;
  const [step, setStep] = useState<"idle" | "asking" | "sending">("idle");
  const [answer, setAnswer] = useState<CancelAnswer | null>(null);
  useEffect(() => { setStep("idle"); setAnswer(null); }, [order.id]);
  const send = async () => {
    if (!order.id || step === "sending") return;
    setStep("sending");
    const result = await cancel(order.id).catch(() => ({ error: "offline" }));
    setStep("idle"); setAnswer(result);
    if ("error" in result) return;
    void history().then((store) => store.markKeptOrder(order.id!, "cancelled")).catch(() => undefined);
    onCancelled(result);
  };
  if (answer && !("error" in answer)) return (
    <p role="status" className="rounded-md bg-muted p-2 text-sm">{say(cancelledText(answer, ar))}</p>
  );
  return (
    <div className="grid gap-2">
      {step === "idle" ? <Button type="button" data-help="tour.order.cancel" size={size} variant={cashier || page ? "link" : "ghost"} className={cashier || page ? "justify-self-start px-0 text-base text-destructive" : "justify-self-start text-destructive"} onClick={() => { setAnswer(null); setStep("asking"); }}>
        {ar ? "إلغاء الطلب" : "Cancel order"}</Button> : (
        <div className="grid gap-2 rounded-md border border-destructive/40 p-3">
          <p className="text-sm">{ar ? "إلغاء هذا الطلب المؤكد؟ سيرى العميل أنه أُلغي، ويُسحب ختم الولاء الخاص به." : say("Cancel this confirmed order? The guest sees it was cancelled, and its loyalty stamp is taken back.")}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size={size} variant="destructive" disabled={step === "sending"} onClick={() => void send()}>{ar ? "نعم، إلغاء الطلب" : "Yes, cancel order"}</Button>
            <Button type="button" size={size} variant="outline" disabled={step === "sending"} onClick={() => setStep("idle")}>{ar ? "إبقاء الطلب" : "Keep order"}</Button>
          </div>
        </div>
      )}
      {answer && <p role="alert" className="text-sm text-destructive">{say(cancelProblem(answer.error, ar))}</p>}
    </div>
  );
}

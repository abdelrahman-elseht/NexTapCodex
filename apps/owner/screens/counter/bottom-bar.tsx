// The cashier screen's foot: the three pages, and above them what just happened: "Table 1 confirmed" with Undo, a new
// order that came, answers that did not send, and notices about confirmed orders. It takes room in the page (sticky, not
// fixed over it), so it never covers a button.
import { useEffect, useRef, useState } from "react";
import { ClipboardList, Menu, Stamp } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { stampedText, stampProblem } from "../order-stamp";
import { cancelledText, readyText } from "../order-made";
import { customerWords } from "../order-words";
import { answers } from "./orders/answers";
import { closeNotice, type ShownNotice } from "./orders/session";
import type { Orders } from "./orders/use-orders";
import { newCame, placeName, problemText } from "./orders/words";

export type Page = "orders" | "stamps" | "more";
const NEW_LINE_MS = 6000;

export function noticeText(notice: ShownNotice, ar: boolean): string {
  const place = placeName(notice.order, ar ? "ar" : "en");
  const say = (text: string) => `${place} · ${customerWords(text)}`;
  switch (notice.kind) {
    case "already": return say(ar ? `تم تأكيده بالفعل${notice.by ? ` بواسطة ${notice.by}` : ""}.` : `Already confirmed${notice.by ? ` by ${notice.by}` : ""}.`);
    case "ignored_elsewhere": return say(ar ? "تم تجاهله من هاتف آخر." : "Ignored on another phone.");
    case "guest_cancelled": return say(ar ? "ألغى العميل هذا الطلب." : "The customer cancelled this order.");
    case "staff_cancelled": return say(ar ? "ألغى الموظفون هذا الطلب." : "Staff cancelled this order.");
    case "no_stamp": return say(`${ar ? "تم التأكيد بدون ختم." : "Confirmed, no stamp."} ${stampProblem(notice.error, ar, notice.nextStampAt)}`);
    case "stamped": return say(stampedText(notice.card, ar));
    // the order says the rest; here only what needs doing
    case "ready": return say(notice.answer.open || notice.answer.told ? readyText(notice.answer, ar, notice.order)
      : ar ? "جاهز، لكن لم يصل تنبيه للعميل." : "Ready, but the customer was not told.");
    case "cancelled": return say(cancelledText(notice, ar));
  }
}
const serious = (notice: ShownNotice) => notice.kind === "no_stamp" || notice.kind === "guest_cancelled" || notice.kind === "staff_cancelled"
  || (notice.kind === "ready" && !notice.answer.open && !notice.answer.told);

export function BottomBar({ ar, page, onPage, stamps, orders, onScreen, onShow, above }: {
  ar: boolean; page: Page; onPage: (page: Page) => void; /** Absent on a plan without loyalty. */ stamps: boolean; orders: Orders;
  /** The order open on screen: a line asking to look at it is done with. */ onScreen: string | undefined;
  /** Opens an order named by a line here. */ onShow: (key: string) => void;
  /** The line about orders that rang no phone (unrung/), when it shows. */ above?: React.ReactNode;
}) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const locale = ar ? "ar" : "en";
  const { holding, session, tabs, ready } = orders;
  const held = holding.held;
  const failed = holding.failed;

  useEffect(() => {
    for (const notice of session.notices) if (notice.key === onScreen && serious(notice)) closeNotice(notice.n);
  }, [onScreen, session.notices]);

  // "N new orders came": the ones that arrived while another order was waiting
  const waiting = useRef(0);
  const seen = useRef<Set<string> | null>(null);
  const [came, setCame] = useState(0);
  const timer = useRef(0);
  useEffect(() => {
    if (!ready) return;
    const keys = tabs.new.map((entry) => entry.key);
    if (!seen.current) { waiting.current = keys.length; seen.current = new Set([...keys, ...tabs.making.map((e) => e.key), ...tabs.ready.map((e) => e.key)]); return; }
    const fresh = keys.filter((key) => !seen.current!.has(key));
    keys.forEach((key) => seen.current!.add(key));
    const had = waiting.current;
    waiting.current = keys.length;
    if (!fresh.length || !had) return;
    setCame((n) => n + fresh.length);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCame(0), NEW_LINE_MS);
  }, [ready, tabs]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const notices = session.notices.slice(-2);
  const showing = Boolean(above || held || came || failed.length || notices.length);
  const reasons = [...new Set(failed.map((item) => problemText(item.problem, ar)))];
  const nav = [
    { id: "orders" as const, label: tr("Orders", "الطلبات"), Icon: ClipboardList, help: "counter.nav-orders" },
    ...(stamps ? [{ id: "stamps" as const, label: tr("Stamps", "الأختام"), Icon: Stamp, help: "counter.nav-stamps" }] : []),
    { id: "more" as const, label: tr("More", "المزيد"), Icon: Menu, help: undefined },
  ];
  return (
    <div className="sticky bottom-0 z-40 mt-auto border-t bg-background" style={{ paddingBottom: "env(safe-area-inset-bottom)" }} data-testid="cashier-bottom">
      <div className={cn("mx-auto grid max-w-md gap-1.5 px-3 min-[900px]:max-w-4xl", showing && "border-b py-2")}>
        <p role="status" aria-live="polite" className="sr-only">{came ? newCame(came, ar) : ""}{held ? ` ${placeName(held.payload.order, locale)} ${held.action === "done" ? tr("confirmed", "تم تأكيده") : tr("ignored", "تم تجاهله")}` : ""}</p>
        {above}
        {came > 0 && <p className="nx-rise text-center text-sm font-medium" data-testid="new-came" aria-hidden="true">{newCame(came, ar)}</p>}
        {notices.map((notice) => (
          <div key={notice.n} className={cn("nx-rise flex items-center gap-2 text-sm", serious(notice) && "font-medium")} role={serious(notice) ? "alert" : "status"} data-testid="cashier-notice">
            <span className="min-w-0 flex-1 break-words">{noticeText(notice, ar)}</span>
            {serious(notice) && <Button type="button" variant="outline" size="touch" onClick={() => { closeNotice(notice.n); onShow(notice.key); }}>{tr("Show", "عرض")}</Button>}
            <Button type="button" variant="ghost" size="touch" aria-label={tr("Close this message", "إغلاق هذه الرسالة")} className="min-w-11" onClick={() => closeNotice(notice.n)}>×</Button>
          </div>
        ))}
        {failed.length > 0 && (
          <div className="flex items-center gap-2 text-sm" role="alert" data-testid="send-failed">
            <span className="min-w-0 flex-1 font-medium text-destructive">
              {failed.map((item) => placeName(item.payload.order, locale)).join(ar ? "، " : ", ")}: {reasons.join(" ")}
            </span>
            {failed.some((item) => item.problem !== "gone") && <Button type="button" variant="outline" size="touch" data-testid="try-again-all"
              onClick={() => failed.forEach((item) => { if (item.problem !== "gone") answers.retry(item.id); })}>{tr("Try again", "حاول مرة أخرى")}</Button>}
          </div>
        )}
        {held && (
          <div key={held.id} className="nx-rise relative flex min-h-12 items-center justify-between gap-3 overflow-hidden rounded-lg bg-foreground ps-3 pe-1 text-background" data-testid="undo-bar" data-busy="">
            <span className="min-w-0 py-2 text-sm font-medium break-words">
              {held.action === "done" ? tr(`${placeName(held.payload.order, locale)} confirmed`, `تم تأكيد ${placeName(held.payload.order, locale)}`)
                : tr(`${placeName(held.payload.order, locale)} ignored`, `تم تجاهل ${placeName(held.payload.order, locale)}`)}
            </span>
            <Button type="button" variant="ghost" size="touch" className="shrink-0 text-base font-bold text-background hover:bg-background/15 hover:text-background" data-testid="undo"
              onClick={() => { const back = answers.undo(); if (back) onShow(back.payload.order.id!); }}>{tr("Undo", "تراجع")}</Button>
            <span aria-hidden="true" className="nx-hold absolute inset-x-0 bottom-0 h-0.5 bg-background/60" />
          </div>
        )}
      </div>
      <nav aria-label={tr("Pages", "الصفحات")} className="mx-auto grid max-w-md auto-cols-fr grid-flow-col min-[900px]:max-w-4xl">
        {nav.map(({ id, label, Icon, help }) => (
          <button key={id} type="button" data-testid={`nav-${id}`} data-help={help} aria-current={page === id ? "page" : undefined} onClick={() => onPage(id)}
            className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50",
              page === id ? "text-foreground" : "text-muted-foreground")}>
            <Icon aria-hidden="true" className="size-5" />
            <span className={cn(page === id && "font-bold")}>{label}{id === "orders" && page !== "orders" && tabs.new.length > 0 ? ` (${tabs.new.length})` : ""}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

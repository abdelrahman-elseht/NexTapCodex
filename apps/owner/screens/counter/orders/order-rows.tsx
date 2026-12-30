// The orders that are not open, as rows divided by thin lines: where and who, the time or lateness, the items, and what
// needs a look (not sent, cancelled, no stamp, not told). Pressing a row opens it. A row that leaves folds away in place.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { LateBadge } from "../../../counter-ring/late-badge";
import { isLate } from "../../../counter-ring/late";
import { orderHeading } from "../../order-lines";
import type { OrderRecord } from "./session";
import { dayTime, dueLine, startsText } from "../../../later/words";
import { PickedUp } from "./open-parts";
import { madeFrom, overdue, type Entry, type Tab } from "./tabs";
import { dueText, itemsLine, leavesText, moreItems, problemText, readySince, sinceText, type Locale } from "./words";

const LEAVE_MS = 180;
const moves = () => typeof window !== "undefined" && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** The rows with those that just left kept in their place for a moment; `skip` (the open order) never lingers. */
export function useLeaving(entries: Entry[], skip: string | undefined): Array<{ entry: Entry; leaving: boolean }> {
  const before = useRef<{ entries: Entry[]; skip: string | undefined }>({ entries, skip });
  const [gone, setGone] = useState<Array<{ entry: Entry; after: string | null }>>([]);
  useEffect(() => {
    const last = before.current;
    before.current = { entries, skip };
    const now = new Set(entries.map((entry) => entry.key));
    const left = last.entries.flatMap((entry, index) => !now.has(entry.key) && entry.key !== last.skip && moves() ? [{ entry, after: last.entries[index - 1]?.key ?? null }] : []);
    if (!left.length) return;
    setGone((rows) => [...rows, ...left]);
    const keys = new Set(left.map((one) => one.entry.key));
    setTimeout(() => setGone((rows) => rows.filter((row) => !keys.has(row.entry.key))), LEAVE_MS);
  }, [entries, skip]);
  const shown = entries.map((entry) => ({ entry, leaving: false }));
  for (const row of gone) {
    if (entries.some((entry) => entry.key === row.entry.key)) continue;
    shown.splice(shown.findIndex((one) => one.entry.key === row.after) + 1, 0, { entry: row.entry, leaving: true });
  }
  return shown;
}

export function OrderRow({ entry, tab, locale, now, lateUrl, lateMinutes, record, selected, onOpen, onRetry, onClose }: {
  entry: Entry; tab: Tab; locale: Locale; now: number; lateUrl: string; lateMinutes: number; record: OrderRecord | undefined;
  /** On a wide screen the open order stays in the list, marked. */ selected?: boolean; onOpen: () => void; onRetry: () => void; onClose: () => void;
}) {
  const ar = locale === "ar", order = entry.order;
  const past = overdue(entry, now);
  const cancelled = entry.marks.state === "cancelled";
  const late = tab === "new" && !cancelled && isLate({ at: entry.at, answeredAt: entry.answeredAt, test: entry.test, url: lateUrl }, lateMinutes, now);
  const noStamp = tab === "making" && Boolean(record?.fields ? record.fields.stampError : record?.reply?.stamp && !record.reply.stamp.ok);
  const gotAt = tab === "ready" ? entry.marks.gotAt : undefined;
  const notTold = tab === "ready" && !gotAt && Boolean(record?.ready && !("error" in record.ready) && !record.ready.open && !record.ready.told);
  const meta = entry.hold === "held" || entry.hold === "sending" ? (ar ? "لم يُرسل بعد" : "Not sent yet")
    : tab === "new" ? sinceText(entry.at, now, ar)
    : tab === "ready" ? (gotAt ? "" : readySince(entry.marks.readyAt ?? entry.at, now, ar))
    : tab === "later" ? dayTime(entry.booked!.due, now, locale)
    : past !== null ? dueText(past, ar) : sinceText(madeFrom(entry) ?? entry.at, now, ar);
  const title = order ? orderHeading(order, locale) : entry.test ? (ar ? "رنة تجريبية" : "Test ring") : entry.title || (ar ? "طلب جديد" : "New order");
  return (
    <div className="grid gap-1">
      <button type="button" onClick={onOpen} data-testid="order-row" data-order-key={entry.key} aria-current={selected ? "true" : undefined}
        className={cn("grid min-h-14 w-full gap-0.5 rounded-sm py-3 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50", selected && "bg-muted px-3")}>
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="min-w-0 font-semibold break-words">{title}</span>
          <span className="ms-auto flex items-center gap-2 text-sm text-muted-foreground">
            {late && <LateBadge locale={locale} />}
            <span className={tab === "later" ? "font-semibold text-foreground" : tab === "making" && past !== null && past > 0 ? "font-semibold text-destructive" : ""}>{meta}</span>
          </span>
        </span>
        {/* where a delivery goes, or when a pickup is wanted: a delivery has no name to tell it by */}
        {tab === "later" ? <span className="text-sm text-muted-foreground">{startsText(entry.booked!.start, now, locale)}</span>
          : entry.booked && tab !== "ready" && !cancelled && <span className="text-sm font-semibold">{dueLine(entry.booked.due, now, locale)}</span>}
        {order?.mode && order.details && <span className="truncate text-sm"><bdi>{order.details}</bdi></span>}
        <span className="line-clamp-2 text-sm break-words text-muted-foreground" dir="auto">{order ? itemsLine(order, locale) : entry.body}</span>
        {order && order.truncated > 0 && <span className="text-sm text-muted-foreground">{moreItems(order.truncated, locale)}</span>}
        {gotAt && <span className="grid gap-0.5 text-sm"><PickedUp locale={locale} /><span className="text-muted-foreground">{leavesText(gotAt, now, ar)}</span></span>}
        {cancelled && <span className="text-sm font-medium text-destructive">{ar ? "ألغى العميل هذا الطلب." : "The customer cancelled this order."}</span>}
        {entry.hold === "failed" && <span className="text-sm font-medium text-destructive">{problemText(entry.problem ?? "failed", ar)}</span>}
        {noStamp && <span className="text-sm font-medium text-amber-700">{ar ? "بدون ختم" : "No stamp"}</span>}
        {notTold && <span className="text-sm font-medium text-amber-700">{ar ? "لم يصل تنبيه للعميل" : "The customer was not told"}</span>}
      </button>
      {entry.hold === "failed" && entry.problem !== "gone" && <Button type="button" variant="outline" size="touch" className="mb-2 justify-self-start" data-testid="try-again" onClick={onRetry}>{ar ? "حاول مرة أخرى" : "Try again"}</Button>}
      {cancelled && <Button type="button" variant="outline" size="touch" className="mb-2 justify-self-start" data-testid="close-order" onClick={onClose}>{ar ? "إغلاق" : "Close"}</Button>}
    </div>
  );
}

// Owner route screen "Order history": the pager orders this phone received for this page, kept on the phone only
// (../order-history/store.ts, written by public/pager-sw.js). Owns the list, the time range, CSV download/share and clearing.
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/apps/shared/components/ui/alert-dialog";
import { EmptyState, LoadingState } from "@/apps/shared/data-state";
import { PageHeader } from "../ui";
import type { ContextProps } from "../types";
import { clearKeptOrders, KEEP_DAYS, KEEP_MAX, KEPT_CHANGED, listKeptOrders, type KeptOrder } from "../order-history/store";
import { buildOrderCsv, itemsText, localStamp } from "../order-history/csv";
import { pagerOrderHash } from "./pager-order";
import { offerText, orderMoney } from "./order-lines";
import { callLink, whatsappLink } from "./guest-card-share";
import { KeepNotice } from "../order-history/keep-notice";
import { canShareFiles, keepOnPhone, lastExportAt, markExported, saveCsv, whereOpenSafe, type KeepAnswer } from "../order-history/safety";
import { arCount, enCount } from "@/apps/shared/plural";

type Range = "today" | "7" | "30" | "all";
const PAGE = 30;

const copy = {
  en: {
    title: "Order history",
    description: `Pager orders this phone received for this page. They are kept only on this phone, for ${KEEP_DAYS} days (the newest ${KEEP_MAX.toLocaleString("en")}). Each staff phone keeps its own, and clearing the browser's data removes them.`,
    ranges: { today: "Today", "7": "Last 7 days", "30": "Last 30 days", all: "All kept" } as Record<Range, string>,
    summary: (orders: number, items: number) => `${enCount(orders, "order")} · ${enCount(items, "item")}`,
    download: "Download CSV", share: "Share CSV", clear: "Clear history",
    empty: "No orders on this phone yet", emptyBody: "Orders appear here once this phone gets them as pager notifications. Test rings are not kept.",
    emptyRange: "No orders in this time range.",
    more: "Show more", unavailable: "This browser can't keep orders on the phone.",
    clearTitle: "Clear this page's order history on this phone?", clearBody: "This removes the saved orders from this phone only. Other phones keep theirs. It can't be undone. Download the CSV first if you still need them.",
    keep: "Keep", confirm: "Clear", cleared: (n: number) => `${enCount(n, "order")} removed from this phone.`, failed: "That didn't work. Try again.",
    table: (t: string) => `Table ${t}`, delivery: "Delivery", pickup: "Pickup", state: { done: "Done", ignored: "Ignored", stamped: "Stamped", cancelled: "Cancelled" }, byGuest: "Cancelled by guest", flag: "Check", open: "Open",
    whatsapp: "WhatsApp", chat: "Chat", call: "Call", address: "Delivery address", pickupTime: "Pickup", building: "Building / floor / apartment", instructions: "Delivery instructions", note: "Note", offers: "Offers", total: "Total",
  },
  ar: {
    title: "سجل الطلبات",
    description: `طلبات الاستدعاء التي وصلت لهذا الهاتف لهذه الصفحة. تُحفظ على هذا الهاتف فقط لمدة ${KEEP_DAYS} يومًا (أحدث ${KEEP_MAX.toLocaleString("en")} طلب). كل هاتف للموظفين يحفظ طلباته، ومسح بيانات المتصفح يحذفها.`,
    ranges: { today: "اليوم", "7": "آخر 7 أيام", "30": "آخر 30 يومًا", all: "كل المحفوظ" } as Record<Range, string>,
    summary: (orders: number, items: number) => `${arCount(orders, ["طلب واحد", "طلبان", "طلبات", "طلبًا"])} · ${arCount(items, ["قطعة واحدة", "قطعتان", "قطع", "قطعة"])}`,
    download: "تنزيل CSV", share: "مشاركة CSV", clear: "مسح السجل",
    empty: "لا توجد طلبات على هذا الهاتف بعد", emptyBody: "تظهر الطلبات هنا عندما تصل لهذا الهاتف كإشعارات استدعاء. رنين الاختبار لا يُحفظ.",
    emptyRange: "لا توجد طلبات في هذه الفترة.",
    more: "عرض المزيد", unavailable: "هذا المتصفح لا يستطيع حفظ الطلبات على الهاتف.",
    clearTitle: "مسح سجل طلبات هذه الصفحة من هذا الهاتف؟", clearBody: "يحذف هذا الطلبات المحفوظة من هذا الهاتف فقط. الهواتف الأخرى تحتفظ بطلباتها. لا يمكن التراجع. نزّل ملف CSV أولًا إذا كنت ما زلت تحتاجها.",
    keep: "إبقاء", confirm: "مسح", cleared: (n: number) => `تم حذف ${arCount(n, ["طلب واحد", "طلبين", "طلبات", "طلبًا"])} من هذا الهاتف.`, failed: "لم ينجح ذلك. حاول مرة أخرى.",
    table: (t: string) => `طاولة ${t}`, delivery: "توصيل", pickup: "استلام", state: { done: "تم", ignored: "تم تجاهله", stamped: "مختوم", cancelled: "ملغي" }, byGuest: "ألغاه العميل", flag: "تحقق", open: "فتح",
    whatsapp: "واتساب", chat: "محادثة", call: "اتصال", address: "عنوان التوصيل", pickupTime: "الاستلام", building: "المبنى / الطابق / الشقة", instructions: "تعليمات التوصيل", note: "ملاحظة", offers: "العروض", total: "الإجمالي",
  },
};

function since(range: Range, now: number): number {
  if (range === "all") return 0;
  if (range === "today") { const start = new Date(now); start.setHours(0, 0, 0, 0); return start.getTime(); }
  return now - Number(range) * 864e5;
}

export default function OrderHistory({ pageId, locale }: ContextProps) {
  const t = copy[locale];
  const [orders, setOrders] = useState<KeptOrder[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [range, setRange] = useState<Range>("today");
  const [shown, setShown] = useState(PAGE);
  const [notice, setNotice] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [keep, setKeep] = useState<KeepAnswer | null>(null);
  const [lastExport, setLastExport] = useState(() => lastExportAt(pageId));
  const [where] = useState(whereOpenSafe);
  // Asks once per visit that the phone keeps this storage when space runs low (no prompt on iPhone or Android Chrome).
  useEffect(() => { void keepOnPhone().then(setKeep); }, []);
  useEffect(() => setLastExport(lastExportAt(pageId)), [pageId]);
  useEffect(() => {
    let live = true;
    const read = () => void listKeptOrders(pageId).then((rows) => { if (live) setOrders(rows); }, () => { if (live) setFailed(true); });
    read();
    window.addEventListener(KEPT_CHANGED, read);
    return () => { live = false; window.removeEventListener(KEPT_CHANGED, read); };
  }, [pageId]);
  const visible = useMemo(() => {
    const from = since(range, Date.now());
    return (orders ?? []).filter((order) => order.receivedAt >= from);
  }, [orders, range]);
  useEffect(() => setShown(PAGE), [range]);

  const file = () => new File([buildOrderCsv(visible, locale)], `orders-${localStamp(Date.now()).slice(0, 10)}.csv`, { type: "text/csv;charset=utf-8" });
  const canShare = canShareFiles();
  // A download that holds every order since the last one counts as the new "last downloaded" (for the reminder).
  const exportCsv = async (share: boolean) => {
    const from = since(range, Date.now());
    const rows = visible;
    if (!(await saveCsv(file(), share))) return;
    if (from === 0 || (lastExport !== null && from <= lastExport)) {
      const newest = rows.reduce((max, order) => Math.max(max, order.receivedAt), lastExport ?? 0);
      markExported(pageId, newest);
      setLastExport(newest);
    }
  };
  const clear = async () => {
    try {
      const removed = await clearKeptOrders(pageId);
      setOrders((rows) => (rows ?? []).filter((order) => order.pageId !== pageId));
      setNotice(t.cleared(removed));
    } catch { setNotice(t.failed); }
    setConfirming(false);
  };

  if (failed) return <div data-testid="owner-main" data-page="owner-order-history"><PageHeader title={t.title} description={t.description} /><KeepNotice locale={locale} keep={keep} lastExport={null} where={where} /><p role="alert" className="text-sm text-destructive">{t.unavailable}</p></div>;
  if (!orders) return <LoadingState />;
  const itemCount = visible.reduce((sum, order) => sum + order.items.reduce((n, item) => n + item.q, 0), 0);
  return (
    <div data-testid="owner-main" data-page="owner-order-history">
      <PageHeader title={t.title} description={t.description} help={{ topic: "history", locale }} actions={orders.length ? (
        <div className="flex flex-wrap gap-2">
          {canShare && <Button type="button" variant="outline" disabled={!visible.length} onClick={() => void exportCsv(true)}>{t.share}</Button>}
          <Button type="button" variant="outline" data-quick-action="export-csv" data-help="tour.orders.save" disabled={!visible.length} onClick={() => void exportCsv(false)}>{t.download}</Button>
          <Button type="button" variant="ghost" data-help="tour.orders.clear" onClick={() => setConfirming(true)}>{t.clear}</Button>
        </div>
      ) : undefined} />
      <KeepNotice locale={locale} keep={keep} lastExport={lastExport ? localStamp(lastExport) : null} where={where} />
      {notice && <p role="status" className="mb-3 text-sm">{notice}</p>}
      {!orders.length ? <div data-help="tour.orders.list"><EmptyState title={t.empty} description={t.emptyBody} /></div> : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label={t.title} data-help="tour.orders.range">
            {(Object.keys(t.ranges) as Range[]).map((key) => (
              <Button key={key} type="button" size="sm" variant={range === key ? "default" : "outline"} aria-pressed={range === key} data-quick-action={key === "today" ? "today" : undefined} onClick={() => setRange(key)}>{t.ranges[key]}</Button>
            ))}
            <span className="text-sm text-muted-foreground">{t.summary(visible.length, itemCount)}</span>
          </div>
          {!visible.length ? <p className="py-6 text-sm text-muted-foreground">{t.emptyRange}</p> : (
            <ul className="grid rounded-lg border" data-help="tour.orders.list">
              {visible.slice(0, shown).map((order) => (
                <OrderRow key={order.key} order={order} locale={locale} />
              ))}
            </ul>
          )}
          {visible.length > shown && <Button type="button" variant="outline" className="mt-3" onClick={() => setShown((n) => n + PAGE)}>{t.more}</Button>}
        </>
      )}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.clearTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.clearBody}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.keep}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={(event) => { event.preventDefault(); void clear(); }}>{t.confirm}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** One kept order: where it came from, when, its mark, the items, and the guest's number, address and note. */
export function OrderRow({ order, locale }: { order: KeptOrder; locale: "en" | "ar" }) {
  const t = copy[locale];
  const navigate = useNavigate();
  // Open shows the order's card again on this screen (Done, Ignore, Stamp), from what this phone kept.
  const open = () => navigate({ hash: pagerOrderHash(order) });
  return (
    <li className="grid gap-1 border-b p-3 text-sm last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{order.mode ? t[order.mode] : t.table(order.table)}{order.name ? ` · ${order.name}` : ""}</span>
        <span className="text-xs text-muted-foreground" dir="ltr">{localStamp(order.receivedAt)}</span>
        {order.state && <Badge variant="secondary">{order.byGuest ? t.byGuest : t.state[order.state]}</Badge>}
        {order.flagged && <Badge variant="outline">{t.flag}</Badge>}
        <Button type="button" size="sm" variant="outline" className="ms-auto" onClick={open}>{t.open}</Button>
      </div>
      {/* One line per item, each in its own text direction (an English item reads from the left on an Arabic screen). */}
      <div className="grid text-muted-foreground">{itemsText(order, locale).split("\n").map((line, at) => <p key={at} dir="auto" className="text-start">{line}</p>)}</div>
      {(order.phone || order.details || order.building || order.instructions || order.note || order.offers?.length || order.prices) && (
        <div className="grid text-xs text-muted-foreground">
          {order.phone && <p>{t.whatsapp}: <span dir="ltr">{order.phone}</span>
            {whatsappLink(order.phone) && <> · <a className="underline" href={whatsappLink(order.phone)!} target="_blank" rel="noreferrer">{t.chat}</a></>}
            {callLink(order.phone) && <> · <a className="underline" href={callLink(order.phone)!}>{t.call}</a></>}</p>}
          {order.details && <p>{order.mode === "pickup" ? t.pickupTime : t.address}: <span dir="auto">{order.details}</span></p>}
          {order.building && <p>{t.building}: <span dir="auto">{order.building}</span></p>}
          {order.instructions && <p>{t.instructions}: <span dir="auto">{order.instructions}</span></p>}
          {order.offers?.length ? <p>{t.offers}: <span dir="auto">{offerText(order, locale)}</span></p> : null}
          {order.prices ? <p className="font-medium">{t.total}: <span className="tabular-nums">{orderMoney(order.prices.total, order.prices.currency, locale)}</span></p> : null}
          {order.note && <p>{t.note}: <span dir="auto">{order.note}</span></p>}
        </div>
      )}
    </li>
  );
}

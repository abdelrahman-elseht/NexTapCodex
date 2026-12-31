// Owner route screen "Order history" (docs/specs/ui-refactor/HISTORY_SCREEN.md), with a switch to Sales (sales.tsx). The
// orders view: a time range, its sales money and counts,
// the café's orders (one opens in place), and the download. Numbers and orders come from ../order-history/server.ts; this
// phone's own list (../order-history/store.ts) covers orders the history does not list and a read that fails. Owns the CSV download/share and
// clearing this phone's copy. The answer says what the plan has: without Pro 7 days, this phone's own orders cut the same, and
// no download; a plan with no live orders is refused and sees the lock.
import { clockTime, dateClockTime, zoneWords } from "@/apps/shared/clock";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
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
import { arCount, enCount } from "@/apps/shared/plural";
import { PageHeader } from "../ui";
import type { ContextProps } from "../types";
import { giftWords } from "../order-gift/words";
import { useGiftedOrder, useOrderGift } from "../order-gift/store";
import { clearKeptOrders, KEPT_CHANGED, listKeptOrders, type KeptOrder } from "../order-history/store";
import { buildOrderCsv, localStamp } from "../order-history/csv";
import { cafeZone, canShareFiles, keepOnPhone, lastExportAt, markExported, saveCsv } from "../order-history/safety";
import {
  cafeDay, fromServer, loadHistory, money, onlyOnPhone, planRefused, RANGES, rangeStart, shiftDay, SHORT_RANGES, totals, wasShort,
  type HistoryAnswer, type HistoryRow, type Range, type ServerDay,
} from "../order-history/server";
import { defaultFeatureTiers, FeatureLock, ProLock } from "../plan-features";
import { MADE_FOR_MS, pagerOrderHash } from "./pager-order";
import { OrderLines, orderHeading } from "./order-lines";
import { callLink, whatsappLink } from "./guest-card-share";
import type { SalesCache } from "./sales";

const Sales = lazy(() => import("./sales"));

const PAGE = 30;
/** A push or a mark reads the list again at most this often. */
const AGAIN_MS = 15_000;

const copy = {
  en: {
    title: "Order history",
    description: "Your sales and orders.",
    view: "Orders or sales", orders: "Orders", sales: "Sales",
    ranges: { today: "Today", "7": "7 days", "30": "30 days" },
    keptRange: (days: number) => `${days} days`,
    counts: (orders: number, cancelled: number, ignored: number, waiting: number, unpriced: number) => [enCount(orders, "order"),
      cancelled && `${cancelled} cancelled`, ignored && `${ignored} ignored`, waiting && `${waiting} not confirmed`, unpriced && `${unpriced} without a price`].filter(Boolean).join(" · "),
    basis: "From confirmed orders, delivery fees included.",
    noTotal: (orders: number) => `${enCount(orders, "order")} on this phone only, so there is no total.`,
    listed: (days: number) => `Orders, last ${days} days`, times: (zone: string) => `Times are ${zone}.`,
    today: "Today", yesterday: "Yesterday", onPhone: "Only on this phone",
    state: { cancelled: "Cancelled", byGuest: "Cancelled by guest", ignored: "Ignored", waiting: "Not confirmed" },
    flag: "Check: it may be spam.", chat: "Chat", call: "Call", whatsapp: "WhatsApp", open: "Open order", closed: "Orders can be opened for 24 hours only.",
    download: "Download orders", share: "Share", getting: "Getting the orders…", ready: "Ready. Press Share again.", more: "Show more",
    lastDownload: (at: string) => `Last downloaded on this phone: ${at}`,
    empty: "No orders yet", emptyBody: "Orders appear here as your guests send them.", emptyToday: "No orders today.", emptyRange: "No orders in these days.",
    countedOnly: "These orders were counted before their details were saved, so there is nothing to list.",
    failed: "Couldn't load your orders.", failedPhone: "Couldn't load your orders. Showing what this phone has.", retry: "Try again",
    clear: "Clear this phone's copy", clearTitle: "Clear the orders saved on this phone?", clearBody: "This removes this phone's copy. It can't be undone.",
    keep: "Keep", confirm: "Clear", cleared: (n: number) => `${enCount(n, "order")} removed from this phone.`, broke: "That didn't work. Try again.",
    dayFailed: (days: string) => `Couldn't load the orders of ${days}. That money is still counted.`,
    withPro: (days: number) => `Pro shows the last ${days} days here and lets you download them as a file.`,
  },
  ar: {
    title: "سجل الطلبات",
    description: "المبيعات والطلبات.",
    view: "الطلبات أو المبيعات", orders: "الطلبات", sales: "المبيعات",
    ranges: { today: "اليوم", "7": "7 أيام", "30": "30 يومًا" },
    keptRange: (days: number) => `${days} يومًا`,
    counts: (orders: number, cancelled: number, ignored: number, waiting: number, unpriced: number) => [arCount(orders, ["طلب واحد", "طلبان", "طلبات", "طلبًا"]),
      cancelled && `ملغي: ${cancelled}`, ignored && `تم تجاهله: ${ignored}`, waiting && `لم يُؤكَّد: ${waiting}`, unpriced && `بدون سعر: ${unpriced}`].filter(Boolean).join(" · "),
    basis: "من الطلبات المؤكَّدة، شاملة رسوم التوصيل.",
    noTotal: (orders: number) => `${arCount(orders, ["طلب واحد", "طلبان", "طلبات", "طلبًا"])} على هذا الهاتف فقط، لذلك لا يوجد إجمالي.`,
    listed: (days: number) => `طلبات آخر ${days} يومًا`, times: (zone: string) => `الأوقات ${zone}.`,
    today: "اليوم", yesterday: "أمس", onPhone: "على هذا الهاتف فقط",
    state: { cancelled: "ملغي", byGuest: "ألغاه العميل", ignored: "تم تجاهله", waiting: "لم يُؤكَّد" },
    flag: "تحقق: قد يكون طلبًا مزعجًا.", chat: "محادثة", call: "اتصال", whatsapp: "واتساب", open: "فتح الطلب", closed: "يمكن فتح الطلب خلال 24 ساعة فقط.",
    download: "تنزيل الطلبات", share: "مشاركة", getting: "جارٍ جلب الطلبات…", ready: "جاهز. اضغط «مشاركة» مرة أخرى.", more: "عرض المزيد",
    lastDownload: (at: string) => `آخر تنزيل على هذا الهاتف: ${at}`,
    empty: "لا توجد طلبات بعد", emptyBody: "تظهر الطلبات هنا عندما يرسلها العملاء.", emptyToday: "لا توجد طلبات اليوم.", emptyRange: "لا توجد طلبات في هذه الأيام.",
    countedOnly: "هذه الطلبات سُجِّل عددها قبل أن تُحفظ تفاصيلها، لذلك لا توجد قائمة لعرضها.",
    failed: "تعذّر تحميل الطلبات.", failedPhone: "تعذّر تحميل الطلبات. المعروض هو ما على هذا الهاتف.", retry: "أعد المحاولة",
    clear: "مسح نسخة هذا الهاتف", clearTitle: "مسح الطلبات المحفوظة على هذا الهاتف؟", clearBody: "يحذف هذا نسخة الهاتف. لا يمكن التراجع.",
    keep: "إبقاء", confirm: "مسح", cleared: (n: number) => `تم حذف ${arCount(n, ["طلب واحد", "طلبين", "طلبات", "طلبًا"])} من هذا الهاتف.`, broke: "لم ينجح ذلك. حاول مرة أخرى.",
    dayFailed: (days: string) => `تعذّر تحميل طلبات ${days}. مبالغها ما زالت محسوبة.`,
    withPro: (days: number) => `مع Pro تظهر هنا طلبات آخر ${days} يومًا، ويمكنك تنزيلها في ملف.`,
  },
};

type Loaded = { short: boolean; today: string; timeZone?: string | undefined; keptDays: number; days: ServerDay[]; since: string | null; orders: HistoryRow[]; more: string | null; failed: string[]; known: Set<string> };

const loaded = (answer: HistoryAnswer, pageId: string, known: Set<string>): Loaded => ({ known, short: Boolean(answer.locked), today: answer.today, timeZone: answer.timeZone, keptDays: answer.keptDays, days: answer.days ?? [], since: answer.since ?? null,
  orders: answer.orders.map((order) => fromServer(order, pageId)), more: answer.more, failed: answer.failed ?? [] });
/** A later read added to what is loaded: its orders, and any day it could not read. */
const added = (data: Loaded, next: HistoryAnswer, pageId: string): Loaded => ({ ...data, orders: [...data.orders, ...next.orders.map((order) => fromServer(order, pageId))],
  more: next.more, failed: [...new Set([...data.failed, ...(next.failed ?? [])])] });
/** Whether every order of a range starting at `from` is loaded. */
const covered = (more: string | null, from: string) => more === null || (from !== "" && more <= from);

/** The page's two views. "Sales" is in the address (#sales), so the phone's Back button returns to the orders.
 * `presses`: whether this person may see the page's presses, a part of Sales. */
export default function OrderHistory({ presses = true, ...props }: ContextProps & { presses?: boolean }) {
  const t = copy[props.locale];
  const { hash, state } = useLocation();
  const navigate = useNavigate();
  const sales = hash === "#sales" || hash.startsWith("#sales/");
  const cache: SalesCache = useRef(new Map());
  const show = (next: boolean) => {
    if (next === sales) return;
    if (next) navigate({ hash: "sales" }, { state: { fromOrders: true } });
    else if ((state as { fromOrders?: boolean } | null)?.fromOrders) navigate(-1);
    else navigate({ hash: "" }, { replace: true });
  };
  return (
    <div data-testid="owner-main" data-page="owner-order-history">
      <PageHeader title={t.title} description={t.description} help={{ topic: sales ? "sales" : "history", locale: props.locale }} />
      {!hash.startsWith("#sales/") && (
        <div className="mb-3 grid grid-cols-2 gap-2" role="group" aria-label={t.view} data-help="tour.orders.view">
          <Button type="button" className="h-11" variant={sales ? "secondary" : "default"} aria-pressed={!sales} onClick={() => show(false)}>{t.orders}</Button>
          <Button type="button" className="h-11" variant={sales ? "default" : "secondary"} aria-pressed={sales} onClick={() => show(true)}>{t.sales}</Button>
        </div>
      )}
      {sales ? <Suspense fallback={<LoadingState />}><Sales key={props.pageId} {...props} presses={presses} cache={cache} /></Suspense> : <Orders {...props} />}
    </div>
  );
}

/** What the button says before the café's answer names it (the Worker's ORDER_RECORD_DAYS). */
const KEPT_DAYS = 45;

function Orders({ businessId, pageId, locale }: ContextProps) {
  const t = copy[locale];
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [refused, setRefused] = useState(false);
  const [kept, setKept] = useState<KeptOrder[]>([]);
  const [chosen, setRange] = useState<Range>("today");
  // without Pro there are 7 days, and this phone's own orders show no older ones either
  const short = data ? data.short : wasShort(pageId);
  const range: Range = short && chosen !== "today" ? "7" : chosen;
  const [shown, setShown] = useState(PAGE);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [lastExport, setLastExport] = useState(() => lastExportAt(pageId));
  const readAt = useRef(0);
  const { hash } = useLocation();
  const lastHash = useRef(hash);

  const read = useCallback(async () => {
    readAt.current = Date.now();
    // listed before the history is asked: what the phone had then, the answer should hold
    const listing = listKeptOrders(pageId).catch((): KeptOrder[] => []);
    void listing.then(setKept);
    try {
      const had = await listing;
      const next = loaded(await loadHistory(businessId, pageId), pageId, new Set(had.flatMap((order) => order.id ? [order.id] : [])));
      // older days already fetched stay on the screen, unless Pro came or went: a short read was done after 7 days
      setData((before) => !before || before.short !== next.short || next.more === null || (before.more !== null && before.more >= next.more) ? next
        : { ...next, orders: [...next.orders, ...before.orders.filter((order) => order.day < next.more!)], more: before.more,
          failed: [...new Set([...next.failed, ...before.failed.filter((day) => day < next.more!)])] });
      setFailed(false); setRefused(false);
    } catch (error) {
      if (planRefused(error)) { setData(null); setFailed(false); setRefused(true); } else setFailed(true);
    }
  }, [businessId, pageId]);

  // Asks the phone to keep its own copy when space runs low (no prompt on iPhone or Android Chrome).
  useEffect(() => { void keepOnPhone(); }, []);
  useEffect(() => { setData(null); setRefused(false); setOpenKey(null); setLastExport(lastExportAt(pageId)); void read(); }, [pageId, read]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      if (timer !== undefined) return;
      timer = setTimeout(() => { timer = undefined; void read(); }, Math.max(0, readAt.current + AGAIN_MS - Date.now()));
    };
    const seen = () => { if (document.visibilityState === "visible") again(); };
    window.addEventListener(KEPT_CHANGED, again);
    document.addEventListener("visibilitychange", seen);
    return () => { if (timer !== undefined) clearTimeout(timer); window.removeEventListener(KEPT_CHANGED, again); document.removeEventListener("visibilitychange", seen); };
  }, [read]);
  // back from an order's own page: what was done there shows at once
  useEffect(() => {
    if (lastHash.current.startsWith("#order=") && !hash.startsWith("#order=")) void read();
    lastHash.current = hash;
  }, [hash, read]);
  useEffect(() => { setShown(PAGE); setOpenKey(null); setNotice(""); }, [range]);

  const zone = data?.timeZone ?? cafeZone(pageId);
  const today = data?.today ?? cafeDay(Date.now(), zone);
  const from = rangeStart(range, today);
  const inRange = (order: HistoryRow) => order.day >= from;
  const phoneOnly = onlyOnPhone(kept, data).filter(inRange);
  const listed = (data?.orders ?? []).filter(inRange);
  const complete = !data || covered(data.more, from);
  // the orders only this phone has come after the last of the café's, once those are all here
  const rows = complete ? [...listed, ...phoneOnly] : listed;

  /** Fetches the range's remaining days; the orders it gives are the ones to download. */
  const all = async (): Promise<HistoryRow[]> => {
    if (!data) return phoneOnly;
    let full = data;
    while (!covered(full.more, from)) full = added(full, await loadHistory(businessId, pageId, full.more!), pageId);
    if (full !== data) setData(full);
    return [...full.orders.filter(inRange), ...onlyOnPhone(kept, full).filter(inRange)];
  };

  const showMore = async () => {
    const wanted = shown + PAGE;
    setShown(wanted);
    if (!data || complete || wanted <= rows.length) return;
    setBusy(true);
    try {
      setData(added(data, await loadHistory(businessId, pageId, data.more!), pageId));
    } catch { setNotice(t.broke); }
    setBusy(false);
  };

  // A download that holds every order since the last one counts as the new "last downloaded" (for the reminder).
  const exportCsv = async (share: boolean) => {
    setNotice(""); setBusy(true);
    try {
      const orders = await all();
      // iPhone shares a file only straight from a tap, so after fetching it needs a second one
      if (share && !complete) { setNotice(t.ready); return; }
      const file = new File([buildOrderCsv(orders, locale)], `orders-${localStamp(Date.now(), zone).slice(0, 10)}.csv`, { type: "text/csv;charset=utf-8" });
      if (!(await saveCsv(file, share))) return;
      const start = from ? new Date(`${from}T00:00:00`).getTime() : 0;
      if (start === 0 || (lastExport !== null && start <= lastExport)) {
        const newest = orders.reduce((max, order) => Math.max(max, order.receivedAt), lastExport ?? 0);
        markExported(pageId, newest);
        setLastExport(newest);
      }
    } catch { setNotice(t.broke); } finally { setBusy(false); }
  };

  const clear = async () => {
    try {
      const removed = await clearKeptOrders(pageId);
      setKept([]);
      setNotice(t.cleared(removed));
    } catch { setNotice(t.broke); }
    setConfirming(false);
  };

  const phoneCopy = (
    <>
      {kept.length > 0 && (
        <div className="mt-2 grid justify-items-center gap-1 pb-4">
          {lastExport !== null && !short && !refused && <p className="text-xs text-muted-foreground">{t.lastDownload(dateClockTime(lastExport, locale, { day: "numeric", month: "short" }, zone))}</p>}
          <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" data-help="tour.orders.clear" onClick={() => setConfirming(true)}>{t.clear}</Button>
        </div>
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
    </>
  );
  if (refused) return <><FeatureLock feature="cashierRing" tier={defaultFeatureTiers.cashierRing} locale={locale} />{notice && <p role="status" className="mt-3 text-sm">{notice}</p>}{phoneCopy}</>;
  if (!data && !failed) return <LoadingState />;

  // The widest choice is the days full orders are kept, so its button says that number and its money covers no more.
  const keptDays = data?.keptDays ?? KEPT_DAYS;
  const sum = data ? totals(data.days, range === "all" ? shiftDay(today, 1 - keptDays) : from) : null;
  const currency = data?.days.flatMap((day) => Object.keys(day.money))[0] ?? data?.orders.find((order) => order.prices)?.prices!.currency;
  const amounts = sum ? Object.entries(sum.money) : [];
  const big = amounts.length ? amounts.map(([code, minor]) => money(minor, code, locale)).join(" · ") : currency ? money(0, currency, locale) : null;
  // a short answer cannot say there was never an order
  const nothing = !short && !(data?.days.length) && !rows.length && !kept.length;
  // the café counted none of what is listed: "EGP 0, 0 orders" above those orders would read as no orders at all
  const onlyHere = sum?.orders === 0 && complete && phoneOnly.length > 0;
  const dayName = (day: string) => day === today ? t.today : day === shiftDay(today, -1) ? t.yesterday
    : new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(Date.parse(`${day}T00:00:00Z`));
  const visible = rows.slice(0, shown);
  const unread = (data?.failed ?? []).filter((day) => day >= from).map(dayName);
  const olderAt = complete ? listed.length : rows.length;

  return (
    <>
      {failed && (
        <div role="alert" className="mb-4 grid justify-items-start gap-2">
          <p className="text-sm text-destructive">{kept.length ? t.failedPhone : t.failed}</p>
          <Button type="button" variant="outline" onClick={() => void read()}>{t.retry}</Button>
        </div>
      )}
      {nothing ? (!failed && <div data-help="tour.orders.list"><EmptyState title={t.empty} description={t.emptyBody} /></div>) : (
        <>
          <div className={`grid gap-2 ${short ? "grid-cols-2" : "grid-cols-4"}`} role="group" aria-label={t.title} data-help="tour.orders.range">
            {(short ? SHORT_RANGES : RANGES).map((key) => (
              <Button key={key} type="button" className="h-11" variant={range === key ? "default" : "secondary"} aria-pressed={range === key} data-quick-action={key === "today" ? "today" : undefined} onClick={() => setRange(key)}>{key === "all" ? t.keptRange(keptDays) : t.ranges[key]}</Button>
            ))}
          </div>
          {onlyHere && <p className="mt-5 text-sm text-muted-foreground">{t.noTotal(phoneOnly.length)}</p>}
          {sum && !onlyHere && (
            <section className="mt-5">
              {big && <p className="text-4xl font-semibold tracking-tight tabular-nums">{big}</p>}
              <p className="mt-1 text-sm text-muted-foreground">{t.counts(sum.orders, sum.cancelled, sum.ignored, sum.waiting, big ? sum.unpriced : 0)}</p>
              {big && <p className="text-xs text-muted-foreground">{t.basis}</p>}
            </section>
          )}
          {unread.length > 0 && <p role="alert" className="mt-4 text-sm text-destructive">{t.dayFailed(unread.join(locale === "ar" ? "، " : ", "))}</p>}
          {data && range === "all" && <h2 className="mt-6 text-sm font-semibold">{t.listed(data.keptDays)}</h2>}
          {rows.length > 0 && zone && <p className="mt-4 text-xs text-muted-foreground">{t.times(zoneWords(zone, locale))}</p>}
          {/* a number above with no list under it is never "no orders": those were counted before orders were kept */}
          {!rows.length ? <p className="py-6 text-sm text-muted-foreground" data-help="tour.orders.list">{complete && sum?.orders && !unread.length ? t.countedOnly : range === "today" ? t.emptyToday : t.emptyRange}</p> : (
            <ul className="mt-4 border-t" data-help="tour.orders.list">
              {visible.map((order, index) => {
                const heading = index === olderAt ? t.onPhone : range !== "today" && index < olderAt && order.day !== visible[index - 1]?.day ? dayName(order.day) : null;
                return (
                  <OrderRow key={order.key} order={order} locale={locale} heading={heading} open={openKey === order.key}
                    onToggle={() => setOpenKey(openKey === order.key ? null : order.key)} />
                );
              })}
            </ul>
          )}
          {(rows.length > shown || !complete) && <Button type="button" variant="outline" className="mt-3 w-full" disabled={busy} onClick={() => void showMore()}>{t.more}</Button>}
        </>
      )}
      {notice && <p role="status" className="mt-3 text-sm">{notice}</p>}
      {short ? (
        <div className="mt-6 grid gap-2">
          <ProLock feature="fullSales" locale={locale} />
          <p className="text-sm text-muted-foreground">{t.withPro(KEPT_DAYS)}</p>
        </div>
      ) : !nothing && (
        // above the phone's bottom bar (bottom-bar.tsx), never under it
        <div className="sticky bottom-[var(--nx-bar,0px)] mt-6 grid gap-2 bg-background py-3">
          <Button type="button" className="h-12 w-full text-base" data-quick-action="export-csv" data-help="tour.orders.save" disabled={busy || (!rows.length && complete)} onClick={() => void exportCsv(false)}>
            {busy ? t.getting : t.download}
          </Button>
          {canShareFiles() && <Button type="button" variant="secondary" className="h-11 w-full" disabled={busy || (!rows.length && complete)} onClick={() => void exportCsv(true)}>{t.share}</Button>}
        </div>
      )}
      {phoneCopy}
    </>
  );
}

/** One order: a quiet line (where, who, what, how much, when) that opens in place with everything about it. */
export function OrderRow({ order, locale, open, onToggle, heading = null }: { order: HistoryRow; locale: "en" | "ar"; open: boolean; onToggle: () => void; heading?: string | null }) {
  const t = copy[locale];
  const navigate = useNavigate();
  const time = clockTime(order.receivedAt, locale === "ar" ? "ar" : "en", cafeZone(order.pageId));
  const off = order.state === "cancelled" || order.state === "ignored";
  const word = order.byGuest ? t.state.byGuest : order.state === "cancelled" ? t.state.cancelled : order.state === "ignored" ? t.state.ignored : order.waiting ? t.state.waiting : null;
  const { gift } = useOrderGift(order.id);
  const shown = useGiftedOrder(order, order.state === "cancelled");
  const gifted = gift && !off && (gift.state === "held" || gift.state === "used") ? giftWords(locale === "ar").gift((locale === "ar" ? gift.ar : gift.en) || gift.en) : "";
  const what = order.items.map((item) => `${item.q} ${item.n}`).join(locale === "ar" ? "، " : ", ");
  return (
    <>
      {heading && <li className="border-b pt-5 pb-1 text-sm font-semibold">{heading}</li>}
      <li className={open ? "border-y border-foreground py-3" : "border-b"}>
        <button type="button" aria-expanded={open} onClick={onToggle} className={`flex w-full items-start justify-between gap-3 text-start ${open ? "pb-2" : "py-3"} ${off ? "text-muted-foreground" : ""}`}>
          <span className="grid min-w-0">
            <span dir="auto" className={`truncate text-start ${off ? "" : "font-semibold"}`}>{orderHeading(order, locale)}</span>
            {!open && <span className="truncate text-sm text-muted-foreground"><bdi>{what}</bdi>{word ? ` · ${word}` : ""}</span>}
            {!open && gifted && <span className="truncate text-sm font-medium"><bdi>{gifted}</bdi></span>}
            {open && word && <span className="text-sm text-muted-foreground">{word}</span>}
          </span>
          <span className="grid shrink-0 justify-items-end tabular-nums">
            {shown.prices && <span className={off ? "" : "font-semibold"}>{money(shown.prices.total, shown.prices.currency, locale)}</span>}
            <span className="text-sm text-muted-foreground">{time}</span>
          </span>
        </button>
        {open && (
          <div className="grid gap-3">
            {order.flagged && <p className="text-sm font-semibold">{t.flag}</p>}
            {gifted && !shown.gifted && <p className="text-sm font-medium">{gifted}</p>}
            <OrderLines order={shown} locale={locale} roomy />
            {order.phone && (
              <p className="text-sm">{t.whatsapp}: <span dir="ltr">{order.phone}</span>
                {whatsappLink(order.phone) && <> · <a className="underline" href={whatsappLink(order.phone)!} target="_blank" rel="noreferrer">{t.chat}</a></>}
                {callLink(order.phone) && <> · <a className="underline" href={callLink(order.phone)!}>{t.call}</a></>}</p>
            )}
            {/* The order's own page: what staff can still do with it, for as long as the server lets them. */}
            {order.id && Date.now() - order.receivedAt < MADE_FOR_MS && (
              <Button type="button" variant="secondary" className="h-11 w-full" onClick={() => navigate({ hash: pagerOrderHash(order) })}>{t.open}</Button>
            )}
            {Date.now() - order.receivedAt >= MADE_FOR_MS && <p className="text-sm text-muted-foreground">{t.closed}</p>}
          </div>
        )}
      </li>
    </>
  );
}

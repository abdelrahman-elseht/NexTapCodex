// Owns the cashier screen a phone in cashier mode shows instead of the owner app: cashier sign-in by PIN, the pager order
// opened from a notification, finding a guest's card by phone number or by scanning the guest's free-item code
// (free-code-scan.tsx), stamp, undo, free item (with a confirm step), the guest's first name, and leaving cashier mode
// with a manager's PIN. A signed-in person also gets Help for this phone (screens/help/counter.tsx, at /owner/help, and
// its lessons), which steps aside for an order. Rules live in the Worker (domain/loyalty.ts,
// domain/counter.ts); requests in counter-api.ts. Loaded only on a phone in cashier mode.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { PagerOrderCard, readPagerOrder } from "../pager-order";
import { readConfirm, type ConfirmReply } from "../order-stamp";
import { madeCalls } from "../order-made";
import MadeOrders from "../../order-history/made-orders";
import { setCounterPhone } from "../../counter-mode";
import { tap } from "../../haptic";
import { counterBase, counterCall, newKey, typedDigits, type Answer, type CardView, type CounterState, type Lock } from "./counter-api";
import { PinPad } from "./pin-pad";
import { ShareCard } from "./share-card";
import { StampHelp } from "./stamp-help";
import { amountText, minimumRefusal } from "../loyalty-minimum";
import { freeItemAddress, readOrderStamp, stampsTowardNext, type OrderStampAnswer } from "../guest-card-share";
import { FreeCodeScanner, canScanFreeCodes } from "./free-code-scan";
import { OrderCodeScan } from "./order-code-scan";
import { CounterRingButton } from "../../counter-ring/ring-button";
import { OrderStopsCard } from "../../order-stops/order-stops-card";
import { counterStopsSource } from "../../order-stops/sources";
import { useCounterRing } from "../../counter-ring/store";
import { HelpLauncher, startLesson } from "../../help/launcher";
import { pagerSupport, subscribeThisPhone } from "../../pager-devices";
import { arCount, enCount } from "@/apps/shared/plural";

const CashierHelp = lazy(() => import("../help/counter"));

type Locale = "en" | "ar";
type Props = { locale: Locale; setLocale: (value: Locale) => void; onLeave: () => void };
/** A card found by phone number, or by a scanned free-item code (`token`, no number: only the free item can be given). */
type Found = { phone: string; last3: string; card: CardView | null; token?: string };

const clock = (iso: string, ar: boolean) => new Date(iso).toLocaleTimeString(ar ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" });

function problem(answer: Answer<unknown>, ar: boolean, rewardName: string): string {
  if (answer.ok) return "";
  const at = typeof answer.body.lockedUntil === "string" ? clock(answer.body.lockedUntil, ar) : "";
  const card = answer.body.card as CardView | undefined;
  const messages: Record<string, [string, string]> = {
    wrong_pin: ["Wrong PIN.", "الرقم السري غير صحيح."],
    pin_locked: [`Too many wrong PINs. Try again at ${at}.`, `محاولات خاطئة كثيرة. حاول مرة أخرى الساعة ${at}.`],
    manager_pin_required: ["Only a manager's PIN can leave cashier mode.", "الخروج من وضع الكاشير يحتاج رقم المدير السري."],
    too_soon: [`Already stamped. Next stamp from ${card?.nextStampAt ? clock(card.nextStampAt, false) : "later"}.`,
      `تم الختم بالفعل. الختم التالي من ${card?.nextStampAt ? clock(card.nextStampAt, true) : "لاحقًا"}.`],
    cashier_daily_cap: [`You reached today's limit of ${enCount(Number(answer.body.cap), "stamp")}.`, `وصلت لحد اليوم وهو ${arCount(Number(answer.body.cap), ["ختم واحد", "ختمان", "أختام", "ختمًا"])}.`],
    loyalty_off: ["Loyalty stamps are off. The owner can turn them on.", "أختام الولاء متوقفة. يمكن للمالك تشغيلها."],
    invalid_phone: ["Check the phone number.", "راجع رقم الهاتف."],
    undo_unavailable: ["That stamp can no longer be undone.", "لم يعد ممكنًا إلغاء هذا الختم."],
    stamp_too_old: ["This stamp was waiting more than a day, so it was not given. Stamp again if the guest is here.", "هذا الختم انتظر أكثر من يوم فلم يُسجَّل. اختم مرة أخرى لو العميل موجود."],
    already_redeemed: [`This ${rewardName} was already given.`, `تم تسليم ${rewardName} بالفعل.`],
    not_enough_stamps: ["Not enough stamps for a free item yet.", "الأختام لا تكفي لهدية بعد."],
    card_code_invalid: ["This code is not for this place, or it no longer works.", "هذا الكود ليس لهذا المكان، أو لم يعد صالحًا."],
    card_not_found: ["No card found for this guest.", "لا توجد بطاقة لهذا العميل."],
    offline: ["No connection, or your sign-in expired. Try again.", "لا يوجد اتصال، أو انتهى تسجيل الدخول. حاول مرة أخرى."],
  };
  const minimum = minimumRefusal(answer.error, answer.body, ar);
  if (minimum) return minimum;
  const pair = messages[answer.error];
  return pair ? pair[ar ? 1 : 0] : ar ? "حدث خطأ. حاول مرة أخرى." : "Something went wrong. Try again.";
}

export default function CashierApp({ locale, setLocale, onLeave }: Props) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [lock, setLock] = useState<Lock | null>(null);
  const [state, setState] = useState<CounterState | null>(null);
  const [loadError, setLoadError] = useState<Answer<unknown> | null>(null);
  const [leaving, setLeaving] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  // The Help address: /owner/help, or /owner/help/<topic>. An order's notification goes elsewhere, so it closes Help.
  const help = /\/help(?:\/([\w-]*))?\/?$/.exec(location.pathname);
  // An order comes first: a new one waiting, one open on screen, or the ring asking for its tap.
  const ring = useCounterRing();
  const orderWaiting = ring.orders.length > 0 || location.hash.startsWith("#order=") || (ring.wanted && !ring.armed);

  const load = useCallback(async () => {
    setLoadError(null);
    const found = await counterCall<Lock>("/owner/counter");
    if (!found.ok) { setLoadError(found); return; }
    if (!found.data.locked) { setCounterPhone(false); onLeave(); return; }
    setLock(found.data);
    if (found.data.otherAccount) return;
    const answer = await counterCall<CounterState>(counterBase(found.data) + "/state");
    if (answer.ok) setState(answer.data); else setLoadError(answer);
  }, [onLeave]);
  useEffect(() => { void load(); }, [load]);

  // Order alerts on this phone: once a cashier or waiter signs in, the phone's push subscription is linked to them, so a
  // waiter gets only the tables the owner gave them. Done by itself when notifications are already allowed; otherwise one
  // button asks (the browser needs a tap for that).
  const [alerts, setAlerts] = useState<"idle" | "on" | "failed">("idle");
  const linkedFor = useRef("");
  const signedInId = state?.signedIn?.id ?? "";
  const turnOnAlerts = useCallback(async () => {
    if (!lock?.locked || lock.otherAccount || !state?.vapidPublicKey || !signedInId) return;
    try {
      if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") { setAlerts("failed"); return; }
      const subscription = await subscribeThisPhone(state.vapidPublicKey);
      const answer = await counterCall(counterBase(lock) + "/pager-device", subscription);
      linkedFor.current = signedInId;
      setAlerts(answer.ok ? "on" : "failed");
    } catch { setAlerts("failed"); }
  }, [lock, state?.vapidPublicKey, signedInId]);
  useEffect(() => {
    if (!signedInId || linkedFor.current === signedInId) return;
    setAlerts("idle");
    if (typeof Notification !== "undefined" && Notification.permission === "granted") void turnOnAlerts();
  }, [signedInId, turnOnAlerts]);
  const pushable = typeof Notification !== "undefined" && "serviceWorker" in navigator && !!state?.vapidPublicKey;
  const tables = state?.signedIn?.tables;
  // For the ring's lesson: an iPhone tab gets no alerts (and shows no box), and a blocked phone only says they are off.
  const blocked = typeof Notification !== "undefined" && Notification.permission === "denied" ? { help: "counter.blocked" } : undefined;
  const noApp = pagerSupport() === "ios-needs-home-screen" ? { help: "counter.ios" } : undefined;

  const header = (
    <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{state?.signedIn?.name ?? tr("Cashier mode", "وضع الكاشير")}</p>
        <p className="truncate text-xs text-muted-foreground">{[tables ? tr(`Tables ${tables}`, `الطاولات ${tables}`) : "", state?.pageTitle, state?.label].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <CounterRingButton locale={locale} />
        <Button type="button" variant="outline" size="sm" lang={ar ? "en" : "ar"} onClick={() => setLocale(ar ? "en" : "ar")}>{ar ? "English" : "العربية"}</Button>
      </div>
    </header>
  );

  let body: React.ReactNode;
  // Help comes before a failed reload: its pages are on the phone already, so they stay readable offline.
  if (help && !leaving && state?.signedIn && lock?.locked && !lock.otherAccount) {
    body = (
      <Suspense fallback={<p className="text-sm text-muted-foreground">{tr("Loading…", "جارٍ التحميل…")}</p>}>
        <CashierHelp locale={locale} topicId={help[1] ?? ""}
          can={{ stamps: state.loyalty !== false && state.program.enabled, manager: state.cashiers.some((one) => one.id === signedInId && one.role === "manager"), camera: canScanFreeCodes() }}
          onShow={(lesson) => { navigate("/owner/"); startLesson(lesson); }} />
      </Suspense>
    );
  } else if (loadError) {
    body = <div className="grid gap-3"><p role="alert" className="text-sm">{problem(loadError, ar, "")}</p><Button type="button" onClick={() => void load()}>{tr("Try again", "حاول مرة أخرى")}</Button></div>;
  } else if (lock?.locked && lock.otherAccount) {
    body = <p className="text-sm">{tr("This phone is in cashier mode for another account. Sign in with that account, or turn cashier mode off from the owner's phone.",
      "هذا الهاتف في وضع الكاشير لحساب آخر. سجّل الدخول بذلك الحساب، أو أوقف وضع الكاشير من هاتف المالك.")}</p>;
  } else if (!state || !lock?.locked) {
    body = <p className="text-sm text-muted-foreground">{tr("Loading…", "جارٍ التحميل…")}</p>;
  } else if (leaving) {
    body = <LeavePanel ar={ar} base={counterBase(lock)} managers={state.cashiers.filter((c) => c.role === "manager")}
      onCancel={() => setLeaving(false)} onLeft={() => { setCounterPhone(false); onLeave(); }} />;
  } else if (!state.signedIn) {
    body = <SignInPanel ar={ar} base={counterBase(lock)} state={state} onSignedIn={() => void load()} onLeave={() => setLeaving(true)} />;
  } else {
    body = <StampPanel ar={ar} base={counterBase(lock)} state={state} onSignedOut={() => void load()} onLeave={() => setLeaving(true)} onHelp={() => navigate("/owner/help")} />;
  }
  const pageId = lock?.locked && !lock.otherAccount ? lock.pageId : "";
  return (
    <div className="min-h-dvh bg-background text-foreground" data-testid="cashier-app">
      {header}
      <main className="mx-auto grid max-w-md gap-4 p-4">
        {signedInId && pushable && alerts !== "on" ? (
          <div className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm" data-testid="staff-alerts">
            <span data-help={blocked?.help}>{alerts === "failed" ? tr("Order alerts are off on this phone.", "تنبيهات الطلبات متوقفة على هذا الهاتف.")
              : tables ? tr(`Get alerts for tables ${tables} on this phone.`, `استلم تنبيهات الطاولات ${tables} على هذا الهاتف.`)
                : tr("Get order alerts on this phone.", "استلم تنبيهات الطلبات على هذا الهاتف.")}</span>
            <Button type="button" size="sm" data-help="counter.alerts" onClick={() => void turnOnAlerts()}>{tr("Turn on", "تشغيل")}</Button>
          </div>
        ) : null}
        {signedInId && noApp && <span data-help={noApp.help} className="sr-only" />}
        {body}
      </main>
      {signedInId && pageId ? <HelpLauncher businessId="counter" pageId={pageId} screen="counter" locale={locale} counter aside={orderWaiting || Boolean(help) || leaving} /> : null}
    </div>
  );
}

function SignInPanel({ ar, base, state, onSignedIn, onLeave }: { ar: boolean; base: string; state: CounterState; onSignedIn: () => void; onLeave: () => void }) {
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  if (!state.cashiers.length) return <p className="text-sm">{tr("No cashiers yet. The owner adds them in Loyalty stamps.", "لا يوجد كاشير بعد. يضيفهم المالك من أختام الولاء.")}</p>;
  if (!picked) {
    return (
      <section className="grid gap-3" aria-label={tr("Who is at the counter?", "من على الكاشير؟")}>
        <h1 className="text-lg font-semibold">{tr("Who is at the counter?", "من على الكاشير؟")}</h1>
        {state.cashiers.map((cashier) => (
          <Button key={cashier.id} type="button" variant="outline" className="h-12 justify-start text-base" onClick={() => { setMessage(""); setPicked(cashier); }}>{cashier.name}</Button>
        ))}
        <Button type="button" variant="ghost" className="mt-4" onClick={onLeave}>{tr("Leave cashier mode", "الخروج من وضع الكاشير")}</Button>
      </section>
    );
  }
  return (
    <PinPad ar={ar} title={tr(`PIN for ${picked.name}`, `الرقم السري لـ ${picked.name}`)} message={message} busy={busy}
      onCancel={() => setPicked(null)}
      onSubmit={async (pin) => {
        setBusy(true);
        const answer = await counterCall(base + "/sign-in", { cashierId: picked.id, pin });
        setBusy(false);
        if (answer.ok) onSignedIn(); else setMessage(problem(answer, ar, ""));
      }} />
  );
}

function LeavePanel({ ar, base, managers, onCancel, onLeft }: { ar: boolean; base: string; managers: Array<{ id: string; name: string }>; onCancel: () => void; onLeft: () => void }) {
  const [picked, setPicked] = useState(managers.length === 1 ? managers[0]! : null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  if (!picked) {
    return (
      <section className="grid gap-3">
        <h1 className="text-lg font-semibold">{tr("Which manager?", "أي مدير؟")}</h1>
        {managers.length ? managers.map((manager) => (
          <Button key={manager.id} type="button" variant="outline" className="h-12 justify-start text-base" onClick={() => setPicked(manager)}>{manager.name}</Button>
        )) : <p className="text-sm">{tr("No manager is set up. The owner can turn cashier mode off from another phone.", "لا يوجد مدير. يمكن للمالك إيقاف وضع الكاشير من هاتف آخر.")}</p>}
        <Button type="button" variant="ghost" onClick={onCancel}>{tr("Back", "رجوع")}</Button>
      </section>
    );
  }
  return (
    <PinPad ar={ar} title={tr(`Manager PIN for ${picked.name}`, `رقم المدير السري لـ ${picked.name}`)} message={message} busy={busy} onCancel={onCancel}
      onSubmit={async (pin) => {
        setBusy(true);
        const answer = await counterCall(base + "/unlock", { cashierId: picked.id, pin });
        setBusy(false);
        if (answer.ok) onLeft(); else setMessage(problem(answer, ar, ""));
      }} />
  );
}

function StampPanel({ ar, base, state, onSignedOut, onLeave, onHelp }: { ar: boolean; base: string; state: CounterState; onSignedOut: () => void; onLeave: () => void; onHelp: () => void }) {
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const reward = ar ? state.program.rewardAr : state.program.rewardEn;
  const location = useLocation();
  const order = readPagerOrder(location.hash);
  const orderName = order?.name ?? "";
  // Same rule as the order claim (routes/pager.ts): the first word, at most 40 characters, no control characters.
  const orderFirstName = orderName.replace(/\p{Cc}/gu, " ").trim().split(/\s+/)[0]?.slice(0, 40) ?? "";
  // A delivery or pickup order brings the guest's number, so the cashier does not type it.
  const [phone, setPhone] = useState(order?.phone ?? "");
  const [found, setFound] = useState<Found | null>(null);
  const [firstName, setFirstName] = useState(orderName);
  const [editingName, setEditingName] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  // The owner's minimum: a stamp by number has no order total, so the cashier ticks that the bill reached it (each stamp).
  const [meetsMin, setMeetsMin] = useState(false);
  // The free-item link for the WhatsApp message, once the card (found by number) has a free item ready.
  const [freeLink, setFreeLink] = useState<string | null>(null);
  // One key per press: a retry after a dropped connection sends the same key, so the guest still gets one stamp.
  const stampKey = useRef(newKey());
  const redeemKey = useRef(newKey());
  useEffect(() => { if (orderName && !found) setFirstName(orderName); }, [orderName, found]);
  // The screen stays mounted while the cashier opens an order from the list, so the number is copied when the order's number changes
  // (not on every render: what the cashier types for the same order stays).
  const orderPhone = order?.phone ?? "";
  useEffect(() => { if (orderPhone) setPhone(orderPhone); }, [orderPhone]);

  // Keys already sent once: only those are kept for a retry. A key made when the screen opened is renewed at its first send,
  // so its time (counter-api.ts newKey) is when the press happened.
  const sentKeys = useRef(new Set<string>());
  const run = async <T,>(path: string, payload: unknown, onOk: (data: T) => void, keyRef?: { current: string }) => {
    setBusy(true); setMessage(""); setDone("");
    const keyed = payload as { idempotencyKey?: string };
    if (keyRef && keyed.idempotencyKey === keyRef.current && !sentKeys.current.has(keyRef.current)) {
      keyRef.current = newKey();
      payload = { ...keyed, idempotencyKey: keyRef.current };
    }
    if (keyRef) sentKeys.current.add(keyRef.current);
    const answer = await counterCall<T>(base + path, payload);
    setBusy(false);
    if (keyRef && (answer.ok || answer.error !== "offline")) keyRef.current = newKey();
    if (answer.ok) { onOk(answer.data); return; }
    // Signed out, or cashier mode was turned off from another phone: start again from the phone's state.
    if (answer.status === 401 || answer.error === "counter_required") { onSignedOut(); return; }
    const card = answer.body.card as CardView | undefined;
    // A stamp refused from the phone form (too soon) still opens the guest's card, with the time of the next stamp.
    if (card) setFound(found ? { ...found, card } : { phone, last3: card.last3, card });
    setMessage(problem(answer, ar, reward));
  };
  const reset = () => { setFound(null); setPhone(""); setFirstName(""); setMessage(""); setDone(""); setConfirming(false); setEditingName(false); setScanning(false); };
  const card = found?.card ?? null;
  const byCode = Boolean(found?.token);
  const freeReady = Boolean(card && card.rewardsReady > 0);
  const linkPhone = found && !found.token && freeReady ? found.phone : "";
  useEffect(() => {
    setFreeLink(null);
    if (!linkPhone) return;
    let current = true;
    void counterCall<{ token: string; url: string | null }>(base + "/card-link", { phone: linkPhone }).then((answer) => {
      if (current && answer.ok) setFreeLink(freeItemAddress(answer.data.url, answer.data.token));
    });
    return () => { current = false; };
  }, [base, linkPhone]);
  const waitUntil = card?.nextStampAt && Date.parse(card.nextStampAt) > Date.now() ? card.nextStampAt : null;
  // Tier 3's cashier phone confirms orders but gives no stamps: loyalty is tier 4 (owner, Dec 16). An older Worker sends no flag.
  const loyalty = state.loyalty !== false;
  const minimumMinor = state.program.minOrderMinor ?? 0;
  const needsMin = minimumMinor > 0 && !meetsMin;
  const minBox = minimumMinor > 0 ? (
    <label className="flex min-h-10 items-center gap-2 text-sm">
      <input type="checkbox" className="size-5" checked={meetsMin} onChange={(event) => setMeetsMin(event.target.checked)} />
      {tr(`The bill is ${amountText(minimumMinor, false)} or more`, `الفاتورة ${amountText(minimumMinor, true)} أو أكثر`)}
    </label>) : null;
  const minPart = meetsMin ? { meetsMinimum: true } : {};
  // Ready and Cancel on a confirmed order (order-made.tsx)
  const orderCalls = madeCalls(`${base}/orders`, (path, body) => counterCall<unknown>(path, body).then((answer) => answer.ok ? { data: answer.data } : { error: answer.error }));

  return (
    // What the Help lesson for a stamp by number follows: only "Stamp added." counts as done.
    <div className="grid gap-4" data-help-report="counter.stamp" data-help-state={busy ? "saving" : done === tr("Stamp added.", "تمت إضافة الختم.") ? "saved" : message ? "failed" : "idle"}>
      <PagerOrderCard locale={ar ? "ar" : "en"} pageUrl={base} onMark={async (orderId, action, stamp) => { const answer = await counterCall<ConfirmReply>(`${base}/orders/${encodeURIComponent(orderId)}`, { action, stamp });
        return answer.ok && readConfirm(answer.data, ar, state.pageTitle); }}
        onStamp={!loyalty ? undefined : async (orderId, idempotencyKey, guest) => {
          const answer = await counterCall<OrderStampAnswer>(`${base}/orders/${encodeURIComponent(orderId)}/stamp`, { idempotencyKey, ...guest });
          if (answer.ok) return readOrderStamp(answer.data, ar, state.pageTitle);
          if (answer.status === 401 || answer.error === "counter_required") onSignedOut();
          const card = answer.body.card as CardView | undefined;
          return { ok: false, error: answer.error, nextStampAt: card?.nextStampAt ?? null };
        }}
        onStep={!loyalty ? undefined : async (orderId, step, body) => {
          const answer = await counterCall<{ groupStamped?: number }>(`${base}/orders/${encodeURIComponent(orderId)}/${step}`, body);
          if (answer.ok) return { ok: true, groupStamped: answer.data.groupStamped };
          if (answer.status === 401 || answer.error === "counter_required") onSignedOut();
          return { ok: false, error: answer.error };
        }} made={orderCalls} />
      <MadeOrders ar={ar} pageId={decodeURIComponent(/\/pages\/([^/]+)\/counter$/.exec(base)?.[1] ?? "")} base={base} calls={orderCalls} />
      <OrderCodeScan ar={ar} base={base} onSignedOut={onSignedOut} />
      <OrderStopsCard locale={ar ? "ar" : "en"} source={counterStopsSource(base, onSignedOut)} />
      {loyalty && !state.program.enabled && <p role="status" className="rounded-lg border p-3 text-sm">{tr("Loyalty stamps are off. The owner can turn them on.", "أختام الولاء متوقفة. يمكن للمالك تشغيلها.")}</p>}
      {!loyalty ? null : !found && scanning ? (
        <FreeCodeScanner ar={ar} onCancel={() => setScanning(false)} onCode={(token) => {
          setScanning(false);
          void run<{ card: CardView; last3: string }>("/lookup-token", { token }, (data) => {
            tap(); setFound({ phone: "", last3: data.last3, card: data.card, token }); setFirstName(data.card.firstName ?? "");
          });
        }} />
      ) : !found ? (
        // Most guests only want a stamp: one tap stamps from the number (one request, no look-up first). Find card opens it
        // without stamping, for the free item, undo or the name. The order's first name goes only on a card that has none.
        <form className="grid gap-2" onSubmit={(event) => { event.preventDefault(); void run<{ card: CardView }>("/stamp",
          { phone, idempotencyKey: stampKey.current, ...minPart, ...(orderFirstName ? { firstName: orderFirstName } : {}) }, (data) => {
            tap(); setMeetsMin(false); setFound({ phone, last3: data.card.last3, card: data.card }); setFirstName(data.card.firstName ?? orderName);
            setDone(tr("Stamp added.", "تمت إضافة الختم."));
          }, stampKey); }}>
          <label htmlFor="guest-phone" className="text-sm font-medium">{tr("Guest's phone number", "رقم هاتف العميل")}</label>
          <Input id="guest-phone" data-help="counter.phone" type="tel" inputMode="tel" autoComplete="off" dir="ltr" className="h-12 text-lg" value={phone}
            onChange={(event) => setPhone(typedDigits(event.target.value))} placeholder="01x xxxx xxxx" />
          {minBox}
          <Button type="submit" data-help="counter.stamp" className="h-12 text-base" disabled={busy || needsMin || phone.replace(/\D/g, "").length < 7}>{tr("Add stamp", "أضف ختمًا")}</Button>
          <Button type="button" data-help="counter.find" variant="outline" className="h-12 text-base" disabled={busy || phone.replace(/\D/g, "").length < 7}
            onClick={() => void run<{ card: CardView | null; last3: string }>("/lookup", { phone }, (data) => {
              setFound({ phone, last3: data.last3, card: data.card }); setFirstName(data.card?.firstName ?? orderName);
            })}>{tr("Find card", "ابحث عن البطاقة")}</Button>
          {canScanFreeCodes() && (
            <Button type="button" variant="outline" className="h-12 text-base" disabled={busy} onClick={() => { setMessage(""); setDone(""); setScanning(true); }}>
              {tr("Scan free-item code", "امسح كود الهدية")}
            </Button>
          )}
        </form>
      ) : (
        <section className="grid gap-3 rounded-xl border bg-card p-4" aria-live="polite" data-help="counter.card">
          <div className="flex items-baseline justify-between gap-2">
            <h1 className="truncate text-lg font-semibold">{card?.firstName ?? tr("New guest", "عميل جديد")}</h1>
            <span className="shrink-0 text-sm text-muted-foreground" dir="ltr">•••{found.last3}</span>
          </div>
          {card ? (
            <>
              <Stamps card={card} />
              <p className="text-sm">{tr(`${stampsTowardNext(card)} of ${card.stampsNeeded} stamps`, `${stampsTowardNext(card)} من ${arCount(card.stampsNeeded, ["ختم واحد", "ختمين", "أختام", "ختمًا"])}`)}
                {card.rewardsReady > 0 && <strong> · {tr(`${card.rewardsReady} ${reward} ready`, `${reward} جاهز (${card.rewardsReady})`)}</strong>}</p>
            </>
          ) : (
            <label className="grid gap-1 text-sm" data-help="counter.new-guest">
              {tr("First name (optional)", "الاسم الأول (اختياري)")}
              <Input value={firstName} maxLength={40} onChange={(event) => setFirstName(event.target.value)} autoComplete="off" />
            </label>
          )}
          {confirming ? (
            <div className="grid gap-2 rounded-lg border p-3">
              <p className="text-sm font-medium">{tr(`Give 1 ${reward} to ${card?.firstName ?? "this guest"}?`, `تسليم ${reward} إلى ${card?.firstName ?? "هذا العميل"}؟`)}</p>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" onClick={() => setConfirming(false)}>{tr("Cancel", "إلغاء")}</Button>
                <Button type="button" disabled={busy} onClick={() => void run<{ card: CardView }>(found.token ? "/redeem-token" : "/redeem",
                  { ...(found.token ? { token: found.token } : { phone: found.phone }), expectedRewardsRedeemed: card?.rewardsRedeemed ?? 0, idempotencyKey: redeemKey.current },
                  (data) => { tap(); setFound({ ...found, card: data.card }); setConfirming(false); setDone(tr(`${reward} given.`, `تم تسليم ${reward}.`)); }, redeemKey)}>
                  {tr("Give it", "سلّم")}
                </Button>
              </div>
            </div>
          ) : byCode ? (
            // Found by the guest's free-item code: no phone number here, so only the free item can be given.
            card && card.rewardsReady > 0 ? (
              <Button type="button" variant="secondary" className="h-12 text-base" disabled={busy} onClick={() => { setDone(""); setConfirming(true); }}>
                {tr(`Give ${reward}`, `سلّم ${reward}`)}
              </Button>
            ) : <p role="status" className="text-sm">{tr("No free item is ready on this card.", "لا توجد هدية جاهزة على هذه البطاقة.")}</p>
          ) : (
            <>
              {!waitUntil && minBox}
              <Button type="button" className="h-12 text-base" disabled={busy || needsMin || Boolean(waitUntil)} onClick={() => void run<{ card: CardView }>("/stamp",
                { phone: found.phone, idempotencyKey: stampKey.current, ...minPart, ...(!card && firstName.trim() ? { firstName: firstName.trim() } : {}) },
                (data) => { tap(); setMeetsMin(false); setFound({ ...found, card: data.card }); setDone(tr("Stamp added.", "تمت إضافة الختم.")); }, stampKey)}>
                {waitUntil ? tr(`Next stamp from ${clock(waitUntil, false)}`, `الختم التالي من ${clock(waitUntil, true)}`) : card ? tr("Add stamp", "أضف ختمًا") : tr("Add first stamp", "أضف أول ختم")}
              </Button>
              {card && card.rewardsReady > 0 && (
                <Button type="button" variant="secondary" className="h-12 text-base" disabled={busy} onClick={() => { setDone(""); setConfirming(true); }}>
                  {tr(`Give ${reward}`, `سلّم ${reward}`)}
                </Button>
              )}
              {card?.lastStampEventId && (
                <Button type="button" variant="ghost" disabled={busy} onClick={() => void run<{ card: CardView }>("/undo", { phone: found.phone, eventId: card.lastStampEventId },
                  (data) => { setFound({ ...found, card: data.card }); setDone(tr("Last stamp undone.", "تم إلغاء آخر ختم.")); })}>
                  {tr("Undo last stamp", "إلغاء آخر ختم")}
                </Button>
              )}
            </>
          )}
          {card && !byCode && (editingName ? (
            <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); const name = firstName.trim() || null;
              void run<{ firstName: string | null }>("/name", { phone: found.phone, firstName: name }, (data) => {
                setFound({ ...found, card: { ...card, firstName: data.firstName } }); setEditingName(false); }); }}>
              <Input data-help="counter.name-field" value={firstName} maxLength={40} onChange={(event) => setFirstName(event.target.value)} aria-label={tr("First name", "الاسم الأول")} autoComplete="off" />
              <Button type="submit" data-help="counter.name-save" variant="outline" disabled={busy}>{tr("Save", "حفظ")}</Button>
            </form>
          ) : (
            <Button type="button" data-help="counter.name" variant="link" size="sm" className="justify-self-start px-0" onClick={() => { setFirstName(card.firstName ?? orderName); setEditingName(true); }}>
              {card.firstName ? tr("Change name", "تغيير الاسم") : tr("Add name", "إضافة اسم")}
            </Button>
          ))}
          {done && <p role="status" className="text-sm text-[var(--text-success,inherit)]">{done}</p>}
          {card && !confirming && !byCode && <ShareCard ar={ar} phone={found.phone} card={card} reward={reward} place={state.pageTitle} freeLink={freeLink} />}
          <Button type="button" variant="outline" onClick={reset}>{tr("Next guest", "العميل التالي")}</Button>
        </section>
      )}
      {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
      {loyalty && <StampHelp ar={ar} cooldownMinutes={state.program.cooldownMinutes} undoMinutes={state.program.undoMinutes} />}
      <div className="mt-6 flex justify-between gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => void counterCall(base + "/sign-out", {}).then(onSignedOut)}>{tr("Sign out", "تسجيل الخروج")}</Button>
        <Button type="button" variant="ghost" size="sm" onClick={onHelp}>{tr("Help", "مساعدة")}</Button>
        <Button type="button" variant="ghost" size="sm" onClick={onLeave}>{tr("Leave cashier mode", "الخروج من وضع الكاشير")}</Button>
      </div>
    </div>
  );
}

function Stamps({ card }: { card: CardView }) {
  const filled = card.stamps % card.stampsNeeded === 0 && card.stamps > 0 ? card.stampsNeeded : card.stamps % card.stampsNeeded;
  return (
    <div className="flex flex-wrap gap-1.5" aria-hidden="true">
      {Array.from({ length: card.stampsNeeded }, (_, index) => (
        <span key={index} className={`size-6 rounded-full border-2 ${index < filled ? "border-primary bg-primary" : "border-muted-foreground/40"}`} />
      ))}
    </div>
  );
}

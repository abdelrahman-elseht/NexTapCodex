// Owner route screen for the pager devices of a page that runs in-store (a branch, or the main page with no branches), in two
// tabs (docs/specs/ui-refactor/PHONES_SCREEN.md). Phones: the connected phones, which one rings, the test ring and connecting
// this browser; a pressed phone opens on its own (name, tables, Save, Remove). Order settings: one line per setting, opening
// in place. Below tier 3, when over the plan, it also shows the "Choose what to keep" card (../keep-within-plan.tsx).
// Owns the screen state and copy only; browser support checks and device API calls live in ../pager-devices.ts.
import { dateClockTime } from "@/apps/shared/clock";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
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
import { LoadingState, ErrorState } from "@/apps/shared/data-state";
import { cn } from "@/apps/shared/utils";
import { asError, pathFor, PageHeader, textLink } from "../ui";
import { tap, TapHit } from "../haptic";
import {
  connectThisDevice,
  listPagerDevices,
  pagerErrorCode,
  pagerSupport,
  removePagerDevice,
  saveCounterRingRemote,
  saveTableCount,
  savePagerDevice,
  testRing,
  thisPhoneHasPush,
  type PagerDevice,
  type PagerSupport,
} from "../pager-devices";
import { PhoneRow, PhoneView, RingNote, TableCountForm, sectionCopy } from "./pager-sections";
import { WaiterLink } from "./waiter-link";
import type { ContextProps } from "../types";
import { pagerName } from "../pager-name";
import { LeaveGuard } from "../leave-guard";
import { SettingLine, type LineState } from "../setting-line";
import { CounterRingCard } from "../counter-ring/counter-ring-card";
import { CounterOrdersChoice } from "../counter-ring/counter-orders-choice";
import { LateMinutesChoice } from "../counter-ring/late-minutes-choice";
import { ReadyBufferChoice } from "../counter-ring/ready-buffer-choice";
import { OrderLimitsChoice } from "../counter-ring/order-limits-choice";
import { useCounterRing } from "../counter-ring/store";
import { FeatureLock, lockedTier, usePlanFeatures } from "../plan-features";
import { ringCopy } from "../counter-ring/copy";
import { KeepWithinPlan } from "../keep-within-plan";
import { useTakesTableOrders } from "../table-orders";
import { OrderStopsCard } from "../order-stops/order-stops-card";
import { ownerStopsSource } from "../order-stops/sources";

type Notice = { text: string; error: boolean };
type Busy = "connect" | "remove" | "test" | "tables" | "device" | null;
type Tab = "phones" | "settings";

const en = {
  title: pagerName.en,
  description:
    "Waiters have no login. Connect each waiter's phone once; it keeps ringing after they log out.",
  onePhone: "The phone that rings for new orders. Your plan has one.",
  tabs: "Phones and order settings",
  phonesTab: "Phones",
  settingsTab: "Order settings",
  unsupported:
    "This browser cannot receive pager alerts, so it cannot be a pager device. Use a current Chrome, Edge, Firefox or Safari.",
  iosHomeScreen:
    "On iPhone or iPad, tap Share, then Add to Home Screen. Open the added app and connect it there.",
  denied:
    "Notifications are blocked for this site. Allow notifications in the browser's site settings, then reload this page.",
  connect: "Connect this phone",
  connectAgain: "Connect again",
  connecting: "Connecting…",
  connected: "This phone is connected.",
  ringsHere: "This phone is connected and rings for new orders.",
  connectedQuiet: "This phone is connected but does not ring on your plan.",
  willNotRing: "This phone is on the list but will not ring. Allow notifications, then tap Connect again.",
  lost: "This phone was disconnected. Connect it again so it rings.",
  removeTitle: "Remove this phone?",
  removeBody:
    "It will stop ringing for new orders. It can be connected again later.",
  removeLast: "It is the only connected phone: after this, no phone rings for new orders.",
  keep: "Keep phone",
  confirmRemove: "Remove phone",
  removed: "Phone removed.",
  saved: "Saved.",
  emptyTitle: "No phone is connected",
  emptyBody: "Connect the phone of whoever takes orders, so it rings when an order comes.",
  cashierShows: "A cashier phone shows here once its alerts are on.",
  cashierAll: "See all cashier phones",
  testRing: "Send a test ring",
  testing: "Sending…",
  testSent: "Test ring sent.",
  noneRang: "No phone is connected.",
  loading: "Loading pager devices",
  loadFailed: "Pager devices could not be loaded.",
  notConfigured:
    "Pager alerts are not set up on this server yet, so devices cannot connect or ring. Restart the local app to create its push keys, or set the push keys on the deployed site.",
  ringFailed:
    "The test ring did not reach any connected device. Open the app on that phone, allow notifications, and connect it again.",
  ringUnavailable: "The test ring could not be sent. Try again in a moment.",
  branchPages: "This business has branches, so the pager runs on each branch page. Open a branch to connect devices.",
  editAccess: "You need edit access to this page.",
  workerFailed: "The pager could not start on this phone. Reload the page and try again.",
  subscriptionIncomplete: "This browser did not finish setting up alerts. Reload the page and try again.",
  permissionDenied: "Notifications are blocked for this site. Allow them in the browser settings, then try again.",
  pushUnavailable: "This browser cannot receive pager alerts. Use a current Chrome, Edge, Firefox or Safari.",
  stopOrders: "Stop orders",
  // Counter mode is a switch of the phone in the hand; cashier phones ring by their own.
  counterOn: "This phone: On",
  counterOff: "This phone: Off",
  noLimit: "No limit",
};

const copy: Record<"en" | "ar", typeof en> = {
  en,
  ar: {
    title: pagerName.ar,
    description:
      "لا يملك النوادل تسجيل دخول. اربط هاتف كل نادل مرة واحدة؛ سيستمر الجرس في العمل بعد تسجيل خروجه.",
    onePhone: "الهاتف الذي يرن عند وصول طلب جديد. باقتك فيها هاتف واحد.",
    tabs: "الهواتف وإعدادات الطلبات",
    phonesTab: "الهواتف",
    settingsTab: "إعدادات الطلبات",
    unsupported:
      "هذا المتصفح لا يستقبل تنبيهات الاستدعاء، لذلك لا يمكن أن يكون جهاز استدعاء. استخدم أحدث إصدار من Chrome أو Edge أو Firefox أو Safari.",
    iosHomeScreen:
      "على iPhone أو iPad، اضغط مشاركة ثم إضافة إلى الشاشة الرئيسية. افتح التطبيق المضاف واربط الجهاز من هناك.",
    denied:
      "الإشعارات محظورة لهذا الموقع. اسمح بالإشعارات من إعدادات الموقع في المتصفح، ثم أعد تحميل الصفحة.",
    connect: "ربط هذا الهاتف",
    connectAgain: "ربط مرة أخرى",
    connecting: "جار الربط…",
    connected: "تم ربط هذا الهاتف.",
    ringsHere: "هذا الهاتف مرتبط ويرن عند وصول طلب جديد.",
    connectedQuiet: "هذا الهاتف مرتبط لكنه لا يرن في باقتك.",
    willNotRing: "هذا الهاتف في القائمة لكنه لن يرن. اسمح بالإشعارات ثم اضغط ربط مرة أخرى.",
    lost: "تم فصل هذا الهاتف. اربطه مرة أخرى حتى يرن.",
    removeTitle: "إزالة هذا الهاتف؟",
    removeBody:
      "سيتوقف عن الرنين للطلبات الجديدة. يمكن ربطه مرة أخرى لاحقاً.",
    removeLast: "هو الهاتف المرتبط الوحيد: بعد ذلك لن يرن أي هاتف للطلبات الجديدة.",
    keep: "الاحتفاظ بالهاتف",
    confirmRemove: "إزالة الهاتف",
    removed: "تمت إزالة الهاتف.",
    saved: "تم الحفظ.",
    emptyTitle: "لا يوجد هاتف مرتبط",
    cashierShows: "يظهر هاتف الكاشير هنا بعد تشغيل التنبيهات عليه.",
    cashierAll: "عرض كل هواتف الكاشير",
    emptyBody: "اربط هاتف من يستقبل الطلبات حتى يرن عند وصول طلب.",
    testRing: "إرسال جرس تجريبي",
    testing: "جار الإرسال…",
    testSent: "تم إرسال الجرس التجريبي.",
    noneRang: "لا يوجد هاتف مرتبط.",
    loading: "جار تحميل أجهزة الاستدعاء",
    loadFailed: "تعذر تحميل أجهزة الاستدعاء.",
    notConfigured:
      "تنبيهات الاستدعاء غير مفعّلة على هذا الخادم بعد، لذلك لا يمكن ربط الأجهزة أو إرسال جرس. أعد تشغيل التطبيق المحلي لإنشاء مفاتيح الإشعارات، أو اضبطها على الموقع المنشور.",
    ringFailed:
      "لم يصل الجرس التجريبي إلى أي جهاز مرتبط. افتح التطبيق على الهاتف واسمح بالإشعارات ثم اربطه مرة أخرى.",
    ringUnavailable: "تعذر إرسال الجرس التجريبي. حاول مرة أخرى بعد قليل.",
    branchPages: "لهذا النشاط فروع، لذلك يعمل الاستدعاء على صفحة كل فرع. افتح فرعًا لربط الأجهزة.",
    editAccess: "تحتاج إلى صلاحية التعديل على هذه الصفحة.",
    workerFailed: "تعذر تشغيل الاستدعاء على هذا الهاتف. أعد تحميل الصفحة وحاول مرة أخرى.",
    subscriptionIncomplete: "لم يكمل المتصفح إعداد التنبيهات. أعد تحميل الصفحة وحاول مرة أخرى.",
    permissionDenied: "الإشعارات محظورة لهذا الموقع. اسمح بها من إعدادات المتصفح ثم حاول مرة أخرى.",
    pushUnavailable: "لا يستطيع هذا المتصفح استقبال تنبيهات الاستدعاء. استخدم إصدارًا حديثًا من Chrome أو Edge أو Firefox أو Safari.",
    stopOrders: "إيقاف الطلبات",
    counterOn: "هذا الهاتف: يعمل",
    counterOff: "هذا الهاتف: متوقف",
    noLimit: "بلا حد",
  },
};

// A pressed phone keeps the page's address and lives in the history's state, so leaving it is a move the guard must see.
const phoneScreen = (pathname: string, state: unknown) => `${pathname}#${(state as { phone?: string } | null)?.phone ?? ""}`;
// The phone view and each settings form mark themselves (data-busy) while something typed there is unsaved.
const typedIn = (within: string) => document.querySelector(within) !== null;

function formatDate(value: string, locale: "en" | "ar") {
  return dateClockTime(value, locale, { dateStyle: "medium" });
}

export default function PagerDevices({ businessId, pageId, locale }: ContextProps) {
  const t = copy[locale];
  const navigate = useNavigate();
  const location = useLocation();
  // A pressed phone is its own step in the browser's history, so Back returns to the list.
  const phoneId = (location.state as { phone?: string } | null)?.phone ?? null;
  const [tab, setTab] = useState<Tab>("phones");
  const [openLine, setOpenLine] = useState<string | null>(null);
  const [support, setSupport] = useState<PagerSupport | null>(null);
  const [devices, setDevices] = useState<PagerDevice[] | null>(null);
  const [lost, setLost] = useState(false);
  const [noPush, setNoPush] = useState(false);
  const [tableCount, setTableCount] = useState<number | null>(null);
  const [ringRemote, setRingRemote] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Busy>(null);
  // For the lessons: what saving the number of tables last did.
  const [tablesState, setTablesState] = useState("idle");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [tablesNotice, setTablesNotice] = useState<Notice | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<PagerDevice | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastPhone = useRef<string | null>(null);
  // Set once a phone's Save or Remove is done, so closing its view does not ask.
  const settled = useRef(false);
  const ring = useCounterRing();
  // Live orders, the ring and the number of tables come with tier 2; a second phone, waiter sections, late orders and order limits with tier 3.
  const plan = usePlanFeatures(businessId);
  const ringLock = lockedTier(plan, "cashierRing");
  const staffLock = lockedTier(plan, "staffExtras");
  // Until the plan is read, the controls a plan may lock stay hidden (Dec 15: they flashed on a locked tier).
  const planLoading = plan === undefined;
  const ringOpen = !planLoading && ringLock === null;
  // A page without on-site orders has no tables: no table count and no waiter sections (the cashier answers every order).
  const tables = useTakesTableOrders(businessId, pageId);
  const sections = !planLoading && staffLock === null && tables !== false;
  // A plan with one phone, and it is connected: nothing here says how to connect another.
  const onePhone = ringOpen && staffLock !== null && (devices?.length ?? 0) >= 1;

  // Worker codes become readable sentences; anything else keeps its own message.
  function errorText(e: unknown) {
    const code = pagerErrorCode(e);
    if (code === "pager_not_configured") return t.notConfigured;
    if (code === "ring_failed") return t.ringFailed;
    if (code === "staff_unavailable") return t.ringUnavailable;
    if (code === "tables_out_of_range") return sectionCopy(locale).tablesOutOfRange(tableCount);
    if (code === "tables_invalid") return sectionCopy(locale).tablesInvalid;
    const known: Record<string, string> = { pager_branch_pages: t.branchPages, pager_edit_access: t.editAccess, pager_worker_failed: t.workerFailed, pager_subscription_incomplete: t.subscriptionIncomplete, pager_permission_denied: t.permissionDenied, pager_push_unavailable: t.pushUnavailable };
    if (code && known[code]) return known[code];
    return asError(e).message;
  }
  async function fetchDevices() {
    try {
      const result = await listPagerDevices(businessId, pageId);
      setDevices(result.devices);
      setLost(result.lost);
      // asked of this browser only, so a phone that lost its push subscription does not look connected
      setNoPush(result.devices.some((device) => device.thisDevice) && !(await thisPhoneHasPush()));
      setTableCount(result.tableCount);
      setRingRemote(result.counterRingRemote);
      setLoadError(null);
    } catch (e) {
      setLoadError(asError(e));
    }
  }
  async function reload() {
    setLoading(true);
    await fetchDevices();
    setLoading(false);
  }
  useEffect(() => {
    setSupport(pagerSupport());
    setDevices(null);
    void reload();
  }, [businessId, pageId]);
  // Arriving again (the menu, or "Connect" on the orders window) starts on the phones.
  useEffect(() => { if (!phoneId) setTab("phones"); }, [location.key]);
  // Move focus to each action's result so keyboard and screen reader users hear it.
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);
  const phoneIndex = devices?.findIndex((device) => device.id === phoneId) ?? -1;
  const phone = phoneIndex >= 0 ? devices![phoneIndex]! : null;
  useEffect(() => {
    setPhoneError(null);
    settled.current = false;
    if (phone) { lastPhone.current = phone.id; headingRef.current?.focus(); return; }
    if (lastPhone.current) document.getElementById(`phone-row-${lastPhone.current}`)?.focus();
    lastPhone.current = null;
  }, [phone?.id]);

  const openPhone = (id: string) => { setNotice(null); navigate({ pathname: location.pathname, search: location.search }, { state: { phone: id } }); };
  const closePhone = () => navigate(-1);

  /** Between the list and a phone the settings stay on screen, so only the phone's own typing can be lost. */
  function unsaved(to?: string) {
    const staying = to?.startsWith(`${location.pathname}#`) === true;
    if (!settled.current && typedIn('[data-testid="phone-view"][data-busy]')) return true;
    return !staying && typedIn('[data-page="owner-pager-devices"] form[data-busy]');
  }

  /** The + button reaches connect and the test ring from a phone's view or the other tab: show the phones, where they answer. */
  function showPhones() {
    if (phoneId) closePhone();
    setTab("phones");
  }
  async function connect() {
    showPhones();
    setBusy("connect");
    setNotice(null);
    try {
      await connectThisDevice(businessId, pageId);
      setNotice({ text: t.connected, error: false });
      // Orders start being saved on this phone now (order history), so ask the phone to keep that storage.
      void import("../order-history/safety").then((safety) => safety.keepOnPhone()).catch(() => undefined);
    } catch (e) {
      setNotice({ text: errorText(e), error: true });
    } finally {
      setSupport(pagerSupport());
      await fetchDevices();
      setBusy(null);
    }
  }
  async function confirmRemove() {
    const target = pendingRemove;
    if (!target) return;
    setBusy("remove");
    setNotice(null);
    setPhoneError(null);
    try {
      await removePagerDevice(businessId, pageId, target.id);
      if (target.id === phoneId) { settled.current = true; closePhone(); }
      setNotice({ text: t.removed, error: false });
    } catch (e) {
      setPhoneError(errorText(e));
    } finally {
      setPendingRemove(null);
      await fetchDevices();
      setBusy(null);
    }
  }
  async function changeTableCount(value: number | null) {
    setBusy("tables");
    setTablesNotice(null);
    setTablesState("saving");
    try {
      const result = await saveTableCount(businessId, pageId, value);
      setTablesNotice({ text: sectionCopy(locale).savedCount(value, result.clipped), error: false });
      setTablesState("saved");
    } catch (e) {
      setTablesState("failed");
      setTablesNotice({ text: errorText(e), error: true });
    } finally {
      await fetchDevices();
      setBusy(null);
    }
  }
  async function changeDevice(id: string, value: { label: string | null; tables?: string | null }) {
    setBusy("device");
    setNotice(null);
    setPhoneError(null);
    try {
      await savePagerDevice(businessId, pageId, id, value);
      await fetchDevices();
      settled.current = true;
      closePhone();
      setNotice({ text: t.saved, error: false });
    } catch (e) {
      setPhoneError(errorText(e));
    } finally {
      setBusy(null);
    }
  }
  async function sendTestRing() {
    showPhones();
    setBusy("test");
    setNotice(null);
    try {
      const result = await testRing(businessId, pageId);
      setNotice({ text: result.delivered ? t.testSent : t.noneRang, error: false });
    } catch (e) {
      setNotice({ text: errorText(e), error: true });
    } finally {
      setBusy(null);
    }
  }

  const thisDevice = devices?.find((device) => device.thisDevice);
  const thisConnected = thisDevice !== undefined;
  const broken = thisConnected && (support === "denied" || noPush);
  const otherPhone = onePhone && !thisConnected;
  // For the lessons: why this phone cannot connect, and the button only where it can.
  const barrier = support === "ios-needs-home-screen" ? { help: "pager.ios" } : support === "denied" ? { help: "pager.blocked" } : undefined;
  const connectMark = barrier ? undefined : { help: "pager.connect" };
  const supportText: Partial<Record<PagerSupport, string>> = {
    unsupported: t.unsupported,
    "ios-needs-home-screen": t.iosHomeScreen,
    denied: t.denied,
  };
  const line = (id: string): LineState => ({ open: openLine === id, onToggle: () => setOpenLine(openLine === id ? null : id) });
  const tabs: Array<{ id: Tab; label: string; help?: string }> = [{ id: "phones", label: devices ? `${t.phonesTab} · ${devices.length}` : t.phonesTab, ...(tab === "settings" ? { help: "pager.tab-phones" } : {}) },
    { id: "settings", label: t.settingsTab, help: "pager.tab-settings" }];
  const onTabKeys = (event: KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const next: Tab = tab === "phones" ? "settings" : "phones";
    event.preventDefault();
    setTab(next);
    document.getElementById(`pager-tab-${next}`)?.focus();
  };
  const said = notice && (
    <p ref={noticeRef} tabIndex={-1} role={notice.error ? "alert" : "status"} className={`text-sm ${notice.error ? "text-destructive" : ""}`}>
      {notice.text}
    </p>
  );

  function renderPhones() {
    if (loading && devices === null) return <LoadingState label={t.loading} />;
    if (devices === null) {
      return loadError ? (
        <ErrorState
          error={{ code: "pager_devices_unavailable", message: errorText(loadError) || t.loadFailed }}
          onRetry={() => void reload()}
        />
      ) : null;
    }
    return (
      <div className="grid gap-3">
        {loadError && (
          <p role="alert" className="text-sm text-destructive">
            {errorText(loadError)}
          </p>
        )}
        {devices.length === 0 ? (
          <div className="grid gap-1 py-6 text-center" data-testid="no-phones">
            <p className="font-medium">{t.emptyTitle}</p>
            <p className="text-sm text-muted-foreground">{t.emptyBody}</p>
          </div>
        ) : <>
          <ul className="grid">
            {devices.map((device, index) => (
              <PhoneRow key={device.id} locale={locale} device={device} index={index} sections={sections}
                quiet={ringLock !== null || device.quiet === true} onOpen={() => openPhone(device.id)} />
            ))}
          </ul>
          {ringOpen && <RingNote locale={locale} devices={tables === false ? devices.map((device) => ({ ...device, tables: null })) : devices}
            tableCount={tableCount} oneOnly={staffLock !== null} />}
          {ringOpen && <Button type="button" variant="link" className="h-11 justify-self-start px-0" disabled={busy !== null}
            data-quick-action="test-ring" data-help="pager.test" onClick={() => void sendTestRing()}>
            {busy === "test" ? t.testing : t.testRing}
          </Button>}
        </>}
      </div>
    );
  }

  return (
    <div data-testid="owner-main" data-page="owner-pager-devices">
      <LeaveGuard locale={locale} unsaved={unsaved} screenOf={phoneScreen} />
      {phone && (
        <PhoneView key={phone.id} locale={locale} pageName={t.title} device={phone} index={phoneIndex} tableCount={tableCount}
          added={formatDate(phone.createdAt, locale)} headingRef={headingRef} error={phoneError} busy={busy !== null}
          note={ringLock !== null || phone.quiet ? sectionCopy(locale).quiet : null}
          canEdit={ringOpen} sections={sections} onBack={closePhone} onRemove={() => setPendingRemove(phone)}
          onSave={(value) => void changeDevice(phone.id, value)} />
      )}
      {/* Kept mounted under a phone's view, so nothing is read again on the way back. */}
      <div hidden={phone !== null}>
        <PageHeader title={t.title} description={onePhone ? t.onePhone : t.description} help={{ topic: "pager", locale }} />
        <div role="tablist" aria-label={t.tabs} data-help="pager.tabs" onKeyDown={onTabKeys} className="mb-4 grid grid-cols-2 gap-2">
          {tabs.map(({ id, label, help }) => (
            <button key={id} type="button" role="tab" id={`pager-tab-${id}`} aria-selected={tab === id} aria-controls={`pager-panel-${id}`}
              tabIndex={tab === id ? 0 : -1} data-help={help} onClick={() => setTab(id)}
              className={cn("min-h-12 rounded-lg px-2 text-sm font-medium transition-transform active:scale-[0.98]",
                tab === id ? "bg-primary text-primary-foreground" : "bg-muted text-foreground")}>{label}</button>
          ))}
        </div>

        <div role="tabpanel" id="pager-panel-phones" aria-labelledby="pager-tab-phones" hidden={tab !== "phones"} className="grid gap-4">
          {!planLoading && staffLock !== null && <KeepWithinPlan businessId={businessId} pageId={pageId} locale={locale} onDone={() => void fetchDevices()} />}
          <div data-help="tour.pager.devices">{renderPhones()}</div>
          {/* A cashier phone is in this list only once its alerts are on; all of them are under Loyalty, Staff. */}
          {ringOpen && devices !== null && <p className={cn("text-sm text-muted-foreground", !devices.length && "text-center")}>
            {t.cashierShows}{" "}
            <Link to={pathFor(businessId, pageId, "loyalty")} state={{ tab: "staff" }} className={cn(textLink, "align-middle")}>{t.cashierAll}</Link>
          </p>}
          {said}
          <div className="grid gap-2">
            {!otherPhone && support && supportText[support] && (
              <p className="text-sm" data-help={barrier?.help}>{supportText[support]}</p>
            )}
            {/* A plan that rings no phone, or not this one, comes first: allowing notifications would not change it. */}
            {ringLock !== null ? null
              : thisDevice?.quiet ? <p data-help="pager.connected" className="text-center text-sm text-muted-foreground">{t.connectedQuiet}</p>
              : broken ? <p role="alert" className="text-sm text-destructive">{t.willNotRing}</p>
              : thisConnected ? <p data-help="pager.connected" className="text-center text-sm text-muted-foreground">{t.ringsHere}</p>
              : lost && !otherPhone ? <p role="alert" className="text-sm text-destructive">{t.lost}</p> : null}
            {planLoading ? null : ringLock !== null ? <FeatureLock feature="cashierRing" tier={ringLock} locale={locale} />
              : otherPhone && staffLock !== null ? <div data-help="pager.one-phone"><FeatureLock feature="staffExtras" tier={staffLock} locale={locale} /></div>
              : (
                // Once connected, the button stays for a reconnect (new permission, new phone setup) but reads as the quiet choice.
                <Button
                  type="button"
                  size="touch-lg"
                  variant={thisConnected && !broken ? "ghost" : "default"}
                  className="relative w-full text-base"
                  data-quick-action="connect-device"
                  data-help={connectMark?.help}
                  onClick={() => { tap(); void connect(); }}
                  disabled={support !== "ok" || busy !== null}
                >
                  {busy === "connect" ? t.connecting : thisConnected ? t.connectAgain : t.connect}
                  <TapHit />
                </Button>
              )}
          </div>
          {/* only on a page that runs in-store (its phones were read); the line itself shows only where a waiter page exists */}
          {devices !== null && <WaiterLink businessId={businessId} pageId={pageId} locale={locale} {...line("waiter")} />}
        </div>

        <div role="tabpanel" id="pager-panel-settings" aria-labelledby="pager-tab-settings" hidden={tab !== "settings"} className="grid gap-4">
          {!planLoading && ringLock !== null && <FeatureLock feature="cashierRing" tier={ringLock} locale={locale} />}
          {tables === false && <span className="sr-only" data-help="pager.no-tables" />}
          <div className="border-t empty:hidden">
            <OrderStopsCard locale={locale} source={ownerStopsSource(businessId, pageId)} publishHref={pathFor(businessId, pageId, "pages")}
              frame={(_title, value, children, note) => <SettingLine id="stops" name={t.stopOrders} value={value} note={note} {...line("stops")}>{children}</SettingLine>} />
            {ringOpen && <SettingLine id="counter" name={ringCopy[locale].title} value={ring.wanted ? t.counterOn : t.counterOff} data-help="pager.line-counter" {...line("counter")}>
              <div className="grid gap-4">
                <CounterRingCard locale={locale} connected={thisConnected} />
                <CounterOrdersChoice locale={locale} ringRemote={ringRemote} onSave={async (value) => {
                  try { await saveCounterRingRemote(businessId, pageId, value); setRingRemote(value); return true; } catch { return false; }
                }} />
              </div>
            </SettingLine>}
            {ringOpen && tables === true && <SettingLine id="tables" name={sectionCopy(locale).tables} value={tableCount ?? t.noLimit} data-help="pager.line-tables" {...line("tables")}>
              <div className="grid gap-2">
                <TableCountForm locale={locale} tableCount={tableCount} busy={busy === "tables"} state={tablesState} onSave={changeTableCount} />
                {tablesNotice && <p role={tablesNotice.error ? "alert" : "status"} className={`text-sm ${tablesNotice.error ? "text-destructive" : ""}`}>{tablesNotice.text}</p>}
              </div>
            </SettingLine>}
            {ringOpen && <ReadyBufferChoice locale={locale} businessId={businessId} pageId={pageId} line={line("ready")} />}
            {ringOpen && staffLock === null && <>
              <LateMinutesChoice locale={locale} businessId={businessId} pageId={pageId} line={line("late")} />
              <OrderLimitsChoice locale={locale} businessId={businessId} pageId={pageId} line={line("limits")} />
            </>}
          </div>
          {ringOpen && staffLock !== null && <FeatureLock feature="staffExtras" tier={staffLock} locale={locale} />}
        </div>
        {/* The + button's "Counter mode" opens its line on the other tab. */}
        {ringOpen && <button type="button" hidden data-quick-action="counter-mode" onClick={() => { setTab("settings"); setOpenLine("counter"); }} />}
      </div>
      <AlertDialog
        open={pendingRemove !== null}
        onOpenChange={(open) => {
          if (!open && busy === null) setPendingRemove(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.removeTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.removeBody}{devices?.length === 1 ? ` ${t.removeLast}` : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy !== null}>{t.keep}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy !== null}
              onClick={(event) => {
                event.preventDefault();
                void confirmRemove();
              }}
            >
              {t.confirmRemove}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

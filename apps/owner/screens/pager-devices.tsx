// Owner route screen for the pager devices of a page that runs in-store (a branch, or the main page with no branches): connect this browser, list, remove, and test ring;
// below tier 4, when over the plan, it also shows the "Choose what to keep" card (../keep-within-plan.tsx).
// Owns the pager device screen state and copy only; browser support checks and device API calls live in ../pager-devices.ts.
import { useEffect, useRef, useState } from "react";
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
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";
import { asError, pathFor, PageHeader, Frame } from "../ui";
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
  type PagerDevice,
  type PagerSupport,
} from "../pager-devices";
import { DeviceSection, SectionNote, TableCountForm, sectionCopy } from "./pager-sections";
import type { ContextProps } from "../types";
import { CounterRingCard } from "../counter-ring/counter-ring-card";
import { CounterOrdersChoice } from "../counter-ring/counter-orders-choice";
import { LateMinutesChoice } from "../counter-ring/late-minutes-choice";
import { ReadyBufferChoice } from "../counter-ring/ready-buffer-choice";
import { OrderLimitsChoice } from "../counter-ring/order-limits-choice";
import { FeatureLock, lockedTier, usePlanFeatures } from "../plan-features";
import { ringCopy } from "../counter-ring/copy";
import { KeepWithinPlan } from "../keep-within-plan";
import { useTakesTableOrders } from "../table-orders";
import { OrderStopsCard } from "../order-stops/order-stops-card";
import { ownerStopsSource } from "../order-stops/sources";
import { arCount } from "@/apps/shared/plural";

type Notice = { text: string; error: boolean };
type Busy = "connect" | "remove" | "test" | "tables" | "device" | null;

const en = {
  title: "Pager devices",
  description:
    "Waiters have no login. Connect each waiter's phone once; it keeps ringing after they log out.",
  thisBrowser: "This browser",
  unsupported:
    "This browser cannot receive pager alerts, so it cannot be a pager device. Use a current Chrome, Edge, Firefox or Safari.",
  iosHomeScreen:
    "On iPhone or iPad, tap Share, then Add to Home Screen. Open the added app and connect it there.",
  denied:
    "Notifications are blocked for this site. Allow notifications in the browser's site settings, then reload this page.",
  connect: "Connect this device",
  connectAgain: "Connect again",
  connecting: "Connecting…",
  connected: "This device is connected.",
  ringsHere: "This device is connected and rings for new orders.",
  devices: "Connected devices",
  thisDevice: "This device",
  added: "Added",
  remove: "Remove",
  removeTitle: "Remove this device?",
  removeBody:
    "It will stop ringing for pager alerts. The waiter can connect it again later.",
  keep: "Keep device",
  confirmRemove: "Remove device",
  removed: "Device removed.",
  emptyTitle: "No devices connected",
  emptyBody: "Connect a waiter's phone with the button above.",
  testRing: "Send test ring",
  testing: "Sending…",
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
};

const copy: Record<"en" | "ar", typeof en> = {
  en,
  ar: {
    title: "أجهزة الاستدعاء",
    description:
      "لا يملك النوادل تسجيل دخول. اربط هاتف كل نادل مرة واحدة؛ سيستمر الجرس في العمل بعد تسجيل خروجه.",
    thisBrowser: "هذا المتصفح",
    unsupported:
      "هذا المتصفح لا يستقبل تنبيهات الاستدعاء، لذلك لا يمكن أن يكون جهاز استدعاء. استخدم أحدث إصدار من Chrome أو Edge أو Firefox أو Safari.",
    iosHomeScreen:
      "على iPhone أو iPad، اضغط مشاركة ثم إضافة إلى الشاشة الرئيسية. افتح التطبيق المضاف واربط الجهاز من هناك.",
    denied:
      "الإشعارات محظورة لهذا الموقع. اسمح بالإشعارات من إعدادات الموقع في المتصفح، ثم أعد تحميل الصفحة.",
    connect: "ربط هذا الجهاز",
    connectAgain: "ربط مرة أخرى",
    connecting: "جار الربط…",
    connected: "تم ربط هذا الجهاز.",
    ringsHere: "هذا الجهاز مرتبط ويرن عند وصول طلب جديد.",
    devices: "الأجهزة المرتبطة",
    thisDevice: "هذا الجهاز",
    added: "أضيف في",
    remove: "إزالة",
    removeTitle: "إزالة هذا الجهاز؟",
    removeBody:
      "سيتوقف الجهاز عن استقبال تنبيهات الاستدعاء. يمكن للنادل ربطه مرة أخرى لاحقاً.",
    keep: "الاحتفاظ بالجهاز",
    confirmRemove: "إزالة الجهاز",
    removed: "تمت إزالة الجهاز.",
    emptyTitle: "لا توجد أجهزة مرتبطة",
    emptyBody: "اربط هاتف نادل باستخدام الزر أعلاه.",
    testRing: "إرسال جرس تجريبي",
    testing: "جار الإرسال…",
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
  },
};

function formatDate(value: string, locale: "en" | "ar") {
  return new Date(value).toLocaleString(locale === "en" ? "en-GB" : "ar", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function ringResult(delivered: number, locale: "en" | "ar") {
  if (locale === "en") {
    if (delivered === 0) return "No devices connected.";
    return `Rang ${delivered} ${delivered === 1 ? "device" : "devices"}.`;
  }
  if (delivered === 0) return "لا توجد أجهزة مرتبطة.";
  return `رنّ ${arCount(delivered, ["جهاز واحد", "جهازان", "أجهزة", "جهازًا"])}.`;
}

export default function PagerDevices({ businessId, pageId, locale }: ContextProps) {
  const t = copy[locale];
  const [support, setSupport] = useState<PagerSupport | null>(null);
  const [devices, setDevices] = useState<PagerDevice[] | null>(null);
  const [tableCount, setTableCount] = useState<number | null>(null);
  const [ringRemote, setRingRemote] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Busy>(null);
  // For the lessons: what saving the number of tables last did.
  const [tablesState, setTablesState] = useState("idle");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pendingRemove, setPendingRemove] = useState<PagerDevice | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  // Live orders, the ring and the number of tables come with tier 3; a second phone, waiter sections, late orders and order limits with tier 4.
  const plan = usePlanFeatures(businessId);
  const ringLock = lockedTier(plan, "cashierRing");
  const staffLock = lockedTier(plan, "staffExtras");
  // Until the plan is read, the controls a plan may lock stay hidden (Dec 15: they flashed on a locked tier).
  const planLoading = plan === undefined;
  // A page without on-site orders has no tables: no table count and no waiter sections (the cashier answers every order).
  const tables = useTakesTableOrders(businessId, pageId);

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
  // Move focus to each action's result so keyboard and screen reader users hear it.
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  async function connect() {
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
    try {
      await removePagerDevice(businessId, pageId, target.id);
      setNotice({ text: t.removed, error: false });
    } catch (e) {
      setNotice({ text: errorText(e), error: true });
    } finally {
      setPendingRemove(null);
      await fetchDevices();
      setBusy(null);
    }
  }
  async function changeTableCount(value: number | null) {
    setBusy("tables");
    setNotice(null);
    setTablesState("saving");
    try {
      const result = await saveTableCount(businessId, pageId, value);
      setNotice({ text: sectionCopy(locale).savedCount(value, result.clipped), error: false });
      setTablesState("saved");
    } catch (e) {
      setTablesState("failed");
      setNotice({ text: errorText(e), error: true });
    } finally {
      await fetchDevices();
      setBusy(null);
    }
  }
  async function changeDevice(id: string, value: { label: string | null; tables?: string | null }) {
    setBusy("device");
    setNotice(null);
    try {
      await savePagerDevice(businessId, pageId, id, value);
      await fetchDevices();
      return true;
    } catch (e) {
      setNotice({ text: errorText(e), error: true });
      return false;
    } finally {
      setBusy(null);
    }
  }
  async function sendTestRing() {
    setBusy("test");
    setNotice(null);
    try {
      const result = await testRing(businessId, pageId);
      setNotice({ text: ringResult(result.delivered, locale), error: false });
    } catch (e) {
      setNotice({ text: errorText(e), error: true });
    } finally {
      setBusy(null);
    }
  }

  const thisConnected = devices?.some((device) => device.thisDevice) ?? false;
  // For the lessons: why this phone cannot connect, and the button only where it can.
  const barrier = support === "ios-needs-home-screen" ? { help: "pager.ios" } : support === "denied" ? { help: "pager.blocked" } : undefined;
  const connectMark = barrier ? undefined : { help: "pager.connect" };
  const supportText: Partial<Record<PagerSupport, string>> = {
    unsupported: t.unsupported,
    "ios-needs-home-screen": t.iosHomeScreen,
    denied: t.denied,
  };

  function renderDevices() {
    if (loading && devices === null) return <LoadingState label={t.loading} />;
    if (devices === null) {
      return loadError ? (
        <ErrorState
          error={{ code: "pager_devices_unavailable", message: errorText(loadError) || t.loadFailed }}
          onRetry={() => void reload()}
        />
      ) : null;
    }
    if (devices.length === 0) {
      return <EmptyState title={t.emptyTitle} description={t.emptyBody} />;
    }
    return (
      <div className="grid gap-2">
        {loadError && (
          <p role="alert" className="text-sm text-destructive">
            {errorText(loadError)}
          </p>
        )}
        <ul className="grid">
          {devices.map((device, index) => {
            const addedOn = `${t.added} ${formatDate(device.createdAt, locale)}`;
            return (
              <li
                key={device.id}
                className="flex flex-wrap items-start justify-between gap-3 border-b py-3 last:border-b-0"
              >
                <div className="grid min-w-0 flex-1 gap-1">
                  <DeviceSection locale={locale} device={device} index={index} tableCount={tableCount} busy={busy !== null}
                    canEdit={!planLoading && ringLock === null} sections={staffLock === null && tables !== false}
                    onSave={(value) => changeDevice(device.id, value)} />
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{addedOn}</span>
                    {device.thisDevice && (
                      <Badge variant="secondary">{t.thisDevice}</Badge>
                    )}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy !== null}
                  aria-label={`${t.remove}: ${addedOn}`}
                  onClick={() => setPendingRemove(device)}
                >
                  {t.remove}
                </Button>
              </li>
            );
          })}
        </ul>
        {tables !== false && !planLoading && staffLock === null && <SectionNote locale={locale} devices={devices} tableCount={tableCount} />}
      </div>
    );
  }

  return (
    <div data-testid="owner-main" data-page="owner-pager-devices">
      <PageHeader title={t.title} description={t.description} help={{ topic: "pager", locale }} />
      {notice && (
        <p
          ref={noticeRef}
          tabIndex={-1}
          role={notice.error ? "alert" : "status"}
          className={`mb-3 text-sm ${notice.error ? "text-destructive" : ""}`}
        >
          {notice.text}
        </p>
      )}
      <div className="grid gap-4">
        <OrderStopsCard locale={locale} source={ownerStopsSource(businessId, pageId)} publishHref={pathFor(businessId, pageId, "pages")} />
        {!planLoading && staffLock !== null && <KeepWithinPlan businessId={businessId} pageId={pageId} locale={locale} onDone={() => void fetchDevices()} />}
        <Frame title={t.thisBrowser}>
          <div className="grid justify-items-start gap-3">
            {support && supportText[support] && (
              <p className="text-sm" data-help={barrier?.help}>{supportText[support]}</p>
            )}
            {thisConnected && <p data-help="pager.connected" className="text-sm font-medium">{t.ringsHere}</p>}
            {planLoading ? null : ringLock !== null ? <FeatureLock feature="cashierRing" tier={ringLock} locale={locale} />
              : staffLock !== null && !thisConnected && (devices?.length ?? 0) >= 1 ? <FeatureLock feature="staffExtras" tier={staffLock} locale={locale} />
              : <>
            {/* Once connected, the button stays for a reconnect (new permission, new phone setup) but reads as the quiet choice. */}
            <Button
              type="button"
              variant={thisConnected ? "outline" : "default"}
              className="relative"
              data-quick-action="connect-device"
              data-help={connectMark?.help}
              onClick={() => { tap(); void connect(); }}
              disabled={support !== "ok" || busy !== null}
            >
              {busy === "connect" ? t.connecting : thisConnected ? t.connectAgain : t.connect}
              <TapHit />
            </Button>
            </>}
          </div>
        </Frame>
        {!planLoading && ringLock === null && <Frame title={ringCopy[locale].title}>
          <div className="grid gap-4" data-quick-action="counter-mode">
            <CounterRingCard locale={locale} connected={thisConnected} />
            <CounterOrdersChoice locale={locale} ringRemote={ringRemote} onSave={async (value) => {
              try { await saveCounterRingRemote(businessId, pageId, value); setRingRemote(value); return true; } catch { return false; }
            }} />
            <ReadyBufferChoice locale={locale} businessId={businessId} pageId={pageId} />
            {staffLock !== null ? <FeatureLock feature="staffExtras" tier={staffLock} locale={locale} /> : <>
              <LateMinutesChoice locale={locale} businessId={businessId} pageId={pageId} />
              <OrderLimitsChoice locale={locale} businessId={businessId} pageId={pageId} />
            </>}
          </div>
        </Frame>}
        {tables === true && <Frame title={sectionCopy(locale).tables}>
          {planLoading ? null : ringLock !== null ? <FeatureLock feature="cashierRing" tier={ringLock} locale={locale} />
            : <TableCountForm locale={locale} tableCount={tableCount} busy={busy === "tables"} state={tablesState} onSave={changeTableCount} />}
        </Frame>}
        <Frame
          title={t.devices}
          action={!planLoading && ringLock === null &&
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null || devices === null}
              data-quick-action="test-ring"
              data-help="pager.test"
              onClick={() => void sendTestRing()}
            >
              {busy === "test" ? t.testing : t.testRing}
            </Button>
          }
        >
          <div data-help="tour.pager.devices">{renderDevices()}</div>
        </Frame>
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
            <AlertDialogDescription>{t.removeBody}</AlertDialogDescription>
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

// Owns owner workspace navigation and route composition.
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { BellRing, Building2, CircleHelp, Stamp, CalendarClock, ChartNoAxesCombined, FileText, Globe2, Image, LayoutDashboard, MapPin, Package, QrCode, ReceiptText, Settings, Shield, Users, Wifi, type LucideIcon } from "lucide-react";
import { AppShell } from "@/apps/shared/app-shell";
import { EmptyState, LoadingState } from "@/apps/shared/data-state";
import { LocaleProvider } from "@/apps/shared/locale";
import { ErrorBoundary, ScreenBoundary } from "@/apps/shared/screen-error";
import type { NavigationGroup } from "@/apps/shared/types";
import type { PaletteAction } from "@/apps/shared/action-palette";
import { Button } from "@/apps/shared/components/ui/button";
import { ownerPath, ownerRequest, ownerRequestErrorCode } from "./api";
import { labels, pathFor, asError, LocalDemoOwnerNotice } from "./ui";
import type { DiscoveryBusiness } from "./types";
import { readPagerOrder, usePagerOpenMessages } from "./screens/pager-order";
import { OrderPage } from "./screens/order-page";
import { readConfirm, type ConfirmReply } from "./screens/order-stamp";
import { madeCalls } from "./screens/order-made";
import { readOrderStamp, type OrderStampAnswer } from "./screens/guest-card-share";
import { QuickActions, SCREEN_END_ROOM } from "./quick-actions";
import { AppUpdateBanner } from "./app-update";
import { BusinessSwitcher, businessSwitcherTrigger } from "./business-switcher";
import { isCounterPhone } from "./counter-mode";
import { useCounterRingWanted } from "./counter-ring/flag";
import { contactName, contactUrl } from "./contact";
import { onOwnerSignedOut } from "./session";
import { HelpLauncher } from "./help/launcher";
import { whenIdleAfterLoad } from "@/apps/shared/when-idle";
// A phone in cashier mode loads only this screen (and never the rest of the owner app).
// Shown in place of everything when the Worker says this phone is signed out.
const OwnerSignIn = lazy(() => import("./screens/sign-in"));
const MadeOrders = lazy(() => import("./order-history/made-orders"));
const UnrungOrders = lazy(() => import("./unrung/owner"));
const CashierApp = lazy(() => import("./screens/counter/cashier-app"));
const StaffSetup = lazy(() => import("./screens/counter/staff-setup"));
const LoyaltySettings = lazy(() => import("./screens/loyalty"));
const AccessLanding = lazy(() => import("./screens/access").then((m) => ({ default: m.AccessLanding })));
const InvitationBlocked = lazy(() => import("./screens/access").then((m) => ({ default: m.InvitationBlocked })));
const Overview = lazy(() => import("./screens/overview"));
const Onboarding = lazy(() => import("./screens/onboarding/onboarding-screen"));
const ShareScreen = lazy(() => import("./screens/share/share-screen"));
const LiveEditor = lazy(() => import("./screens/live-editor/live-editor-screen"));
const Catalog = lazy(() => import("./screens/catalog"));
const Schedules = lazy(() => import("./screens/schedules"));
const Media = lazy(() => import("./screens/media"));
const Analytics = lazy(() => import("./screens/analytics"));
const Leads = lazy(() => import("./screens/leads"));
const WifiSettings = lazy(() => import("./screens/wifi"));
const PagerDevices = lazy(() => import("./screens/pager-devices"));
const OrderHistory = lazy(() => import("./screens/order-history"));
// The once-a-day "download your orders" bar; loaded after first paint, on pager pages only.
const ExportReminder = lazy(() => import("./order-history/export-reminder"));
const UrlRequests = lazy(() => import("./screens/url-requests"));
const Collaborators = lazy(() => import("./screens/collaborators"));
const Help = lazy(() => import("./screens/help"));
// Counter mode (looping ring for new orders, counter-ring/) loads only on a phone that turned it on.
const CounterRingHost = lazy(() => import("./counter-ring/counter-ring-host"));
const OwnerPlanUsage = lazy(() => import("./plan-usage").then((m) => ({ default: m.OwnerPlanUsage })));
export { parseCatalogPriceMinor, validateOwnerCatalog } from "./screens/catalog";

/** On the main page of a business with branches, orders, stamps and order phones belong to each branch (operating-pages.ts):
 * those screens say so instead of the server's "couldn't be found" (job 7). */
export function BranchOnlyNote({ locale }: { locale: "en" | "ar" }) {
  return (
    <div data-testid="owner-main" data-page="owner-branch-only">
      <EmptyState
        title={locale === "en" ? "This is set up for each branch" : "يُضبط هذا لكل فرع"}
        description={locale === "en"
          ? "Orders, loyalty stamps and order phones run at each branch. Switch to a branch at the top of the screen."
          : "الطلبات وأختام الولاء وهواتف الطلبات تعمل في كل فرع. انتقل إلى فرع من أعلى الشاشة."}
      />
    </div>
  );
}

export function navGroups(
  businessId: string,
  pageId: string,
  locale: "en" | "ar",
  showPagerDevices: boolean,
): NavigationGroup[] {
  const text = labels[locale];
  // Daily counter work comes first, in its own group, on a page that takes orders: a busy cashier finds it at the top.
  const orders: Array<[string, Array<[string, string, LucideIcon]>]> = showPagerDevices
    ? [[locale === "en" ? "Orders" : "الطلبات", [
      ["order-history", locale === "en" ? "Order history" : "سجل الطلبات", ReceiptText],
      ["loyalty", locale === "en" ? "Loyalty stamps" : "أختام الولاء", Stamp],
      ["pager-devices", locale === "en" ? "Pager devices" : "أجهزة الاستدعاء", BellRing],
    ]]]
    : [];
  const groups: Array<[string, Array<[string, string, LucideIcon]>]> = [
    ...orders,
    [text.groups[0], [["overview", text.overview, LayoutDashboard], ["share", locale === "en" ? "Share & QR code" : "المشاركة ورمز QR", QrCode], ["help", locale === "en" ? "How to use" : "طريقة الاستخدام", CircleHelp]]],
    [
      text.groups[1],
      [
        ["pages", text.pages, FileText],
        ["catalog", text.catalog, Package],
        ["schedules", text.schedules, CalendarClock],
        ["media", text.media, Image],
      ],
    ],
    [
      text.groups[2],
      [
        ["analytics", text.analytics, ChartNoAxesCombined],
        ["leads", text.leads, Users],
        ["wifi", text.wifi, Wifi],
      ],
    ],
    [
      text.groups[3],
      [
        ["requests", text.requests, Globe2],
        ["collaborators", text.collaborators, Shield],
        ["usage", text.usage, Settings],
      ],
    ],
  ];
  return groups.map(([label, items], group) => ({
    id: `group-${group}`,
    label,
    items: items.map(([id, itemLabel, icon]) => ({
      id,
      label: itemLabel,
      href: pathFor(businessId, pageId, id),
      icon,
    })),
  }));
}

/** One palette action per menu item, so the action menu and the side menu never drift apart. */
export function paletteFromNavigation(groups: NavigationGroup[], go: (href: string) => void): PaletteAction[] {
  return groups.flatMap((group) => group.items.map((item) => {
    const Icon = item.icon;
    return { id: item.id, group: group.label, label: item.label, icon: Icon ? <Icon aria-hidden="true" /> : undefined, onSelect: () => go(item.href) };
  }));
}

/** The owner's chosen language, kept on this device so a reload keeps it (browser re-check 2026-12-21: the app went back to English after a reload). */
const LOCALE_KEY = "nextap.owner.locale";
const savedLocale = (): "en" | "ar" => { try { return window.localStorage.getItem(LOCALE_KEY) === "ar" ? "ar" : "en"; } catch { return "en"; } };

export function OwnerApplication() {
  const [locale, setLocaleState] = useState<"en" | "ar">(savedLocale);
  const setLocale = useCallback((next: "en" | "ar") => { setLocaleState(next); try { window.localStorage.setItem(LOCALE_KEY, next); } catch { /* private mode: this visit only */ } }, []);
  const [counterPhone, setCounterPhoneOn] = useState(isCounterPhone);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const leaveCounter = useCallback(() => { setCounterPhoneOn(false); navigate("/owner/", { replace: true }); }, [navigate]);
  usePagerOpenMessages();
  const counterRing = useCounterRingWanted();
  const [signedOut, setSignedOut] = useState(false);
  useEffect(() => onOwnerSignedOut(() => setSignedOut(true)), []);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);
  return (
    <LocaleProvider locale={locale}>
      <AppUpdateBanner locale={locale} />
      {/* Counter mode's looping ring sits above both the owner app and cashier mode. */}
      {counterRing && <ScreenBoundary ordersWaiting><Suspense fallback={null}><CounterRingHost locale={locale} /></Suspense></ScreenBoundary>}
      {/* Catches what has no nearer boundary, so the page is never left blank. */}
      <ScreenBoundary resetKey={pathname} ordersWaiting={counterPhone && !signedOut}>
      {signedOut ? (
        <Suspense fallback={<LoadingState />}>
          <OwnerSignIn locale={locale} setLocale={setLocale} onSignedIn={() => window.location.reload()} />
        </Suspense>
      ) : counterPhone ? (
        <Suspense fallback={<LoadingState />}>
          <CashierApp locale={locale} setLocale={setLocale} onLeave={leaveCounter} />
        </Suspense>
      ) : (
      <Routes>
        {/* The setup wizard is a full-screen flow of its own, outside the workspace shell. */}
        <Route path="/owner/businesses/:businessId/pages/:pageId/setup" element={<Suspense fallback={<LoadingState />}><Onboarding locale={locale} setLocale={setLocale} /></Suspense>} />
        <Route
          path="/owner/businesses/:businessId/pages/:pageId/*"
          element={<OwnerWorkspace locale={locale} setLocale={setLocale} />}
        />
        <Route path="/owner/staff" element={<Suspense fallback={<LoadingState />}><StaffSetup locale={locale} /></Suspense>} />
        <Route
          path="/owner/invitations/:token"
          element={<Suspense fallback={<LoadingState />}><InvitationBlocked locale={locale} /></Suspense>}
        />
        <Route
          path="*"
          element={<Suspense fallback={<LoadingState />}><AccessLanding locale={locale} setLocale={setLocale} /></Suspense>}
        />
      </Routes>
      )}
      </ScreenBoundary>
    </LocaleProvider>
  );
}

function OwnerWorkspace({
  locale,
  setLocale,
}: {
  locale: "en" | "ar";
  setLocale: (v: "en" | "ar") => void;
}) {
  const { businessId = "", pageId = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const t = labels[locale];
  const [discovery, setDiscovery] = useState<DiscoveryBusiness[]>([]);
  const [isLocalDemoOwner, setIsLocalDemoOwner] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<Error | null>(null);
  const activeBusiness = discovery.find(
    (business) => business.businessId === businessId,
  );
  async function loadContextOptions() {
    setDiscoveryError(null);
    setIsLocalDemoOwner(false);
    try {
      const result = await ownerRequest<{
        businesses: DiscoveryBusiness[];
        isLocalDemoOwner: boolean;
      }>("/owner/discovery");
      if (
        !result ||
        !Array.isArray(result.businesses) ||
        typeof result.isLocalDemoOwner !== "boolean"
      ) {
        throw new Error(
          "The business access service returned an unreadable response.",
        );
      }
      setDiscovery(result.businesses);
      setIsLocalDemoOwner(result.isLocalDemoOwner);
    } catch (error) {
      setDiscoveryError(asError(error));
    }
  }
  // A layout effect runs before the screens' own effects, so their first requests wait for these fences (api.ts).
  useLayoutEffect(() => {
    void loadContextOptions();
  }, []);
  // Pager devices are offered on pages that run in-store: each branch, or the main page of a business with no branches.
  // The screen still reports the backend's refusal if opened directly.
  const activePage = activeBusiness?.pages.find((page) => page.pageId === pageId);
  const runsPager = activePage?.operatesInStore ?? activePage?.pageKind === "branch";
  // Known only once the page list is read, so the note never flashes while it loads.
  const branchOnly = Boolean(activePage) && !runsPager;
  // Ready and Cancel on a confirmed order (screens/order-made.tsx)
  const orderCalls = useMemo(() => madeCalls(ownerPath(businessId, pageId, "/pager/orders"), (path, body) => ownerRequest<unknown>(path, { method: "POST", body: JSON.stringify(body) })
    .then((data) => ({ data }), (error: unknown) => ({ error: ownerRequestErrorCode(error) }))), [businessId, pageId]);
  const navigation = useMemo(
    () => navGroups(businessId, pageId, locale, runsPager),
    [businessId, pageId, locale, runsPager],
  );
  // The action menu is app-wide: every screen in the side menu, with the same names and groups in both languages, and the
  // language switch. Actions for the screen you are on live in the + quick actions menu (quick-actions-menu.tsx).
  const paletteActions = useMemo(() => [...paletteFromNavigation(navigation, navigate),
    { id: "switch-language", group: locale === "en" ? "General" : "عام", label: t.switchLanguage,
      onSelect: () => setLocale(locale === "en" ? "ar" : "en") }],
  [navigation, navigate, locale, t.switchLanguage, setLocale]);
  // The live editor shows the customer page full height; its own bar carries the language toggle.
  const liveEditorRoute = /\/pages\/[^/]+\/pages(?:\/|$)/.test(location.pathname);
  const screenKey = /\/pages\/[^/]+\/([^/]+)/.exec(location.pathname)?.[1] ?? "";
  const [idle, setIdle] = useState(false);
  useEffect(() => whenIdleAfterLoad(() => setIdle(true)), []);
  const showExportReminder = idle && runsPager && !liveEditorRoute && !/\/order-history(?:\/|$)/.test(location.pathname);
  // One order covers the screen; what is under it stays as it was, and out of reach until the order is closed.
  const orderOpen = Boolean(activePage && readPagerOrder(location.hash));
  return (<>
    <div className="contents" inert={orderOpen}>
    <AppShell
      applicationName="NexTap Owner"
      navigation={navigation}
      identity={null}
      actions={paletteActions}
      // The bottom of the side menu opens the same WhatsApp chat as Help's contact button.
      contact={{ href: contactUrl("help", locale), label: contactName[locale] }}
      // The language switch sits in the top bar on every screen (the live editor's own bar carries its own).
      headerEnd={liveEditorRoute ? null : (
        <Button type="button" variant="outline" size="sm" onClick={() => setLocale(locale === "en" ? "ar" : "en")} lang={locale === "en" ? "ar" : "en"}>
          {t.switchLanguage}
        </Button>
      )}
    >
      {isLocalDemoOwner && <LocalDemoOwnerNotice locale={locale} />}
      {/* Orders that rang no phone (unrung/): a window, or its small line at the top while the owner is busy. */}
      {activePage && idle && runsPager && <ScreenBoundary ordersWaiting><Suspense fallback={null}><UnrungOrders key={`${businessId}/${pageId}`} businessId={businessId} pageId={pageId} locale={locale} /></Suspense></ScreenBoundary>}
      {!liveEditorRoute && (
      <div
        className="mb-5 flex flex-wrap items-center justify-between gap-3"
        data-testid="owner-context"
      >
        {/* On a phone the names take their own line and the controls the next, so nothing runs off the screen. */}
        <div className="flex w-full min-w-0 items-center gap-2 text-xs text-muted-foreground sm:w-auto">
          <Building2 aria-hidden="true" className="size-4 shrink-0" />
          {/* Names, not ids: the owner knows their business and page by name. */}
          <span className="truncate">
            {activeBusiness?.name ?? (locale === "en" ? "Business" : "النشاط التجاري")}
          </span>
          <span aria-hidden="true">/</span>
          <MapPin aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">
            {activePage?.title ?? (locale === "en" ? "Page" : "الصفحة")}
          </span>
        </div>
        <div className="flex min-w-0 max-w-full items-center gap-2">
          <BusinessSwitcher
            discovery={discovery}
            businessId={businessId}
            activeName={activeBusiness?.name}
            locale={locale}
            showRetry={discoveryError !== null}
            onRetry={() => void loadContextOptions()}
            placeholder={businessSwitcherTrigger(activeBusiness?.name, locale)}
          />
          {screenKey !== "help" && <QuickActions businessId={businessId} pageId={pageId} locale={locale} runsPager={runsPager} />}
        </div>
      </div>
      )}
      {activePage && idle && runsPager && (screenKey === "overview" || screenKey === "order-history") && <ScreenBoundary ordersWaiting><Suspense fallback={null}><MadeOrders ar={locale === "ar"} pageId={pageId} base={ownerPath(businessId, pageId, "")} calls={orderCalls} /></Suspense></ScreenBoundary>}
      {/* Lessons and page tours (help/); the host loads only when one is asked for or was left midway. */}
      {/* Extras: if one breaks it simply does not show; the screen under it stays. */}
      <ErrorBoundary resetKey={location.pathname} fallback={null}><HelpLauncher businessId={businessId} pageId={pageId} screen={screenKey} locale={locale} /></ErrorBoundary>
      {showExportReminder && <ErrorBoundary resetKey={location.pathname} fallback={null}><Suspense fallback={null}><ExportReminder pageId={pageId} locale={locale} /></Suspense></ErrorBoundary>}
      {/* Not on Wi-Fi setup: its pinned Cancel and Done footer (EditorFooter) sits where the floating button would cover it.
          Not on Help either: it would cover "Show me in the app". Not on Products: it would cover the Sold out switches and
          the bottom button. */}
      {!liveEditorRoute && screenKey !== "wifi" && screenKey !== "help" && screenKey !== "catalog" && <QuickActions businessId={businessId} pageId={pageId} locale={locale} runsPager={runsPager} floating />}
      {/* Keyed by screen so each screen rises in once when it opens (apps/owner/phone.css); the live editor keeps one key.
          On a phone the screen ends with room for the floating quick actions button, so it covers no last line (Dec 15). */}
      <div key={screenKey} className={liveEditorRoute ? undefined : screenKey === "catalog" ? "nx-screen" : `nx-screen ${SCREEN_END_ROOM}`}>
      <ScreenBoundary resetKey={location.pathname} menu>
      <Routes>
        <Route index element={<Navigate to="overview" replace />} />
        <Route
          path="overview"
          element={
            <Suspense fallback={<LoadingState />}><Overview businessId={businessId} pageId={pageId} locale={locale} runsPager={runsPager} /></Suspense>
          }
        />
        <Route
          path="share"
          element={<Suspense fallback={<LoadingState />}><ShareScreen businessId={businessId} pageId={pageId} locale={locale} pages={activeBusiness?.pages ?? []} /></Suspense>}
        />
        <Route
          path="pages/*"
          element={
            <Suspense fallback={<LoadingState />}><LiveEditor
              businessId={businessId}
              pageId={pageId}
              locale={locale}
              onToggleLocale={() => setLocale(locale === "en" ? "ar" : "en")}
            /></Suspense>
          }
        />
        <Route
          path="catalog"
          element={
            <Suspense fallback={<LoadingState />}><Catalog businessId={businessId} pageId={pageId} locale={locale} /></Suspense>
          }
        />
        <Route
          path="schedules"
          element={
            <Suspense fallback={<LoadingState />}><Schedules
              businessId={businessId}
              pageId={pageId}
              locale={locale}
            /></Suspense>
          }
        />
        <Route
          path="media"
          element={
            <Suspense fallback={<LoadingState />}><Media businessId={businessId} pageId={pageId} locale={locale} /></Suspense>
          }
        />
        <Route
          path="analytics"
          element={
            <Suspense fallback={<LoadingState />}><Analytics
              businessId={businessId}
              pageId={pageId}
              locale={locale}
            /></Suspense>
          }
        />
        <Route
          path="leads"
          element={
            <Suspense fallback={<LoadingState />}><Leads businessId={businessId} pageId={pageId} locale={locale} /></Suspense>
          }
        />
        <Route
          path="wifi"
          element={
            <Suspense fallback={<LoadingState />}><WifiSettings
              businessId={businessId}
              pageId={pageId}
              locale={locale}
            /></Suspense>
          }
        />
        <Route
          path="pager-devices"
          element={
            branchOnly ? <BranchOnlyNote locale={locale} /> : <Suspense fallback={<LoadingState />}><PagerDevices
              businessId={businessId}
              pageId={pageId}
              locale={locale}
            /></Suspense>
          }
        />
        <Route
          path="order-history"
          element={branchOnly ? <BranchOnlyNote locale={locale} /> : <Suspense fallback={<LoadingState />}><OrderHistory businessId={businessId} pageId={pageId} locale={locale} /></Suspense>}
        />
        <Route
          path="loyalty"
          element={branchOnly ? <BranchOnlyNote locale={locale} /> : <Suspense fallback={<LoadingState />}><LoyaltySettings businessId={businessId} pageId={pageId} locale={locale} /></Suspense>}
        />
        <Route
          path="requests"
          element={
            <Suspense fallback={<LoadingState />}><UrlRequests
              businessId={businessId}
              pageId={pageId}
              locale={locale}
            /></Suspense>
          }
        />
        <Route
          path="collaborators"
          element={
            <Suspense fallback={<LoadingState />}><Collaborators
              businessId={businessId}
              pageId={pageId}
              locale={locale}
            /></Suspense>
          }
        />
        <Route
          path="usage"
          element={<Suspense fallback={<LoadingState />}><OwnerPlanUsage businessId={businessId} locale={locale} /></Suspense>}
        />
        <Route
          path="help/*"
          // Until the page list answers, Help cannot know whose topics to show; if it fails, it shows without that.
          element={<Suspense fallback={<LoadingState />}><Help businessId={businessId} pageId={pageId} locale={locale} ready={Boolean(activePage) || discoveryError !== null}
            store={activePage ? runsPager : null} role={activeBusiness?.membershipKind ?? null} /></Suspense>}
        />
        {/* A full address: "overview" alone is resolved under the unknown address and loops. */}
        <Route path="*" element={<Navigate to={pathFor(businessId, pageId, "overview")} replace />} />
      </Routes>
      </ScreenBoundary>
      </div>
      {/* Room under the last card so the floating Quick actions button never covers it on a phone. */}
      {!liveEditorRoute && <div aria-hidden="true" className="h-20 md:hidden" />}
    </AppShell>
    </div>
    {/* A pager order opened from its notification; shown only once sign-in and access to this page are confirmed. */}
    {activePage && <ScreenBoundary ordersWaiting><OrderPage locale={locale} onMark={(orderId, action, stamp) => ownerRequest<ConfirmReply | undefined>(ownerPath(businessId, pageId, `/pager/orders/${encodeURIComponent(orderId)}`),
        // This phone's pager id lets other phones see who confirmed it (pager-devices.ts keeps it under this key).
        { method: "POST", body: JSON.stringify({ action, deviceId: localStorage.getItem(`nextap.pager.deviceId.${pageId}`) ?? undefined, stamp }) })
        .then((reply) => readConfirm(reply, locale === "ar", activePage.title), () => false as const)}
        onStamp={(orderId, idempotencyKey, guest) => ownerRequest<OrderStampAnswer>(ownerPath(businessId, pageId, `/loyalty/orders/${encodeURIComponent(orderId)}/stamp`),
          { method: "POST", body: JSON.stringify({ idempotencyKey, ...guest }) }).then((answer) => readOrderStamp(answer, locale === "ar", activePage.title),
          // a refusal keeps its code (order_cancelled, already_stamped); only a failed request is offline (Dec 13)
          (error: unknown) => ({ ok: false as const, error: ownerRequestErrorCode(error) }))}
        onStep={(orderId, step, body) => ownerRequest<{ groupStamped?: number }>(ownerPath(businessId, pageId, `/loyalty/orders/${encodeURIComponent(orderId)}/${step}`),
          { method: "POST", body: JSON.stringify(body) }).then((answer) => ({ ok: true as const, groupStamped: answer.groupStamped }),
          (error: unknown) => ({ ok: false as const, error: ownerRequestErrorCode(error) }))}
        made={orderCalls}
        whole={(order) => import("./order-history/server").then((history) => history.wholeItems(businessId, pageId, order))} /></ScreenBoundary>}
  </>);
}

// Owns owner workspace navigation and route composition.
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { Building2, MapPin } from "lucide-react";
import { AppShell } from "@/apps/shared/app-shell";
import { EmptyState, LoadingState } from "@/apps/shared/data-state";
import { LocaleProvider } from "@/apps/shared/locale";
import { ErrorBoundary, latePart, ScreenBoundary } from "@/apps/shared/screen-error";
import type { NavigationGroup } from "@/apps/shared/types";
import type { PaletteAction } from "@/apps/shared/action-palette";
import { Button } from "@/apps/shared/components/ui/button";
import { ownerPath, ownerRequest, ownerRequestErrorCode } from "./api";
import { labels, pathFor, asError, LocalDemoOwnerNotice } from "./ui";
import type { DiscoveryBusiness, Me } from "./types";
import { readPagerOrder, usePagerOpenMessages } from "./screens/pager-order";
import { OrderPage } from "./screens/order-page";
import { readConfirm, type ConfirmReply } from "./screens/order-stamp";
import { madeCalls } from "./screens/order-made";
import { readOrderStamp, type OrderStampAnswer } from "./screens/guest-card-share";
import { QuickActions } from "./quick-actions";
import { BAR_ROOM, BottomBar } from "./bottom-bar";
import { AppUpdateBanner } from "./app-update";
import { BusinessSwitcher, businessSwitcherTrigger } from "./business-switcher";
import { isCounterPhone } from "./counter-mode";
import { mayUse, offered, pressesInSales, screenIcons, screenName, type Access, type ScreenId } from "./destinations";
import { useCounterRingWanted } from "./counter-ring/flag";
import { contactName, contactUrl } from "./contact";
import { noteOwnerScreen, ownerEmail, useOwnerSignedOut } from "./session";
import { SignedOutCover, SignedInAgainNote } from "./signed-out-cover";
import { useAccessOff } from "./access-off/store";
import { HelpLauncher } from "./help/launcher";
import { whenIdleAfterLoad } from "@/apps/shared/when-idle";
import { showCafe } from "./order-history/safety";
import { useSendUnsent } from "./unsent-watch";
// A phone in cashier mode loads only this screen (and never the rest of the owner app).
// Shown in place of everything when the Worker says this phone is signed out.
const AccessOffCover = latePart(() => import("./access-off/cover"));
const OwnerSignIn = lazy(() => import("./screens/sign-in"));
const MadeOrders = latePart(() => import("./order-history/made-orders"));
const UnrungOrders = latePart(() => import("./unrung/owner"));
const CashierApp = lazy(() => import("./screens/counter/cashier-app"));
const StaffSetup = lazy(() => import("./screens/counter/staff-setup"));
const LoyaltySettings = lazy(() => import("./screens/loyalty"));
const AccessLanding = lazy(() => import("./screens/access").then((m) => ({ default: m.AccessLanding })));
const InvitationBlocked = lazy(() => import("./screens/access").then((m) => ({ default: m.InvitationBlocked })));
const Overview = lazy(() => import("./screens/overview"));
const More = lazy(() => import("./screens/more"));
const Account = lazy(() => import("./screens/account"));
const Setup = lazy(() => import("./screens/setup/setup-route"));
const ShareScreen = lazy(() => import("./screens/share/share-screen"));
const LiveEditor = lazy(() => import("./screens/live-editor/home/pages-route"));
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
const TelegramBot = lazy(() => import("./screens/telegram"));
const Help = lazy(() => import("./screens/help"));
// Counter mode (looping ring for new orders, counter-ring/) loads only on a phone that turned it on.
const CounterRingHost = latePart(() => import("./counter-ring/counter-ring-host"));
const OwnerPlanUsage = lazy(() => import("./plan-usage").then((m) => ({ default: m.OwnerPlanUsage })));

/** A team member at the address of a screen their switches leave out: said in words, instead of the screen's failed reads. */
export function NoAccessNote({ locale, edit }: { locale: "en" | "ar"; edit?: boolean }) {
  const en = locale === "en";
  return (
    <div data-testid="owner-main" data-page="owner-no-access">
      <EmptyState
        title={edit ? (en ? "You need edit access" : "تحتاج صلاحية التعديل") : (en ? "You don't have access" : "ليست لديك صلاحية")}
        description={en ? "Ask the business owner." : "اسأل مالك النشاط."}
      />
    </div>
  );
}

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
  access: Access = null,
): NavigationGroup[] {
  const text = labels[locale];
  // Daily counter work comes first, in its own group, on a page that takes orders: a busy cashier finds it at the top.
  const groups: Array<[string, ScreenId[]]> = [
    [locale === "en" ? "Orders" : "الطلبات", ["order-history", "loyalty", "pager-devices"]],
    [text.groups[0], ["overview", "share", "help"]],
    [text.groups[1], ["pages", "catalog", "schedules", "media"]],
    [text.groups[2], ["analytics", "leads", "wifi"]],
    [text.groups[3], ["requests", "collaborators", "telegram", "usage"]],
  ];
  return groups
    .map(([label, screens]) => [label, screens.filter((screen) => offered(screen, showPagerDevices, access))] as const)
    .filter(([, screens]) => screens.length > 0)
    .map(([label, screens], group) => ({
      id: `group-${group}`,
      label,
      items: screens.map((id) => ({ id, label: screenName(id, locale), href: pathFor(businessId, pageId, id), icon: screenIcons[id] })),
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
  // Signed out with a page open: it stays as it is, typed text and all, under the sign-in. With nothing open yet (the
  // app never heard who this is), the sign-in is the whole screen.
  const signedOut = useOwnerSignedOut();
  const againAs = signedOut ? ownerEmail() : null;
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);
  return (
    <LocaleProvider locale={locale}>
      <AppUpdateBanner locale={locale} />
      {/* Counter mode's looping ring sits above both the owner app and cashier mode. */}
      {counterRing && <CounterRingHost locale={locale} />}
      {/* Catches what has no nearer boundary, so the page is never left blank. */}
      <ScreenBoundary resetKey={pathname} ordersWaiting={counterPhone && !signedOut}>
      {signedOut && !againAs ? (
        <Suspense fallback={<LoadingState />}>
          <OwnerSignIn locale={locale} setLocale={setLocale} onSignedIn={() => window.location.reload()} />
        </Suspense>
      ) : counterPhone ? (
        <Suspense fallback={<LoadingState />}>
          <CashierApp locale={locale} setLocale={setLocale} onLeave={leaveCounter} />
        </Suspense>
      ) : (
      <Routes>
        {/* The new café setup is a full-screen flow of its own, outside the workspace shell. */}
        <Route path="/owner/businesses/:businessId/pages/:pageId/setup" element={<Suspense fallback={<LoadingState />}><Setup locale={locale} setLocale={setLocale} /></Suspense>} />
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
      {againAs && <SignedOutCover locale={locale} setLocale={setLocale} email={againAs} />}
      <SignedInAgainNote locale={locale} />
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
  showCafe(pageId); // the order screens' times are on this café's clock
  const navigate = useNavigate();
  const location = useLocation();
  const t = labels[locale];
  const [discovery, setDiscovery] = useState<DiscoveryBusiness[]>([]);
  const [isLocalDemoOwner, setIsLocalDemoOwner] = useState(false);
  const [discoveryError, setDiscoveryError] = useState<Error | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [listRead, setListRead] = useState(false);
  const activeBusiness = discovery.find(
    (business) => business.businessId === businessId,
  );
  // A helper whose access to this page was turned off (access-off/).
  const accessOff = useAccessOff(businessId, pageId);
  async function loadContextOptions() {
    setDiscoveryError(null);
    setIsLocalDemoOwner(false);
    try {
      const result = await ownerRequest<{
        businesses: DiscoveryBusiness[];
        isLocalDemoOwner: boolean;
        email?: string;
        displayName?: string | null;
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
      setListRead(true);
      setMe(result.email ? { email: result.email, name: result.displayName ?? null } : null);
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
  // A team member is offered only the screens their grants on this page are of use for; an owner, everything. The list holds
  // no page for someone with no access to it, so once it is read, a page missing from it grants nothing.
  const noPage = listRead && !activePage;
  const access: Access = useMemo(() => noPage ? new Set<string>() : activeBusiness?.membershipKind === "staff" && activePage?.capabilities ? new Set(activePage.capabilities) : null,
    [noPage, activeBusiness?.membershipKind, activePage?.capabilities]);
  // Known only once the page list is read, so the note never flashes while it loads.
  const branchOnly = Boolean(activePage) && !runsPager;
  // Ready and Cancel on a confirmed order (screens/order-made.tsx)
  const orderCalls = useMemo(() => madeCalls(ownerPath(businessId, pageId, "/pager/orders"), (path, body) => ownerRequest<unknown>(path, { method: "POST", body: JSON.stringify(body) })
    .then((data) => ({ data }), (error: unknown) => ({ error: ownerRequestErrorCode(error) }))), [businessId, pageId]);
  const navigation = useMemo(
    () => navGroups(businessId, pageId, locale, runsPager, access),
    [businessId, pageId, locale, runsPager, access],
  );
  // Wide screens' Actions menu is app-wide: every screen in the side menu, with the same names and groups in both
  // languages, and the language switch. Actions for the screen you are on live in Quick actions (quick-actions-menu.tsx).
  // A phone has neither: its bar at the bottom and More (bottom-bar.tsx, screens/more.tsx) reach every screen.
  const paletteActions = useMemo(() => [...paletteFromNavigation(navigation, navigate),
    { id: "switch-language", group: locale === "en" ? "General" : "عام", label: t.switchLanguage,
      onSelect: () => setLocale(locale === "en" ? "ar" : "en") }],
  [navigation, navigate, locale, t.switchLanguage, setLocale]);
  // The live editor shows the customer page full height; its own bar carries the language toggle.
  const liveEditorRoute = /\/pages\/[^/]+\/pages(?:\/|$)/.test(location.pathname);
  const screenKey = /\/pages\/[^/]+\/([^/]+)/.exec(location.pathname)?.[1] ?? "";
  // A layout effect: before the new screen's own requests, which may be the ones that find the session gone.
  useLayoutEffect(() => { noteOwnerScreen(); }, [screenKey, pageId]);
  // A change to the page that could not be sent goes from any screen; Your page sends its own.
  useSendUnsent(businessId, pageId, screenKey === "pages", location.pathname);
  const [idle, setIdle] = useState(false);
  useEffect(() => whenIdleAfterLoad(() => setIdle(true)), []);
  const showExportReminder = idle && runsPager && !liveEditorRoute && !/\/order-history(?:\/|$)/.test(location.pathname);
  const switcher = (heading: boolean) => {
    const pageName = heading && (activeBusiness?.pages.length ?? 0) > 1 ? activePage?.title : undefined;
    return (
      <BusinessSwitcher
        discovery={discovery}
        businessId={businessId}
        activeName={activeBusiness?.name}
        locale={locale}
        showRetry={discoveryError !== null}
        onRetry={() => void loadContextOptions()}
        heading={heading}
        pageName={pageName}
        placeholder={businessSwitcherTrigger(activeBusiness?.name, locale, heading, pageName)}
      />
    );
  };
  // The orders being made: inside Home, and above Order history.
  const made = activePage && idle && runsPager ? <MadeOrders ar={locale === "ar"} pageId={pageId} base={ownerPath(businessId, pageId, "")} calls={orderCalls} guestPage={activePage.url} /> : null;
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
      // Wider screens have no More, so "Your account" is beside it.
      account={{ href: pathFor(businessId, pageId, "account"), label: locale === "en" ? "Your account" : "حسابك" }}
      // The language switch sits in the top bar on every screen (the live editor's own bar carries its own).
      headerEnd={liveEditorRoute ? null : (
        <Button type="button" variant="outline" size="sm" onClick={() => setLocale(locale === "en" ? "ar" : "en")} lang={locale === "en" ? "ar" : "en"}>
          {t.switchLanguage}
        </Button>
      )}
      // A phone's top bar names the business, which opens the switcher; the page's name too when there is more than one.
      headerStart={liveEditorRoute ? null : switcher(true)}
      bareOnPhone={liveEditorRoute}
      bottomBar={<BottomBar businessId={businessId} pageId={pageId} screen={screenKey} locale={locale} runsPager={runsPager} access={access} />}
    >
      {isLocalDemoOwner && <LocalDemoOwnerNotice locale={locale} />}
      {/* Without the list the app cannot tell whether this page takes orders, so say why they are missing. */}
      {discoveryError && !liveEditorRoute && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
          <p role="alert">{locale === "en" ? "Your business list did not load, so some screens may be missing." : "تعذر تحميل قائمة أنشطتك، وقد تكون بعض الشاشات مخفية."}</p>
          <Button type="button" variant="outline" size="touch" onClick={() => void loadContextOptions()}>{locale === "en" ? "Try again" : "حاول مرة أخرى"}</Button>
        </div>
      )}
      {/* Orders that rang no phone (unrung/): a window, or its small line at the top while the owner is busy. */}
      {activePage && idle && offered("order-history", runsPager, access) && <UnrungOrders key={`${businessId}/${pageId}`} businessId={businessId} pageId={pageId} locale={locale} />}
      {!liveEditorRoute && (
      <div
        className="mb-5 flex flex-wrap items-center justify-between gap-3 max-md:hidden"
        data-testid="owner-context"
      >
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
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
          {switcher(false)}
          {screenKey !== "help" && <QuickActions businessId={businessId} pageId={pageId} locale={locale} runsPager={runsPager} access={access} />}
        </div>
      </div>
      )}
      {screenKey === "order-history" && made}
      {/* Lessons and page tours (help/); the host loads only when one is asked for or was left midway. */}
      {/* Extras: if one breaks it simply does not show; the screen under it stays. */}
      <ErrorBoundary resetKey={location.pathname} fallback={null}><HelpLauncher businessId={businessId} pageId={pageId} screen={screenKey} locale={locale}
        access={access} ready={listRead || discoveryError !== null} /></ErrorBoundary>
      {showExportReminder && <ErrorBoundary resetKey={location.pathname} fallback={null}><Suspense fallback={null}><ExportReminder pageId={pageId} locale={locale} /></Suspense></ErrorBoundary>}
      {/* Keyed by screen so each screen rises in once when it opens (apps/owner/phone.css); the live editor keeps one key.
          On a phone the screen ends with room for the bottom bar, so it covers no last line. */}
      <div key={screenKey} className={liveEditorRoute ? "nx-full" : `nx-screen ${BAR_ROOM}`}>
      <ScreenBoundary resetKey={location.pathname} menu>
      <Routes>
        <Route index element={<Navigate to="overview" replace />} />
        <Route
          path="overview"
          element={
            <Suspense fallback={<LoadingState />}><Overview businessId={businessId} pageId={pageId} locale={locale} runsPager={runsPager} access={access} made={made} /></Suspense>
          }
        />
        <Route
          path="more"
          element={<Suspense fallback={<LoadingState />}><More businessId={businessId} pageId={pageId} locale={locale} runsPager={runsPager} access={access} me={me} /></Suspense>}
        />
        <Route
          path="account"
          element={<Suspense fallback={<LoadingState />}><Account businessId={businessId} pageId={pageId} locale={locale} me={me}
            onName={(name) => setMe((now) => now && { ...now, name })}
            cashiers={discovery.some((business) => business.membershipKind === "owner" && business.pages.some((page) => page.operatesInStore))}
            pagers={offered("pager-devices", runsPager, access) ? pathFor(businessId, pageId, "pager-devices") : null} /></Suspense>}
        />
        <Route
          path="share"
          element={<Suspense fallback={<LoadingState />}><ShareScreen businessId={businessId} pageId={pageId} locale={locale} pages={activeBusiness?.pages ?? []} mayEdit={access === null || access.has("page:edit")} /></Suspense>}
        />
        <Route
          path="pages/*"
          element={
            <Suspense fallback={<LoadingState />}><LiveEditor
              businessId={businessId}
              pageId={pageId}
              locale={locale}
              onToggleLocale={() => setLocale(locale === "en" ? "ar" : "en")}
              access={access}
            /></Suspense>
          }
        />
        <Route
          path="catalog"
          element={
            <Suspense fallback={<LoadingState />}><Catalog businessId={businessId} pageId={pageId} locale={locale} mayPublish={!access || access.has("page:publish")} /></Suspense>
          }
        />
        <Route
          path="schedules"
          element={
            // Waits for the page list, so someone without this screen never sees it, or its New schedule, first.
            !listRead && !discoveryError ? <LoadingState />
              : !mayUse("schedules", access) ? <NoAccessNote locale={locale} /> : <Suspense fallback={<LoadingState />}><Schedules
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
            // Waits for the page list, so an old Stats link never draws this screen and then moves to Sales.
            !discovery.length && !discoveryError ? <LoadingState />
              : pressesInSales(runsPager, access) ? <Navigate to={{ pathname: pathFor(businessId, pageId, "order-history"), hash: "sales/presses" }} replace />
                : <Suspense fallback={<LoadingState />}><Analytics businessId={businessId} pageId={pageId} locale={locale} /></Suspense>
          }
        />
        <Route
          path="leads"
          element={
            <Suspense fallback={<LoadingState />}><Leads businessId={businessId} pageId={pageId} locale={locale} access={access} /></Suspense>
          }
        />
        <Route
          path="wifi"
          element={
            <Suspense fallback={<LoadingState />}><WifiSettings
              businessId={businessId}
              pageId={pageId}
              locale={locale}
              access={access}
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
          element={branchOnly ? <BranchOnlyNote locale={locale} /> : !mayUse("order-history", access) ? <NoAccessNote locale={locale} edit /> : <Suspense fallback={<LoadingState />}><OrderHistory businessId={businessId} pageId={pageId} locale={locale} presses={mayUse("analytics", access)} /></Suspense>}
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
          path="telegram"
          element={
            // Waits for the page list: a team member never sees it first, and the screen offers the business's pages.
            !listRead && !discoveryError ? <LoadingState />
              : !mayUse("telegram", access) ? <NoAccessNote locale={locale} /> : <Suspense fallback={<LoadingState />}><TelegramBot
              businessId={businessId}
              pageId={pageId}
              locale={locale}
              pages={activeBusiness?.pages ?? []}
              cafe={discovery.length > 1 ? activeBusiness?.name : undefined}
            /></Suspense>
          }
        />
        <Route
          path="usage"
          element={<Suspense fallback={<LoadingState />}><OwnerPlanUsage businessId={businessId} pageId={pageId} locale={locale} /></Suspense>}
        />
        <Route
          path="help/*"
          // Until the page list answers, Help cannot know whose topics to show; if it fails, it shows without that.
          element={<Suspense fallback={<LoadingState />}><Help businessId={businessId} pageId={pageId} locale={locale} ready={Boolean(activePage) || discoveryError !== null}
            store={activePage ? runsPager : null} role={activeBusiness?.membershipKind ?? null} access={access} /></Suspense>}
        />
        {/* A full address: "overview" alone is resolved under the unknown address and loops. */}
        <Route path="*" element={<Navigate to={pathFor(businessId, pageId, "overview")} replace />} />
      </Routes>
      </ScreenBoundary>
      </div>
    </AppShell>
    </div>
    {accessOff.off && <ErrorBoundary fallback={null}><Suspense fallback={null}><AccessOffCover key={`${businessId}/${pageId}`} locale={locale} businessId={businessId} pageId={pageId}
      name={accessOff.name} refused={accessOff.refused} screen={`${location.pathname}${location.search}`} onOthers={accessOff.others ? () => navigate("/owner/") : undefined} /></Suspense></ErrorBoundary>}
    {/* A pager order opened from its notification; shown only once sign-in and access to this page are confirmed. */}
    {activePage && <ScreenBoundary ordersWaiting><OrderPage locale={locale} guestPage={activePage.url} onMark={(orderId, action, stamp) => ownerRequest<ConfirmReply | undefined>(ownerPath(businessId, pageId, `/pager/orders/${encodeURIComponent(orderId)}`),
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

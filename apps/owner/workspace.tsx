// Owns owner workspace navigation and route composition.
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { BellRing, Building2, CalendarClock, ChartNoAxesCombined, FileText, Globe2, Image, LayoutDashboard, MapPin, Package, Plus, Settings, Shield, Users, Wifi, type LucideIcon } from "lucide-react";
import { AppShell } from "@/apps/shared/app-shell";
import { LoadingState } from "@/apps/shared/data-state";
import { LocaleProvider } from "@/apps/shared/locale";
import type { NavigationGroup } from "@/apps/shared/types";
import type { PaletteAction } from "@/apps/shared/action-palette";
import { Button } from "@/apps/shared/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/apps/shared/components/ui/dropdown-menu";
import { ownerRequest } from "./api";
import { labels, pathFor, asError, LocalDemoOwnerNotice } from "./ui";
import type { DiscoveryBusiness } from "./types";
import { PagerOrderCard, usePagerOpenMessages } from "./screens/pager-order";
const AccessLanding = lazy(() => import("./screens/access").then((m) => ({ default: m.AccessLanding })));
const InvitationBlocked = lazy(() => import("./screens/access").then((m) => ({ default: m.InvitationBlocked })));
const Overview = lazy(() => import("./screens/overview"));
const LiveEditor = lazy(() => import("./screens/live-editor/live-editor-screen"));
const Catalog = lazy(() => import("./screens/catalog"));
const Schedules = lazy(() => import("./screens/schedules"));
const Media = lazy(() => import("./screens/media"));
const Analytics = lazy(() => import("./screens/analytics"));
const Leads = lazy(() => import("./screens/leads"));
const WifiSettings = lazy(() => import("./screens/wifi"));
const PagerDevices = lazy(() => import("./screens/pager-devices"));
const UrlRequests = lazy(() => import("./screens/url-requests"));
const Collaborators = lazy(() => import("./screens/collaborators"));
const OwnerPlanUsage = lazy(() => import("./plan-usage").then((m) => ({ default: m.OwnerPlanUsage })));
export { parseCatalogPriceMinor, validateOwnerCatalog } from "./screens/catalog";

function navGroups(
  businessId: string,
  pageId: string,
  locale: "en" | "ar",
  showPagerDevices: boolean,
): NavigationGroup[] {
  const text = labels[locale];
  const groups: Array<[string, Array<[string, string, LucideIcon]>]> = [
    [text.groups[0], [["overview", text.overview, LayoutDashboard]]],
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
        ...(showPagerDevices
          ? [["pager-devices", locale === "en" ? "Pager devices" : "أجهزة الاستدعاء", BellRing] as [string, string, LucideIcon]]
          : []),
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

export function OwnerApplication() {
  const [locale, setLocale] = useState<"en" | "ar">("en");
  usePagerOpenMessages();
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);
  return (
    <LocaleProvider locale={locale}>
      <Routes>
        <Route
          path="/owner/businesses/:businessId/pages/:pageId/*"
          element={<OwnerWorkspace locale={locale} setLocale={setLocale} />}
        />
        <Route
          path="/owner/invitations/:token"
          element={<Suspense fallback={<LoadingState />}><InvitationBlocked locale={locale} /></Suspense>}
        />
        <Route
          path="*"
          element={<Suspense fallback={<LoadingState />}><AccessLanding locale={locale} setLocale={setLocale} /></Suspense>}
        />
      </Routes>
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
  useEffect(() => {
    void loadContextOptions();
  }, []);
  // Pager devices are offered on pages that run in-store: each branch, or the main page of a business with no branches.
  // The screen still reports the backend's refusal if opened directly.
  const activePage = activeBusiness?.pages.find((page) => page.pageId === pageId);
  const runsPager = activePage?.operatesInStore ?? activePage?.pageKind === "branch";
  const navigation = useMemo(
    () => navGroups(businessId, pageId, locale, runsPager),
    [businessId, pageId, locale, runsPager],
  );
  const paletteActions: PaletteAction[] = [
    {
      id: "view",
      group: "Workspace",
      label: t.overview,
      icon: <LayoutDashboard aria-hidden="true" />,
      onSelect: () => navigate(pathFor(businessId, pageId, "overview")),
    },
    {
      id: "edit",
      group: "Content",
      label: t.pages,
      icon: <FileText aria-hidden="true" />,
      onSelect: () => navigate(pathFor(businessId, pageId, "pages")),
    },
    {
      id: "catalog",
      group: "Content",
      label: t.catalog,
      icon: <Package aria-hidden="true" />,
      onSelect: () => navigate(pathFor(businessId, pageId, "catalog")),
    },
    {
      id: "leads",
      group: "Growth",
      label: t.leads,
      icon: <Users aria-hidden="true" />,
      onSelect: () => navigate(pathFor(businessId, pageId, "leads")),
    },
  ];
  // The live editor shows the customer page full height; its own bar carries the language toggle.
  const liveEditorRoute = /\/pages\/[^/]+\/pages(?:\/|$)/.test(location.pathname);
  return (
    <AppShell
      applicationName="NexTap Owner"
      navigation={navigation}
      identity={null}
      actions={paletteActions}
    >
      {isLocalDemoOwner && <LocalDemoOwnerNotice locale={locale} />}
      {!liveEditorRoute && (
      <div
        className="mb-5 flex flex-wrap items-center justify-between gap-3"
        data-testid="owner-context"
      >
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <Building2 aria-hidden="true" className="size-4" />
          {/* Names, not ids: the owner knows their business and page by name. */}
          <span className="truncate">
            {activeBusiness?.name ?? (locale === "en" ? "Business" : "النشاط التجاري")}
          </span>
          <span aria-hidden="true">/</span>
          <MapPin aria-hidden="true" className="size-4" />
          <span className="truncate">
            {activePage?.title ?? (locale === "en" ? "Page" : "الصفحة")}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={
                    locale === "en" ? "Switch business" : "تغيير النشاط التجاري"
                  }
                />
              }
            >
              {activeBusiness?.name ??
                (locale === "en" ? "Business" : "النشاط التجاري")}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  {locale === "en"
                    ? "Accessible businesses"
                    : "الأنشطة المتاحة"}
                </DropdownMenuLabel>
                {discovery.map((business) => (
                  <DropdownMenuGroup key={business.businessId}>
                    <DropdownMenuItem
                      onClick={() => {
                        const page = business.pages[0];
                        if (page)
                          navigate(
                            pathFor(
                              business.businessId,
                              page.pageId,
                              "overview",
                            ),
                          );
                      }}
                    >
                      <Building2 aria-hidden="true" />
                      {business.name}
                      <span className="ms-auto text-xs text-muted-foreground">
                        {business.membershipKind}
                      </span>
                    </DropdownMenuItem>
                    {business.businessId === businessId &&
                      business.pages.map((page) => (
                        <DropdownMenuItem
                          key={page.pageId}
                          onClick={() =>
                            navigate(
                              pathFor(
                                business.businessId,
                                page.pageId,
                                "overview",
                              ),
                            )
                          }
                        >
                          <FileText aria-hidden="true" />
                          {page.title}
                        </DropdownMenuItem>
                      ))}
                  </DropdownMenuGroup>
                ))}
              </DropdownMenuGroup>
              {discoveryError && (
                <DropdownMenuItem onClick={() => void loadContextOptions()}>
                  {locale === "en"
                    ? "Retry access list"
                    : "إعادة تحميل قائمة الوصول"}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            variant="outline"
            onClick={() => setLocale(locale === "en" ? "ar" : "en")}
            lang={locale === "en" ? "ar" : "en"}
          >
            {t.switchLanguage}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  size="touch"
                  variant="outline"
                  aria-label={
                    locale === "en"
                      ? "Open quick actions"
                      : "فتح الإجراءات السريعة"
                  }
                />
              }
            >
              <Plus aria-hidden="true" />
              {locale === "en" ? "Quick actions" : "إجراءات سريعة"}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLabel>
                  {locale === "en" ? "Go to" : "انتقل إلى"}
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => navigate(pathFor(businessId, pageId, "pages"))}
                >
                  <FileText aria-hidden="true" />
                  {locale === "en" ? "Edit profile" : "تحرير الملف"}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuItem
                onClick={() => navigate(pathFor(businessId, pageId, "catalog"))}
              >
                <Package aria-hidden="true" />
                {locale === "en" ? "Manage catalog" : "إدارة الكتالوج"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() =>
                  navigate(pathFor(businessId, pageId, "schedules"))
                }
              >
                <CalendarClock aria-hidden="true" />
                {locale === "en" ? "Review schedules" : "مراجعة الجداول"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => navigate(pathFor(businessId, pageId, "leads"))}
              >
                <Users aria-hidden="true" />
                {locale === "en" ? "Open Leads" : "فتح العملاء المحتملين"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      )}
      {/* A pager order opened from its notification; shown only once sign-in and access to this page are confirmed. */}
      {activePage && <PagerOrderCard locale={locale} />}
      <Routes>
        <Route index element={<Navigate to="overview" replace />} />
        <Route
          path="overview"
          element={
            <Suspense fallback={<LoadingState />}><Overview businessId={businessId} pageId={pageId} locale={locale} /></Suspense>
          }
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
            <Suspense fallback={<LoadingState />}><PagerDevices
              businessId={businessId}
              pageId={pageId}
              locale={locale}
            /></Suspense>
          }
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
        <Route path="*" element={<Navigate to="overview" replace />} />
      </Routes>
    </AppShell>
  );
}

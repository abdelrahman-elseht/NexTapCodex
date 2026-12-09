import { StrictMode, Suspense, lazy, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { AppShell } from "@/apps/shared/app-shell";
import { LocaleProvider, useLocale } from "@/apps/shared/locale";
import type { NavigationGroup } from "@/apps/shared/types";
import type { PaletteAction } from "@/apps/shared/action-palette";
import { Activity, BadgeCheck, Building2, ChartNoAxesCombined, CircleHelp, FileCog, Files, Factory, KeyRound, LayoutDashboard, LifeBuoy, Link2, PackageSearch, Palette, Radio, Settings, Users, Wifi } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { staffLabels, type StaffLocale } from "./features/staff-labels";
import "@/components/styles.css";

const BusinessWorkspace = lazy(() => import("./features/screens/workspace-overview").then((module) => ({ default: module.BusinessWorkspace })));
const BranchesScreen = lazy(() => import("./features/screens/branches").then((module) => ({ default: module.BranchesScreen })));
const ProfileFactoryScreen = lazy(() => import("./features/screens/profile-factory").then((module) => ({ default: module.ProfileFactoryScreen })));
const StaffAccessScreen = lazy(() => import("./features/screens/staff-access").then((module) => ({ default: module.StaffAccessScreen })));
const StaffOperationsScreen = lazy(() => import("./features/screens/operations").then((module) => ({ default: module.StaffOperationsScreen })));
const PalettesScreen = lazy(() => import("./features/presentation").then((module) => ({ default: module.PalettesScreen })));

function RouteLoading() { const locale = useLocale(); return <div role="status" className="text-sm text-muted-foreground">{staffLabels[locale].shell.loading}</div>; }

const staffNavigation: NavigationGroup[] = [
  { id: "workspace", label: "Workspace", items: [
    { id: "directory", label: "Business directory", href: "/", icon: Building2 },
    { id: "overview", label: "Overview", href: "/business/:businessId", icon: LayoutDashboard },
    { id: "branches", label: "Branches & pages", href: "/business/:businessId/branches", icon: Files },
    { id: "profile", label: "Profile factory", href: "/business/:businessId/profile", icon: FileCog },
  ] },
  { id: "operations", label: "Operations", items: [
    { id: "grants", label: "Owner grants", href: "/business/:businessId/grants", icon: Users },
    { id: "media", label: "Media", href: "/business/:businessId/media", icon: PackageSearch },
    { id: "publish", label: "Schedules & publish", href: "/business/:businessId/schedules", icon: Radio },
    { id: "analytics", label: "Analytics", href: "/business/:businessId/analytics", icon: ChartNoAxesCombined },
    { id: "leads", label: "Leads", href: "/business/:businessId/leads", icon: Wifi },
  ] },
  { id: "admin", label: "Administration", items: [
    { id: "cards", label: "Cards", href: "/business/:businessId/cards", icon: BadgeCheck },
    { id: "manufacturing", label: "Manufacturing", href: "/business/:businessId/manufacturing", icon: Factory },
    { id: "slug-review", label: "URL review", href: "/business/:businessId/slug-review", icon: Link2 },
    { id: "audit", label: "Audit log", href: "/business/:businessId/audit", icon: Activity },
    { id: "recovery", label: "Support & recovery", href: "/business/:businessId/recovery", icon: LifeBuoy },
    { id: "palettes", label: "Color palettes", href: "/palettes", icon: Palette },
    { id: "access", label: "Staff access", href: "/staff-access", icon: KeyRound },
    { id: "settings", label: "Settings", href: "/business/:businessId/settings", icon: Settings },
  ] },
];

const BusinessDirectory = lazy(() => import("./features/business-directory").then((module) => ({ default: module.BusinessDirectory })));

function StaffRoutes() {
  const { businessId = "" } = useParams();
  return <Routes>
    <Route path="/" element={<Suspense fallback={<div role="status" className="text-sm text-muted-foreground">Loading business directory…</div>}><BusinessDirectory /></Suspense>} />
    <Route path="/business/:businessId" element={<Suspense fallback={<RouteLoading />}><BusinessWorkspace /></Suspense>} />
    <Route path="/business/:businessId/branches" element={<Suspense fallback={<RouteLoading />}><BranchesScreen /></Suspense>} />
    <Route path="/business/:businessId/profile" element={<Suspense fallback={<RouteLoading />}><ProfileFactoryScreen /></Suspense>} />
    <Route path="/palettes" element={<PalettesRoute />} />
    <Route path="/staff-access" element={<Suspense fallback={<RouteLoading />}><StaffAccessScreen /></Suspense>} />
    <Route path="/business/:businessId/:section" element={<Suspense fallback={<RouteLoading />}><StaffOperationsScreen /></Suspense>} />
    <Route path="*" element={<div className="grid min-h-64 place-items-center gap-3"><p className="text-sm text-muted-foreground">This staff page is not available.</p><Button type="button" variant="outline" render={<Link to={businessId ? `/business/${encodeURIComponent(businessId)}` : "/"} />}>Return to workspace</Button></div>} />
  </Routes>;
}

function PalettesRoute() { const locale = useLocale(); return <Suspense fallback={<RouteLoading />}><PalettesScreen locale={locale} /></Suspense>; }

function StaffApplication() {
  const [locale, setLocale] = useState<StaffLocale>(() => globalThis.localStorage?.getItem("nextap-staff-locale") === "ar" ? "ar" : "en");
  const labels = staffLabels[locale];
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    globalThis.localStorage?.setItem("nextap-staff-locale", locale);
  }, [locale]);
  const navigate = useNavigate();
  const location = useLocation();
  const activeBusinessId = location.pathname.match(/^\/business\/([^/]+)/)?.[1];
  const translate = (id: string, label: string) => (labels.navigation as Record<string, string>)[id] ?? label;
  const navigation = staffNavigation.map((group) => ({ ...group, label: translate(group.id, group.label), items: group.items.map((item) => ({
    ...item,
    label: translate(item.id, item.label),
    href: item.href.includes(":businessId") ? item.href.replace(":businessId", activeBusinessId ?? "") : item.href,
  })).filter((item) => !item.href.includes("//")) }));
  const actions: PaletteAction[] = [
    { id: "directory", group: labels.shell.actionGroups[0], label: labels.shell.actions[0], onSelect: () => navigate("/"), icon: <Building2 aria-hidden="true" /> },
    { id: "new-business", group: labels.shell.actionGroups[1], label: labels.shell.actions[1], onSelect: () => navigate("/#new-business"), icon: <Building2 aria-hidden="true" /> },
    { id: "overview", group: labels.shell.actionGroups[2], label: labels.shell.actions[2], onSelect: () => navigate(activeBusinessId ? `/business/${activeBusinessId}` : "/"), icon: <LayoutDashboard aria-hidden="true" /> },
    { id: "profile", group: labels.shell.actionGroups[3], label: labels.shell.actions[3], onSelect: () => navigate(activeBusinessId ? `/business/${activeBusinessId}/profile` : "/"), icon: <FileCog aria-hidden="true" /> },
    { id: "help", group: labels.shell.actionGroups[4], label: labels.shell.actions[4], onSelect: () => { globalThis.location.href = "mailto:support@nextap.com"; }, icon: <CircleHelp aria-hidden="true" /> },
  ];
  return <LocaleProvider locale={locale}>
    <AppShell applicationName="NexTap Staff" navigation={navigation} identity={null} actions={actions}>
      <div className="mb-5 flex justify-end"><Button type="button" variant="ghost" size="sm" aria-label={locale === "en" ? labels.shell.switchArabic : labels.shell.switchEnglish} onClick={() => setLocale((current) => current === "en" ? "ar" : "en")}>{locale === "en" ? "العربية" : "English"}</Button></div>
      <StaffRoutes />
    </AppShell>
  </LocaleProvider>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><BrowserRouter><StaffApplication /></BrowserRouter></StrictMode>,
);

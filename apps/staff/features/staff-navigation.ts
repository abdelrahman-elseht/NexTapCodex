/** Staff sidebar: the route list and how it is localized and narrowed to the selected business. No rendering. */
import { Activity, BadgeCheck, Building2, ChartNoAxesCombined, Factory, FileCog, Files, KeyRound, LayoutDashboard, LifeBuoy, Link2, PackageSearch, Palette, Radio, RefreshCw, Settings, Users, Wifi } from "lucide-react";
import type { NavigationGroup } from "@/apps/shared/types";
import { staffLabels, type StaffLocale } from "./staff-labels";

export const staffNavigation: NavigationGroup[] = [
  { id: "workspace", label: "Workspace", items: [
    { id: "directory", label: "Business directory", href: "/", icon: Building2 },
    { id: "overview", label: "Overview", href: "/business/:businessId", icon: LayoutDashboard },
    { id: "branches", label: "Branches & pages", href: "/business/:businessId/branches", icon: Files },
    { id: "profile", label: "Page details", href: "/business/:businessId/profile", icon: FileCog },
  ] },
  { id: "operations", label: "Operations", items: [
    { id: "grants", label: "Owner invitations", href: "/business/:businessId/grants", icon: Users },
    { id: "media", label: "Media", href: "/business/:businessId/media", icon: PackageSearch },
    { id: "publish", label: "Schedules & publish", href: "/business/:businessId/schedules", icon: Radio },
    { id: "analytics", label: "Analytics", href: "/business/:businessId/analytics", icon: ChartNoAxesCombined },
    { id: "leads", label: "Leads", href: "/business/:businessId/leads", icon: Wifi },
  ] },
  { id: "admin", label: "Administration", items: [
    { id: "cards", label: "Cards", href: "/business/:businessId/cards", icon: BadgeCheck },
    { id: "manufacturing", label: "Manufacturing", href: "/business/:businessId/manufacturing", icon: Factory },
    { id: "slug-review", label: "Address requests", href: "/business/:businessId/slug-review", icon: Link2 },
    { id: "audit", label: "Audit log", href: "/business/:businessId/audit", icon: Activity },
    { id: "recovery", label: "Support & recovery", href: "/business/:businessId/recovery", icon: LifeBuoy },
    { id: "palettes", label: "Color palettes", href: "/palettes", icon: Palette },
    { id: "page-refresh", label: "Refresh pages", href: "/page-refresh", icon: RefreshCw },
    { id: "access", label: "Staff access", href: "/staff-access", icon: KeyRound },
    { id: "settings", label: "Settings", href: "/business/:businessId/settings", icon: Settings },
  ] },
];

/**
 * Sidebar for the current route. Business links are shown only once a business is picked: without one they would
 * point at "/business/" and open the "page not available" screen. Groups left empty are dropped. businessId is the
 * path segment as the browser shows it (already encoded), so it is used as is.
 */
export function staffNavigationFor(locale: StaffLocale, businessId: string | undefined): NavigationGroup[] {
  const names = staffLabels[locale].navigation as Record<string, string>;
  return staffNavigation.map((group) => ({
    ...group,
    label: names[group.id] ?? group.label,
    items: group.items
      .filter((item) => !item.href.includes(":businessId") || Boolean(businessId))
      .map((item) => ({ ...item, label: names[item.id] ?? item.label, href: item.href.replace(":businessId", businessId ?? "") })),
  })).filter((group) => group.items.length > 0);
}

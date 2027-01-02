// The owner app's screens as the menus name them, and who may use each: one list for the side menu (wide screens), the
// phone's bottom bar, More and Home's tiles (docs/specs/ui-refactor/MENUS.md). Pure: no drawing.
import { BellRing, Bot, CalendarClock, ChartNoAxesCombined, CircleHelp, FileText, Globe2, Image, LayoutDashboard, Package, QrCode, ReceiptText, Settings, Shield, Stamp, Users, Wifi, type LucideIcon } from "lucide-react";
import { labels } from "./ui";

export type ScreenId = "overview" | "order-history" | "loyalty" | "pager-devices" | "share" | "help" | "pages" | "catalog" | "schedules" | "media"
  | "analytics" | "leads" | "wifi" | "requests" | "collaborators" | "telegram" | "usage";

/** What a team member needs for a screen to be of use: a page grant, or `owner` for the owner alone. The server checks
 *  the same on every request (routes/); this only keeps a member from being offered what would be refused. Wi-Fi is the
 *  owner's: its screen reads what guests are asked (GET /wifi-form), which the Worker gives no one else. */
const needs: Partial<Record<ScreenId, string>> = {
  "order-history": "page:edit", loyalty: "page:edit", "pager-devices": "page:edit", share: "page:read", pages: "page:edit",
  catalog: "catalog:products_edit", schedules: "schedule:manage", media: "media:upload", analytics: "tracking:manage",
  leads: "leads:read", wifi: "owner", requests: "page:edit", collaborators: "owner", telegram: "owner",
};

/** Orders, stamps and order phones: only on a page that takes orders. */
export const STORE_SCREENS: ReadonlySet<string> = new Set<ScreenId>(["order-history", "loyalty", "pager-devices"]);

/** Who is looking: `null` for the owner, or while the business list is not read; else the member's grants on this page. */
export type Access = ReadonlySet<string> | null;

export const mayUse = (screen: string, access: Access): boolean => {
  const need = needs[screen as ScreenId];
  return access === null || !need || access.has(need);
};

const reachable = (screen: string, runsPager: boolean, access: Access): boolean =>
  (runsPager || !STORE_SCREENS.has(screen)) && mayUse(screen, access);

/** "Page presses" is a part of Sales, a view of Order history, for whoever can open both; it has no menu entry of its own. */
export const pressesInSales = (runsPager: boolean, access: Access): boolean =>
  reachable("order-history", runsPager, access) && mayUse("analytics", access);

/** The screens this person is offered on this page. */
export const offered = (screen: string, runsPager: boolean, access: Access): boolean =>
  reachable(screen, runsPager, access) && !(screen === "analytics" && pressesInSales(runsPager, access));

export function screenName(screen: ScreenId, locale: "en" | "ar"): string {
  const t = labels[locale], en = locale === "en";
  const names: Record<ScreenId, string> = {
    overview: t.overview, share: en ? "Share & QR code" : "المشاركة ورمز QR", help: en ? "How to use" : "طريقة الاستخدام",
    pages: t.pages, catalog: t.catalog, schedules: t.schedules, media: t.media, analytics: t.analytics, leads: t.leads, wifi: t.wifi,
    requests: t.requests, collaborators: t.collaborators, telegram: t.telegram, usage: t.usage,
    "order-history": en ? "Order history" : "سجل الطلبات", loyalty: en ? "Loyalty stamps" : "أختام الولاء",
    "pager-devices": en ? "Pager devices" : "أجهزة الاستدعاء",
  };
  return names[screen];
}

export const screenIcons: Record<ScreenId, LucideIcon> = {
  overview: LayoutDashboard, share: QrCode, help: CircleHelp, pages: FileText, catalog: Package, schedules: CalendarClock, media: Image,
  analytics: ChartNoAxesCombined, leads: Users, wifi: Wifi, requests: Globe2, collaborators: Shield, telegram: Bot, usage: Settings,
  "order-history": ReceiptText, loyalty: Stamp, "pager-devices": BellRing,
};

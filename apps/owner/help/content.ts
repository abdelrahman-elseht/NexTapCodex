// What Help home puts forward, in order; the first ones this business certainly has are shown (spec section 3). A later
// slice adds a topic in help/topics and lists it here.
import type { Anchor } from "./anchors";
import type { HelpScreen } from "./types";

/** A business with a menu, and one without (home page only). */
export const SCREEN_ORDER: Record<"menu" | "page", readonly HelpScreen[]> = {
  menu: ["catalog", "pages", "orders", "wifi", "share", "loyalty", "overview", "schedules", "collaborators", "requests"],
  page: ["pages", "share", "wifi", "overview", "schedules", "collaborators", "requests", "catalog", "orders", "loyalty"],
};

export const JOB_ORDER: readonly string[] = [
  "change-price", "sold-out", "edit", "cashiers", "share", "wifi", "planned-changes", "people", "page-link", "install",
];

export const SCREEN_NAMES: Record<HelpScreen, { en: string; ar: string; short?: { en: string; ar: string } }> = {
  catalog: { en: "Products", ar: "المنتجات" },
  overview: { en: "Home", ar: "الرئيسية" },
  share: { en: "Share & QR code", ar: "المشاركة ورمز QR", short: { en: "Share & QR", ar: "المشاركة وQR" } },
  loyalty: { en: "Loyalty stamps", ar: "أختام الولاء", short: { en: "Loyalty", ar: "الولاء" } },
  pages: { en: "Your page", ar: "صفحتك" },
  wifi: { en: "Wi-Fi setup", ar: "إعداد Wi-Fi", short: { en: "Wi-Fi", ar: "الواي فاي" } },
  orders: { en: "Orders and cashiers", ar: "الطلبات والكاشير", short: { en: "Orders", ar: "الطلبات" } },
  schedules: { en: "Planned changes", ar: "تغييرات مجدولة" },
  collaborators: { en: "People & access", ar: "الأشخاص والصلاحيات", short: { en: "People", ar: "الأشخاص" } },
  requests: { en: "Change page link", ar: "تغيير رابط الصفحة", short: { en: "Page link", ar: "رابط الصفحة" } },
};

/** Guest Wi-Fi is set up by the owner alone, so a team member's card under "wifi" holds only the sign-up jobs and is named
 *  and pictured for them (screens/help/home.tsx). The picture is the sign-ups lesson's own, of their list. */
export const WIFI_SIGNUPS = { en: "Wi-Fi sign-ups", ar: "تسجيلات الواي فاي", picture: "leads_leads-list" };

/** Where each screen's picture is taken (scripts/help-shots.mjs): the route, a tab to press first, and the marker it starts
 *  at when the top of the screen says too little. `cashier-phone` is the Loyalty screen as tier 2 has it; the pictures'
 *  café has the tabs, so its Staff tab, which shows the same part, is opened. */
export const SCREEN_PICTURES: Record<HelpScreen | "cashier-phone", { route: string; open?: Anchor; from?: Anchor }> = {
  catalog: { route: "catalog" },
  overview: { route: "overview" },
  share: { route: "share", from: "share.qr" },
  loyalty: { route: "loyalty" },
  "cashier-phone": { route: "loyalty", open: "loyalty.tab-staff", from: "loyalty.cashiers" },
  pages: { route: "pages", from: "pages.screen" },
  wifi: { route: "wifi" },
  orders: { route: "pager-devices" },
  schedules: { route: "schedules" },
  collaborators: { route: "collaborators" },
  requests: { route: "requests" },
};

/** Tier 2 has the cashier phone on the Loyalty screen, without stamps (screens/loyalty.tsx). */
export const CASHIER_PHONE = { en: "Cashier phone", ar: "هاتف الكاشير" };

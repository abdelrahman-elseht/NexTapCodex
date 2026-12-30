// Owns content-derived tracking: the stable action ids of a page's buttons (the analytics pack, tier plan 2026-12-14:
// every button and menu item counted with Pro, no per-button limits and no owner selection). Route authorization stays in
// the route modules; the counting itself is domain/taps.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { DomainError } from "./errors";
import { getEntitlements, planHasProFeature, proFeatureNeed } from "./entitlements";
import { socialPlatform, socialPlatforms } from "./profile-tracking-platform";
import { contactAction, contactEntries, contactHref, hasContactList, isPaymentKind, kindName } from "./profile-contacts";

export { socialPlatform };
type LocalizedLabel = { en: string; ar: string };
export interface TrackingOption { id: string; label: LocalizedLabel; kind: "action" | "product"; title?: LocalizedLabel; category?: LocalizedLabel; thumbnail?: { mediaAssetId: string; contentType: string } | null }
export interface TrackingOptionGroup { id: string; label: LocalizedLabel; options: TrackingOption[] }
/** The page's counted buttons and items with their names. `enabled` is false without Pro. */
export interface TrackingOptions { enabled: boolean; requiredTier: number; requiredPro?: true; groups: TrackingOptionGroup[] }

export function paymentMethod(alt: string): string {
  const normalized = alt.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return normalized.slice(0, 30) || "other";
}

export function isTrackingActionId(value: string): boolean {
  return ["phone", "whatsapp", "vcard", "directions", "reviews", "catalog", "wifi", "booking"].includes(value) ||
    /^branch:(?:\d{1,3}|[A-Za-z0-9_-]{1,100})$/.test(value) ||
    new RegExp(`^social:(?:${socialPlatforms.join("|")})$`).test(value) || /^pay:[a-z0-9_]{1,30}$/.test(value);
}

/** Every button the page's content has, grouped, as tracking action ids with their names. Pure. */
export function pageActionGroups(profile: Record<string, unknown>, catalogAllowed: boolean): TrackingOptionGroup[] {
  const contact = record(profile.contact); const pageActions = record(profile.actions);
  const groups = emptyGroups();
  const addAction = (groupId: string, id: string, label: LocalizedLabel) => groups.find((group) => group.id === groupId)!.options.push({ id, label, kind: "action" });
  if (nonempty(contact.phone)) addAction("contact", "phone", { en: "Phone", ar: "الهاتف" });
  if (nonempty(contact.whatsapp)) addAction("contact", "whatsapp", { en: "WhatsApp", ar: "واتساب" });
  if (nonempty(contact.vcard)) addAction("contact", "vcard", { en: "Save contact", ar: "حفظ جهة الاتصال" });
  if (nonempty(pageActions.directions)) addAction("location", "directions", { en: "Directions", ar: "الاتجاهات" });
  array(profile.branches).forEach((branch, index) => {
    const item = record(branch);
    const href = item.tapTo === "link" ? item.linkHref : item.directionsHref;
    if (nonempty(href)) addAction("location", `branch:${index}`, { en: `Branch: ${string(item.name) || index + 1}`, ar: `الفرع: ${string(item.name) || index + 1}` });
  });
  const seenSocial = new Set<string>();
  array(profile.socialLinks).forEach((entry) => {
    const link = record(entry); const platform = socialPlatform({ href: string(link.href), icon: string(link.icon) });
    if (seenSocial.has(platform)) return;
    seenSocial.add(platform); addAction("social", `social:${platform}`, localizedPlatform(platform));
  });
  const seenPayments = new Set<string>();
  array(profile.payments).forEach((entry) => {
    const alt = string(record(entry).alt); const method = paymentMethod(alt);
    if (!alt || seenPayments.has(method)) return;
    seenPayments.add(method); addAction("payments", `pay:${method}`, paymentLabel(method, alt));
  });
  if (nonempty(record(profile.vodafoneCash).number) && !seenPayments.has("vodafone_cash")) addAction("payments", "pay:vodafone_cash", { en: "Vodafone Cash", ar: "فودافون كاش" });
  // Book now to an email or a web link is counted on its own (site-cta.ts); to WhatsApp, a call or SMS it counts as those.
  const bookTo = (cta: unknown) => record(cta).to;
  const pageBookTo = bookTo(profile.bookNow);
  if (array(profile.services).some((service) => ["email", "link"].includes(string(bookTo(record(service).cta) ?? pageBookTo)))) {
    addAction("page", "booking", { en: "Book now (email or link)", ar: "احجز الآن (بريد أو رابط)" });
  }
  if (nonempty(pageActions.reviews) || array(profile.testimonials).length) addAction("page", "reviews", { en: "Reviews", ar: "التقييمات" });
  // The owner's list adds buttons the older fields don't name (a second number, a menu link, Orange Cash).
  if (hasContactList(profile)) {
    const counted = new Set(groups.flatMap((group) => group.options.map((option) => option.id)));
    for (const entry of contactEntries(profile)) {
      const payment = isPaymentKind(entry.kind);
      if (payment ? false : !entry.buttons || !contactHref(entry)) continue;
      const name = { en: kindName(entry.kind, "en"), ar: kindName(entry.kind, "ar") };
      const id = payment ? `pay:${paymentMethod(name.en)}` : contactAction(entry);
      if (counted.has(id)) continue;
      counted.add(id);
      const group = payment ? "payments" : id === "phone" || id === "whatsapp" ? "contact" : id === "directions" ? "location" : id.startsWith("social:") ? "social" : "page";
      addAction(group, id, id.startsWith("social:") ? localizedPlatform(id.slice(7)) : name);
    }
  }
  if (catalogAllowed) addAction("page", "catalog", { en: "Catalog", ar: "الكتالوج" });
  if (record(profile.wifi).slug) addAction("page", "wifi", { en: "Wi-Fi", ar: "واي فاي" });
  return groups;
}

/** The action ids a page's buttons are marked with: all of them with Pro, none otherwise. */
export function analyticsActionsFor(planTier: string | null | undefined, pro: boolean | number, profile: unknown): string[] {
  if (!planHasProFeature(planTier, pro, "analyticsPack")) return [];
  return pageActionGroups(record(profile), getEntitlements(planTier).catalog).flatMap((group) => group.options.map(({ id }) => id));
}

/** The names of a page's counted buttons and menu items, for the owner and staff reports. */
export async function getTrackingOptions(db: D1Database, input: { businessId: string; pageId: string }): Promise<TrackingOptions> {
  const page = await db.prepare(`SELECT b.plan_tier, b.plan_pro, s.content_json FROM business_pages p JOIN businesses b ON b.id=p.business_id
      LEFT JOIN page_sections s ON s.page_id=p.id AND s.section_kind='profile-view'
      WHERE p.id=? AND p.business_id=? AND p.deleted_at IS NULL AND p.archived_at IS NULL`)
    .bind(input.pageId, input.businessId)
    .first<{ plan_tier: string | null; plan_pro: number; content_json: string | null }>();
  if (!page) throw new DomainError("page_not_found", 404);
  const need = proFeatureNeed(page.plan_tier, page.plan_pro, "analyticsPack");
  const enabled = need === null;
  const requiredTier = need?.requiredTier ?? 1;
  if (need) return { enabled, ...need, groups: [] };
  const catalogAllowed = getEntitlements(page.plan_tier).catalog;
  const groups = pageActionGroups(page.content_json ? record(JSON.parse(page.content_json)) : {}, catalogAllowed);
  if (catalogAllowed) await addVisibleProducts(db, input, groups.find((group) => group.id === "products")!);
  return { enabled, requiredTier, groups };
}

async function addVisibleProducts(db: D1Database, input: { businessId: string; pageId: string }, group: TrackingOptionGroup): Promise<void> {
  const effective = await db.prepare(`SELECT l.source_page_id AS id FROM branch_catalog_links l
    JOIN business_pages p ON p.id=l.page_id AND p.business_id=?
    JOIN business_pages source ON source.id=l.source_page_id AND source.business_id=? WHERE l.page_id=?`)
    .bind(input.businessId, input.businessId, input.pageId).first<{ id: string }>();
  const catalogPageId = effective?.id ?? input.pageId;
  const rows = await db.prepare(`SELECT p.id,p.title_json,p.image_asset_id,c.title_json AS category_json,m.content_type
    FROM catalog_products p JOIN page_catalogs pc ON pc.page_id=p.page_id
    LEFT JOIN catalog_product_categories x ON x.page_id=p.page_id AND x.product_id=p.id
      AND x.position=(SELECT MIN(x2.position) FROM catalog_product_categories x2 WHERE x2.page_id=p.page_id AND x2.product_id=p.id)
    LEFT JOIN catalog_categories c ON c.page_id=x.page_id AND c.id=x.category_id
    LEFT JOIN media_assets m ON m.id=p.image_asset_id AND m.business_id=?
    WHERE p.page_id=? AND p.visible=1 ORDER BY p.position,p.id`)
    .bind(input.businessId, catalogPageId).all<{ id: string; title_json: string; image_asset_id: string | null; category_json: string | null; content_type: string | null }>();
  for (const row of rows.results ?? []) {
    const title = localized(row.title_json); const category = row.category_json ? localized(row.category_json) : { en: "Uncategorized", ar: "بدون فئة" };
    group.options.push({ id: row.id, label: title, title, category, kind: "product",
      thumbnail: row.image_asset_id ? { mediaAssetId: row.image_asset_id, contentType: row.content_type ?? "image/avif" } : null });
  }
}

function emptyGroups(): TrackingOptionGroup[] {
  return [
    { id: "contact", label: { en: "Contact", ar: "التواصل" }, options: [] },
    { id: "location", label: { en: "Location", ar: "الموقع" }, options: [] },
    { id: "social", label: { en: "Social", ar: "التواصل الاجتماعي" }, options: [] },
    { id: "payments", label: { en: "Payments", ar: "الدفع" }, options: [] },
    { id: "page", label: { en: "Page", ar: "الصفحة" }, options: [] },
    { id: "products", label: { en: "Catalog items", ar: "منتجات الكتالوج" }, options: [] },
  ];
}

function localizedPlatform(platform: string): LocalizedLabel {
  const names: Record<string, LocalizedLabel> = { instagram: { en: "Instagram", ar: "إنستغرام" }, facebook: { en: "Facebook", ar: "فيسبوك" }, tiktok: { en: "TikTok", ar: "تيك توك" }, x: { en: "X", ar: "إكس" }, youtube: { en: "YouTube", ar: "يوتيوب" }, linkedin: { en: "LinkedIn", ar: "لينكدإن" }, snapchat: { en: "Snapchat", ar: "سناب شات" }, telegram: { en: "Telegram", ar: "تيليجرام" }, website: { en: "Website", ar: "الموقع الإلكتروني" }, other: { en: "Other", ar: "أخرى" } };
  return names[platform] ?? names.other!;
}

function paymentLabel(method: string, raw: string): LocalizedLabel {
  const labels: Record<string, LocalizedLabel> = { instapay: { en: "Instapay", ar: "إنستاباي" }, vodafone_cash: { en: "Vodafone Cash", ar: "فودافون كاش" }, bank: { en: "Bank transfer", ar: "تحويل بنكي" }, card: { en: "Card", ar: "بطاقة" } };
  return labels[method] ?? { en: raw, ar: raw };
}

function localized(json: string): LocalizedLabel {
  try { const value = record(JSON.parse(json)); return { en: string(value.en), ar: string(value.ar) || string(value.en) }; }
  catch { return { en: "", ar: "" }; }
}
function record(value: unknown): Record<string, unknown> { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
function array(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function string(value: unknown): string { return typeof value === "string" ? value : ""; }
function nonempty(value: unknown): boolean { return string(value).trim().length > 0; }

/** Plain wording for values the staff service returns as codes (audit actions, plan tiers, statuses). Display only. */
import type { StaffLocale } from "./staff-labels";
import type { StaffOverview } from "./staff-api";
import { arCount, enCount } from "@/apps/shared/plural";

type Pair = readonly [en: string, ar: string];
const pick = (pair: Pair | undefined, locale: StaffLocale) => pair ? pair[locale === "ar" ? 1 : 0] : undefined;

/** "Weekly_hours.update" style codes as words, for codes this list doesn't know yet. */
export function humanizeCode(code: string): string {
  const words = code.replace(/[._:-]+/g, " ").trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : code;
}

const ACTIONS: Record<string, Pair> = {
  "business.create": ["Business created", "إنشاء النشاط التجاري"],
  "business.details.update": ["Business renamed", "تعديل اسم النشاط"],
  "business.archive": ["Business archived", "أرشفة النشاط"],
  "business.restore": ["Business restored", "استعادة النشاط"],
  "business.brand.update": ["Brand updated", "تحديث الهوية"],
  "business.palette.assign": ["Colour palette changed", "تغيير لوحة الألوان"],
  "business.plan_tier.change": ["Plan changed", "تغيير الخطة"],
  "branch.timezone.update": ["Branch time zone changed", "تغيير المنطقة الزمنية للفرع"],
  "page.create": ["Page created", "إنشاء صفحة"],
  "page.slug.rename": ["Page address changed", "تغيير رابط الصفحة"],
  "page.slug.request": ["Page address requested", "طلب رابط للصفحة"],
  "draft.section.create": ["Section added", "إضافة قسم"],
  "draft.section.update": ["Section edited", "تعديل قسم"],
  "draft.quick_actions.update": ["Quick actions edited", "تعديل الإجراءات السريعة"],
  "owner.section.reorder": ["Sections reordered", "إعادة ترتيب الأقسام"],
  "owner.section.visibility": ["Section shown or hidden", "إظهار أو إخفاء قسم"],
  "publication.activate": ["Page published", "نشر الصفحة"],
  "publication.refresh": ["Page refreshed after a NexTap update", "حُدّثت الصفحة بعد تحديث من NexTap"],
  "publication.refresh_undo": ["Page put back to its version before the refresh", "أُعيدت الصفحة إلى نسختها قبل التحديث"],
  "page_refresh.start": ["Refresh of all pages started", "بدأ تحديث كل الصفحات"],
  "page_refresh.continue": ["Refresh continued with the other pages", "استمر التحديث مع باقي الصفحات"],
  "page_refresh.stop": ["Refresh of all pages stopped", "أُوقف تحديث كل الصفحات"],
  "page_refresh.undo": ["Refresh of all pages taken back", "أُلغي تحديث كل الصفحات"],
  "publication.plan_tier_republish": ["Page republished for the plan change", "أُعيد نشر الصفحة بسبب تغيير الخطة"],
  "publication.rollback": ["Page rolled back", "إرجاع الصفحة لنسخة سابقة"],
  "catalog.rollback": ["Catalog rolled back", "إرجاع الكتالوج لنسخة سابقة"],
  "catalog.branch.link": ["Catalog linked to branch", "ربط الكتالوج بالفرع"],
  "schedule.create": ["Schedule saved", "حفظ جدول"],
  "schedule.transition": ["Schedule published", "نشر جدول"],
  "schedule.cancel": ["Schedule cancelled", "إلغاء جدول"],
  "card.replace": ["Card replaced", "استبدال بطاقة"],
  "wifi_form.configure": ["Wi-Fi form set up", "إعداد نموذج الواي فاي"],
  "wifi_lead.delete": ["Wi-Fi lead deleted", "حذف عميل محتمل"],
  "wifi_leads.entitlement.grant": ["Leads access given", "منح صلاحية العملاء المحتملين"],
  "wifi_leads.entitlement.revoke": ["Leads access removed", "سحب صلاحية العملاء المحتملين"],
  "staff.access.update": ["Staff access changed", "تغيير صلاحيات الفريق"],
  "staff.page_preset.assign": ["Page template applied", "تطبيق قالب الصفحة"],
  "staff.palette.create": ["Colour palette created", "إنشاء لوحة ألوان"],
  "staff.palette.update": ["Colour palette edited", "تعديل لوحة ألوان"],
  "staff.palette.archive": ["Colour palette archived", "أرشفة لوحة ألوان"],
  "staff.recovery.read": ["Recovery status viewed", "عرض حالة الاسترداد"],
  "schedule.save": ["Schedule saved", "حفظ جدول"],
  "schedule.publish": ["Schedule published", "نشر جدول"],
  "wifi_lead.search": ["Wi-Fi leads viewed", "عرض العملاء المحتملين"],
  "wifi_lead.export": ["Wi-Fi leads downloaded", "تنزيل العملاء المحتملين"],
  "page.archive": ["Page archived", "أرشفة صفحة"],
  "page.restore": ["Page restored", "استعادة صفحة"],
  "page.slug.approved": ["Page address approved", "الموافقة على رابط الصفحة"],
  "page.slug.rejected": ["Page address refused", "رفض رابط الصفحة"],
  "page.order_stops.stop": ["Ordering stopped", "إيقاف الطلبات"],
  "page.order_stops.resume": ["Ordering resumed", "استئناف الطلبات"],
  assigned: ["Card assigned", "ربط بطاقة"], reassigned: ["Card moved to another page", "نقل بطاقة إلى صفحة أخرى"],
  activated: ["Card turned on", "تفعيل بطاقة"], deactivated: ["Card turned off", "إيقاف بطاقة"],
  disabled: ["Card disabled", "تعطيل بطاقة"], retired: ["Card retired", "استبعاد بطاقة"],
  "catalog.product.create": ["Product added", "إضافة منتج"],
  "catalog.product.update": ["Product edited", "تعديل منتج"],
  "catalog.product.sold_out": ["Product availability changed", "تغيير توفر منتج"],
  "catalog.product.undo": ["Product change undone", "التراجع عن تعديل منتج"],
  "business.palette.owner_choose": ["Owner chose the colours", "اختار المالك الألوان"],
  "business.site_template.owner_choose": ["Owner chose the page design", "اختار المالك تصميم الصفحة"],
  "business.qr_style.update": ["QR style changed", "تغيير شكل رمز QR"],
  loyalty_program_changed: ["Loyalty card changed", "تغيير بطاقة الولاء"],
  loyalty_stamp_count_corrected: ["Stamp count corrected", "تصحيح عدد الأختام"],
  "telegram.link": ["Telegram linked", "ربط تيليجرام"],
  "telegram.unlink": ["Telegram unlinked", "فصل تيليجرام"],
  "telegram.refused": ["Telegram request refused", "رفض طلب من تيليجرام"],
  "manufacturing.batch.create": ["Card batch created", "إنشاء دفعة بطاقات"],
  "owner.issue": ["Owner invitation sent", "إرسال دعوة المالك"],
  "owner.resend": ["Owner invitation resent", "إعادة إرسال دعوة المالك"],
  "owner.revoke": ["Owner invitation cancelled", "إلغاء دعوة المالك"],
  "owner.membership-revoke": ["Owner access removed", "سحب صلاحية المالك"],
  "owner.recovery": ["Owner account recovery started", "بدء استعادة حساب المالك"],
  "owner.collaborator-invite": ["Team member invited", "دعوة عضو للفريق"],
  "owner.collaborator-grants": ["Team member access changed", "تغيير صلاحيات عضو الفريق"],
  "owner.collaborator-issue": ["Team invitation sent", "إرسال دعوة لعضو"],
  "owner.collaborator-resend": ["Team invitation resent", "إعادة إرسال دعوة عضو"],
  "owner.collaborator-revoke": ["Team member removed", "إزالة عضو من الفريق"],
};
/** Arabic never falls back to English words: an unknown code reads as a general "activity". */
const fallback = (code: string, locale: StaffLocale, arabic: string) => locale === "ar" ? arabic : humanizeCode(code);
/** Invitation operations carry the business id after the name ("owner.issue.<id>"); the name alone has the words. */
export const auditActionLabel = (operation: string, locale: StaffLocale, entityType = "") => {
  const name = /^owner\.(?:issue|resend|revoke|membership-revoke|recovery|collaborator-[a-z]+)(?=\.)/.exec(operation)?.[0] ?? operation;
  const known = pick(ACTIONS[name], locale);
  if (known) return known;
  // Some writes are recorded under their request's id instead of a name: say what was changed, never the id.
  if (!ID_IN_NAME.test(name)) return fallback(name, locale, "نشاط آخر");
  const thing = pick(ENTITIES[entityType], locale);
  if (locale === "ar") return thing ? `تغيير: ${thing}` : "تغيير";
  return thing ? `${thing} changed` : "Change";
};
const ID_IN_NAME = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const ENTITIES: Record<string, Pair> = {
  business: ["Business", "النشاط"], branch: ["Branch", "الفرع"], page: ["Page", "الصفحة"], draft: ["Page draft", "مسودة الصفحة"],
  publication: ["Published page", "الصفحة المنشورة"], catalog: ["Catalog", "الكتالوج"], schedule: ["Schedule", "الجدول"], card: ["Card", "البطاقة"],
  palette: ["Colour palette", "لوحة الألوان"], wifi_lead: ["Wi-Fi lead", "عميل محتمل"], invitation: ["Invitation", "الدعوة"], media: ["Photo", "الصورة"],
  page_schedule: ["Schedule", "الجدول"], schedule_job: ["Scheduled change", "تغيير مجدول"], business_page: ["Page", "الصفحة"], section: ["Page section", "قسم الصفحة"],
  business_brand_settings: ["Business brand", "هوية النشاط"], business_feature_entitlement: ["Feature access", "صلاحية ميزة"], profile_palette: ["Colour palette", "لوحة الألوان"],
  slug_change_request: ["Page address request", "طلب رابط الصفحة"], staff_identity: ["Staff member", "عضو الفريق"], wifi_form: ["Wi-Fi form", "نموذج الواي فاي"],
  wifi_leads: ["Wi-Fi leads", "العملاء المحتملون"], wifi_lead_access: ["Wi-Fi leads", "العملاء المحتملون"], owner_invitation: ["Owner invitation", "دعوة المالك"],
  owner_membership: ["Owner access", "صلاحية المالك"], owner_recovery: ["Owner account recovery", "استعادة حساب المالك"],
  catalog_product: ["Product", "المنتج"], catalog_change: ["Product change", "تعديل منتج"], telegram_bot: ["Telegram", "تيليجرام"],
  loyalty_program: ["Loyalty card", "بطاقة الولاء"], loyalty_card: ["Customer's loyalty card", "بطاقة ولاء العميل"],
};
export const auditEntityLabel = (entityType: string, locale: StaffLocale) => pick(ENTITIES[entityType], locale) ?? fallback(entityType, locale, "عنصر");

const OUTCOMES: Record<string, Pair> = {
  succeeded: ["Done", "تم"], success: ["Done", "تم"], denied: ["Refused", "مرفوض"], failed: ["Failed", "فشل"], rejected: ["Refused", "مرفوض"],
};
export const auditOutcomeLabel = (outcome: string, locale: StaffLocale) => pick(OUTCOMES[outcome], locale) ?? fallback(outcome, locale, "حالة أخرى");

/** Who did it, without showing sign-in ids: an email stays, the scheduler is "Automatic", other ids become a plain word. */
export function auditActorLabel(actorId: string, locale: StaffLocale): string {
  if (actorId.includes("@")) return actorId;
  if (actorId.startsWith("system")) return locale === "ar" ? "تلقائي" : "Automatic";
  return locale === "ar" ? "مستخدم مسجّل" : "Signed-in user";
}

/** One name for plans everywhere: "Tier 3", whether the service sends 3 or "T3". */
export function planTierLabel(value: string | number | null | undefined, locale: StaffLocale): string {
  const tier = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/^T/i, "")) : NaN;
  if (!Number.isInteger(tier) || tier < 1) return locale === "ar" ? "غير محددة" : "Not set";
  return locale === "ar" ? `الباقة ${tier}` : `Tier ${tier}`;
}

/** The plan with its Pro switch: "Tier 2" or "Tier 2 Pro". */
export function planLabel(value: string | number | null | undefined, pro: boolean | number | undefined, locale: StaffLocale): string {
  const label = planTierLabel(value, locale);
  return pro && label !== planTierLabel(null, locale) ? `${label} Pro` : label;
}

/** EGP per month, [first branch, each extra branch] without and with Pro (the owner's plans table, Dec 30 2026). Words only: nothing bills from these. */
const MONTHLY_EGP = [[[350, 260], [700, 525]], [[700, 525], [1050, 790]], [[1050, 790], [1400, 1050]]] as const;

/** The monthly price for a café with this many branch pages; one with no page yet pays the first branch. */
export function monthlyPriceEgp(tier: number, pro: boolean, pages: number): number {
  const [first, extra] = MONTHLY_EGP[tier - 1]![pro ? 1 : 0];
  return first + extra * Math.max(0, pages - 1);
}

export function monthlyPriceLabel(tier: number, pro: boolean, pages: number, locale: StaffLocale): string {
  const count = Math.max(1, pages), price = monthlyPriceEgp(tier, pro, count).toLocaleString("en-US");
  return locale === "ar" ? `${price} جنيه شهريًا (${arCount(count, ["فرع واحد", "فرعان", "فروع", "فرعًا"])})` : `EGP ${price} a month for ${enCount(count, "branch", "branches")}`;
}

const BUSINESS_STATUS: Record<string, Pair> = { active: ["Active", "نشط"], inactive: ["Inactive", "غير نشط"], archived: ["Archived", "مؤرشف"], deleted: ["Deleted", "محذوف"] };
export const businessStatusLabel = (status: string, locale: StaffLocale) => pick(BUSINESS_STATUS[status], locale) ?? humanizeCode(status);

const PAGE_AVAILABILITY: Record<string, Pair> = { available: ["Visible", "ظاهرة"], unavailable: ["Hidden", "مخفية"], takedown: ["Turned off", "متوقفة"] };
export const pageAvailabilityLabel = (state: string, locale: StaffLocale) => pick(PAGE_AVAILABILITY[state], locale) ?? humanizeCode(state);

const CARD_STATE: Record<string, Pair> = { inactive: ["Not in use", "غير مستخدمة"], active: ["Active", "نشطة"], disabled: ["Deactivated", "معطّلة"], retired: ["Retired", "مسحوبة"] };
/** A card's state as a word, for the card list, its filter and the batch counts. */
export const cardStateLabel = (state: string, locale: StaffLocale) => pick(CARD_STATE[state], locale) ?? fallback(state, locale, "حالة أخرى");

export const cardsCountLabel = (count: number, locale: StaffLocale) => locale === "ar" ? arCount(count, ["بطاقة واحدة", "بطاقتان", "بطاقات", "بطاقة"]) : enCount(count, "card");

/** The message after a card batch is made: "B-12 created with 25 cards." */
export function batchCreatedLabel(batchCode: string, quantity: number, locale: StaffLocale): string {
  return locale === "ar" ? `تم إنشاء الدفعة ${batchCode} وفيها ${cardsCountLabel(quantity, "ar")}.` : `${batchCode} created with ${cardsCountLabel(quantity, "en")}.`;
}

const PAGE_KIND: Record<string, Pair> = { main: ["Main page", "الصفحة الرئيسية"], branch: ["Branch", "فرع"] };
export const pageKindLabel = (kind: string, locale: StaffLocale) => pick(PAGE_KIND[kind], locale) ?? humanizeCode(kind);

/** "1 schedule", "3 schedules" (drafts, scheduled and live; ended or cancelled ones are not counted). Arabic uses its own counted forms. */
export function schedulesCountLabel(count: number, locale: StaffLocale): string {
  if (locale === "ar") return count === 0 ? "لا توجد جداول" : count === 1 ? "جدول واحد" : count === 2 ? "جدولان" : count <= 10 ? `${count} جداول` : `${count} جدولاً`;
  return `${count} ${count === 1 ? "schedule" : "schedules"}`;
}

/** The Overview "Business status" card facts, labelled in the staff member's language. */
export function overviewFacts(data: Pick<StaffOverview, "business" | "pages">, locale: StaffLocale): Array<[string, string]> {
  const ar = locale === "ar";
  return [
    [ar ? "النشاط التجاري" : "Business", data.business.name],
    [ar ? "الحالة" : "Status", businessStatusLabel(data.business.status, locale)],
    [ar ? "الخطة" : "Plan", planLabel(data.business.planTier, data.business.planPro, locale)],
    [ar ? "الصفحات" : "Pages", String(data.pages.length)],
  ];
}

/** A recent-activity row as words: what happened, then on what and how it ended. Ids stay out (they are in the row's tooltip). */
export function activityLine(item: { operation: string; entityType: string; outcome: string }, locale: StaffLocale) {
  return { action: auditActionLabel(item.operation, locale, item.entityType), detail: `${auditEntityLabel(item.entityType, locale)} · ${auditOutcomeLabel(item.outcome, locale)}` };
}

/** Shown on a page whose draft is ahead of the published page (the owner saved edits and has not published them). */
export const unpublishedChangesLabel = (locale: StaffLocale) => locale === "ar" ? "تغييرات غير منشورة" : "Unpublished changes";

/** Media list with nothing to show: "no matches" only once something was searched for. */
export function mediaEmptyState(search: string, locale: StaffLocale): { title: string; description: string } {
  const ar = locale === "ar";
  if (!search.trim()) return ar
    ? { title: "لا توجد وسائط بعد", description: "لم تُرفع صور لهذا النشاط بعد." }
    : { title: "No media yet", description: "No photos have been uploaded for this business yet." };
  return ar
    ? { title: "لا توجد وسائط مطابقة", description: "امسح البحث أو جرّب كلمة أخرى." }
    : { title: "No matching media", description: "Clear the search or try other words." };
}

/** One media item as a choice for the logo or cover: its page, size and upload date, never its id. */
export function photoChoiceLabel(asset: { pageTitle: string; width: number | null; height: number | null; createdAt: string }, locale: StaffLocale, formatDate: (value: string, locale: StaffLocale) => string): string {
  const size = asset.width && asset.height ? `${asset.width}×${asset.height}` : (locale === "ar" ? "مقاس غير معروف" : "size unknown");
  return `${asset.pageTitle} · ${size} · ${formatDate(asset.createdAt, locale)}`;
}

/** The Profile factory page record as labelled facts. The address stays as it is; the template, states and language read as words. */
export function pageFacts(record: { title: string; slug: string; templateId: string; language: string; draftRevision: number; publicationVersion: number | null; availabilityState: string; catalogEnabled: boolean }, locale: StaffLocale): Array<[string, string]> {
  const ar = locale === "ar";
  const language = record.language === "ar" ? (ar ? "العربية" : "Arabic") : record.language === "en" ? (ar ? "الإنجليزية" : "English") : record.language;
  return [
    [ar ? "الاسم" : "Name", record.title],
    [ar ? "الرابط" : "Page address", record.slug],
    [ar ? "القالب" : "Template", record.templateId === "profile-default" ? (ar ? "الملف الافتراضي" : "Default profile") : record.templateId],
    [ar ? "اللغة" : "Language", language],
    [ar ? "إصدار المسودة" : "Draft version", String(record.draftRevision)],
    [ar ? "الإصدار المنشور" : "Published version", record.publicationVersion == null ? "—" : String(record.publicationVersion)],
    [ar ? "الإتاحة" : "Availability", pageAvailabilityLabel(record.availabilityState, locale)],
    [ar ? "الكتالوج" : "Catalog", record.catalogEnabled ? (ar ? "مفعّل" : "Enabled") : (ar ? "غير مفعّل" : "Disabled")],
  ];
}

/** Said after a palette or brand colour save: guests see the new colours only once the owner publishes again. */
export const republishNote = (locale: StaffLocale) => locale === "ar" ? "يرى الزوار التغيير بعد النشر التالي من صاحب النشاط." : "Guests see the change after the owner's next publish.";

const LEAD_FIELDS: Record<string, Pair> = { name: ["Name", "الاسم"], phone: ["Phone", "الهاتف"], email: ["Email", "البريد الإلكتروني"] };
/** A Wi-Fi sign-up field as a word; a café's own field keeps its key, without the code punctuation. */
export const leadFieldLabel = (key: string, locale: StaffLocale) => pick(LEAD_FIELDS[key.toLowerCase()], locale) ?? humanizeCode(key);

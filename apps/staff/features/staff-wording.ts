/** Plain wording for values the staff service returns as codes (audit actions, plan tiers, statuses). Display only. */
import type { StaffLocale } from "./staff-labels";
import type { StaffOverview } from "./staff-api";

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
};
export const auditActionLabel = (operation: string, locale: StaffLocale) => pick(ACTIONS[operation], locale) ?? humanizeCode(operation);

const ENTITIES: Record<string, Pair> = {
  business: ["Business", "النشاط"], branch: ["Branch", "الفرع"], page: ["Page", "الصفحة"], draft: ["Page draft", "مسودة الصفحة"],
  publication: ["Published page", "الصفحة المنشورة"], catalog: ["Catalog", "الكتالوج"], schedule: ["Schedule", "الجدول"], card: ["Card", "البطاقة"],
  palette: ["Colour palette", "لوحة الألوان"], wifi_lead: ["Wi-Fi lead", "عميل محتمل"], invitation: ["Invitation", "الدعوة"], media: ["Photo", "الصورة"],
};
export const auditEntityLabel = (entityType: string, locale: StaffLocale) => pick(ENTITIES[entityType], locale) ?? humanizeCode(entityType);

const OUTCOMES: Record<string, Pair> = {
  succeeded: ["Done", "تم"], success: ["Done", "تم"], denied: ["Refused", "مرفوض"], failed: ["Failed", "فشل"], rejected: ["Refused", "مرفوض"],
};
export const auditOutcomeLabel = (outcome: string, locale: StaffLocale) => pick(OUTCOMES[outcome], locale) ?? humanizeCode(outcome);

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
  return locale === "ar" ? `الفئة ${tier}` : `Tier ${tier}`;
}

const BUSINESS_STATUS: Record<string, Pair> = { active: ["Active", "نشط"], inactive: ["Inactive", "غير نشط"], archived: ["Archived", "مؤرشف"], deleted: ["Deleted", "محذوف"] };
export const businessStatusLabel = (status: string, locale: StaffLocale) => pick(BUSINESS_STATUS[status], locale) ?? humanizeCode(status);

const PAGE_AVAILABILITY: Record<string, Pair> = { available: ["Visible", "ظاهرة"], unavailable: ["Hidden", "مخفية"], takedown: ["Taken down", "موقوفة"] };
export const pageAvailabilityLabel = (state: string, locale: StaffLocale) => pick(PAGE_AVAILABILITY[state], locale) ?? humanizeCode(state);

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
    [ar ? "الخطة" : "Plan", planTierLabel(data.business.planTier, locale)],
    [ar ? "الصفحات" : "Pages", String(data.pages.length)],
  ];
}

/** A recent-activity row as words: what happened, then on what and how it ended. Ids stay out (they are in the row's tooltip). */
export function activityLine(item: { operation: string; entityType: string; outcome: string }, locale: StaffLocale) {
  return { action: auditActionLabel(item.operation, locale), detail: `${auditEntityLabel(item.entityType, locale)} · ${auditOutcomeLabel(item.outcome, locale)}` };
}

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

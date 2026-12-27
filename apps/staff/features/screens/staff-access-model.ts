/**
 * Staff access screen rules for display only: labels, which controls a row may offer, and the plain-language
 * consequences shown before a change. The Worker (`routes/staff-admin.ts`) stays the authority for every write.
 */
import type { StaffAccessRecord } from "../staff-api";

export type StaffRole = StaffAccessRecord["role"];
export type AccessLocale = "en" | "ar";
export const staffRoles: readonly StaffRole[] = ["administrator", "publisher", "editor", "inventory", "auditor"];

/** Mirrors `security/capabilities.ts` so the confirm dialog can say what a role change adds or removes. */
export const roleCapabilities: Readonly<Record<StaffRole, readonly string[]>> = {
  administrator: ["read", "edit", "media", "publish", "inventory", "export", "delete", "entitlement:manage", "leads:read", "leads:export", "palettes:manage"],
  publisher: ["read", "edit", "media", "publish"],
  editor: ["read", "edit", "media"],
  inventory: ["read", "inventory", "export"],
  auditor: ["read", "leads:read"],
};

const roleNames: Record<StaffRole, [string, string]> = {
  administrator: ["Administrator", "مسؤول"],
  publisher: ["Publisher", "ناشر"],
  editor: ["Editor", "محرر"],
  inventory: ["Inventory", "إدارة المخزون"],
  auditor: ["Auditor", "مراجع"],
};

const capabilityNames: Record<string, [string, string]> = {
  read: ["see businesses and pages", "عرض الأنشطة والصفحات"],
  edit: ["change business and page details", "تعديل بيانات الأنشطة والصفحات"],
  media: ["add and delete photos", "رفع الصور وحذفها"],
  publish: ["publish and turn off pages", "نشر الصفحات وإيقافها"],
  inventory: ["make and assign cards", "إنشاء البطاقات وربطها بالصفحات"],
  export: ["download card files and see recovery", "تنزيل ملفات البطاقات وعرض الاسترداد"],
  delete: ["delete Wi-Fi sign-ups", "حذف تسجيلات الواي فاي"],
  "entitlement:manage": ["change plans and archive businesses", "تغيير الخطط وأرشفة الأنشطة"],
  "leads:read": ["see Wi-Fi sign-ups", "عرض تسجيلات الواي فاي"],
  "leads:export": ["download Wi-Fi sign-ups", "تنزيل تسجيلات الواي فاي"],
  "palettes:manage": ["add and change colour sets", "إضافة مجموعات الألوان وتعديلها"],
};

const pick = (pair: [string, string], locale: AccessLocale) => pair[locale === "ar" ? 1 : 0];
export const roleLabel = (role: StaffRole, locale: AccessLocale) => pick(roleNames[role], locale);
export const capabilityLabel = (capability: string, locale: AccessLocale) => capabilityNames[capability] ? pick(capabilityNames[capability], locale) : capability;
export const capabilityList = (capabilities: readonly string[], locale: AccessLocale) =>
  capabilities.map((capability) => capabilityLabel(capability, locale)).join(" · ");

export type RowLimits = {
  /** The signed-in administrator's own row: the Worker refuses self demotion or deactivation. */
  self: boolean;
  /** The only active administrator: demoting or deactivating would lock everyone out. */
  lastAdministrator: boolean;
  canChangeRole: boolean;
  canToggleActive: boolean;
};

export function rowLimits(record: StaffAccessRecord, staff: readonly StaffAccessRecord[], viewer: string | undefined): RowLimits {
  const self = viewer !== undefined && record.subject === viewer;
  const activeAdministrators = staff.filter((entry) => entry.role === "administrator" && Boolean(entry.active)).length;
  const lastAdministrator = record.role === "administrator" && Boolean(record.active) && activeAdministrators <= 1;
  const locked = self || lastAdministrator;
  return { self, lastAdministrator, canChangeRole: !locked, canToggleActive: !locked };
}

/** Plain-language lines for the confirm dialog: the first line is the headline, the rest are details. */
export function changeConsequences(record: StaffAccessRecord, change: { role: StaffRole; active: boolean }, locale: AccessLocale): string[] {
  const ar = locale === "ar";
  const lines: string[] = [];
  if (change.active !== Boolean(record.active)) {
    lines.push(change.active
      ? (ar ? `سيتمكن ${record.subject} من الدخول إلى تطبيق الفريق مرة أخرى.` : `${record.subject} can sign in to the staff app again.`)
      : (ar ? `لن يتمكن ${record.subject} من استخدام تطبيق الفريق حتى يعيد مسؤول تفعيله.` : `${record.subject} can no longer use the staff app until an administrator activates them again.`));
  }
  if (change.role !== record.role) {
    lines.push(ar
      ? `الدور: ${roleLabel(record.role, locale)} ← ${roleLabel(change.role, locale)}.`
      : `Role: ${roleLabel(record.role, locale)} → ${roleLabel(change.role, locale)}.`);
    const before = new Set(roleCapabilities[record.role]);
    const after = new Set(roleCapabilities[change.role]);
    const gained = [...after].filter((capability) => !before.has(capability));
    const lost = [...before].filter((capability) => !after.has(capability));
    if (gained.length) lines.push(ar ? `يضيف: ${capabilityList(gained, locale)}.` : `Adds: ${capabilityList(gained, locale)}.`);
    if (lost.length) lines.push(ar ? `يزيل: ${capabilityList(lost, locale)}.` : `Removes: ${capabilityList(lost, locale)}.`);
  }
  lines.push(ar ? "يُحفظ السبب في سجل التدقيق." : "The reason is saved in the audit log.");
  return lines;
}

const errorCopy: Record<string, [string, string]> = {
  revision_conflict: ["Staff access changed since it was loaded. The list was refreshed; review the current role and try again.", "تغيّرت صلاحية الموظف منذ تحميلها. تم تحديث القائمة؛ راجع الدور الحالي ثم أعد المحاولة."],
  self_access_change_forbidden: ["You cannot remove your own administrator access.", "لا يمكنك إزالة صلاحية المسؤول عن حسابك."],
  last_administrator: ["At least one active administrator must remain.", "يجب الإبقاء على مسؤول نشط واحد على الأقل."],
  forbidden: ["Your administrator access is no longer available. Refresh the list or sign in again.", "لم تعد صلاحية المسؤول متاحة. حدّث القائمة أو سجّل الدخول مجدداً."],
  staff_access_update_failed: ["Staff access could not be saved. Refresh the list and try again.", "تعذر حفظ صلاحية الموظف. حدّث القائمة ثم أعد المحاولة."],
  invalid_input: ["Check the change reason and try again.", "تحقق من سبب التغيير ثم أعد المحاولة."],
};

export function accessErrorCopy(code: string, locale: AccessLocale) {
  const pair = errorCopy[code] ?? ["Staff access could not be updated. Refresh the list and try again.", "تعذر تحديث صلاحية الموظف. حدّث القائمة ثم أعد المحاولة."];
  return pick(pair, locale);
}

/** Active rows first, then inactive, each alphabetical, so a deactivated person is easy to find again. */
export function orderedStaff(staff: readonly StaffAccessRecord[], search: string): StaffAccessRecord[] {
  const term = search.trim().toLowerCase();
  return staff
    .filter((record) => !term || record.subject.toLowerCase().includes(term) || roleNames[record.role].some((name) => name.toLowerCase().includes(term)))
    .sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)) || a.subject.localeCompare(b.subject));
}

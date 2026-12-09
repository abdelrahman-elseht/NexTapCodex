/** Staff staff access screen module. */
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { staffApi } from "../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../staff-state";
import { ScreenHeader, Field } from "./shared";

export function StaffAccessScreen() {
  const locale = useLocale(); const ar = locale === "ar";
  const access = useRequest((signal) => staffApi.staffAccess(signal), "staff-access");
  const [reason, setReason] = useState(""); const [message, setMessage] = useState(""); const [pending, setPending] = useState(false);
  async function update(record: import("../staff-api").StaffAccessRecord, role: import("../staff-api").StaffAccessRecord["role"], active: boolean) {
    setPending(true); setMessage("");
    try { await staffApi.updateStaffAccess(record.subject, { role, active, expectedRole: record.role, expectedActive: Boolean(record.active), expectedUpdatedAt: record.updatedAt, reason });
      setReason(""); setMessage(ar ? "تم تحديث صلاحية الموظف." : "Staff access updated."); access.reload();
    } catch (error) { setMessage(accessErrorCopy(failed(error).code, ar)); access.reload(); } finally { setPending(false); }
  }
  function accessErrorCopy(code: string, arabic: boolean) {
    const messages: Record<string, [string, string]> = {
      revision_conflict: ["Staff access changed since it was loaded. The list was refreshed; review the current role and try again.", "تغيّرت صلاحية الموظف منذ تحميلها. تم تحديث القائمة؛ راجع الدور الحالي ثم أعد المحاولة."],
      self_access_change_forbidden: ["You cannot remove your own administrator access.", "لا يمكنك إزالة صلاحية المسؤول عن حسابك."],
      last_administrator: ["At least one active administrator must remain.", "يجب الإبقاء على مسؤول نشط واحد على الأقل."],
      forbidden: ["Your administrator access is no longer available. Refresh the list or sign in again.", "لم تعد صلاحية المسؤول متاحة. حدّث القائمة أو سجّل الدخول مجدداً."],
      staff_access_update_failed: ["Staff access could not be saved. Refresh the list and try again.", "تعذر حفظ صلاحية الموظف. حدّث القائمة ثم أعد المحاولة."],
      invalid_input: ["Check the change reason and try again.", "تحقق من سبب التغيير ثم أعد المحاولة."],
    };
    return messages[code]?.[arabic ? 1 : 0] ?? (arabic ? "تعذر تحديث صلاحية الموظف. حدّث القائمة ثم أعد المحاولة." : "Staff access could not be updated. Refresh the list and try again.");
  }
  const roleLabels: Record<import("../staff-api").StaffAccessRecord["role"], string> = {
    administrator: ar ? "مسؤول" : "Administrator",
    publisher: ar ? "ناشر" : "Publisher",
    editor: ar ? "محرر" : "Editor",
    inventory: ar ? "إدارة المخزون" : "Inventory",
    auditor: ar ? "مراجع" : "Auditor",
  };
  const capabilityLabels: Record<string, string> = ar ? {
    read: "القراءة", edit: "التعديل", media: "الوسائط", publish: "النشر", inventory: "المخزون",
    export: "التصدير", delete: "الحذف", "entitlement:manage": "إدارة الاستحقاقات",
    "leads:read": "قراءة العملاء المحتملين", "leads:export": "تصدير العملاء المحتملين",
  } : {};
  return <div className="grid gap-5"><ScreenHeader title={ar ? "إدارة وصول الموظفين" : "Staff access"} description={ar ? "تغيير حالة الموظف أو دوره. الصلاحيات مشتقة من الدور وتُعرض للقراءة فقط." : "Change staff status or role. Capabilities are role-derived and read-only."} />
    <Field id="staff-access-reason" label={ar ? "سبب التغيير" : "Reason for change"} value={reason} onChange={setReason} required help={ar ? "يُحفظ السبب في سجل التدقيق." : "The reason is recorded in the audit log."} />
    <Region state={access.state} retry={access.reload} empty={<EmptyState title={ar ? "لا يوجد موظفون" : "No staff identities"} description={ar ? "لا توجد هويات موظفين لإدارتها." : "There are no staff identities to manage."} />}>{(data) => <div className="grid gap-3">{data.staff.map((record) => <Card key={record.subject}><CardHeader><CardTitle className="text-base"><h2>{record.subject}</h2></CardTitle><CardDescription>{record.active ? (ar ? "نشط" : "Active") : (ar ? "غير نشط" : "Inactive")} · {record.capabilities.map((capability) => capabilityLabels[capability] ?? capability).join(", ")}</CardDescription></CardHeader><CardContent className="flex flex-wrap items-end gap-3"><label className="grid gap-1 text-sm">{ar ? "الدور" : "Role"}<select aria-label={`${ar ? "دور" : "Role for"} ${record.subject}`} className="h-10 rounded-md border bg-background px-3" value={record.role} onChange={(event) => { const role = event.currentTarget.value as typeof record.role; if (reason.trim()) void update(record, role, Boolean(record.active)); }}>{(["administrator", "publisher", "editor", "inventory", "auditor"] as const).map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}</select></label><Button type="button" variant="outline" disabled={pending || !reason.trim()} onClick={() => void update(record, record.role, !record.active)}>{record.active ? (ar ? "إيقاف" : "Deactivate") : (ar ? "تفعيل" : "Activate")}</Button></CardContent></Card>)}</div>}</Region>
    {message && <div className="flex flex-wrap items-center gap-2"><p role="status" className="text-sm text-muted-foreground">{message}</p><Button type="button" size="sm" variant="outline" onClick={access.reload}><RefreshCw aria-hidden="true" />{ar ? "تحديث القائمة" : "Refresh list"}</Button></div>}
  </div>;
}

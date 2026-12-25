/**
 * Staff access screen: active administrators change a staff member's role or active status.
 * Each change is confirmed in a dialog that says what it adds or removes and asks for the audit reason.
 * Display rules live in `staff-access-model.ts`; the Worker rechecks every write.
 */
import { useEffect, useState } from "react";
import { RefreshCw, Search, ShieldAlert } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { EmptyState } from "@/apps/shared/data-state";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { Input } from "@/apps/shared/components/ui/input";
import { staffApi, type StaffAccessRecord } from "../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../staff-state";
import { ScreenHeader, LifecycleDialog } from "./shared";
import { accessErrorCopy, capabilityList, changeConsequences, orderedStaff, roleLabel, rowLimits, staffRoles, type AccessLocale, type StaffRole } from "./staff-access-model";

type PendingChange = { record: StaffAccessRecord; role: StaffRole; active: boolean };

export function StaffAccessScreen() {
  const locale = useLocale(); const ar = locale === "ar";
  const access = useRequest((signal) => staffApi.staffAccess(signal), "staff-access");
  const [search, setSearch] = useState("");
  const [change, setChange] = useState<PendingChange | null>(null);
  const [reason, setReason] = useState(""); const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function confirm() {
    if (!change) return;
    setPending(true); setMessage(null);
    const { record, role, active } = change;
    try {
      await staffApi.updateStaffAccess(record.subject, { role, active, expectedRole: record.role, expectedActive: Boolean(record.active), expectedUpdatedAt: record.updatedAt, reason });
      setMessage({ text: ar ? "تم تحديث صلاحية الموظف." : "Staff access updated.", error: false });
    } catch (error) {
      setMessage({ text: accessErrorCopy(failed(error, locale).code, locale), error: true });
    } finally {
      setPending(false); setChange(null); setReason(""); access.reload();
    }
  }

  const denied = access.state.status === "error" && access.state.error.code === "forbidden";
  return <div className="grid gap-5">
    <ScreenHeader title={ar ? "إدارة وصول الموظفين" : "Staff access"} description={ar ? "غيّر دور الموظف أو حالته. الصلاحيات تأتي من الدور وتُعرض للقراءة فقط." : "Change a staff member's role or status. What each person can do comes from their role."} />
    {denied ? <EmptyState title={ar ? "للمسؤولين فقط" : "Administrators only"} description={ar ? "يمكن فقط للمسؤول النشط إدارة وصول الموظفين. اطلب من مسؤول NexTap تغيير دورك إذا احتجت ذلك." : "Only an active administrator can manage staff access. Ask a NexTap administrator to change your role if you need this."} />
      : <Region state={access.state} retry={access.reload} empty={null}>{(data) => data.staff.length === 0
        ? <EmptyState title={ar ? "لا يوجد موظفون" : "No staff identities"} description={ar ? "لا توجد هويات موظفين لإدارتها بعد. يُضاف الموظف عند إعداد دخوله عبر Cloudflare Access." : "There are no staff identities to manage yet. A person is added when their Cloudflare Access sign-in is set up."} />
        : <StaffList staff={data.staff} viewer={data.viewer} search={search} onSearch={setSearch} locale={locale} pending={pending} onChange={(next) => { setMessage(null); setChange(next); }} />}</Region>}
    {message && <div className="flex flex-wrap items-center gap-2">
      <p role={message.error ? "alert" : "status"} className={message.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{message.text}</p>
      <Button type="button" size="sm" variant="outline" onClick={access.reload}><RefreshCw aria-hidden="true" />{ar ? "تحديث القائمة" : "Refresh list"}</Button>
    </div>}
    <LifecycleDialog open={change !== null} onOpenChange={(open) => { if (!open) { setChange(null); setReason(""); } }}
      title={change ? dialogTitle(change, locale) : ""} consequences={change ? changeConsequences(change.record, change, locale) : []}
      reason={reason} onReasonChange={setReason} onConfirm={() => void confirm()} pending={pending} locale={locale} />
  </div>;
}

function dialogTitle({ record, role, active }: PendingChange, locale: AccessLocale) {
  const ar = locale === "ar";
  if (active !== Boolean(record.active)) return active ? (ar ? `تفعيل ${record.subject}؟` : `Activate ${record.subject}?`) : (ar ? `إيقاف ${record.subject}؟` : `Deactivate ${record.subject}?`);
  return ar ? `تغيير دور ${record.subject} إلى ${roleLabel(role, locale)}؟` : `Change ${record.subject} to ${roleLabel(role, locale)}?`;
}

export function StaffList({ staff, viewer, search, onSearch, locale, pending, onChange }: {
  staff: StaffAccessRecord[]; viewer: string | undefined; search: string; onSearch: (value: string) => void;
  locale: AccessLocale; pending: boolean; onChange: (change: PendingChange) => void;
}) {
  const ar = locale === "ar";
  const rows = orderedStaff(staff, search);
  const activeCount = staff.filter((record) => record.active).length;
  return <div className="grid gap-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <label className="relative block w-full max-w-sm" htmlFor="staff-access-search">
        <span className="sr-only">{ar ? "ابحث عن موظف" : "Search staff"}</span>
        <Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-muted-foreground" aria-hidden="true" />
        <Input id="staff-access-search" className="ps-9" type="search" placeholder={ar ? "ابحث بالاسم أو الدور…" : "Search by name or role…"} value={search} onChange={(event) => onSearch(event.target.value)} />
      </label>
      <p className="text-sm text-muted-foreground">{ar ? `${activeCount} نشط من ${staff.length}` : `${activeCount} active of ${staff.length}`}</p>
    </div>
    <p className="text-xs text-muted-foreground">{ar ? "لتغيير دور: اختر الدور الجديد، ثم اضغط «حفظ الدور»." : "To change a role, choose the new one, then press Save role."}</p>
    {rows.length === 0
      ? <EmptyState title={ar ? "لا نتائج" : "No matches"} description={ar ? "لا يوجد موظف بهذا الاسم أو الدور." : "No staff member matches that name or role."} action={<Button type="button" variant="outline" onClick={() => onSearch("")}>{ar ? "مسح البحث" : "Clear search"}</Button>} />
      : rows.map((record) => <StaffRow key={record.subject} record={record} limits={rowLimits(record, staff, viewer)} locale={locale} pending={pending} onChange={onChange} />)}
  </div>;
}

function StaffRow({ record, limits, locale, pending, onChange }: {
  record: StaffAccessRecord; limits: ReturnType<typeof rowLimits>; locale: AccessLocale; pending: boolean; onChange: (change: PendingChange) => void;
}) {
  const ar = locale === "ar";
  const [role, setRole] = useState<StaffRole>(record.role);
  useEffect(() => setRole(record.role), [record.role, record.updatedAt]);
  const active = Boolean(record.active);
  const lockReason = limits.self
    ? (ar ? "هذا حسابك. يمكن لمسؤول آخر فقط تغيير دورك أو إيقافك." : "This is you. Only another administrator can change your role or deactivate you.")
    : limits.lastAdministrator ? (ar ? "هذا هو المسؤول النشط الوحيد. اجعل شخصاً آخر مسؤولاً أولاً." : "This is the only active administrator. Make someone else an administrator first.") : "";
  const selectId = `staff-role-${record.subject}`;
  return <Card data-staff-subject={record.subject} className={active ? undefined : "opacity-80"}>
    <CardHeader>
      <CardTitle className="flex flex-wrap items-center gap-2 text-base"><h2><bdi>{record.subject}</bdi></h2>
        {limits.self && <Badge variant="secondary">{ar ? "أنت" : "You"}</Badge>}
        <Badge variant={active ? "outline" : "destructive"}>{active ? (ar ? "نشط" : "Active") : (ar ? "غير نشط" : "Inactive")}</Badge>
      </CardTitle>
      <CardDescription>{ar ? "يستطيع" : "Can"}: {capabilityList(record.capabilities, locale)}</CardDescription>
    </CardHeader>
    <CardContent className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm" htmlFor={selectId}>{ar ? "الدور" : "Role"}
          <select id={selectId} aria-label={`${ar ? "دور" : "Role for"} ${record.subject}`} className="h-10 rounded-md border bg-background px-3 disabled:opacity-60" value={role} disabled={!limits.canChangeRole || pending} onChange={(event) => setRole(event.currentTarget.value as StaffRole)}>
            {staffRoles.map((option) => <option key={option} value={option}>{roleLabel(option, locale)}</option>)}
          </select>
        </label>
        <Button type="button" disabled={pending || role === record.role || !limits.canChangeRole} onClick={() => onChange({ record, role, active })}>{ar ? "حفظ الدور" : "Save role"}</Button>
        {role !== record.role && <Button type="button" variant="ghost" disabled={pending} onClick={() => setRole(record.role)}>{ar ? "تراجع" : "Undo"}</Button>}
        <Button type="button" variant="outline" disabled={pending || !limits.canToggleActive} onClick={() => onChange({ record, role: record.role, active: !active })}>{active ? (ar ? "إيقاف" : "Deactivate") : (ar ? "تفعيل" : "Activate")}</Button>
      </div>
      {lockReason && <p className="flex items-start gap-2 text-sm text-muted-foreground"><ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{lockReason}</p>}
    </CardContent>
  </Card>;
}

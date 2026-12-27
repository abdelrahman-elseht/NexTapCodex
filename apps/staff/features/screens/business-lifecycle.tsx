// Owns staff business details and archive/restore controls shown in business Settings.
import { useState, type FormEvent } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { staffApi } from "../staff-api";
import { failed } from "../staff-state";
import { Field, LifecycleDialog, StillNeeded } from "./shared";
import { NoRight, useAllowed } from "../staff-rights";

export type LifecycleNotice = { text: string; error: boolean };
/** A name typed and not saved, kept while the app stays open: leaving Settings and coming back loses nothing. */
const unsaved = new Map<string, { name: string; reason: string }>();
export function BusinessLifecycle({ business, businessId, locale, notice, onNotice, onSaved }: {
  business: { name: string; status: string; revision: number }; businessId: string; locale: "en" | "ar";
  // held by the caller: the reload after a save redraws these cards
  notice: LifecycleNotice; onNotice: (notice: LifecycleNotice) => void; onSaved: () => void;
}) {
  const ar = locale === "ar";
  const canEdit = useAllowed("edit"); const canArchive = useAllowed("entitlement:manage");
  const [name, setName] = useState(unsaved.get(businessId)?.name ?? business.name); const [reason, setReason] = useState(unsaved.get(businessId)?.reason ?? "");
  function type(nextName: string, nextReason: string) {
    setName(nextName); setReason(nextReason);
    if (nextName === business.name && !nextReason) unsaved.delete(businessId); else unsaved.set(businessId, { name: nextName, reason: nextReason });
  }
  const [action, setAction] = useState<"edit" | "archive" | "restore" | null>(null);
  const [pending, setPending] = useState(false);
  function request(event: FormEvent) { event.preventDefault(); setAction("edit"); }
  async function confirm() {
    if (!action) return;
    setPending(true); onNotice({ text: "", error: false });
    try {
      if (action === "edit") await staffApi.updateBusiness(businessId, { name: name.trim(), expectedRevision: business.revision, reason });
      else await staffApi.setBusinessArchived(businessId, action, { expectedRevision: business.revision, reason });
      onNotice({ error: false, text: action === "edit" ? (ar ? "تم تحديث تفاصيل النشاط." : "Business details updated.") : action === "archive" ? (ar ? "تمت أرشفة النشاط." : "Business archived.") : (ar ? "تمت استعادة النشاط." : "Business restored.") });
      if (action === "edit") unsaved.delete(businessId);
      setReason(""); setAction(null); onSaved();
    } catch (error) { onNotice({ error: true, text: failed(error).message }); setAction(null); onSaved(); }
    finally { setPending(false); }
  }
  const archive = business.status !== "archived";
  const title = action === "edit" ? (ar ? "تأكيد تعديل الاسم؟" : "Confirm business name change?") : action === "archive" ? (ar ? "أرشفة النشاط؟" : "Archive this business?") : (ar ? "استعادة النشاط؟" : "Restore this business?");
  const consequences = action === "edit" ? [ar ? "سيتم تسجيل التغيير وسببه." : "The change and its reason will be audited."] : action === "archive" ? [ar ? "ستصبح كل الصفحات غير متاحة للعامة." : "All pages will become unavailable publicly.", ar ? "سيفقد المالكون الوصول إلى مساحة العمل حتى الاستعادة." : "Owners will lose workspace access until restored."] : [ar ? "ستعود الصفحات إلى حالات الإتاحة السابقة." : "Pages will return to their previous availability.", ar ? "سيستعيد المالكون الوصول إلى مساحة العمل." : "Owners will regain workspace access."];
  return <>
    <div className="grid gap-4 xl:grid-cols-2">
      <Card><CardHeader><CardTitle>{ar ? "تفاصيل النشاط" : "Business details"}</CardTitle><CardDescription>{ar ? "عدّل الاسم مع تسجيل السبب." : "Edit the business name with an audited reason."}</CardDescription></CardHeader><CardContent>
        <form className="grid gap-3" onSubmit={request}><Field id="business-details-name" label={ar ? "اسم النشاط" : "Business name"} value={name} onChange={(value) => type(value, reason)} required />
          <Field id="business-details-reason" label={ar ? "سبب التعديل" : "Reason for change"} value={reason} onChange={(value) => type(name, value)} required />
          <Button type="submit" disabled={!canEdit || pending || !reason.trim() || name.trim() === business.name}>{ar ? "تعديل الاسم" : "Save name"}</Button>
          <NoRight right="edit" does={["change the business name", "بتغيير اسم النشاط"]} locale={locale} />
          {canEdit && !pending && (reason !== "" || name !== business.name) && <StillNeeded locale={locale} items={[name.trim() === business.name && (ar ? "اسم جديد" : "a new name"), !reason.trim() && (ar ? "سبب التعديل" : "the reason")]} />}
        </form>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>{ar ? "منطقة الإجراءات الخطرة" : "Danger zone"}</CardTitle><CardDescription>{ar ? "الأرشفة قابلة للعكس ولا تحذف البيانات." : "Archiving is reversible and keeps the business data."}</CardDescription></CardHeader><CardContent className="grid gap-3">
        <p className="text-sm text-muted-foreground">{archive ? (ar ? "الأرشفة توقف ظهور الصفحات والوصول إلى مساحة العمل." : "Archiving hides pages and suspends owner workspace access.") : (ar ? "الاستعادة تعيد الوصول وظهور الصفحات بحسب حالتها السابقة." : "Restore returns access and each page’s prior public availability.")}</p>
        <Button type="button" variant={archive ? "destructive" : "outline"} disabled={!canArchive || pending} onClick={() => { setReason(""); setAction(archive ? "archive" : "restore"); }}>{archive ? (ar ? "أرشفة النشاط" : "Archive business") : (ar ? "استعادة النشاط" : "Restore business")}</Button>
        <NoRight right="entitlement:manage" does={["archive or restore a business", "بأرشفة النشاط أو استعادته"]} locale={locale} />
      </CardContent></Card>
    </div>
    {notice.text && <p role={notice.error ? "alert" : "status"} className="text-sm">{notice.text}</p>}
    <LifecycleDialog open={action !== null} onOpenChange={(open) => !open && setAction(null)} title={title} consequences={consequences}
      reason={reason} onReasonChange={setReason} onConfirm={() => void confirm()} pending={pending} locale={locale} />
  </>;
}

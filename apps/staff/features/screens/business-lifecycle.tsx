// Owns staff business details and archive/restore controls shown in the business overview.
import { useState, type FormEvent } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { staffApi } from "../staff-api";
import { failed } from "../staff-state";
import { Field, LifecycleDialog } from "./shared";

export function BusinessLifecycle({ business, businessId, locale, onSaved }: {
  business: { name: string; status: string; revision: number }; businessId: string; locale: "en" | "ar"; onSaved: () => void;
}) {
  const ar = locale === "ar";
  const [name, setName] = useState(business.name); const [reason, setReason] = useState("");
  const [action, setAction] = useState<"edit" | "archive" | "restore" | null>(null);
  const [pending, setPending] = useState(false); const [message, setMessage] = useState(""); const [isError, setIsError] = useState(false);
  function request(event: FormEvent) { event.preventDefault(); setAction("edit"); }
  async function confirm() {
    if (!action) return;
    setPending(true); setMessage(""); setIsError(false);
    try {
      if (action === "edit") await staffApi.updateBusiness(businessId, { name: name.trim(), expectedRevision: business.revision, reason });
      else await staffApi.setBusinessArchived(businessId, action, { expectedRevision: business.revision, reason });
      setMessage(action === "edit" ? (ar ? "تم تحديث تفاصيل النشاط." : "Business details updated.") : action === "archive" ? (ar ? "تمت أرشفة النشاط." : "Business archived.") : (ar ? "تمت استعادة النشاط." : "Business restored."));
      setReason(""); setAction(null); onSaved();
    } catch (error) { setIsError(true); setMessage(failed(error).message); setAction(null); onSaved(); }
    finally { setPending(false); }
  }
  const archive = business.status !== "archived";
  const title = action === "edit" ? (ar ? "تأكيد تعديل الاسم؟" : "Confirm business name change?") : action === "archive" ? (ar ? "أرشفة النشاط؟" : "Archive this business?") : (ar ? "استعادة النشاط؟" : "Restore this business?");
  const consequences = action === "edit" ? [ar ? "سيتم تسجيل التغيير وسببه." : "The change and its reason will be audited."] : action === "archive" ? [ar ? "ستصبح كل الصفحات غير متاحة للعامة." : "All pages will become unavailable publicly.", ar ? "سيفقد المالكون الوصول إلى مساحة العمل حتى الاستعادة." : "Owners will lose workspace access until restored."] : [ar ? "ستعود الصفحات إلى حالات الإتاحة السابقة." : "Pages will return to their previous availability.", ar ? "سيستعيد المالكون الوصول إلى مساحة العمل." : "Owners will regain workspace access."];
  return <>
    <div className="grid gap-4 xl:grid-cols-2">
      <Card><CardHeader><CardTitle>{ar ? "تفاصيل النشاط" : "Business details"}</CardTitle><CardDescription>{ar ? "عدّل الاسم مع تسجيل السبب." : "Edit the business name with an audited reason."}</CardDescription></CardHeader><CardContent>
        <form className="grid gap-3" onSubmit={request}><Field id="business-details-name" label={ar ? "اسم النشاط" : "Business name"} value={name} onChange={setName} required />
          <Field id="business-details-reason" label={ar ? "سبب التعديل" : "Reason for change"} value={reason} onChange={setReason} required />
          <Button type="submit" disabled={pending || !reason.trim() || name.trim() === business.name}>{ar ? "تعديل الاسم" : "Save name"}</Button>
        </form>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>{ar ? "منطقة الإجراءات الخطرة" : "Danger zone"}</CardTitle><CardDescription>{ar ? "الأرشفة قابلة للعكس ولا تحذف البيانات." : "Archiving is reversible and keeps the business data."}</CardDescription></CardHeader><CardContent className="grid gap-3">
        <p className="text-sm text-muted-foreground">{archive ? (ar ? "الأرشفة توقف ظهور الصفحات والوصول إلى مساحة العمل." : "Archiving hides pages and suspends owner workspace access.") : (ar ? "الاستعادة تعيد الوصول وظهور الصفحات بحسب حالتها السابقة." : "Restore returns access and each page’s prior public availability.")}</p>
        <Button type="button" variant={archive ? "destructive" : "outline"} disabled={pending} onClick={() => { setReason(""); setAction(archive ? "archive" : "restore"); }}>{archive ? (ar ? "أرشفة النشاط" : "Archive business") : (ar ? "استعادة النشاط" : "Restore business")}</Button>
      </CardContent></Card>
    </div>
    {message && <p role={isError ? "alert" : "status"} className="text-sm">{message}</p>}
    <LifecycleDialog open={action !== null} onOpenChange={(open) => !open && setAction(null)} title={title} consequences={consequences}
      reason={reason} onReasonChange={setReason} onConfirm={() => void confirm()} pending={pending} locale={locale} />
  </>;
}

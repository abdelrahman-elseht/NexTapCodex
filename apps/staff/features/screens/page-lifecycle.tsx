// Owns row-level page archive and restore actions in staff page trees.
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { staffApi } from "../staff-api";
import { failed } from "../staff-state";
import { LifecycleDialog } from "./shared";
import { useAllowed } from "../staff-rights";

export function PageLifecycleAction({ businessId, page, businessArchived, locale, onSaved }: {
  businessId: string; page: { pageId: string; pageKind: string; revision: number; archivedAt: string | null };
  businessArchived: boolean; locale: "en" | "ar"; onSaved: () => void;
}) {
  const canPublish = useAllowed("publish");
  const ar = locale === "ar"; const archived = Boolean(page.archivedAt);
  const [open, setOpen] = useState(false); const [reason, setReason] = useState(""); const [pending, setPending] = useState(false);
  const [message, setMessage] = useState(""); const [error, setError] = useState(false);
  async function confirm() {
    setPending(true); setMessage(""); setError(false);
    try {
      await staffApi.setPageArchived(businessId, page.pageId, archived ? "restore" : "archive", { expectedRevision: page.revision, reason });
      setMessage(archived ? (ar ? "تمت استعادة الصفحة." : "Page restored.") : (ar ? "تمت أرشفة الصفحة." : "Page archived."));
      setOpen(false); setReason(""); onSaved();
    } catch (failure) { setError(true); setMessage(failed(failure).message); onSaved(); }
    finally { setPending(false); }
  }
  const title = archived ? (ar ? "استعادة الصفحة؟" : "Restore this page?") : (ar ? "أرشفة الصفحة؟" : "Archive this page?");
  const consequences = archived
    ? [ar ? "سيعود الرابط والمنشورات إلى حالة الإتاحة السابقة." : "Its route and publication return to the saved availability state."]
    : [ar ? "ستصبح الصفحة غير متاحة للعامة مع الاحتفاظ بالرابط والمنشورات." : "Customers can no longer open the page. Its address and what was published are kept."];
  return <div className="grid justify-items-end gap-1"><Button type="button" size="sm" variant={archived ? "outline" : "destructive"}
    disabled={!canPublish || (!archived && page.pageKind === "main" && !businessArchived)} onClick={() => { setReason(""); setOpen(true); }}>
    {archived ? (ar ? "استعادة" : "Restore") : (ar ? "أرشفة" : "Archive")}</Button>
    {!archived && page.pageKind === "main" && !businessArchived && <span className="text-xs text-muted-foreground">{ar ? "لأرشفتها، أرشف النشاط كله." : "To archive it, archive the whole business."}</span>}
    {message && <span role={error ? "alert" : "status"} className="text-xs text-muted-foreground">{message}</span>}
    <LifecycleDialog open={open} onOpenChange={setOpen} title={title} consequences={consequences} reason={reason}
      onReasonChange={setReason} onConfirm={() => void confirm()} pending={pending} locale={locale} />
  </div>;
}

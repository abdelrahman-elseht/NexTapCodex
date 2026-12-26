/** Staff shared screen module. */
import type { ReactNode } from "react";
import { CircleHelp } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/apps/shared/components/ui/alert";
import { Input } from "@/apps/shared/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/apps/shared/components/ui/select";
import { staffApi } from "../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../staff-state";
import { EmptyState } from "@/apps/shared/data-state";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/apps/shared/components/ui/alert-dialog";

export function LifecycleDialog({ open, onOpenChange, title, consequences, reason, onReasonChange, onConfirm, pending, locale }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; consequences: string[]; reason: string;
  onReasonChange: (value: string) => void; onConfirm: () => void; pending: boolean; locale: "en" | "ar";
}) {
  const ar = locale === "ar";
  return <AlertDialog open={open} onOpenChange={(value) => { if (!pending) onOpenChange(value); }}><AlertDialogContent>
    <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{consequences[0]}</AlertDialogDescription></AlertDialogHeader>
    {consequences.length > 1 && <ul className="list-disc ps-5 text-sm">{consequences.slice(1).map((item) => <li key={item}>{item}</li>)}</ul>}
    <Field id="lifecycle-reason" label={ar ? "سبب الإجراء" : "Reason for this action"} value={reason} onChange={onReasonChange} required />
    <StillNeeded locale={locale} items={[!reason.trim() && (ar ? "سبب الإجراء" : "the reason")]} />
    <AlertDialogFooter>
      <AlertDialogCancel disabled={pending}>{ar ? "إلغاء" : "Cancel"}</AlertDialogCancel>
      <AlertDialogAction disabled={pending || !reason.trim()} onClick={(event) => { event.preventDefault(); onConfirm(); }}>
        {pending ? (ar ? "جارٍ الحفظ…" : "Saving…") : (ar ? "تأكيد" : "Confirm")}
      </AlertDialogAction>
    </AlertDialogFooter>
  </AlertDialogContent></AlertDialog>;
}

/** Under a grey button: what is still missing before it can be pressed. Says nothing once nothing is. */
export function StillNeeded({ items, locale }: { items: Array<string | false>; locale: "en" | "ar" }) {
  const missing = items.filter(Boolean);
  if (!missing.length) return null;
  const ar = locale === "ar";
  return <p className="text-xs text-muted-foreground">{ar ? "المطلوب أولًا: " : "Still needed: "}{missing.join(ar ? "، " : ", ")}.</p>;
}

export function ScreenHeader({ title, description, action }: { title: string; description: ReactNode; action?: ReactNode }) {
  return <div className="flex flex-wrap items-start justify-between gap-3">
    <div className="grid gap-0.5"><h1 className="text-xl font-semibold tracking-tight">{title}</h1><p className="text-sm text-muted-foreground">{description}</p></div>
    {action}
  </div>;
}
export function ContractNotice({ title, description }: { title: string; description: string }) {
  return <Alert><CircleHelp aria-hidden="true" /><AlertTitle>{title}</AlertTitle><AlertDescription>{description}</AlertDescription></Alert>;
}
export function Field({ id: providedId, label, value, onChange, required = false, help, type = "text" }: { id?: string; label: string; value: string; onChange: (value: string) => void; required?: boolean; help?: string; type?: "date" | "text" }) {
  const id = providedId ?? label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return <label className="grid gap-1.5 text-sm font-medium" htmlFor={id}>{label}<Input id={id} type={type} value={value} onChange={(event) => onChange(event.target.value)} required={required} aria-describedby={help ? `${id}-help` : undefined} />{help && <span id={`${id}-help`} className="text-xs font-normal text-muted-foreground">{help}</span>}</label>;
}
export function PageSelector({ businessId, value, onChange, label, locale }: { businessId: string; value: string; onChange: (value: string, timezone?: string) => void; label: string; locale: "en" | "ar" }) {
  const ar = locale === "ar";
  const overview = useRequest((signal) => staffApi.overview(businessId, signal), `page-selector:${businessId}`);
  return <div className="grid gap-1.5 text-sm font-medium"><label htmlFor="staff-page-selector">{label}</label><Region state={overview.state} retry={overview.reload} empty={<EmptyState title={ar ? "لا توجد صفحات" : "No pages available"} description={ar ? "أنشئ الصفحة الرئيسية أو تحقق من صلاحيتك." : "Create a main page or check your staff access."} />}>{(data) => <Select items={data.pages.map((page) => ({ value: page.pageId, label: `${page.title} · /${page.slug}` }))} value={value} onValueChange={(next) => onChange(next ?? "", data.pages.find((page) => page.pageId === next)?.timezone)}><SelectTrigger id="staff-page-selector" className="w-full"><SelectValue placeholder={ar ? "اختر صفحة" : "Select a page"} /></SelectTrigger><SelectContent>{data.pages.map((page) => <SelectItem key={page.pageId} value={page.pageId}>{page.title} · /{page.slug}</SelectItem>)}</SelectContent></Select>}</Region></div>;
}

export function operationError(error: unknown, ar: boolean, reload: () => void) {
  const issue = failed(error);
  if (issue.code === "revision_conflict" || issue.code === "schedule_revision_conflict") {
    reload();
    return ar ? "تغيّر هذا السجل بعد تحميله. تم تحديث القائمة؛ اختره مرة أخرى ثم أعد المحاولة." : "This record changed after it was loaded. The list was refreshed; choose it again and retry.";
  }
  return issue.message;
}

/**
 * Confirm a destructive staff action. A failure stays inside the open dialog (role="alert") so it is not hidden
 * behind the overlay; the dialog closes only after the action succeeds or the person cancels.
 */
export function ConfirmDeleteDialog({ open, title, description, confirmLabel, cancelLabel, pending, pendingLabel, error, onCancel, onConfirm, locale }: {
  open: boolean; title: string; description: string; confirmLabel: string; cancelLabel: string; pending: boolean; pendingLabel?: string; error: string;
  onCancel: () => void; onConfirm: () => void; locale: "en" | "ar";
}) {
  const ar = locale === "ar";
  return <AlertDialog open={open} onOpenChange={(value) => { if (!value && !pending) onCancel(); }}><AlertDialogContent>
    <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{description}</AlertDialogDescription></AlertDialogHeader>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <AlertDialogFooter>
      <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
      <AlertDialogAction disabled={pending} onClick={(event) => { event.preventDefault(); onConfirm(); }}>{pending ? (pendingLabel ?? (ar ? "جارٍ الحذف…" : "Deleting…")) : error ? (ar ? "أعد المحاولة" : "Try again") : confirmLabel}</AlertDialogAction>
    </AlertDialogFooter>
  </AlertDialogContent></AlertDialog>;
}

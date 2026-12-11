/** Staff slug-review operation panel: lists owner URL requests in plain words and records a decision. */
import { useState } from "react";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { staffApi, type StaffSlugRequest } from "../../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../../staff-state";
import { Field } from "../shared";

const statusLabel: Record<string, [string, string]> = { pending: ["Waiting for a decision", "بانتظار القرار"], approved: ["Approved", "تمت الموافقة"], rejected: ["Rejected", "مرفوض"] };

function when(value: string | null, ar: boolean) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(ar ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
}

export function SlugDecision({ businessId, locale, onChanged }: { businessId: string; locale: "en" | "ar"; onChanged: () => void }) {
  const query = useRequest((signal) => staffApi.slugRequests(businessId, signal), `slug-requests:${businessId}`);
  const [selected, setSelected] = useState<StaffSlugRequest | null>(null); const [reason, setReason] = useState(""); const [revision, setRevision] = useState("1"); const [message, setMessage] = useState(""); const [pending, setPending] = useState(false);
  const ar = locale === "ar";
  function choose(entry: StaffSlugRequest) { setSelected(entry); setRevision(String(entry.pageRevision ?? 1)); setReason(""); setMessage(""); }
  async function decide(decision: "approved" | "rejected") {
    if (!selected) return;
    setPending(true); setMessage("");
    try { await staffApi.decideSlugRequest(businessId, selected.id, decision, reason, Number(revision)); setMessage(ar ? (decision === "approved" ? "تمت الموافقة على الطلب." : "تم رفض الطلب.") : (decision === "approved" ? "Request approved." : "Request rejected.")); setSelected(null); onChanged(); query.reload(); }
    catch (error) { setMessage(failed(error).message); } finally { setPending(false); }
  }
  const empty = <EmptyState title={ar ? "لا توجد طلبات روابط" : "No URL requests"} description={ar ? "ستظهر الطلبات الواردة لهذا النشاط هنا." : "Incoming requests for this business appear here."} />;
  return <div className="grid gap-4"><Region state={query.state} retry={query.reload} empty={empty}>{(result) => result.requests.length ? <ul className="grid gap-3">{result.requests.map((entry) => {
    const [statusEn, statusAr] = statusLabel[entry.status] ?? [entry.status, entry.status];
    const page = entry.pageTitle ?? (ar ? "صفحة محذوفة" : "Deleted page");
    return <li key={entry.id} className="grid gap-1 border-b pb-3 text-sm last:border-0">
      <span className="font-medium">{page}</span>
      <span dir="ltr" className="text-start">{entry.currentSlug ? `/${entry.currentSlug}` : "—"} → /{entry.proposedSlug}</span>
      <span className="text-xs text-muted-foreground">{ar ? statusAr : statusEn} · {ar ? "طُلب في" : "Requested"} {when(entry.createdAt, ar)}</span>
      {entry.reason && <span className="text-xs text-muted-foreground">{ar ? "سبب المالك" : "Owner's reason"}: {entry.reason}</span>}
      {entry.decisionReason && <span className="text-xs text-muted-foreground">{ar ? "سبب القرار" : "Decision reason"}: {entry.decisionReason}</span>}
      {entry.status === "pending" && <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => choose(entry)}>{ar ? "اختيار الطلب" : "Select request"}</Button>}
    </li>;
  })}</ul> : empty}</Region>
    {selected && <div className="grid gap-3 border-t pt-4"><p className="text-sm font-medium">{ar ? "الطلب المحدد" : "Selected request"}: {selected.pageTitle ?? (ar ? "صفحة محذوفة" : "Deleted page")} → <span dir="ltr">/{selected.proposedSlug}</span></p><Field id="slug-page-revision" label={ar ? "إصدار الصفحة الحالي" : "Current page revision"} value={revision} onChange={setRevision} required /><Field id="slug-decision-reason" label={ar ? "سبب القرار" : "Decision reason"} value={reason} onChange={setReason} required /><div className="flex flex-wrap gap-2"><Button type="button" disabled={pending || !reason.trim()} onClick={() => decide("approved")}>{ar ? "موافقة" : "Approve request"}</Button><Button type="button" variant="outline" disabled={pending || !reason.trim()} onClick={() => decide("rejected")}>{ar ? "رفض" : "Reject request"}</Button></div></div>}
    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}</div>;
}

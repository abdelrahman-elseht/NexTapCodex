/** Staff slug-review operation panel. */
import { useState } from "react";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { staffApi,  } from "../../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../../staff-state";
import { Field } from "../shared";

export function SlugDecision({ businessId, locale, onChanged }: { businessId: string; locale: "en" | "ar"; onChanged: () => void }) {
  const query = useRequest((signal) => staffApi.slugRequests(businessId, signal), `slug-requests:${businessId}`);
  const [requestId, setRequestId] = useState(""); const [reason, setReason] = useState(""); const [revision, setRevision] = useState("1"); const [message, setMessage] = useState(""); const [pending, setPending] = useState(false);
  const ar = locale === "ar";
  async function decide(decision: "approved" | "rejected") { setPending(true); setMessage(""); try { await staffApi.decideSlugRequest(businessId, requestId, decision, reason, Number(revision)); setMessage(ar ? "تم حفظ القرار." : `Request ${decision}.`); setRequestId(""); onChanged(); query.reload(); } catch (error) { setMessage(failed(error).message); } finally { setPending(false); } }
  return <div className="grid gap-4"><Region state={query.state} retry={query.reload} empty={<EmptyState title={ar ? "لا توجد طلبات روابط" : "No URL requests"} description={ar ? "ستظهر الطلبات الواردة لهذا النشاط هنا." : "Incoming requests for this business appear here."} />}>{(result) => { const requests = result.requests; return requests.length ? <ul className="grid gap-2">{requests.map((entry) => <li key={String(entry.id)} className="grid gap-1 border-b pb-2 text-sm"><span className="font-medium">/{String(entry.proposedSlug)} · {String(entry.status)}</span><span className="text-xs text-muted-foreground">{String(entry.reason)}</span><Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => setRequestId(String(entry.id))}>{ar ? "اختيار الطلب" : "Select request"}</Button></li>)}</ul> : <EmptyState title={ar ? "لا توجد طلبات روابط" : "No URL requests"} description={ar ? "ستظهر الطلبات الواردة لهذا النشاط هنا." : "Incoming requests for this business appear here."} />; }}</Region>
    {requestId && <div className="grid gap-3 border-t pt-4"><p className="text-sm font-medium">{ar ? "الطلب المحدد" : "Selected request"}: {requestId}</p><Field id="slug-page-revision" label={ar ? "إصدار الصفحة الحالي" : "Current page revision"} value={revision} onChange={setRevision} required /><Field id="slug-decision-reason" label={ar ? "سبب القرار" : "Decision reason"} value={reason} onChange={setReason} required /><div className="flex flex-wrap gap-2"><Button type="button" disabled={pending || !reason.trim()} onClick={() => decide("approved")}>{ar ? "موافقة" : "Approve request"}</Button><Button type="button" variant="outline" disabled={pending || !reason.trim()} onClick={() => decide("rejected")}>{ar ? "رفض" : "Reject request"}</Button></div></div>}
    {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}</div>;
}

/** Staff slug-review operation panel: each owner request for a new web address with Approve and Reject, and the question
 * each asks before it acts (docs/specs/ui-refactor/TASKS.md section 8). The Worker decides what a decision does. */
import { useState, type FormEvent } from "react";
import { EmptyState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { staffApi, type StaffSlugRequest } from "../../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../../staff-state";
import { Field, StillNeeded } from "../shared";
import { NoRight, useAllowed } from "../../staff-rights";

type Decision = "approved" | "rejected";

const words = {
  en: {
    empty: "No new address requests", emptyWhy: "Requests from this business's owner appear here.", deleted: "Deleted page",
    status: { pending: "Waiting since", approved: "Approved · asked", rejected: "Rejected · asked" } as Record<string, string>,
    owner: "Owner's reason", decided: "Decision reason", approve: "Approve", reject: "Reject",
    ask: { approved: ["Change ", "'s address?"], rejected: ["Reject the new address for ", "?"] },
    live: "The new address starts working now. The old one keeps working too. The owner sees your reason.",
    notLive: "Customers can't open this page now. When they can, both the new and the old address will work. The owner sees your reason.",
    stays: "The address stays as it is. The owner sees your reason.",
    reason: "Your reason", confirm: { approved: "Approve the address", rejected: "Reject the address" }, later: "Not now", saving: "Saving…",
    done: { approved: "Request approved.", rejected: "Request rejected." },
    already: "Someone else already answered this request. The list now shows their answer.",
  },
  ar: {
    empty: "لا توجد طلبات عنوان جديد", emptyWhy: "تظهر هنا طلبات صاحب هذا النشاط.", deleted: "صفحة محذوفة",
    status: { pending: "بانتظار القرار منذ", approved: "تمت الموافقة · طُلب في", rejected: "مرفوض · طُلب في" } as Record<string, string>,
    owner: "سبب المالك", decided: "سبب القرار", approve: "موافقة", reject: "رفض",
    ask: { approved: ["تغيير عنوان ", "؟"], rejected: ["رفض العنوان الجديد لـ ", "؟"] },
    live: "يعمل العنوان الجديد الآن، ويظل القديم يعمل أيضًا. يرى صاحب المكان سببك.",
    notLive: "لا يستطيع العملاء فتح هذه الصفحة الآن. عندما يستطيعون، يعمل العنوانان الجديد والقديم. يرى صاحب المكان سببك.",
    stays: "يبقى العنوان كما هو. يرى صاحب المكان سببك.",
    reason: "سببك", confirm: { approved: "الموافقة على العنوان", rejected: "رفض العنوان" }, later: "ليس الآن", saving: "جارٍ الحفظ…",
    done: { approved: "تمت الموافقة على الطلب.", rejected: "تم رفض الطلب." },
    already: "رد شخص آخر على هذا الطلب بالفعل. تعرض القائمة الآن رده.",
  },
};

function day(value: string | null, ar: boolean) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(ar ? "ar-EG" : "en-GB", { dateStyle: "medium" });
}

function Addresses({ entry }: { entry: StaffSlugRequest }) {
  // A decided request shows only what was asked: the page's address has moved since, so "from → to" would be wrong.
  return <span dir="ltr" className="text-start break-all">{entry.status === "pending" && <>{entry.currentSlug ? `/${entry.currentSlug}` : "—"} → </>}<b>/{entry.proposedSlug}</b></span>;
}

export function SlugDecision({ businessId, locale, onChanged }: { businessId: string; locale: "en" | "ar"; onChanged: () => void }) {
  const canDecide = useAllowed("address-requests");
  const query = useRequest((signal) => staffApi.slugRequests(businessId, signal), `slug-requests:${businessId}`);
  const [asked, setAsked] = useState<{ entry: StaffSlugRequest; decision: Decision } | null>(null);
  const [reason, setReason] = useState(""); const [message, setMessage] = useState(""); const [error, setError] = useState(""); const [pending, setPending] = useState(false);
  const ar = locale === "ar", text = words[locale];
  function ask(entry: StaffSlugRequest, decision: Decision) { setAsked({ entry, decision }); setReason(""); setError(""); setMessage(""); }
  async function decide(event: FormEvent) {
    event.preventDefault();
    if (!asked || !reason.trim()) return;
    setPending(true); setError("");
    try {
      await staffApi.decideSlugRequest(businessId, asked.entry.id, asked.decision, reason, asked.entry.pageRevision ?? 1);
      setMessage(text.done[asked.decision]); setAsked(null); onChanged(); query.reload();
    } catch (cause) {
      const { code, message: words } = failed(cause);
      // Answered or changed since the list was read: read it again, so the screen shows what is there now.
      if (["revision_conflict", "slug_request_conflict", "slug_request_not_found"].includes(code)) {
        setMessage(code === "slug_request_conflict" ? text.already : words); setAsked(null); query.reload();
      } else setError(words);
    } finally { setPending(false); }
  }
  const empty = <EmptyState title={text.empty} description={text.emptyWhy} />;
  const title = (entry: StaffSlugRequest) => entry.pageTitle ?? text.deleted;
  return <div className="grid max-w-lg gap-4">
    <NoRight right="address-requests" does={["answer address requests", "بالرد على طلبات تغيير العنوان"]} locale={locale} />
    {message && <p role="status" className="text-sm font-medium">{message}</p>}
    <Region state={query.state} retry={query.reload} empty={empty}>{(result) => result.requests.length ? <ul className="grid">{result.requests.map((entry) => <li key={entry.id} className="grid gap-1 border-t py-3 text-sm">
      <span className="text-base font-semibold"><bdi>{title(entry)}</bdi></span>
      <Addresses entry={entry} />
      <span className="text-xs text-muted-foreground">{text.status[entry.status] ?? entry.status} {day(entry.createdAt, ar)}</span>
      {entry.reason && <span>{text.owner}: <bdi>{entry.reason}</bdi></span>}
      {entry.decisionReason && <span className="text-muted-foreground">{text.decided}: <bdi>{entry.decisionReason}</bdi></span>}
      {entry.status === "pending" && <div className="grid grid-cols-2 gap-2 pt-2">
        <Button type="button" disabled={!canDecide} size="touch-lg" onClick={() => ask(entry, "approved")}>{text.approve}</Button>
        <Button type="button" disabled={!canDecide} size="touch-lg" variant="secondary" onClick={() => ask(entry, "rejected")}>{text.reject}</Button>
      </div>}
    </li>)}</ul> : empty}</Region>
    <Sheet open={asked !== null} onOpenChange={(open) => { if (!open && !pending) setAsked(null); }}>
      <SheetContent side="bottom" showCloseButton={false} className="mx-auto max-h-[90dvh] max-w-lg overflow-y-auto rounded-t-2xl">
        {asked && <form className="grid gap-3 p-4" onSubmit={decide}>
          <SheetTitle className="text-lg">{text.ask[asked.decision][0]}<bdi>{title(asked.entry)}</bdi>{text.ask[asked.decision][1]}</SheetTitle>
          <Addresses entry={asked.entry} />
          <SheetDescription>{asked.decision === "rejected" ? text.stays : asked.entry.pageLive ? text.live : text.notLive}</SheetDescription>
          <Field id="slug-decision-reason" label={text.reason} value={reason} onChange={setReason} required />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" size="touch-lg" disabled={pending || !reason.trim()}>{pending ? text.saving : text.confirm[asked.decision]}</Button>
          {!pending && <StillNeeded locale={locale} items={[!reason.trim() && text.reason.toLowerCase()]} />}
          <Button type="button" size="touch-lg" variant="secondary" disabled={pending} onClick={() => setAsked(null)}>{text.later}</Button>
        </form>}
      </SheetContent>
    </Sheet>
  </div>;
}

/**
 * Staff owner-invitation panel: invite an owner by email, see each invitation's state, send a pending one again,
 * or cancel it. Every write carries the business grant revision and an idempotency key; the Worker decides.
 */
import { useRef, useState, type FormEvent } from "react";
import { MailPlus, RefreshCw, Send, XCircle } from "lucide-react";
import { Badge } from "@/apps/shared/components/ui/badge";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { EmptyState } from "@/apps/shared/data-state";
import { staffApi } from "../../staff-api";
import { AsyncRegion as Region, failed, useRequest } from "../../staff-state";
import { formatStaffDate } from "../../staff-labels";
import { ConfirmDeleteDialog } from "../shared";
import { NoRight, useAllowed } from "../../staff-rights";

type Locale = "en" | "ar";
export type InvitationState = "accepted" | "cancelled" | "expired" | "pending";
type InvitationRow = { invitationId: string; invitedEmailKey: string; expiresAt: string; redeemedAt: string | null; revokedAt: string | null };

export function invitationState(item: Pick<InvitationRow, "expiresAt" | "redeemedAt" | "revokedAt">, now: Date): InvitationState {
  if (item.redeemedAt) return "accepted";
  if (item.revokedAt) return "cancelled";
  const expires = new Date(item.expiresAt).getTime();
  return Number.isFinite(expires) && expires <= now.getTime() ? "expired" : "pending";
}

const stateNames: Record<InvitationState, [string, string]> = {
  accepted: ["Accepted", "تم القبول"], cancelled: ["Cancelled", "ملغاة"], expired: ["Expired", "منتهية"], pending: ["Waiting for the owner", "بانتظار المالك"],
};

export function invitationDetail(item: InvitationRow, state: InvitationState, locale: Locale): string {
  const ar = locale === "ar"; const when = (value: string | null) => formatStaffDate(value, locale);
  if (state === "accepted") return ar ? `قُبلت ${when(item.redeemedAt)}` : `Accepted ${when(item.redeemedAt)}`;
  if (state === "cancelled") return ar ? `أُلغيت ${when(item.revokedAt)}` : `Cancelled ${when(item.revokedAt)}`;
  if (state === "expired") return ar ? `انتهت ${when(item.expiresAt)}. أرسل دعوة جديدة إلى نفس البريد.` : `Expired ${when(item.expiresAt)}. Send a new invitation to the same email.`;
  return ar ? `تنتهي ${when(item.expiresAt)}` : `Expires ${when(item.expiresAt)}`;
}

export function deliveryMessage(status: string, locale: Locale, resent = false): { text: string; error: boolean } {
  const ar = locale === "ar";
  if (status === "sent") return { text: resent ? (ar ? "أُعيد إرسال الدعوة. الرابط السابق لم يعد يعمل." : "Invitation sent again. The old link no longer works.") : (ar ? "تم إرسال الدعوة." : "Invitation sent."), error: false };
  return { text: ar ? "الدعوة محفوظة، لكن البريد لم يُرسل. استخدم «إرسال مرة أخرى» بعد قليل." : "The invitation is saved, but the email was not sent. Use Send again in a moment.", error: true };
}

export function InvitationList({ businessId, locale }: { businessId: string; locale: Locale }) {
  const canEdit = useAllowed("edit");
  const ar = locale === "ar";
  const invitations = useRequest((signal) => staffApi.ownerInvitations(businessId, signal), `owner-invitations:${businessId}`);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<InvitationRow | null>(null); const [cancelError, setCancelError] = useState("");
  const attempt = useRef<{ action: string; revision: number; key: string } | null>(null);
  const revision = invitations.state.status === "success" ? invitations.state.data.grantRevision : null;

  /** One idempotency key per action and grant revision, so a retried click after a lost response is not a second write. */
  function keyFor(action: string, current: number) {
    if (!attempt.current || attempt.current.action !== action || attempt.current.revision !== current) attempt.current = { action, revision: current, key: crypto.randomUUID() };
    return attempt.current.key;
  }
  function errorText(error: unknown) {
    const issue = failed(error, locale);
    if (issue.code === "revision_conflict") return ar ? "تغيّرت دعوات هذا النشاط منذ تحميلها. تم تحديث القائمة؛ راجعها ثم أعد المحاولة." : "This business's invitations changed since they were loaded. The list was refreshed; check it and try again.";
    if (issue.code === "invalid_email") return ar ? "أدخل بريداً إلكترونياً صحيحاً." : "Enter a valid email address.";
    if (issue.code === "invitation_delivery_unavailable") return ar ? "إرسال الدعوات غير مُعد في هذه البيئة بعد." : "Invitation email is not set up in this environment yet.";
    return issue.message;
  }

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (revision === null) return;
    const address = email.trim();
    setPending("invite"); setMessage(null);
    try {
      const result = await staffApi.issueOwnerInvitation(businessId, { email: address, expectedGrantRevision: revision, idempotencyKey: keyFor(`invite:${address}`, revision) });
      attempt.current = null; setMessage(deliveryMessage(result.data.deliveryStatus, locale)); setEmail("");
    } catch (error) { setMessage({ text: errorText(error), error: true }); }
    finally { setPending(null); invitations.reload(); }
  }
  async function resend(item: InvitationRow) {
    if (revision === null) return;
    setPending(item.invitationId); setMessage(null);
    try {
      const result = await staffApi.resendOwnerInvitation(businessId, item.invitationId, { expectedGrantRevision: revision, idempotencyKey: keyFor(`resend:${item.invitationId}`, revision) });
      attempt.current = null; setMessage(deliveryMessage(result.data.deliveryStatus, locale, true));
    } catch (error) { setMessage({ text: errorText(error), error: true }); }
    finally { setPending(null); invitations.reload(); }
  }
  async function cancel(item: InvitationRow) {
    if (revision === null) return;
    setPending(item.invitationId); setCancelError("");
    try {
      await staffApi.revokeOwnerInvitation(businessId, item.invitationId, { expectedGrantRevision: revision, idempotencyKey: keyFor(`revoke:${item.invitationId}`, revision) });
      attempt.current = null; setCancelTarget(null); setMessage({ text: ar ? "أُلغيت الدعوة. لم يعد الرابط يعمل." : "Invitation cancelled. Its link no longer works.", error: false });
      invitations.reload();
    } catch (error) { setCancelError(errorText(error)); invitations.reload(); }
    finally { setPending(null); }
  }

  const empty = <EmptyState title={ar ? "لا توجد دعوات" : "No owner invitations"} description={ar ? "أدخل بريد المالك أعلاه لإرسال أول دعوة لهذا النشاط." : "Enter the owner's email above to send this business's first invitation."} />;
  return <div className="grid gap-4">
    <form className="grid max-w-md gap-3" onSubmit={invite}>
      <label className="grid gap-1 text-sm" htmlFor="owner-invitation-email">{ar ? "البريد الإلكتروني للمالك" : "Owner email"}<Input id="owner-invitation-email" type="email" autoComplete="off" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <Button type="submit" className="justify-self-start" disabled={!canEdit || pending !== null || revision === null}><MailPlus aria-hidden="true" />{pending === "invite" ? (ar ? "جارٍ الإرسال…" : "Sending…") : (ar ? "دعوة مالك" : "Invite owner")}</Button>
    <NoRight right="edit" does={["manage invitations", "بإدارة الدعوات"]} locale={locale} /></form>
    {message && <div className="flex flex-wrap items-center gap-2"><p role={message.error ? "alert" : "status"} className={message.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{message.text}</p>
      {message.error && <Button type="button" size="sm" variant="outline" onClick={invitations.reload}><RefreshCw aria-hidden="true" />{ar ? "تحديث القائمة" : "Refresh list"}</Button>}</div>}
    <Region state={invitations.state} retry={invitations.reload} empty={empty}>{(result) => result.invitations.length ? <ul className="grid gap-3">{result.invitations.map((item) => {
      const state = invitationState(item, new Date());
      return <li key={item.invitationId} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 text-sm last:border-0">
        <div className="grid min-w-0 gap-1">
          <span className="flex flex-wrap items-center gap-2 font-medium"><bdi className="break-all">{item.invitedEmailKey}</bdi><Badge variant={state === "pending" ? "secondary" : state === "accepted" ? "outline" : "destructive"}>{stateNames[state][ar ? 1 : 0]}</Badge></span>
          <span className="text-muted-foreground">{invitationDetail(item, state, locale)}</span>
        </div>
        {state === "pending" && <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" disabled={!canEdit || pending !== null} onClick={() => void resend(item)}><Send aria-hidden="true" />{pending === item.invitationId ? (ar ? "جارٍ الإرسال…" : "Sending…") : (ar ? "إرسال مرة أخرى" : "Send again")}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={!canEdit || pending !== null} onClick={() => { setCancelError(""); setCancelTarget(item); }}><XCircle aria-hidden="true" />{ar ? "إلغاء الدعوة" : "Cancel invitation"}</Button>
        </div>}
      </li>;
    })}</ul> : empty}</Region>
    <ConfirmDeleteDialog open={cancelTarget !== null} locale={locale} pending={pending !== null} pendingLabel={ar ? "جارٍ الإلغاء…" : "Cancelling…"} error={cancelError}
      title={ar ? "إلغاء هذه الدعوة؟" : "Cancel this invitation?"}
      description={cancelTarget ? (ar ? `لن يعمل رابط الدعوة المرسل إلى ${cancelTarget.invitedEmailKey}. يمكنك إرسال دعوة جديدة لاحقاً.` : `The link sent to ${cancelTarget.invitedEmailKey} will stop working. You can send a new invitation later.`) : ""}
      confirmLabel={ar ? "إلغاء الدعوة" : "Cancel invitation"} cancelLabel={ar ? "الإبقاء عليها" : "Keep invitation"}
      onCancel={() => { setCancelTarget(null); setCancelError(""); }} onConfirm={() => { if (cancelTarget) void cancel(cancelTarget); }} />
  </div>;
}

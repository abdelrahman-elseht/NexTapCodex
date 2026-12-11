/** Staff invitations operation panel. */
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { EmptyState } from "@/apps/shared/data-state";
import { staffApi } from "../../staff-api";
import { AsyncRegion as Region, useRequest } from "../../staff-state";

export function InvitationList({ businessId, locale }: { businessId: string; locale: "en" | "ar" }) {
  const ar = locale === "ar"; const invitations = useRequest((signal) => staffApi.ownerInvitations(businessId, signal), `owner-invitations:${businessId}`);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const attempt = useRef<{ email: string; revision: number; key: string } | null>(null);
  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const revision = invitations.state.status === "success" ? invitations.state.data.grantRevision : null;
    if (revision === null) return;
    const address = email.trim();
    if (!attempt.current || attempt.current.email !== address || attempt.current.revision !== revision) attempt.current = { email: address, revision, key: crypto.randomUUID() };
    setPending(true); setMessage("");
    try {
      const result = await staffApi.issueOwnerInvitation(businessId, { email: address, expectedGrantRevision: revision, idempotencyKey: attempt.current.key });
      attempt.current = null;
      setMessage(result.data.deliveryStatus === "sent" ? (ar ? "\u062a\u0645 \u0625\u0631\u0633\u0627\u0644 \u0627\u0644\u062f\u0639\u0648\u0629." : "Invitation sent.") : (ar ? "\u062a\u0645 \u0625\u0646\u0634\u0627\u0621 \u0627\u0644\u062f\u0639\u0648\u0629\u060c \u0644\u0643\u0646 \u062a\u0639\u0630\u0631 \u0625\u0631\u0633\u0627\u0644\u0647\u0627." : "Invitation created, but delivery failed."));
      setEmail(""); invitations.reload();
    } catch { setMessage(ar ? "\u062a\u0639\u0630\u0631 \u0625\u0631\u0633\u0627\u0644 \u0627\u0644\u062f\u0639\u0648\u0629. \u062d\u0627\u0648\u0644 \u0645\u0631\u0629 \u0623\u062e\u0631\u0649." : "Could not send the invitation. Try again."); }
    finally { setPending(false); }
  }
  return <div className="grid gap-4"><form className="grid max-w-md gap-3" onSubmit={invite}><label className="grid gap-1 text-sm">{ar ? "\u0627\u0644\u0628\u0631\u064a\u062f \u0627\u0644\u0625\u0644\u0643\u062a\u0631\u0648\u0646\u064a \u0644\u0644\u0645\u0627\u0644\u0643" : "Owner email"}<Input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><Button type="submit" disabled={pending || invitations.state.status !== "success"}>{ar ? "\u062f\u0639\u0648\u0629 \u0645\u0627\u0644\u0643" : "Invite owner"}</Button>{message && <p role="status" className="text-sm">{message}</p>}</form><Region state={invitations.state} retry={invitations.reload} empty={<EmptyState title={ar ? "لا توجد دعوات" : "No owner invitations"} description={ar ? "لم تُسجّل دعوات مالك لهذا النشاط." : "No owner invitations are recorded for this business."} />}>{(result) => result.invitations.length ? <ul className="grid gap-3">{result.invitations.map((item) => <li key={item.invitationId} className="grid gap-1 border-b pb-3 text-sm last:border-0"><span className="font-medium">{item.invitedEmailKey} · {item.membershipKind}</span><span className="text-muted-foreground">{item.redeemedAt ? (ar ? "تم القبول" : "Accepted") : item.revokedAt ? (ar ? "ملغاة" : "Revoked") : `${ar ? "لم تُقبل بعد · تنتهي" : "Not accepted yet · expires"} ${new Date(item.expiresAt).toLocaleString(ar ? "ar-EG" : "en-GB", { dateStyle: "medium", timeStyle: "short" })}`}</span></li>)}</ul> : <EmptyState title={ar ? "لا توجد دعوات" : "No owner invitations"} description={ar ? "لم تُسجّل دعوات مالك لهذا النشاط." : "No owner invitations are recorded for this business."} />}</Region></div>;
}

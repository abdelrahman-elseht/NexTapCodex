// Owns the helpers on the "people" screen of the new setup (those who sign in by email): the read of the team and the
// windows that invite one, change a member's role and show a waiting invitation. The requests and the role rules are the
// Team page's (screens/collaborators.tsx, team/model.ts); what sends and undoes is the screen's (people.tsx). An
// invitation holds no rights (no column for them), so the role is chosen once they have joined.
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { OwnerAccessError, ownerBusinessRequest } from "@/apps/owner/api";
import type { Locale } from "../../onboarding/types";
import { grantsOn, pickRole, sameGrants, standing, toSave, type Invitation, type Person, type Role } from "../../team/model";
import { standingText } from "../../team/words";
import { emailOk, helperRole } from "./people-model";
import { RoleCards } from "./people-parts";
import type { PeopleCopy } from "./people-copy";
import { SetupSheet } from "./setup-sheet";

export type Team = { collaborators: Person[]; invitations: Invitation[] };

/** "owner-only": this person may not see or invite others, so the helpers' part is not shown. */
export function useHelpers(businessId: string) {
  const [team, setTeam] = useState<Team | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed" | "owner-only">("loading");
  const reload = useCallback(async (): Promise<Team | null> => {
    try {
      const next = await ownerBusinessRequest<Team>(businessId, "/collaborators");
      setTeam(next);
      setState("ready");
      return next;
    } catch (error) {
      setState(error instanceof OwnerAccessError && error.status === 403 ? "owner-only" : "failed");
      return null;
    }
  }, [businessId]);
  useEffect(() => { void reload(); }, [reload]);
  return { team, state, reload };
}

/** What a member's line says they can do. */
export function helperLine(t: PeopleCopy, locale: Locale, person: Person, pageId: string): string {
  if (!person.active) return t.off;
  const grants = grantsOn(person, pageId);
  const { role, off } = helperRole(grants);
  if (role === "none") return t.choose;
  if (role === "custom") return standingText(standing(grants), grants, locale);
  return off ? t.changed(t.rowRole[role]) : t.rowRole[role];
}

export function InviteSheet({ t, locale, open, email, onType, onSend, onClose }: {
  t: PeopleCopy; locale: Locale; open: boolean; email: string; onType: (email: string) => void;
  /** Says why it was refused; null when the invitation is made. */
  onSend: (email: string) => Promise<string | null>; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (!open) { setError(""); setBusy(false); } }, [open]);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!emailOk(email)) { setError(t.emailBad); return; }
    setBusy(true); setError("");
    const refused = await onSend(email.trim());
    if (refused !== null) { setError(refused); setBusy(false); }
  }
  return (
    <SetupSheet open={open} locale={locale} title={t.invite} onClose={onClose}>
      <form noValidate className="grid gap-3" data-invite onSubmit={(event) => void send(event)}>
        <label className="grid gap-1 text-sm font-semibold">{t.email}
          <Input type="email" autoComplete="off" dir="ltr" className="h-12 text-base" value={email} onChange={(event) => { setError(""); onType(event.target.value); }} />
        </label>
        <p className="text-sm font-semibold">{t.whatLater}</p>
        <RoleCards t={t} />
        <p className="text-sm text-muted-foreground">{t.onlyYou}</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" size="touch-lg" className="w-full text-base" data-send disabled={busy || !email.trim()}>{busy ? t.sending : t.send}</Button>
      </form>
    </SetupSheet>
  );
}

export function HelperSheet({ t, locale, person, pageId, onSave, onStop, onClose }: {
  t: PeopleCopy; locale: Locale; person: Person | null; pageId: string;
  onSave: (capabilities: string[]) => Promise<string | null>; onStop: () => Promise<string | null>; onClose: () => void;
}) {
  // only a card pressed here is saved, so a member's own mix of switches is never written over by opening and closing
  const [pressed, setPressed] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setPressed(null); setError(""); setBusy(false); }, [person?.membershipId]);
  const grants = person ? grantsOn(person, pageId) : [];
  const now = helperRole(grants);
  const current = now.role === "custom" || now.role === "none" ? null : now.role;
  async function run(work: () => Promise<string | null>) {
    setBusy(true); setError("");
    const refused = await work();
    if (refused !== null) setError(refused);
    setBusy(false);
  }
  function done() {
    const next = pressed && toSave(pickRole(pressed));
    if (next && !sameGrants(next, grants)) void run(() => onSave(next));
    else onClose();
  }
  return (
    <SetupSheet open={person !== null} locale={locale} title={t.what} onClose={onClose}>
      {person && (
        <div className="grid gap-3" data-helper>
          <p className="font-semibold break-all"><bdi dir="ltr">{person.email}</bdi></p>
          {!person.active ? <p className="text-sm">{t.off}</p> : <>
            {(now.role === "custom" || now.off > 0) && !pressed && <p className="text-sm text-muted-foreground">{helperLine(t, locale, person, pageId)}</p>}
            <RoleCards t={t} value={pressed ?? current} onPick={(role) => { setError(""); setPressed(role); }} />
            <p className="text-sm text-muted-foreground">{t.onlyYou}</p>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="button" size="touch-lg" className="w-full text-base" data-done disabled={busy} onClick={done}>{t.done}</Button>
            {grants.length > 0 && <Button type="button" variant="link" size="touch" className="justify-self-center text-destructive" data-stop disabled={busy} onClick={() => void run(onStop)}>{t.stop}</Button>}
          </>}
        </div>
      )}
    </SetupSheet>
  );
}

export const dayWords = (at: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" }).format(new Date(at));

export function InvitationSheet({ t, locale, invitation, late, onSend, onCancelInvite, onClose }: {
  t: PeopleCopy; locale: Locale; invitation: Invitation | null; late: boolean;
  /** Send again, or a new invitation in place of an ended one; says why it was refused. */
  onSend: () => Promise<string | null>; onCancelInvite: () => void; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => { setNote(null); setBusy(false); }, [invitation?.invitationId]);
  async function send() {
    setBusy(true); setNote({ text: t.sending });
    const refused = await onSend();
    setNote(refused === null ? { text: `${t.sentNow} ✓` } : { text: refused, bad: true });
    setBusy(false);
  }
  return (
    <SetupSheet open={invitation !== null} locale={locale} title={late ? t.late : t.waiting} onClose={onClose}>
      {invitation && (
        <div className="grid gap-3" data-invitation>
          <p className="font-semibold break-all"><bdi dir="ltr">{invitation.invitedEmailKey}</bdi></p>
          {!late && <p className="text-sm text-muted-foreground">{[invitation.createdAt && `${t.sent} ${dayWords(invitation.createdAt, locale)}`, `${t.ends} ${dayWords(invitation.expiresAt, locale)}`].filter(Boolean).join(" · ")}</p>}
          <p className="text-sm">{t.whatLater}</p>
          {note && <p role={note.bad ? "alert" : "status"} className={note.bad ? "text-sm text-destructive" : "text-sm font-semibold"}>{note.text}</p>}
          <Button type="button" size="touch-lg" className="w-full text-base" data-send-again disabled={busy} onClick={() => void send()}>{late ? t.renew : t.again}</Button>
          <Button type="button" variant="link" size="touch" className="justify-self-center text-destructive" data-cancel-invite disabled={busy} onClick={onCancelInvite}>{t.cancel}</Button>
        </div>
      )}
    </SetupSheet>
  );
}

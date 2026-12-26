// Owns the People & access route ("Who helps you?"): the team read, its requests, and which of the list or one helper's page
// shows. The rules are team/model.ts, the views team/team-list.tsx and team/person-view.tsx. Owner only (the Worker refuses others).
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { CircleHelp, X } from "lucide-react";
import { LoadingState, ErrorState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { SheetTitle } from "@/apps/shared/components/ui/sheet";
import { expectedBusinessGrantRevision, OwnerAccessError, ownerBusinessRequest } from "../api";
import { asError, ShowPage, textLink } from "../ui";
import { LeaveGuard } from "../leave-guard";
import type { ContextProps } from "../types";
import { BottomSheet } from "./catalog/sheet-parts";
import { OwnerOnly } from "./team/owner-only";
import { draftOf, grantsOn, hasOtherPages, sameGrants, toSave, type Draft, type Invitation, type Person } from "./team/model";
import { PersonView } from "./team/person-view";
import { RemovePhones, takesOrdersAway } from "./team/remove-phones";
import { TeamList, type RowNote } from "./team/team-list";
import { deliveryText, teamWords } from "./team/words";

export { capabilityLabel, deliveryText } from "./team/words";

type Team = { collaborators: Person[]; invitations: Invitation[] };
type State = "idle" | "saving" | "saved" | "failed";
// An opened person keeps the page's address and lives in the history's state, so Back returns to the list.
const personScreen = (pathname: string, state: unknown) => `${pathname}#${(state as { person?: string } | null)?.person ?? ""}`;

export default function Collaborators({ businessId, pageId, locale }: ContextProps) {
  const t = teamWords[locale];
  const navigate = useNavigate();
  const location = useLocation();
  const personId = (location.state as { person?: string } | null)?.person ?? null;
  const [data, setData] = useState<Team | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [email, setEmail] = useState("");
  const [inviteError, setInviteError] = useState("");
  // For the lessons: "sent" only when the email was confirmed; "saved" when the invitation exists and the email does not yet.
  const [inviteState, setInviteState] = useState("idle");
  const [inviteRowState, setInviteRowState] = useState("idle");
  const [notes, setNotes] = useState<Record<string, RowNote>>({});
  const [cancelled, setCancelled] = useState<Record<string, "waiting" | "late">>({});
  const [draft, setDraft] = useState<Draft | null>(null);
  const [accessState, setAccessState] = useState<State>("idle");
  const [accessError, setAccessError] = useState("");
  // Set after a save takes a helper's orders away: their phone keeps ringing until the owner removes it.
  const [removePhones, setRemovePhones] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastPerson = useRef<string | null>(null);

  async function load(): Promise<Team | null> {
    setError(null);
    try {
      const team = await ownerBusinessRequest<Team>(businessId, "/collaborators");
      setData(team);
      return team;
    } catch (e) {
      setError(asError(e));
      return null;
    }
  }
  useEffect(() => {
    setData(null);
    void load();
  }, [businessId]);

  const person = data?.collaborators.find((one) => one.membershipId === personId) ?? null;
  const saved = person ? grantsOn(person, pageId) : [];
  const shown = draft ?? draftOf(saved);
  const changed = person !== null && draft !== null && !sameGrants(toSave(draft), saved);
  useEffect(() => {
    setDraft(null);
    setAccessState("idle");
    setAccessError("");
    if (person) { lastPerson.current = person.membershipId; headingRef.current?.focus(); return; }
    if (lastPerson.current) document.getElementById(`person-${lastPerson.current}`)?.focus();
    lastPerson.current = null;
  }, [person?.membershipId, pageId]);

  async function save(capabilities: string[]) {
    if (!person) return;
    const id = person.membershipId, before = saved;
    setBusy(true);
    setAccessState("saving");
    setAccessError("");
    try {
      await ownerBusinessRequest(businessId, `/collaborators/${encodeURIComponent(id)}/grants`, {
        method: "PUT",
        headers: { "x-expected-grant-revision": expectedBusinessGrantRevision(businessId) },
        body: JSON.stringify({ pageId, expectedMembershipRevision: person.membershipRevision, capabilities }),
      });
      setAccessState("saved");
      if (takesOrdersAway(before, capabilities)) setRemovePhones(true);
      await load();
      setDraft(null);
    } catch (e) {
      setAccessState("failed");
      setAccessError(asError(e).message);
      // The answer can be lost after the save was made: what is stored now decides whether their phone needs removing.
      const now = (await load())?.collaborators.find((one) => one.membershipId === id);
      if (now && takesOrdersAway(before, grantsOn(now, pageId))) setRemovePhones(true);
    } finally {
      setBusy(false);
    }
  }

  const note = (key: string, value: RowNote) => setNotes((all) => ({ ...all, [key]: value }));
  const sentNote = (status: string): RowNote => ({ text: status === "sent" ? `${t.sentNow} ✓` : deliveryText(status, locale) });

  /** A new invitation: from the sheet, or in place of one that ended. */
  async function send(to: string) {
    setInviteState("saving");
    const response = await ownerBusinessRequest<{ deliveryStatus: string }>(businessId, "/collaborator-invitations",
      { method: "POST", body: JSON.stringify({ email: to }) });
    setInviteState(response.deliveryStatus === "sent" ? "sent" : "saved");
    note(to.trim().toLowerCase(), sentNote(response.deliveryStatus));
  }

  async function invite(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setInviteError("");
    try {
      await send(email);
      setEmail("");
      setInviting(false);
    } catch (e) {
      setInviteState("failed");
      setInviteError(asError(e).message);
    } finally {
      // The list may be out of date either way: the invite can be made while the email step fails.
      await load();
      setBusy(false);
    }
  }

  async function onRow(invitation: Invitation, work: () => Promise<void>) {
    setBusy(true);
    setInviteRowState("saving");
    note(invitation.invitedEmailKey, { text: t.sending });
    try {
      await work();
    } catch (e) {
      setInviteRowState("failed");
      note(invitation.invitedEmailKey, { text: asError(e).message, bad: true });
    } finally {
      await load();
      setBusy(false);
    }
  }
  const path = (invitation: Invitation) => `/collaborator-invitations/${encodeURIComponent(invitation.invitationId)}`;
  const sendAgain = (invitation: Invitation) => onRow(invitation, async () => {
    const result = await ownerBusinessRequest<{ deliveryStatus: string }>(businessId, `${path(invitation)}/resend`, { method: "POST", body: JSON.stringify({}) });
    note(invitation.invitedEmailKey, sentNote(result.deliveryStatus));
    setInviteRowState(result.deliveryStatus === "sent" ? "sent" : "saved");
  });
  const sendNew = (invitation: Invitation) => onRow(invitation, async () => {
    await send(invitation.invitedEmailKey);
    setInviteRowState("sent");
  });
  const cancel = (invitation: Invitation, place: "waiting" | "late") => onRow(invitation, async () => {
    await ownerBusinessRequest(businessId, path(invitation), { method: "DELETE" });
    setCancelled((all) => ({ ...all, [invitation.invitationId]: place }));
    setInviteRowState("saved");
  });

  const open = (id: string) => navigate({ pathname: location.pathname, search: location.search }, { state: { person: id } });

  // The Worker lets only the business's owner read the team. Anyone else is told who to ask and is given no form.
  if (!data && error instanceof OwnerAccessError && error.status === 403) {
    return <div data-testid="owner-main" data-page="owner-collaborators"><OwnerOnly locale={locale} /></div>;
  }

  return (
    <div data-testid="owner-main" data-page="owner-collaborators">
      <LeaveGuard locale={locale} screenOf={personScreen}
        unsaved={(to) => changed && to !== personScreen(location.pathname, location.state)} />
      {/* The invite button's sheet closes when it is sent, so the lesson hears the answer here. */}
      <span hidden data-help-report="collaborators.invite" data-help-state={inviteState} />
      {person && (
        <PersonView locale={locale} email={person.email} active={Boolean(person.active)} otherPages={hasOtherPages(person, pageId)}
          draft={shown} onDraft={(next) => { setDraft(next); setAccessState("idle"); }} changed={changed} hasAccess={saved.length > 0}
          state={accessState} error={accessError} busy={busy} headingRef={headingRef} onBack={() => navigate(-1)}
          onSave={() => void save(toSave(shown))} onStop={() => { setDraft(draftOf([])); void save([]); }} />
      )}
      {/* Kept mounted under a person's page, so nothing is read again on the way back. */}
      <div hidden={person !== null} className="mx-auto grid w-full max-w-lg gap-3">
        <div className="grid gap-1">
          <div className="flex items-center gap-2">
            <h1 className="min-w-0 flex-1 text-2xl font-semibold tracking-tight">{t.title}</h1>
            <Button type="button" variant="secondary" size="touch-icon" data-help="tour.how" aria-expanded={help} aria-label={t.help} onClick={() => setHelp(!help)}>
              <CircleHelp aria-hidden="true" className="size-5" />
            </Button>
          </div>
          {help && <div className="flex flex-wrap gap-x-4">
            <Link to="../help?for=people" relative="path" className={textLink}>{t.how}</Link>
            <ShowPage />
          </div>}
        </div>
        {error && <ErrorState error={{ code: "collaborators_unavailable", message: error.message }} onRetry={() => void load()} />}
        {!data ? !error && <LoadingState label={t.loading} /> : (
          <TeamList locale={locale} pageId={pageId} people={data.collaborators} invitations={data.invitations} now={Date.now()} busy={busy}
            notes={notes} cancelled={cancelled} inviteRowState={inviteRowState} onOpen={open}
            onSendAgain={(one) => void sendAgain(one)} onSendNew={(one) => void sendNew(one)} onCancel={(one, place) => void cancel(one, place)} />
        )}
        {(data || error) && <div data-editor-footer className="sticky bottom-[var(--nx-bar,0px)] bg-background py-2">
          <Button type="button" size="touch-lg" className="w-full text-base" data-help="collaborators.open" data-quick-action="invite"
            onClick={() => { setInviteError(""); setInviteState("idle"); setInviting(true); }}>{t.invite}</Button>
        </div>}
      </div>
      {inviting && (
        <BottomSheet locale={locale} onClose={() => setInviting(false)}>
          <form className="grid gap-3 px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" onSubmit={invite}>
            <div className="flex items-center gap-3">
              <SheetTitle className="flex-1 text-lg font-semibold">{t.invite}</SheetTitle>
              <Button type="button" variant="secondary" size="touch-icon" aria-label={t.close} onClick={() => setInviting(false)}><X aria-hidden="true" className="size-5" /></Button>
            </div>
            <label data-help="collaborators.email" className="grid gap-1 text-sm">
              {t.email}
              <Input type="email" autoComplete="email" required dir="ltr" className="h-12 text-base" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <p className="text-sm text-muted-foreground">{t.hint}</p>
            {inviteError && <p role="alert" className="text-sm text-destructive">{inviteError}</p>}
            <Button type="submit" size="touch-lg" className="w-full text-base" data-help="collaborators.invite" data-help-state={inviteState} disabled={busy || !email.trim()}>
              {t.send}
            </Button>
          </form>
        </BottomSheet>
      )}
      {removePhones && <RemovePhones businessId={businessId} pageId={pageId} locale={locale} onClose={() => setRemovePhones(false)} />}
    </div>
  );
}

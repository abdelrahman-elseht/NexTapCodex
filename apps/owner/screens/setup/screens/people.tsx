// The "people" screen of the new setup (piece O of docs/specs/ui-refactor/ONBOARDING.md): "Who works with you?". On a
// plan with the ringing phone, cashiers, managers and waiters by name and PIN; for the business's owner, helpers invited by
// email. Changes are sent at once with Undo; what is typed and not sent yet is kept in this browser (never a PIN). Excludes
// the rules (people-model.ts), the two groups (people-staff.tsx, people-helpers.tsx), the drawn pieces (people-parts.tsx)
// and the words (people-copy.ts).
import { useEffect, useRef, useState } from "react";
import { Info, Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { ownerBusinessRequest, ownerPath, ownerPost, ownerRequest } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { addManagerLabel, managerFirst, say } from "../../loyalty-parts/errors";
import { jobWords, type Cashier, type Role } from "../../loyalty-parts/staff-shared";
import { grantsOn, invitationPlace, emailNotSent, type Invitation, type Person } from "../../team/model";
import { RemovePhones, takesOrdersAway } from "../../team/remove-phones";
import { useSetup, useStepFrame } from "../step";
import { waysOf } from "./arrive-model";
import { peopleCopy } from "./people-copy";
import { dayWords, helperLine, HelperSheet, InvitationSheet, InviteSheet, useHelpers } from "./people-helpers";
import { asTyped, changeOf, readTyped, standingEdit, takenJobs, typedKey, writeTyped, type Change, type EditTyped, type Typed } from "./people-model";
import { Heading, PersonLine, UndoLine, type Undo } from "./people-parts";
import { AddStaffSheet, EditStaffSheet, useStaff, useTables } from "./people-staff";

/** How long "Cancel invite" can be taken back before it is sent; leaving the screen sends it at once. */
const CANCEL_WAIT_MS = 8000;
const store = () => (typeof localStorage === "undefined" ? null : localStorage);
type Open = { kind: "add" } | { kind: "edit"; id: string } | { kind: "invite" } | { kind: "helper"; id: string } | { kind: "invitation"; id: string } | null;

export default function Screen() {
  const { locale, businessId, pageId, plan, model, draft } = useSetup();
  const t = peopleCopy(locale);
  const ar = locale === "ar";
  const waiterTables = plan.ringing && plan.staffExtras && waysOf(model, draft.draft?.businessTypePresetId).tables;
  const { staff, failed: staffFailed, reload: reloadStaff } = useStaff(businessId, pageId, plan.ringing);
  const tableCount = useTables(businessId, pageId, waiterTables);
  const helpers = useHelpers(businessId);
  const [open, setOpen] = useState<Open>(null);
  const [staffUndo, setStaffUndo] = useState<Undo | null>(null);
  const [helperUndo, setHelperUndo] = useState<Undo | null>(null);
  const [removePhones, setRemovePhones] = useState(false);

  const key = typedKey(businessId, pageId);
  const [typed, setTyped] = useState<Typed>(() => readTyped(store(), key));
  const typedNow = useRef(typed);
  function keepTyped(change: (now: Typed) => Typed) {
    const next = change(typedNow.current);
    typedNow.current = next;
    writeTyped(store(), key, next);
    setTyped(next);
  }
  const dropEdit = (id: string) => keepTyped((now) => { const edits = { ...now.edits }; delete edits[id]; return { ...now, edits }; });

  const active = (staff ?? []).filter((one) => one.active);
  const full = takenJobs(active, plan.staffExtras).length === 2;
  // a cashier phone needs a manager's PIN (the Worker's rule); someone working alone, with nobody added, is told nothing
  const noManager = active.length > 0 && !active.some((one) => one.role === "manager");

  // ---- cashiers, managers, waiters

  const patch = (id: string, body: Change & { active?: boolean; pin?: string }, keepalive = false) =>
    ownerRequest(ownerPath(businessId, pageId, `/loyalty/cashiers/${encodeURIComponent(id)}`), { method: "PATCH", body: JSON.stringify(body), keepalive });

  async function undoStaff(id: string, body: Change & { active?: boolean }) {
    try {
      await patch(id, body);
      await reloadStaff();
      setStaffUndo({ words: t.undone });
    } catch (error) {
      setStaffUndo({ words: `${t.notUndone}: ${say(error, ar, "cashiers")}`, bad: true });
    }
  }

  /** Sends what was changed in a person's window; says why it was refused, null when there is nothing left to send. */
  async function saveEdit(person: Cashier, pin: string, keepalive = false): Promise<string | null> {
    const edit = standingEdit(typedNow.current.edits?.[person.id], person);
    const change = edit && changeOf(person, edit, waiterTables);
    if (!change && !pin) { dropEdit(person.id); return null; }
    try {
      await patch(person.id, { ...change?.send, ...(pin ? { pin } : {}) }, keepalive);
    } catch (error) {
      return say(error, ar, "cashiers");
    }
    dropEdit(person.id);
    await reloadStaff();
    const name = change?.send.name ?? person.name;
    setStaffUndo(change
      ? { words: pin ? `${t.saved(name)} ${t.pinSaved(name)}` : t.saved(name), run: () => void undoStaff(person.id, change.before) }
      : { words: t.pinSaved(name) });
    return null;
  }

  async function turnOff(person: Cashier): Promise<string | null> {
    try {
      await patch(person.id, { active: false });
    } catch (error) {
      return say(error, ar, "cashiers");
    }
    dropEdit(person.id);
    setOpen(null);
    await reloadStaff();
    setStaffUndo({ words: t.turnedOff(person.name), run: () => void undoStaff(person.id, { active: true }) });
    return null;
  }

  async function add(person: { name: string; role: Role; pin: string; tables: string | null }): Promise<string | null> {
    try {
      await ownerPost(businessId, pageId, "/loyalty/cashiers", person);
    } catch (error) {
      return say(error, ar, "cashiers");
    }
    keepTyped((now) => ({ ...now, add: undefined }));
    setOpen(null);
    setStaffUndo(null);
    await reloadStaff();
    return null;
  }

  function addManager() {
    setStaffUndo(null);
    keepTyped((now) => ({ ...now, add: { name: "", tables: "", ...now.add, role: "manager" } }));
    setOpen({ kind: "add" });
  }

  const edited = open?.kind === "edit" ? active.find((one) => one.id === open.id) ?? null : null;
  const editValue: EditTyped | null = edited ? (typed.edits?.[edited.id] ? typed.edits[edited.id]!.typed : asTyped(edited)) : null;
  const typeEdit = (next: EditTyped) => {
    if (!edited) return;
    keepTyped((now) => ({ ...now, edits: { ...now.edits, [edited.id]: { from: asTyped(edited), typed: next } } }));
  };
  function openEdit(person: Cashier) {
    // what was typed before stands only while the person is still as they were then
    if (!standingEdit(typedNow.current.edits?.[person.id], person)) dropEdit(person.id);
    setStaffUndo(null);
    setOpen({ kind: "edit", id: person.id });
  }
  /** Closing the window is leaving its boxes: what can be saved is, the PIN only by "Done". */
  function closeEdit() {
    setOpen(null);
    if (edited) void saveEdit(edited, "").then((refused) => { if (refused) setStaffUndo({ words: refused, bad: true }); });
  }

  // ---- helpers

  const invitationPath = (id: string) => `/collaborator-invitations/${encodeURIComponent(id)}`;
  const pending = useRef<{ id: string; timer: number } | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  function sendCancel(keepalive = false) {
    const now = pending.current;
    if (!now) return;
    pending.current = null;
    window.clearTimeout(now.timer);
    setHelperUndo(null);
    void ownerBusinessRequest(businessId, invitationPath(now.id), { method: "DELETE", keepalive })
      .catch((error: unknown) => setHelperUndo({ words: asError(error).message, bad: true }))
      .then(() => helpers.reload()).then(() => setCancelling((id) => (id === now.id ? null : id)));
  }
  const sendCancelNow = useRef(sendCancel);
  sendCancelNow.current = sendCancel;
  useEffect(() => () => sendCancelNow.current(true), []);

  function cancelInvite(invitation: Invitation) {
    sendCancel();
    setOpen(null);
    setCancelling(invitation.invitationId);
    pending.current = { id: invitation.invitationId, timer: window.setTimeout(() => sendCancelNow.current(), CANCEL_WAIT_MS) };
    setHelperUndo({
      words: t.cancelled(invitation.invitedEmailKey),
      run: () => {
        if (!pending.current) return;
        window.clearTimeout(pending.current.timer);
        pending.current = null;
        setCancelling(null);
        setHelperUndo({ words: t.undone });
      },
    });
  }

  /** A new invitation. It can be made while its email fails, so the list is read again either way. */
  async function invite(email: string): Promise<string | null> {
    let refused: string | null = null;
    try {
      await ownerBusinessRequest(businessId, "/collaborator-invitations", { method: "POST", body: JSON.stringify({ email }) });
    } catch (error) {
      refused = asError(error).message;
    }
    const team = await helpers.reload();
    const made = team?.invitations.some((one) => one.invitedEmailKey.toLowerCase() === email.toLowerCase() && invitationPlace(one, Date.now()) === "waiting");
    if (refused !== null && !made) return refused;
    keepTyped((now) => ({ ...now, invite: undefined }));
    setOpen(null);
    setHelperUndo(refused === null ? null : { words: refused, bad: true });
    return null;
  }

  async function sendAgain(invitation: Invitation, late: boolean): Promise<string | null> {
    try {
      if (late) await ownerBusinessRequest(businessId, "/collaborator-invitations", { method: "POST", body: JSON.stringify({ email: invitation.invitedEmailKey }) });
      else await ownerBusinessRequest(businessId, `${invitationPath(invitation.invitationId)}/resend`, { method: "POST", body: JSON.stringify({}) });
      return null;
    } catch (error) {
      return asError(error).message;
    } finally {
      await helpers.reload();
    }
  }

  async function putGrants(person: Person, capabilities: string[]): Promise<void> {
    await ownerBusinessRequest(businessId, `/collaborators/${encodeURIComponent(person.membershipId)}/grants`,
      { method: "PUT", body: JSON.stringify({ pageId, expectedMembershipRevision: person.membershipRevision, capabilities }) });
  }
  async function saveGrants(person: Person, capabilities: string[]): Promise<string | null> {
    const before = grantsOn(person, pageId);
    try {
      await putGrants(person, capabilities);
    } catch (error) {
      await helpers.reload();
      return asError(error).message;
    }
    setOpen(null);
    const team = await helpers.reload();
    if (takesOrdersAway(before, capabilities)) setRemovePhones(true);
    const now = team?.collaborators.find((one) => one.membershipId === person.membershipId);
    setHelperUndo(now && !capabilities.length ? {
      words: t.stopped(person.email),
      run: () => void putGrants(now, before).then(() => helpers.reload()).then(() => setHelperUndo({ words: t.undone }),
        (error: unknown) => setHelperUndo({ words: `${t.notUndone}: ${asError(error).message}`, bad: true })),
    } : null);
    return null;
  }

  const members = helpers.team?.collaborators ?? [];
  const invitations = (helpers.team?.invitations ?? []).filter((one) => one.invitationId !== cancelling)
    .map((one) => ({ one, place: invitationPlace(one, Date.now()) }))
    .filter((row) => row.place !== "old");
  const shownHelper = open?.kind === "helper" ? members.find((one) => one.membershipId === open.id) ?? null : null;
  const shownInvitation = open?.kind === "invitation" ? invitations.find((row) => row.one.invitationId === open.id) ?? null : null;

  /** The frame calls this as the screen is left or the page hidden. */
  function keep() {
    if (edited) void saveEdit(edited, "", true);
    if (document.visibilityState === "hidden") sendCancel(true);
  }
  const anyone = active.length + members.length + invitations.length > 0;
  useStepFrame({ keep, onPrimary: () => { sendCancel(); }, skip: anyone ? null : t.justMe });

  const note = [
    ...(plan.ringing ? [t.trustPin] : []),
    ...(helpers.state !== "owner-only" ? [t.trustAdmin] : []),
    t.trust,
  ].join(" ");
  const retry = (run: () => unknown) => (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="alert" className="text-sm text-destructive">{t.loadFailed}</p>
      <Button type="button" variant="secondary" size="touch" onClick={() => void run()}>{t.retry}</Button>
    </div>
  );

  return (
    <div className="grid gap-3" data-people>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.note}</p>
      </div>

      {plan.ringing && (
        <section className="grid gap-2" data-group="staff">
          <Heading title={waiterTables ? t.counterTables : t.counter} how={t.byPin} />
          {staffFailed && !staff && retry(reloadStaff)}
          {active.length > 0 && (
            <ul className="grid">
              {active.map((person) => (
                <PersonLine key={person.id} letter={person.name} name={person.name} sub={jobWords(person, ar)} label={t.edit(person.name)}
                  warn={open?.kind !== "edit" && standingEdit(typed.edits?.[person.id], person) ? t.notSaved : undefined} onPress={() => openEdit(person)} />
              ))}
            </ul>
          )}
          <UndoLine undo={staffUndo} label={t.undo} />
          {noManager && (
            <div className="grid gap-2 rounded-2xl bg-muted p-3" data-no-manager>
              <p role="status" className="text-sm">{managerFirst(ar)}</p>
              <Button type="button" variant="outline" size="touch" data-add-manager data-help="tour.setup.people.manager" className="h-auto justify-self-start bg-background whitespace-normal" onClick={addManager}>
                <Plus aria-hidden="true" />{addManagerLabel(ar)}
              </Button>
            </div>
          )}
          {staff && (full ? <p className="text-sm text-muted-foreground">{t.full}</p> : (
            <Button type="button" variant="secondary" size="touch-lg" className="h-auto w-full text-base whitespace-normal" data-add-open data-help="tour.setup.people.add" onClick={() => { setStaffUndo(null); setOpen({ kind: "add" }); }}>
              <Plus aria-hidden="true" />{typed.add?.name.trim() ? t.finishAdding(typed.add.name.trim()) : plan.staffExtras ? t.addWaiter : t.add}
            </Button>
          ))}
        </section>
      )}

      {helpers.state !== "owner-only" && (
        <section className="grid gap-2" data-group="helpers">
          <Heading title={t.own} how={t.byEmail} />
          {helpers.state === "failed" && !helpers.team && retry(helpers.reload)}
          {(members.length > 0 || invitations.length > 0) && (
            <ul className="grid">
              {members.map((person) => (
                <PersonLine key={person.membershipId} email letter={person.email} name={person.email} sub={helperLine(t, locale, person, pageId)} label={t.edit(person.email)}
                  onPress={() => { setHelperUndo(null); setOpen({ kind: "helper", id: person.membershipId }); }} />
              ))}
              {invitations.map(({ one, place }) => (
                <PersonLine key={one.invitationId} email letter={one.invitedEmailKey} name={one.invitedEmailKey} label={t.edit(one.invitedEmailKey)}
                  sub={place === "late" ? `${t.late} · ${dayWords(one.expiresAt, locale)}` : t.waiting} warn={place === "waiting" && emailNotSent(one) ? t.unsent : undefined}
                  onPress={() => { setOpen({ kind: "invitation", id: one.invitationId }); }} />
              ))}
            </ul>
          )}
          <UndoLine undo={helperUndo} label={t.undo} />
          {helpers.team && (
            <Button type="button" variant="secondary" size="touch-lg" className="w-full text-base" data-invite-open data-help="tour.setup.people.invite" onClick={() => setOpen({ kind: "invite" })}>
              <Plus aria-hidden="true" />{t.invite}
            </Button>
          )}
        </section>
      )}

      <p className="flex items-start gap-2 rounded-2xl bg-muted px-3 py-3 text-sm"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{note}</p>

      <AddStaffSheet t={t} locale={locale} waiterTables={waiterTables} tableCount={tableCount} extras={plan.staffExtras} active={active} open={open?.kind === "add"}
        typed={typed.add} onType={(next) => keepTyped((now) => ({ ...now, add: next }))} onAdd={add} onClose={() => setOpen(null)} />
      <EditStaffSheet t={t} locale={locale} waiterTables={waiterTables} tableCount={tableCount} extras={plan.staffExtras} active={active} person={edited} typed={editValue}
        onType={typeEdit} onClose={closeEdit} onTurnOff={() => (edited ? turnOff(edited) : Promise.resolve(null))}
        onDone={async (pin) => { if (!edited) return null; const refused = await saveEdit(edited, pin); if (refused === null) setOpen(null); return refused; }} />
      <InviteSheet t={t} locale={locale} open={open?.kind === "invite"} email={typed.invite ?? ""} onType={(email) => keepTyped((now) => ({ ...now, invite: email }))}
        onSend={invite} onClose={() => setOpen(null)} />
      <HelperSheet t={t} locale={locale} person={shownHelper} pageId={pageId} onClose={() => setOpen(null)}
        onSave={(capabilities) => (shownHelper ? saveGrants(shownHelper, capabilities) : Promise.resolve(null))}
        onStop={() => (shownHelper ? saveGrants(shownHelper, []) : Promise.resolve(null))} />
      <InvitationSheet t={t} locale={locale} invitation={shownInvitation?.one ?? null} late={shownInvitation?.place === "late"} onClose={() => setOpen(null)}
        onSend={() => (shownInvitation ? sendAgain(shownInvitation.one, shownInvitation.place === "late") : Promise.resolve(null))}
        onCancelInvite={() => { if (shownInvitation) cancelInvite(shownInvitation.one); }} />
      {removePhones && <RemovePhones businessId={businessId} pageId={pageId} locale={locale} onClose={() => setRemovePhones(false)} />}
    </div>
  );
}

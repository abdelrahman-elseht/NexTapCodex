// Owns the Team list: each helper in one line, the invitations still waiting or ended, and the old ones under one closed line.
import { useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ReceiptText } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { emailNotSent, grantsOn, invitationPlace, standing, type Invitation, type Locale, type Person } from "./model";
import { countLine, standingText, teamWords } from "./words";

/** What the last Send again or Cancel did, under the row it was pressed on. */
export type RowNote = { text: string; bad?: boolean };
type Props = {
  locale: Locale; pageId: string; people: Person[]; invitations: Invitation[]; now: number; busy: boolean;
  /** By invited email: the result of the last send; `cancelled` keeps a cancelled invitation where it was until the page is left. */
  notes: Record<string, RowNote>; cancelled: Record<string, "waiting" | "late">; inviteRowState: string;
  onOpen: (membershipId: string) => void; onSendAgain: (invitation: Invitation) => void;
  onSendNew: (invitation: Invitation) => void; onCancel: (invitation: Invitation, place: "waiting" | "late") => void;
};

const day = (at: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" }).format(new Date(at));

export function TeamList(p: Props) {
  const t = teamWords[p.locale];
  const Next = p.locale === "ar" ? ChevronLeft : ChevronRight;
  const [showOld, setShowOld] = useState(false);
  const place = (one: Invitation) => p.cancelled[one.invitationId] ?? invitationPlace(one, p.now);
  const waiting = p.invitations.filter((one) => place(one) === "waiting");
  const late = p.invitations.filter((one) => place(one) === "late");
  const old = p.invitations.filter((one) => place(one) === "old");

  const rows = (list: Invitation[], where: "waiting" | "late") => (
    <ul className="grid">
      {list.map((one) => {
        const gone = Boolean(p.cancelled[one.invitationId]), note = gone ? { text: t.cancelled } : p.notes[one.invitedEmailKey];
        return (
          <li key={one.invitationId} data-invitation={one.invitedEmailKey} className="grid gap-1 border-b py-2">
            <span className="break-all font-semibold"><bdi>{one.invitedEmailKey}</bdi></span>
            <span className={cn("text-sm", where === "late" || emailNotSent(one) ? "text-destructive" : "text-muted-foreground")}>
              {where === "late" ? `${t.ended} ${day(one.expiresAt, p.locale)}${p.locale === "ar" ? " " : ", "}${t.notJoined}`
                : [emailNotSent(one) ? t.unsent : one.createdAt && `${t.sent} ${day(one.createdAt, p.locale)}`, `${t.ends} ${day(one.expiresAt, p.locale)}`].filter(Boolean).join(" · ")}
            </span>
            {note && <span role="status" className={cn("text-sm font-semibold", note.bad && "text-destructive")}>{note.text}</span>}
            {!gone && <span className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" size="touch" className="font-semibold" disabled={p.busy}
                onClick={() => (where === "late" ? p.onSendNew : p.onSendAgain)(one)}>{where === "late" ? t.renew : t.again}</Button>
              <Button type="button" variant="ghost" size="touch" disabled={p.busy} onClick={() => p.onCancel(one, where)}>{t.cancel}</Button>
            </span>}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="grid gap-4">
      <p className="-mt-2 text-sm text-muted-foreground">{countLine(p.people.length, waiting.filter((one) => !p.cancelled[one.invitationId]).length, p.locale)}</p>
      <div data-help="tour.team.people">
        {!p.people.length ? <p data-help="collaborators.nobody" className="text-sm">{t.nobody}</p> : (
          <ul data-help="collaborators.people" className="grid">
            {p.people.map((person) => {
              const grants = grantsOn(person, p.pageId), now = standing(grants);
              const orders = grants.includes("page:edit"), signups = grants.some((one) => one === "leads:read" || one === "leads:export");
              return (
                <li key={person.membershipId} className="border-b">
                  <button type="button" id={`person-${person.membershipId}`} onClick={() => p.onOpen(person.membershipId)}
                    className="flex min-h-16 w-full items-center justify-between gap-3 py-2 text-start transition-transform active:scale-[0.99]">
                    <span className="grid min-w-0 gap-0.5">
                      <span className="break-all font-semibold"><bdi>{person.email}</bdi></span>
                      {!person.active ? <span className="text-sm text-destructive">{t.off}</span> : <>
                        <span className={cn("text-sm", now.kind === "none" ? "font-semibold" : "text-muted-foreground")}>{standingText(now, grants, p.locale)}</span>
                        {now.kind !== "none" && <span className={cn("flex items-center gap-1.5 text-sm", orders ? "font-semibold" : "text-muted-foreground")}>
                          {orders && <ReceiptText aria-hidden="true" className="size-4 shrink-0" />}
                          {orders ? t.seesAll : signups ? t.seesSignups : t.seesNone}
                        </span>}
                      </>}
                    </span>
                    <Next aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {!waiting.length && <span data-help="collaborators.no-invites" hidden />}
      {p.invitations.length > 0 && <div data-help="tour.team.invites">
        <div data-help="collaborators.invites" data-help-state={p.inviteRowState} className="grid gap-4">
          {waiting.length > 0 && <div><h2 className="text-sm text-muted-foreground">{t.waiting}</h2>{rows(waiting, "waiting")}</div>}
          {late.length > 0 && <div><h2 className="text-sm text-muted-foreground">{t.late}</h2>{rows(late, "late")}</div>}
          {old.length > 0 && <div>
            <button type="button" aria-expanded={showOld} onClick={() => setShowOld(!showOld)} className="flex min-h-11 w-full items-center justify-between gap-3 text-sm">
              <span>{t.old} · {new Intl.NumberFormat(p.locale === "ar" ? "ar-EG" : "en-US").format(old.length)}</span>
              <ChevronDown aria-hidden="true" className={cn("size-5 text-muted-foreground", showOld && "rotate-180")} />
            </button>
            {showOld && <ul className="grid">
              {old.map((one) => (
                <li key={one.invitationId} className="grid border-b py-2 text-sm">
                  <span className="break-all"><bdi>{one.invitedEmailKey}</bdi></span>
                  <span className="text-muted-foreground">{one.redeemedAt ? t.accepted : t.revoked}</span>
                </li>
              ))}
            </ul>}
          </div>}
        </div>
      </div>}
    </div>
  );
}

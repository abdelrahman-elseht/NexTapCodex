// Owner route screen; route behavior and markup are kept local to this module.
// Owns owner workspace navigation and route composition; feature APIs and screens live in this module.
import { dateClockTime } from "@/apps/shared/clock";
import { useEffect, useState, type FormEvent } from "react";
import { Shield } from "lucide-react";
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/apps/shared/components/ui/alert";
import { Badge } from "@/apps/shared/components/ui/badge";
import { expectedBusinessGrantRevision, ownerBusinessRequest } from "../api";
import { labels, asError, PageHeader, Frame } from "../ui";
import type { ContextProps } from "../types";
import { Input } from "@/apps/shared/components/ui/input";
import { Skeleton } from "@/apps/shared/components/ui/skeleton";
import { arCount, enCount } from "@/apps/shared/plural";
import { RemovePhones, takesOrdersAway } from "./team/remove-phones";

const accessCount = (count: number, locale: "en" | "ar") => locale === "en" ? `${enCount(count, "kind")} of access on this page`
  : `${arCount(count, ["صلاحية واحدة", "صلاحيتان", "صلاحيات", "صلاحية"])} على هذه الصفحة`;

export default function Collaborators({ businessId, pageId, locale }: ContextProps) {
  const [data, setData] = useState<{
    collaborators: Array<{
      membershipId: string;
      membershipRevision: number;
      email: string;
      active: boolean;
      grants: Array<{ pageId: string; capability: string; active: boolean }>;
    }>;
    invitations: Array<{
      invitationId: string;
      invitedEmailKey: string;
      expiresAt: string;
      revokedAt: string | null;
      redeemedAt: string | null;
    }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // For the lessons: "sent" only when the email was confirmed; "saved" when the invitation exists and the email does not yet.
  const [inviteState, setInviteState] = useState("idle");
  // For the lessons: what Save page access, Resend and Revoke last did.
  const [accessState, setAccessState] = useState("idle");
  const [inviteRowState, setInviteRowState] = useState("idle");
  const [selectedMember, setSelectedMember] = useState("");
  const [grantChoices, setGrantChoices] = useState<string[]>([]);
  // Set after a save takes a helper's orders away: their phone keeps ringing until the owner removes it.
  const [removePhones, setRemovePhones] = useState(false);
  async function load() {
    setLoading(true);
    setError(null);
    try {
      setData(await ownerBusinessRequest(businessId, "/collaborators"));
    } catch (e) {
      setError(asError(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [businessId]);
  async function invite(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    setInviteState("saving");
    try {
      const response = await ownerBusinessRequest<{ deliveryStatus: string }>(
        businessId,
        "/collaborator-invitations",
        { method: "POST", body: JSON.stringify({ email }) },
      );
      setNotice(
        response.deliveryStatus === "sent"
          ? locale === "en"
            ? "Invitation sent. They can't see anything until you give them page access."
            : "تم إرسال الدعوة. لن يرى المدعو شيئًا حتى تمنحه صلاحية على الصفحة."
          : deliveryText(response.deliveryStatus, locale),
      );
      setInviteState(response.deliveryStatus === "sent" ? "sent" : "saved");
      setEmail("");
      await load();
    } catch (e) {
      setInviteState("failed");
      setNotice(asError(e).message);
      // The list may be out of date (someone else changed it, or the email step failed after the invite was made): reload it.
      await load();
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    setBusy(true);
    setInviteRowState("saving");
    try {
      await ownerBusinessRequest(
        businessId,
        `/collaborator-invitations/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      setNotice(locale === "en" ? "Invitation revoked." : "تم إلغاء الدعوة.");
      setInviteRowState("saved");
      await load();
    } catch (e) {
      setInviteRowState("failed");
      setNotice(asError(e).message);
      await load();
    } finally {
      setBusy(false);
    }
  }
  async function resend(id: string) {
    setBusy(true);
    setInviteRowState("saving");
    try {
      const result = await ownerBusinessRequest<{ deliveryStatus: string }>(
        businessId,
        `/collaborator-invitations/${encodeURIComponent(id)}/resend`,
        { method: "POST", body: JSON.stringify({}) },
      );
      setNotice(result.deliveryStatus === "sent"
        ? (locale === "en" ? "Invitation sent again." : "تمت إعادة إرسال الدعوة.")
        : deliveryText(result.deliveryStatus, locale));
      setInviteRowState(result.deliveryStatus === "sent" ? "sent" : "saved");
      await load();
    } catch (e) {
      setInviteRowState("failed");
      setNotice(asError(e).message);
      await load();
    } finally {
      setBusy(false);
    }
  }
  const capabilities = [
    "page:read",
    "page:edit",
    "page:publish",
    "media:upload",
    "catalog:products_edit",
    "catalog:taxonomy_edit",
    "catalog:offers_edit",
    "tracking:manage",
    "leads:read",
    "leads:export",
    "leads:delete",
    "schedule:manage",
    "loyalty:manage",
  ];
  async function saveGrants(
    person: NonNullable<typeof data>["collaborators"][number],
  ) {
    setBusy(true);
    setAccessState("saving");
    try {
      await ownerBusinessRequest(
        businessId,
        `/collaborators/${encodeURIComponent(person.membershipId)}/grants`,
        {
          method: "PUT",
          headers: {
            "x-expected-grant-revision": expectedBusinessGrantRevision(businessId),
          },
          body: JSON.stringify({
            pageId,
            expectedMembershipRevision: person.membershipRevision,
            capabilities: grantChoices,
          }),
        },
      );
      setNotice(
        locale === "en" ? "Page access updated." : "تم تحديث صلاحيات الصفحة.",
      );
      setAccessState("saved");
      if (takesOrdersAway(person.grants.filter((grant) => grant.pageId === pageId && grant.active).map((grant) => grant.capability), grantChoices)) setRemovePhones(true);
      setSelectedMember("");
      await load();
    } catch (e) {
      setAccessState("failed");
      setNotice(asError(e).message);
    } finally {
      setBusy(false);
    }
  }
  const invitations = data?.invitations ?? [];
  const nobodyMark = data && !data.collaborators.length ? { help: "collaborators.nobody" } : {};
  const noInvitesMark = data && !invitations.some((one) => !one.revokedAt && !one.redeemedAt) ? { help: "collaborators.no-invites" } : {};
  return (
    <div data-testid="owner-main" data-page="owner-collaborators" data-help-report="collaborators.access-save" data-help-state={accessState}>
      <PageHeader
        title={labels[locale].collaborators}
        description={
          locale === "en"
            ? "Invite people to help with your business. After they join, choose which pages they can use."
            : "ادعُ أشخاصاً لمساعدتك في نشاطك. بعد انضمامهم، اختر الصفحات التي يمكنهم استخدامها."
        }
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <Frame title={locale === "en" ? "Invite collaborator" : "دعوة متعاون"}>
          <form className="grid gap-3" data-quick-action="invite" data-help={noInvitesMark.help} onSubmit={invite}>
            <label data-help="collaborators.email" className="grid gap-1 text-sm">
              {locale === "en" ? "Email address" : "عنوان البريد الإلكتروني"}
              <Input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <p data-help={nobodyMark.help} className="text-xs text-muted-foreground">
              {locale === "en"
                ? "They get no access until they accept the invite and you choose what they can do on this page."
                : "لا يحصل المدعو على أي صلاحية حتى يقبل الدعوة وتختار ما يمكنه فعله في هذه الصفحة."}
            </p>
            <Button type="submit" data-help="collaborators.invite" data-help-state={inviteState} disabled={busy || !email.trim()}>
              {locale === "en" ? "Send invitation" : "إرسال الدعوة"}
            </Button>
            {notice && (
              <p role="status" aria-live="polite" className="text-sm">
                {notice}
              </p>
            )}
          </form>
        </Frame>
        <Frame
          title={
            locale === "en" ? "Current collaborators" : "المتعاونون الحاليون"
          }
          data-help="tour.team.people"
        >
          {loading ? (
            <LoadingState label={locale === "ar" ? "جارٍ تحميل المشاركين" : "Loading collaborators"} />
          ) : error ? (
            <ErrorState
              error={{
                code: "collaborators_unavailable",
                message: error.message,
              }}
              onRetry={() => void load()}
            />
          ) : !data?.collaborators.length ? (
            <EmptyState
              title={locale === "en" ? "No collaborators" : "لا يوجد متعاونون"}
              description={
                locale === "en"
                  ? "Only the business owner can manage invitations."
                  : "يمكن لمالك النشاط فقط إدارة الدعوات."
              }
            />
          ) : (
            <div className="grid gap-3" data-help="collaborators.people">
              {data.collaborators.map((person) => (
                <div
                  key={person.membershipId}
                  className="grid gap-1 border-b pb-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="break-all text-sm font-medium">
                      {person.email}
                    </span>
                    <Badge variant="secondary">
                      {person.active
                        ? locale === "en"
                          ? "Active"
                          : "فعال"
                        : locale === "en"
                          ? "Inactive"
                          : "غير فعال"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {accessCount(person.grants.filter((grant) => grant.active && grant.pageId === pageId).length, locale)}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedMember(person.membershipId);
                      setGrantChoices(
                        person.grants
                          .filter(
                            (grant) => grant.pageId === pageId && grant.active,
                          )
                          .map((grant) => grant.capability),
                      );
                    }}
                  >
                    {locale === "en"
                      ? "Manage page access"
                      : "إدارة صلاحيات الصفحة"}
                  </Button>
                  {selectedMember === person.membershipId && (
                    <div data-help="collaborators.access" className="grid gap-2 border-t pt-3">
                      <p className="text-sm font-medium">
                        {locale === "en"
                          ? "What they can do on this page"
                          : "ما يمكنه فعله في هذه الصفحة"}
                      </p>
                      {capabilities.map((capability) => (
                        <label
                          key={capability}
                          className="flex min-h-10 items-center gap-2 text-sm"
                        >
                          <input
                            type="checkbox"
                            checked={grantChoices.includes(capability)}
                            onChange={(event) =>
                              setGrantChoices((current) =>
                                event.target.checked
                                  ? withRequiredAccess([...current, capability])
                                  : current.filter(
                                      (item) => item !== capability,
                                    ),
                              )
                            }
                          />
                          {capabilityLabel(capability, locale)}
                        </label>
                      ))}
                      <p className="text-xs text-muted-foreground">
                        {locale === "en"
                          ? "Tick \"See this page\" whenever you give any other access."
                          : "اختر \"رؤية هذه الصفحة\" عند منح أي صلاحية أخرى."}
                      </p>
                      {grantChoices.includes("loyalty:manage") &&
                        !grantChoices.includes("page:edit") && (
                          <p className="text-xs text-destructive">
                            {locale === "en"
                              ? "Changing loyalty stamps also needs \"Edit the page\"."
                              : "تعديل أختام الولاء يحتاج أيضًا \"تعديل الصفحة\"."}
                          </p>
                        )}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          data-help="collaborators.access-save"
                          disabled={
                            busy ||
                            (grantChoices.length > 0 &&
                              !grantChoices.includes("page:read")) ||
                            (grantChoices.includes("loyalty:manage") &&
                              !grantChoices.includes("page:edit"))
                          }
                          onClick={() => void saveGrants(person)}
                        >
                          {locale === "en"
                            ? "Save page access"
                            : "حفظ صلاحيات الصفحة"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setSelectedMember("")}
                        >
                          {locale === "en" ? "Cancel" : "إلغاء"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Frame>
        <Frame title={locale === "en" ? "Invitations" : "الدعوات"} data-help="tour.team.invites">
          {loading ? (
            <Skeleton className="h-10 w-full" />
          ) : !invitations.length ? (
            <EmptyState
              title={
                locale === "en"
                  ? "No pending invitations"
                  : "لا توجد دعوات معلقة"
              }
              description={
                locale === "en"
                  ? "Invites you send show here, with whether they arrived and were accepted."
                  : "تظهر هنا الدعوات التي أرسلتها، وهل وصلت وقُبلت."
              }
            />
          ) : (
            <div className="grid gap-3" data-help="collaborators.invites" data-help-state={inviteRowState}>
              {invitations.map((invitation) => (
                <div
                  key={invitation.invitationId}
                  className="grid gap-2 border-b pb-3"
                >
                  <p className="break-all text-sm font-medium">
                    {invitation.invitedEmailKey}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {invitation.revokedAt
                      ? locale === "en"
                        ? "Revoked"
                        : "ملغاة"
                      : invitation.redeemedAt
                        ? locale === "en"
                          ? "Accepted"
                          : "تم القبول"
                        : `${locale === "en" ? "Expires" : "تنتهي"} ${dateClockTime(invitation.expiresAt, locale === "ar" ? "ar" : "en", { dateStyle: "medium" })}`}
                  </p>
                  {!invitation.revokedAt && !invitation.redeemedAt && (
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => void resend(invitation.invitationId)}
                      >
                        {locale === "en" ? "Resend" : "إعادة الإرسال"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => void revoke(invitation.invitationId)}
                      >
                        {locale === "en" ? "Revoke" : "إلغاء"}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Frame>
      </div>
      {removePhones && <RemovePhones businessId={businessId} pageId={pageId} locale={locale} onClose={() => setRemovePhones(false)} />}
      <Alert className="mt-4">
        <Shield aria-hidden="true" />
        <AlertTitle>
          {locale === "en" ? "Access stays explicit" : "تظل الصلاحيات محددة"}
        </AlertTitle>
        <AlertDescription>
          {locale === "en"
            ? "A new team member starts with no access. Give each person only what they need on this page."
            : "يبدأ عضو الفريق الجديد بلا صلاحيات. امنح كل شخص ما يحتاجه فقط في هذه الصفحة."}
        </AlertDescription>
      </Alert>
    </div>
  );
}


const capabilityNames: Record<string, { en: string; ar: string }> = {
  "page:read": { en: "See this page", ar: "رؤية هذه الصفحة" },
  "page:edit": { en: "Edit the page", ar: "تعديل الصفحة" },
  "page:publish": { en: "Publish changes", ar: "نشر التغييرات" },
  "media:upload": { en: "Upload photos", ar: "رفع الصور" },
  "catalog:products_edit": { en: "Edit menu items", ar: "تعديل أصناف القائمة" },
  "catalog:taxonomy_edit": { en: "Edit menu categories", ar: "تعديل فئات القائمة" },
  "catalog:offers_edit": { en: "Edit offers", ar: "تعديل العروض" },
  "tracking:manage": { en: "See analytics", ar: "رؤية التحليلات" },
  "leads:read": { en: "See Wi-Fi sign-ups", ar: "رؤية تسجيلات الواي فاي" },
  "leads:export": { en: "Download Wi-Fi sign-ups", ar: "تنزيل تسجيلات الواي فاي" },
  "leads:delete": { en: "Delete Wi-Fi sign-ups", ar: "حذف تسجيلات الواي فاي" },
  "schedule:manage": { en: "Manage schedules", ar: "إدارة الجداول" },
  // the program (on or off, stamps per free item, the free item) and fixing a guest's stamp count; cashier PINs, phones in
  // cashier mode and removing a guest's card stay the owner's (routes/owner-loyalty.ts)
  "loyalty:manage": { en: "Change loyalty stamps and fix a guest's count", ar: "تعديل أختام الولاء وتصحيح أختام عميل" },
};

/** Ticking loyalty stamps also ticks "See this page" and "Edit the page": the loyalty screen sits behind page editing, and
 *  the Worker refuses the set otherwise (page_read_required, page_edit_required). Other ticks add nothing. */
export function withRequiredAccess(choices: string[]): string[] {
  if (!choices.includes("loyalty:manage")) return choices;
  return [...new Set(["page:read", "page:edit", ...choices])];
}

/** Plain name for a page access code such as "page:read". */
export function capabilityLabel(capability: string, locale: "en" | "ar"): string {
  return capabilityNames[capability]?.[locale] ?? (locale === "en" ? "Other access" : "صلاحية أخرى");
}

/** What happened to the invitation email when it was not confirmed as sent. */
export function deliveryText(status: string, locale: "en" | "ar"): string {
  if (status === "pending") return locale === "en" ? "Invitation saved. The email is on its way." : "تم حفظ الدعوة. البريد في الطريق.";
  return locale === "en" ? "We couldn't confirm the email was sent. Try Resend." : "تعذّر تأكيد إرسال البريد. جرّب إعادة الإرسال.";
}

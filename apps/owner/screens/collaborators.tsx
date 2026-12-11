// Owner route screen; route behavior and markup are kept local to this module.
// Owns owner workspace navigation and route composition; feature APIs and screens live in this module.
import { useEffect, useState, type FormEvent } from "react";
import { Shield } from "lucide-react";
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/apps/shared/components/ui/alert";
import { Badge } from "@/apps/shared/components/ui/badge";
import { currentRevision, ownerBusinessRequest } from "../api";
import { labels, asError, PageHeader, Frame } from "../ui";
import type { ContextProps } from "../types";
import { Input } from "@/apps/shared/components/ui/input";
import { Skeleton } from "@/apps/shared/components/ui/skeleton";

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
  const [selectedMember, setSelectedMember] = useState("");
  const [grantChoices, setGrantChoices] = useState<string[]>([]);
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
    try {
      const response = await ownerBusinessRequest<{ deliveryStatus: string }>(
        businessId,
        "/collaborator-invitations",
        { method: "POST", body: JSON.stringify({ email }) },
      );
      setNotice(
        response.deliveryStatus === "sent"
          ? locale === "en"
            ? "Invitation delivered. It has no page grants until an owner assigns access."
            : "تم تسليم الدعوة. لا تتضمن صلاحيات صفحة حتى يعيّنها المالك."
          : locale === "en"
            ? `Invitation delivery status: ${response.deliveryStatus}.`
            : `حالة تسليم الدعوة: ${response.deliveryStatus}.`,
      );
      setEmail("");
      await load();
    } catch (e) {
      setNotice(asError(e).message);
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    setBusy(true);
    try {
      await ownerBusinessRequest(
        businessId,
        `/collaborator-invitations/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      setNotice(locale === "en" ? "Invitation revoked." : "تم إلغاء الدعوة.");
      await load();
    } catch (e) {
      setNotice(asError(e).message);
    } finally {
      setBusy(false);
    }
  }
  async function resend(id: string) {
    setBusy(true);
    try {
      const result = await ownerBusinessRequest<{ deliveryStatus: string }>(
        businessId,
        `/collaborator-invitations/${encodeURIComponent(id)}/resend`,
        { method: "POST", body: JSON.stringify({}) },
      );
      setNotice(
        locale === "en"
          ? `Resend status: ${result.deliveryStatus}.`
          : `حالة إعادة الإرسال: ${result.deliveryStatus}.`,
      );
      await load();
    } catch (e) {
      setNotice(asError(e).message);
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
  ];
  async function saveGrants(
    person: NonNullable<typeof data>["collaborators"][number],
  ) {
    setBusy(true);
    try {
      await ownerBusinessRequest(
        businessId,
        `/collaborators/${encodeURIComponent(person.membershipId)}/grants`,
        {
          method: "PUT",
          headers: {
            "x-expected-grant-revision": currentRevision("x-owner-grant-revision", businessId),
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
      setSelectedMember("");
      await load();
    } catch (e) {
      setNotice(asError(e).message);
    } finally {
      setBusy(false);
    }
  }
  const invitations = data?.invitations ?? [];
  return (
    <div data-testid="owner-main" data-page="owner-collaborators">
      <PageHeader
        title={labels[locale].collaborators}
        description={
          locale === "en"
            ? "Invite people to the business. Invitations start with no page grants."
            : "ادعُ أشخاصاً إلى النشاط. تبدأ الدعوات دون صلاحيات صفحات."
        }
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <Frame title={locale === "en" ? "Invite collaborator" : "دعوة متعاون"}>
          <form className="grid gap-3" onSubmit={invite}>
            <label className="grid gap-1 text-sm">
              {locale === "en" ? "Email address" : "عنوان البريد الإلكتروني"}
              <Input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              {locale === "en"
                ? "No access is granted until the invited person redeems the invite and an owner assigns page capabilities."
                : "لا تُمنح صلاحية حتى يسترد المدعو الدعوة ويعيّن المالك قدرات الصفحات."}
            </p>
            <Button type="submit" disabled={busy || !email.trim()}>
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
        >
          {loading ? (
            <LoadingState label="Loading collaborators" />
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
            <div className="grid gap-3">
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
                    {
                      person.grants.filter(
                        (grant) => grant.active && grant.pageId === pageId,
                      ).length
                    }{" "}
                    {locale === "en"
                      ? "active grants on this page"
                      : "صلاحيات نشطة لهذه الصفحة"}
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
                    <div className="grid gap-2 border-t pt-3">
                      <p className="text-sm font-medium">
                        {locale === "en"
                          ? "Capabilities for this page"
                          : "الصلاحيات لهذه الصفحة"}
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
                                  ? [...current, capability]
                                  : current.filter(
                                      (item) => item !== capability,
                                    ),
                              )
                            }
                          />
                          {capability}
                        </label>
                      ))}
                      <p className="text-xs text-muted-foreground">
                        {locale === "en"
                          ? "Any non-empty grant set must include page:read. The service rejects capabilities for unassigned modules."
                          : "يجب أن تتضمن مجموعة الصلاحيات غير الفارغة page:read. ترفض الخدمة صلاحيات الوحدات غير المعينة."}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          disabled={
                            busy ||
                            (grantChoices.length > 0 &&
                              !grantChoices.includes("page:read"))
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
        <Frame title={locale === "en" ? "Invitations" : "الدعوات"}>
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
                  ? "Sent invitations appear here with delivery and redemption status."
                  : "تظهر الدعوات المرسلة هنا مع حالة التسليم والاسترداد."
              }
            />
          ) : (
            <div className="grid gap-3">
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
                        : `${locale === "en" ? "Expires" : "تنتهي"} ${new Date(invitation.expiresAt).toLocaleString(locale === "en" ? "en-GB" : "ar-EG", { dateStyle: "medium", timeStyle: "short" })}`}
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
      <Alert className="mt-4">
        <Shield aria-hidden="true" />
        <AlertTitle>
          {locale === "en" ? "Access stays explicit" : "تظل الصلاحيات محددة"}
        </AlertTitle>
        <AlertDescription>
          {locale === "en"
            ? "Invitation tokens are never shown here. Invitations start with no page grants; assign each active collaborator only the capabilities needed on this page."
            : "لا تظهر رموز الدعوة هنا. تبدأ الدعوات بلا صلاحيات صفحات؛ عيّن للمتعاون النشط قدرات هذه الصفحة فقط."}
        </AlertDescription>
      </Alert>
    </div>
  );
}


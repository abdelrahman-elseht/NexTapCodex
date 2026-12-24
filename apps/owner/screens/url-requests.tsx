// Owner route screen; route behavior and markup are kept local to this module.
// Owns owner workspace navigation and route composition; feature APIs and screens live in this module.
import { useEffect, useState, type FormEvent } from "react";
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Badge } from "@/apps/shared/components/ui/badge";
import { OwnerConflictError, ownerGet, ownerPost } from "../api";
import { labels, asError, PageHeader, Frame } from "../ui";
import type { ContextProps } from "../types";
import { Input } from "@/apps/shared/components/ui/input";
import { Textarea } from "@/apps/shared/components/ui/textarea";

export default function UrlRequests({ businessId, pageId, locale }: ContextProps) {
  const [rows, setRows] = useState<Array<Record<string, string>>>([]);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [slug, setSlug] = useState("");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // For the lessons.
  const [sendState, setSendState] = useState("idle");
  async function load() {
    setLoading(true);
    setError(null);
    try {
      setRows(
        (
          await ownerGet<{ requests: Array<Record<string, string>> }>(
            businessId,
            pageId,
            "/slug-change-requests",
          )
        ).requests,
      );
    } catch (e) {
      setError(asError(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [businessId, pageId]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setNotice("");
    setSubmitError("");
    setSendState("saving");
    try {
      await ownerPost(businessId, pageId, "/slug-change-requests", {
        proposedSlug: slug,
        reason,
      });
      setNotice(
        locale === "en"
          ? "URL change request sent."
          : "تم إرسال طلب تغيير الرابط.",
      );
      setSendState("sent");
      setSlug("");
      setReason("");
      await load();
    } catch (e) {
      setSendState("failed");
      setSubmitError(e instanceof OwnerConflictError && e.code === "slug_reserved"
        ? locale === "en"
          ? "That URL name is already used by a NexTap page or kept as a redirect. Choose a different name."
          : "اسم الرابط هذا مستخدم بالفعل لصفحة على NexTap أو محجوز كتحويل. اختر اسماً آخر."
        : asError(e).message);
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <div data-testid="owner-main" data-page="owner-requests">
      <PageHeader
        title={labels[locale].requests}
        description={
          locale === "en"
            ? "Ask for a new web address for your page. Your current link keeps working until NexTap approves it."
            : "اطلب عنواناً جديداً لصفحتك. يبقى رابطك الحالي يعمل حتى توافق NexTap."
        }
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <Frame
          title={locale === "en" ? "Ask for a new link" : "اطلب رابطاً جديداً"}
        >
          <form className="grid gap-3" onSubmit={submit}>
            <label data-help="tour.requests.name" className="grid gap-1 text-sm">
              {locale === "en" ? "New link name" : "اسم الرابط الجديد"}
              <Input
                data-help="requests.slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                required
                maxLength={200}
              />
            </label>
            <label className="grid gap-1 text-sm">
              {locale === "en" ? "Reason" : "السبب"}
              <Textarea
                data-help="requests.reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                maxLength={500}
              />
            </label>
            <p className="text-xs text-muted-foreground">
              {locale === "en"
                ? "The request does not rename the page or deactivate its existing URL."
                : "لا يغير الطلب اسم الصفحة أو يعطل الرابط الحالي."}
            </p>
            <Button
              type="submit"
              data-help="requests.send"
              data-help-state={sendState}
              disabled={submitting || !slug.trim() || !reason.trim()}
            >
              {locale === "en" ? "Send request" : "إرسال الطلب"}
            </Button>
            {notice && (
              <p role="status" aria-live="polite" className="text-sm">
                {notice}
              </p>
            )}
            {submitError && (
              <p role="alert" className="text-sm text-destructive">
                {submitError}
              </p>
            )}
          </form>
        </Frame>
        <Frame title={locale === "en" ? "Request status" : "حالة الطلب"} data-help="tour.requests.status">
          {loading ? (
            <LoadingState label={locale === "ar" ? "جارٍ تحميل طلبات الروابط" : "Loading URL requests"} />
          ) : error ? (
            <ErrorState
              error={{ code: "slug_requests_failed", message: error.message }}
              onRetry={() => void load()}
            />
          ) : !rows.length ? (
            <EmptyState
              title={locale === "en" ? "No URL requests" : "لا توجد طلبات رابط"}
              description={
                locale === "en"
                  ? "Your existing page URL remains unchanged."
                  : "يظل رابط صفحتك الحالي كما هو."
              }
            />
          ) : (
            <div className="grid gap-3">
              {rows.map((row) => (
                <div key={row.id} className="grid gap-1 border-b pb-3">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">{row.proposedSlug}</span>
                    <Badge variant="secondary">{row.status}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{row.reason}</p>
                  {row.decisionReason && (
                    <p className="text-sm">{row.decisionReason}</p>
                  )}
                  <time className="text-xs text-muted-foreground">
                    {row.createdAt}
                  </time>
                </div>
              ))}
            </div>
          )}
        </Frame>
      </div>
    </div>
  );
}


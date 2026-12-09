import { labels, pathFor, asError, PageHeader, Frame } from "../ui";
// Owner route screen; route behavior and markup are kept local to this module.
// Owns owner workspace navigation and route composition; feature APIs and screens live in this module.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { type LucideIcon, Building2, CalendarClock, FileText, MapPin, Package, Shield, Wifi, Activity, ArrowUpRight, Copy } from "lucide-react";
import { LoadingState, ErrorState } from "@/apps/shared/data-state";

import { Button } from "@/apps/shared/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/apps/shared/components/ui/alert";
import { ownerGet } from "../api";

import type { ContextProps, Draft } from "../types";

export default function Overview({ businessId, pageId, locale }: ContextProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const t = labels[locale];
  async function load() {
    setLoading(true);
    setError(null);
    try {
      setDraft(await ownerGet(businessId, pageId, "/draft"));
    } catch (e) {
      setError(asError(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [businessId, pageId]);
  return (
    <div data-testid="owner-main" data-page="owner-overview">
      <PageHeader
        title={t.overview}
        description={
          locale === "en"
            ? "Your business profile and page work, in one place."
            : "ملف نشاطك وصفحتك في مكان واحد."
        }
        actions={
          <>
            <Button
              type="button"
              size="touch"
              variant="outline"
              onClick={() =>
                navigator.clipboard?.writeText(
                  window.location.origin + pathFor(businessId, pageId, "pages"),
                )
              }
            >
              <Copy aria-hidden="true" />
              {locale === "en" ? "Copy workspace link" : "نسخ رابط مساحة العمل"}
            </Button>
            <Button
              nativeButton={false}
              render={<Link to={pathFor(businessId, pageId, "pages")} />}
            >
              <ArrowUpRight aria-hidden="true" />
              {locale === "en" ? "Edit profile" : "تحرير الملف"}
            </Button>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
        <div className="grid gap-4">
          <Frame title={locale === "en" ? "Page status" : "حالة الصفحة"}>
            {loading ? (
              <LoadingState label="Loading page status" />
            ) : error ? (
              <ErrorState
                error={{ code: "owner_load_failed", message: error.message }}
                onRetry={() => void load()}
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-muted-foreground">
                    {locale === "en" ? "Draft revision" : "مراجعة المسودة"}
                  </p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {draft?.draftRevision}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    {locale === "en" ? "Sections" : "الأقسام"}
                  </p>
                  <p className="mt-1 text-lg font-semibold tabular-nums">
                    {draft?.sections.length}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    {locale === "en" ? "Direction" : "الاتجاه"}
                  </p>
                  <p className="mt-1 text-lg font-semibold">
                    {draft?.direction === "rtl" ? "RTL" : "LTR"}
                  </p>
                </div>
              </div>
            )}
          </Frame>
          <Frame title={locale === "en" ? "Continue working" : "متابعة العمل"}>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                [t.pages, "pages", FileText],
                [t.catalog, "catalog", Package],
                [t.schedules, "schedules", CalendarClock],
                [t.wifi, "wifi", Wifi],
              ].map(([label, route, Icon]) => (
                <FeatureLink
                  key={String(route)}
                  label={String(label)}
                  href={pathFor(businessId, pageId, String(route))}
                  icon={Icon as LucideIcon}
                />
              ))}
            </div>
          </Frame>
        </div>
        <div className="grid content-start gap-4">
          <Frame title={locale === "en" ? "Business context" : "سياق النشاط"}>
            <dl className="grid gap-3 text-sm">
              <ContextItem
                icon={Building2}
                label={locale === "en" ? "Business" : "النشاط التجاري"}
                value={businessId}
              />
              <ContextItem
                icon={MapPin}
                label={locale === "en" ? "Page" : "الصفحة"}
                value={pageId}
              />
              <ContextItem
                icon={Shield}
                label={locale === "en" ? "Access" : "الوصول"}
                value={
                  locale === "en"
                    ? "Verified owner session required"
                    : "يلزم جلسة مالك موثقة"
                }
              />
            </dl>
          </Frame>
          <Alert>
            <Activity aria-hidden="true" />
            <AlertTitle>
              {locale === "en"
                ? "Activity summary unavailable"
                : "ملخص النشاط غير متاح"}
            </AlertTitle>
            <AlertDescription>
              {locale === "en"
                ? "A combined activity feed is not provided by the owner service yet."
                : "لا توفر خدمة المالك موجز نشاط موحداً بعد."}
            </AlertDescription>
          </Alert>
        </div>
      </div>
    </div>
  );
}

function FeatureLink({
  label,
  href,
  icon: Icon,
}: {
  label: string;
  href: string;
  icon: LucideIcon;
}) {
  return (
    <Link
      to={href}
      className="flex min-h-12 items-center gap-3 border-b pb-3 text-sm font-medium transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
      {label}
      <ArrowUpRight
        aria-hidden="true"
        className="ms-auto size-4 text-muted-foreground"
      />
    </Link>
  );
}
function ContextItem({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <div className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-2">
      <Icon
        aria-hidden="true"
        className="mt-0.5 size-4 text-muted-foreground"
      />
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="col-start-2 break-all font-medium">{value}</dd>
    </div>
  );
}


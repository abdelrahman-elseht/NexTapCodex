import { labels, pathFor, PageHeader, Frame } from "../ui";
// Owner route screen; route behavior and markup are kept local to this module.
// Owns owner workspace navigation and route composition; feature APIs and screens live in this module.
import { useState } from "react";
import { Link } from "react-router-dom";
import { type LucideIcon, BellRing, CalendarClock, Check, CircleHelp, FileText, Package, QrCode, ReceiptText, Stamp, Users, Wifi, ArrowUpRight, ChevronRight, Copy } from "lucide-react";

import { Button } from "@/apps/shared/components/ui/button";

import type { ContextProps } from "../types";
import { OnboardingHome } from "./onboarding/home-cards";
import { OrderStopsCard } from "../order-stops/order-stops-card";
import { ownerStopsSource } from "../order-stops/sources";

// `runsPager` is true on a page that takes in-store orders; the daily order work then comes first, so a phone reaches it in one tap.
// No developer facts here (draft revision, text direction): the home screen is a list of the jobs people come to do.
export default function Overview({ businessId, pageId, locale, runsPager = false }: ContextProps & { runsPager?: boolean }) {
  const [copied, setCopied] = useState(false);
  const t = labels[locale];
  const en = locale === "en";
  const links: Array<[string, string, LucideIcon]> = [
    ...(runsPager
      ? [
        [en ? "Order history" : "سجل الطلبات", "order-history", ReceiptText],
        [en ? "Loyalty stamps" : "أختام الولاء", "loyalty", Stamp],
        [en ? "Pager devices" : "أجهزة الاستدعاء", "pager-devices", BellRing],
      ] as Array<[string, string, LucideIcon]>
      : []),
    [en ? "Share & QR code" : "المشاركة ورمز QR", "share", QrCode],
    [t.catalog, "catalog", Package],
    [t.pages, "pages", FileText],
    [t.schedules, "schedules", CalendarClock],
    [t.wifi, "wifi", Wifi],
    [t.leads, "leads", Users],
    [en ? "How to use" : "طريقة الاستخدام", "help", CircleHelp],
  ];
  return (
    <div data-testid="owner-main" data-page="owner-overview">
      <PageHeader
        title={t.overview}
        description={en ? "Pick what you want to do." : "اختر ما تريد فعله."}
        actions={
          <>
            <Button
              nativeButton={false}
              size="touch"
              data-help="tour.home.edit"
              render={<Link to={pathFor(businessId, pageId, "pages")} />}
            >
              <ArrowUpRight aria-hidden="true" />
              {en ? "Edit your page" : "تعديل صفحتك"}
            </Button>
            <Button
              type="button"
              size="touch"
              variant="outline"
              data-quick-action="copy-link"
              data-help="tour.home.copy"
              onClick={() => {
                void navigator.clipboard?.writeText(window.location.origin + pathFor(businessId, pageId, "pages")).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                });
              }}
            >
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              {copied ? (en ? "Copied" : "تم النسخ") : en ? "Copy the editing link" : "نسخ رابط التعديل"}
            </Button>
          </>
        }
      />
      {runsPager && <div className="mb-4 empty:hidden"><OrderStopsCard locale={locale} source={ownerStopsSource(businessId, pageId)} publishHref={pathFor(businessId, pageId, "pages")} /></div>}
      <OnboardingHome businessId={businessId} pageId={pageId} locale={locale} />
      <Frame title={en ? "What do you want to do?" : "ماذا تريد أن تفعل؟"}>
        <div className="grid gap-x-6 sm:grid-cols-2" data-help="tour.home.jobs">
          {links.map(([label, route, Icon]) => (
            <FeatureLink key={route} label={label} href={pathFor(businessId, pageId, route)} icon={Icon} />
          ))}
        </div>
      </Frame>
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
      className="flex min-h-14 items-center gap-3 border-b text-base font-medium transition-colors hover:text-primary active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon aria-hidden="true" className="size-5 text-muted-foreground" />
      {label}
      <ChevronRight aria-hidden="true" className="ms-auto size-4 text-muted-foreground rtl:rotate-180" />
    </Link>
  );
}

// Owner access and invitation routes.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LockKeyhole, Building2, FileText } from "lucide-react";
import { ownerRequest, OwnerAccessError } from "../api";
import { noteOwnerAnswer } from "../session";
import { labels, pathFor, asError, LocalDemoOwnerNotice, roleLabel } from "../ui";
import type { DiscoveryBusiness } from "../types";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/apps/shared/components/ui/alert";
import { EmptyState, LoadingState } from "@/apps/shared/data-state";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/apps/shared/components/ui/dropdown-menu";

export function AccessLanding({
  locale,
  setLocale,
}: {
  locale: "en" | "ar";
  setLocale: (v: "en" | "ar") => void;
}) {
  const t = labels[locale];
  const navigate = useNavigate();
  const [businesses, setBusinesses] = useState<DiscoveryBusiness[]>([]);
  const [isLocalDemoOwner, setIsLocalDemoOwner] = useState(false);
  const [selectedBusinessId, setSelectedBusinessId] = useState("");
  const [selectedPageId, setSelectedPageId] = useState("");
  const [discoveryStatus, setDiscoveryStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [discoveryError, setDiscoveryError] = useState<Error | null>(null);
  const selectedBusiness = businesses.find(
    (business) => business.businessId === selectedBusinessId,
  );
  const selectedPage = selectedBusiness?.pages.find(
    (page) => page.pageId === selectedPageId,
  );
  async function loadDiscovery() {
    setDiscoveryStatus("loading");
    setDiscoveryError(null);
    setIsLocalDemoOwner(false);
    try {
      const result = await ownerRequest<{
        businesses: DiscoveryBusiness[];
        isLocalDemoOwner: boolean;
      }>("/owner/discovery");
      if (
        !result ||
        !Array.isArray(result.businesses) ||
        typeof result.isLocalDemoOwner !== "boolean"
      ) {
        throw new Error(
          locale === "en"
            ? "The business access service returned an unreadable response. Retry or contact your business administrator."
            : "أعادت خدمة الوصول إلى النشاط استجابة غير قابلة للقراءة. أعد المحاولة أو تواصل مع مسؤول النشاط.",
        );
      }
      setBusinesses(result.businesses);
      setIsLocalDemoOwner(result.isLocalDemoOwner);
      setSelectedBusinessId((current) =>
        result.businesses.some((business) => business.businessId === current)
          ? current
          : "",
      );
      setSelectedPageId((current) =>
        result.businesses.some((business) =>
          business.pages.some((page) => page.pageId === current),
        )
          ? current
          : "",
      );
      setDiscoveryStatus("ready");
      // One business is chosen for the owner; with one page as well there is nothing to choose, so the workspace opens.
      const only = result.businesses.length === 1 ? result.businesses[0] : undefined;
      if (only) {
        setSelectedBusinessId(only.businessId);
        if (only.pages.length === 1) navigate(pathFor(only.businessId, only.pages[0]!.pageId, "overview"), { replace: true });
      }
    } catch (error) {
      setDiscoveryError(asError(error));
      setDiscoveryStatus("error");
    }
  }
  useEffect(() => {
    void loadDiscovery();
  }, []);
  function enter() {
    if (selectedBusiness && selectedPage)
      navigate(
        pathFor(selectedBusiness.businessId, selectedPage.pageId, "overview"),
      );
  }
  return (
    <div
      className="mx-auto grid min-h-svh max-w-3xl content-center gap-6 p-4 sm:p-8"
      data-testid="owner-access"
    >
      <div className="flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 text-sm font-semibold">
          <span
            className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground"
            aria-hidden="true"
          >
            N
          </span>
          NexTap Owner
        </Link>
        <Button
          type="button"
          variant="outline"
          onClick={() => setLocale(locale === "en" ? "ar" : "en")}
          lang={locale === "en" ? "ar" : "en"}
        >
          {t.switchLanguage}
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LockKeyhole aria-hidden="true" />
            {isLocalDemoOwner ? t.demoAccessTitle : businesses.length ? (locale === "en" ? "Open your business" : "افتح نشاطك التجاري") : t.blockedTitle}
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          {isLocalDemoOwner && <LocalDemoOwnerNotice locale={locale} />}
          {!isLocalDemoOwner && !businesses.length && (
            <Alert>
              <AlertTitle>
                {locale === "en"
                  ? "Sign-in is managed by your business"
                  : "يدير نشاطك التجاري تسجيل الدخول"}
              </AlertTitle>
              <AlertDescription>
                {t.blockedBody} {t.signInBlocked}
              </AlertDescription>
            </Alert>
          )}
          <div className="grid gap-3" data-testid="owner-discovery">
            <p className="text-sm font-medium">
              {locale === "en"
                ? "Choose a business page you can access"
                : "اختر صفحة نشاط تجاري يمكنك الوصول إليها"}
            </p>
            {discoveryStatus === "loading" && (
              <LoadingState
                label={
                  locale === "en"
                    ? "Loading accessible business pages"
                    : "جار تحميل صفحات الأنشطة المتاحة"
                }
              />
            )}
            {discoveryStatus === "error" && discoveryError && (
              <div className="grid gap-3" role="alert">
                <p className="text-sm text-destructive">
                  {discoveryError instanceof OwnerAccessError
                    ? discoveryError.status === 401
                      ? t.sessionRequired
                      : t.identityNotMapped
                    : t.discoveryUnavailable}
                </p>
                <Button
                  type="button"
                  size="touch"
                  variant="outline"
                  onClick={() => void loadDiscovery()}
                >
                  {locale === "en"
                    ? "Retry access check"
                    : "إعادة محاولة التحقق"}
                </Button>
              </div>
            )}
            {discoveryStatus === "ready" && businesses.length === 0 && (
              <EmptyState
                title={
                  locale === "en"
                    ? "No business pages are assigned to this account"
                    : "لا توجد صفحات نشاط تجاري معيّنة لهذا الحساب"
                }
                description={t.ownerRecovery}
                action={
                  <Button
                    type="button"
                    size="touch"
                    variant="outline"
                    onClick={() => void loadDiscovery()}
                  >
                    {locale === "en"
                      ? "Retry access check"
                      : "إعادة محاولة التحقق"}
                  </Button>
                }
              />
            )}
            {discoveryStatus === "ready" && businesses.length > 0 && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid gap-1">
                    <span className="text-sm font-medium">
                      {locale === "en" ? "Business" : "النشاط التجاري"}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            type="button"
                            size="touch"
                            variant="outline"
                            className="w-full justify-between"
                          />
                        }
                      >
                        {selectedBusiness?.name ??
                          (locale === "en"
                            ? "Choose business"
                            : "اختر النشاط التجاري")}
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        <DropdownMenuGroup>
                          <DropdownMenuLabel>
                            {locale === "en"
                              ? "Your businesses"
                              : "أنشطتك التجارية"}
                          </DropdownMenuLabel>
                          {businesses.map((business) => (
                            <DropdownMenuItem
                              key={business.businessId}
                              onClick={() => {
                                setSelectedBusinessId(business.businessId);
                                // A single-location business has one page, so it is chosen with the business.
                                setSelectedPageId(business.pages.length === 1 ? business.pages[0]!.pageId : "");
                              }}
                            >
                              <Building2 aria-hidden="true" />
                              {business.name}
                              <span className="ms-auto text-xs text-muted-foreground">
                                {roleLabel(business.membershipKind, locale)}
                              </span>
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  <div className="grid gap-1">
                    <span className="text-sm font-medium">
                      {locale === "en" ? "Page" : "الصفحة"}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            type="button"
                            size="touch"
                            variant="outline"
                            className="w-full justify-between"
                            disabled={!selectedBusiness}
                          />
                        }
                      >
                        {selectedPage?.title ??
                          (locale === "en" ? "Choose page" : "اختر الصفحة")}
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        <DropdownMenuGroup>
                          <DropdownMenuLabel>
                            {locale === "en"
                              ? "Accessible pages"
                              : "الصفحات المتاحة"}
                          </DropdownMenuLabel>
                          {(selectedBusiness?.pages ?? []).map((page) => (
                            <DropdownMenuItem
                              key={page.pageId}
                              onClick={() => setSelectedPageId(page.pageId)}
                            >
                              <FileText aria-hidden="true" />
                              {page.title}
                              <span className="ms-auto text-xs text-muted-foreground">
                                {page.pageKind}
                              </span>
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                {selectedBusiness && selectedBusiness.pages.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    {locale === "en"
                      ? "No pages are available for this membership."
                      : "لا توجد صفحات متاحة لهذه العضوية."}
                  </p>
                )}
                <Button
                  type="button"
                  onClick={enter}
                  disabled={!selectedBusiness || !selectedPage}
                >
                  {locale === "en" ? "Open workspace" : "فتح مساحة العمل"}
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function InvitationBlocked({ locale }: { locale: "en" | "ar" }) {
  const t = labels[locale];
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState<"ready" | "redeeming" | "error">("ready");
  async function redeem() {
    setStatus("redeeming");
    try {
      const response = await fetch("/owner/invitations/redeem", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ token }),
      });
      if (!response.ok) {
        // A signed-out phone gets the emailed-code sign-in; after it, this page reloads and the owner taps again.
        noteOwnerAnswer(response.status, await response.json().catch(() => null));
        throw new Error("invitation_redemption_failed");
      }
      navigate("/", { replace: true });
    } catch {
      setStatus("error");
    }
  }
  return (
    <div className="mx-auto grid min-h-svh max-w-xl content-center gap-4 p-4">
      <Alert variant={status === "error" ? "destructive" : "default"}>
        <AlertTitle>{status === "error" ? t.blockedTitle : t.redeemInvitation}</AlertTitle>
        <AlertDescription>
          {status === "error" ? t.invitationFailed : `${t.signInBlocked} ${t.invitationReady}`}
        </AlertDescription>
      </Alert>
      <Button type="button" onClick={() => void redeem()} disabled={status === "redeeming" || !token}>
        {status === "redeeming" ? t.redeemingInvitation : t.redeemInvitation}
      </Button>
      <Button nativeButton={false} render={<Link to="/" />}>
        {locale === "en" ? "Return to access" : "العودة إلى الوصول"}
      </Button>
    </div>
  );
}


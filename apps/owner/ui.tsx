import { Alert, AlertDescription, AlertTitle } from "@/apps/shared/components/ui/alert";
// Shared owner-only presentation helpers and route labels.
import type {
  ReactNode
} from "react";
import { Link } from "react-router-dom";
import { CircleHelp, Focus } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import type { Anchor } from "./help/anchors";
import { startTour } from "./help/launcher";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle
} from "@/apps/shared/components/ui/card";
export const labels = {
  en: {
    groups: ["Start", "Content", "Customers", "Settings"],
    overview: "Home",
    pages: "Your page",
    catalog: "Products",
    schedules: "Planned changes",
    media: "Media",
    analytics: "Page presses",
    leads: "Wi-Fi sign-ups",
    wifi: "Wi-Fi setup",
    requests: "Change page link",
    collaborators: "People & access",
    telegram: "Telegram bot",
    usage: "Plan & usage",
    actions: "Open action palette",
    switchLanguage: "العربية",
    signInBlocked:
      "Tap the button below. If you are not signed in yet, we will email a sign-in code to the address that received this invitation, then you can redeem it here.",
    invitationInvalidTitle: "This invitation doesn't work",
    invitationFailed:
      "This invitation could not be redeemed. Check that you signed in with the invited email and that the invitation is still active, then ask the business owner to resend it if needed.",
    invitationOfflineTitle: "We couldn't reach NexTap",
    invitationOffline: "Your invitation is not lost. Check your internet connection, then try again.",
    invitationServerTitle: "NexTap had a problem",
    invitationServer: "Your invitation is not lost. Wait a minute, then try again.",
    tryAgain: "Try again",
    redeemInvitation: "Redeem invitation",
    redeemingInvitation: "Redeeming invitation…",
    invitationReady: "After redemption, your available business pages will appear in the owner workspace.",
    demoAccessTitle: "Choose a demo page",
    openingTitle: "Opening NexTap",
    openTitle: "Open your business",
    noBusinessTitle: "This email has no business yet",
    noBusiness:
      "Sign in with the email your invitation was sent to. If this is your business, ask NexTap support to add this email to it.",
    otherEmail: "Use another email",
    loadFailedTitle: "Your businesses didn't load",
    loadFailed: "Check your internet connection, then try again. If it keeps happening, tell NexTap support.",
    sessionRequired:
      "You are signed out on this phone. Sign in again with the email code, then retry here.",
    demoOwnerNotice:
      "Local demo owner — synthetic data only. Changes in this session stay in the isolated local demo environment.",
  },
  ar: {
    groups: ["البداية", "المحتوى", "العملاء", "الإعدادات"],
    overview: "الرئيسية",
    pages: "صفحتك",
    catalog: "المنتجات",
    schedules: "تغييرات مجدولة",
    media: "الوسائط",
    analytics: "الضغط على صفحتك",
    leads: "تسجيلات الواي فاي",
    wifi: "إعداد Wi-Fi",
    requests: "تغيير رابط الصفحة",
    collaborators: "الأشخاص والصلاحيات",
    telegram: "بوت تيليجرام",
    usage: "الخطة والاستخدام",
    actions: "فتح قائمة الإجراءات",
    switchLanguage: "English",
    signInBlocked:
      "اضغط الزر أدناه. إذا لم تكن مسجلًا الدخول بعد، فسنرسل رمز دخول إلى البريد الذي تلقى هذه الدعوة، ثم يمكنك استردادها هنا.",
    invitationInvalidTitle: "هذه الدعوة لا تعمل",
    invitationFailed:
      "تعذر استرداد الدعوة. تحقق من تسجيل الدخول بالبريد المدعو وأن الدعوة ما زالت فعالة، ثم اطلب من مالك النشاط إعادة إرسالها عند الحاجة.",
    invitationOfflineTitle: "تعذر الوصول إلى NexTap",
    invitationOffline: "دعوتك لم تضِع. تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.",
    invitationServerTitle: "حدثت مشكلة في NexTap",
    invitationServer: "دعوتك لم تضِع. انتظر دقيقة ثم حاول مرة أخرى.",
    tryAgain: "حاول مرة أخرى",
    redeemInvitation: "استرداد الدعوة",
    redeemingInvitation: "جارٍ استرداد الدعوة…",
    invitationReady: "بعد الاسترداد، ستظهر صفحات النشاط المتاحة في مساحة عمل المالك.",
    demoAccessTitle: "اختر صفحة تجريبية",
    openingTitle: "جارٍ فتح NexTap",
    openTitle: "افتح نشاطك التجاري",
    noBusinessTitle: "لا يوجد نشاط مرتبط بهذا البريد",
    noBusiness:
      "سجّل الدخول بالبريد الذي وصلتك عليه الدعوة. وإذا كان النشاط نشاطك فاطلب من دعم NexTap إضافة هذا البريد إليه.",
    otherEmail: "استخدم بريدًا آخر",
    loadFailedTitle: "تعذر تحميل أنشطتك",
    loadFailed: "تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى. وإذا تكرر ذلك فأبلغ دعم NexTap.",
    sessionRequired:
      "تم تسجيل خروجك على هذا الهاتف. سجّل الدخول مجددًا برمز البريد، ثم أعد المحاولة هنا.",
    demoOwnerNotice:
      "جلسة مالك تجريبية محلية — بيانات اصطناعية فقط. تبقى تغييرات هذه الجلسة ضمن بيئة العرض المحلية المعزولة.",
  },
} as const;

export function pathFor(businessId: string, pageId: string, route: string) {
  return `/owner/businesses/${encodeURIComponent(businessId)}/pages/${encodeURIComponent(pageId)}/${route}`;
}

export const textLink = "inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-primary";

/** The permanent way back to a screen's page tour (help/). */
export function ShowPage() {
  const en = useLocale() === "en";
  return <button type="button" className={textLink} onClick={() => startTour()}>
    <Focus aria-hidden="true" className="size-4" />
    {en ? "Show me this page" : "اعرض لي هذه الصفحة"}
  </button>;
}
export function PageHeader({
  title,
  description,
  actions,
  help,
  "data-help": mark,
}: {
  "data-help"?: Anchor | undefined;
  title: string;
  description: string;
  actions?: ReactNode;
  /** A How to use topic id: shows a "How to do this" link that opens Help at the jobs of that topic's screen. */
  help?: { topic: string; locale: "en" | "ar" };
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="grid gap-0.5">
        <div className="grid gap-0.5" data-help={mark}>
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {/* A locked or still loading screen has no description, and no tour button. */}
        {description && <div className="flex flex-wrap gap-x-4">
          {help && (
            <Link to={`../help?for=${help.topic}`} relative="path" data-help="tour.how" className={textLink}>
              <CircleHelp aria-hidden="true" className="size-4" />
              {help.locale === "en" ? "How to do this" : "كيف أفعل هذا"}
            </Link>
          )}
          <ShowPage />
        </div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
export function Frame({
  title,
  children,
  action,
  "data-help": mark,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  "data-help"?: Anchor;
}) {
  return (
    <Card data-help={mark}>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle className="text-base">{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** How a person's role in a business reads to the owner: never the stored code ("owner", "staff"). */
export function roleLabel(kind: string | undefined, locale: "en" | "ar"): string {
  if (kind === "owner") return locale === "en" ? "Owner" : "المالك";
  return locale === "en" ? "Team member" : "عضو في الفريق";
}

export function asError(error: unknown): Error {
  return error instanceof Error
    ? error
    : new Error("Request failed. Try again.");
}


export function LocalDemoOwnerNotice({ locale }: { locale: "en" | "ar" }) {
  return (
    <Alert role="status" data-testid="owner-demo-banner">
      <AlertTitle>
        {locale === "en" ? "Local demo owner" : "مالك تجريبي محلي"}
      </AlertTitle>
      <AlertDescription>{labels[locale].demoOwnerNotice}</AlertDescription>
    </Alert>
  );
}

// Owns Home's first words: the most urgent thing that is wrong with one large button that fixes it, or "All set"
// (docs/specs/ui-refactor/HOME_SCREEN.md). It says only what the read knows. Excludes the read (../overview.tsx) and
// publishing waiting changes (publish-line.tsx).
import { Link } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { contactName, contactUrl } from "../../contact";
import { pathFor } from "../../ui";
import type { HomeSummary, Locale } from "./texts";

type Props = { businessId: string; pageId: string; locale: Locale; summary: HomeSummary | null; failed: boolean; mayEdit: boolean; /** The setup card is on Home: it leads to publishing. */ inSetup?: boolean; onRetry: () => void };

export function HomeStatus({ businessId, pageId, locale, summary, failed, mayEdit, inSetup = false, onRetry }: Props) {
  const en = locale === "en";
  const go = (screen: string, label: string) => (
    <Button size="touch-lg" className="w-full text-base" nativeButton={false} render={<Link to={pathFor(businessId, pageId, screen)} />}>{label}</Button>
  );
  if (failed && !summary) {
    return (
      <Block bad title={en ? "Couldn't check your page" : "تعذر فحص صفحتك"} line={en ? "Check your internet connection." : "تحقق من اتصالك بالإنترنت."}>
        <Button type="button" variant="outline" size="touch-lg" className="w-full text-base" onClick={onRetry}>{en ? "Try again" : "حاول مرة أخرى"}</Button>
      </Block>
    );
  }
  if (!summary) return <p className="min-h-12 text-sm text-muted-foreground" aria-busy="true">{en ? "Checking your page…" : "جارٍ فحص صفحتك…"}</p>;
  if (summary.takenDown) {
    return (
      <Block bad title={en ? "Your page is turned off" : "صفحتك متوقفة"} line={en ? "Customers cannot open it. Contact NexTap." : "لا يمكن للعملاء فتحها. تواصل مع NexTap."}>
        <Button size="touch-lg" className="w-full text-base" nativeButton={false} render={<a href={contactUrl("help", locale)} target="_blank" rel="noreferrer" />}>{contactName[locale]}</Button>
      </Block>
    );
  }
  if (!summary.live) {
    return (
      <Block bad title={en ? "Your page is not live yet" : "صفحتك غير منشورة بعد"} line={!summary.canPublish ? (en ? "Customers cannot open it yet. Someone who can publish has to publish it." : "لا يمكن للعملاء فتحها بعد. يلزم أن ينشرها من له صلاحية النشر.")
        : en ? "Customers cannot open it until you publish it." : "لا يمكن للعملاء فتحها قبل نشرها."}>
        {summary.canPublish && mayEdit && !inSetup && go("pages", en ? "Publish your page" : "انشر صفحتك")}
      </Block>
    );
  }
  if (summary.staffPhone === "none") {
    return (
      <Block bad title={en ? "No staff phone can ring" : "لا يوجد هاتف للموظفين يرن"}
        line={en ? "New orders show in this app, but no phone rings." : "تظهر الطلبات الجديدة في هذا التطبيق، لكن لا يرن أي هاتف."}>
        {go("pager-devices", en ? "Connect a phone" : "اربط هاتفًا")}
      </Block>
    );
  }
  return (
    <Block title={en ? "All set" : "كل شيء جاهز"}
      line={summary.staffPhone === "ready" ? (en ? "Your page is live and a staff phone is ready." : "صفحتك منشورة وهاتف الموظفين جاهز.")
        : en ? "Your page is live." : "صفحتك منشورة."} />
  );
}

/** A dot, what it is, one line, and at most one button. */
function Block({ bad = false, title, line, children }: { bad?: boolean; title: string; line: string; children?: React.ReactNode }) {
  return (
    <div className="grid gap-3" data-help="tour.home.status" data-home-status={bad ? "problem" : "ok"}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className={`mt-1.5 size-3 shrink-0 rounded-full ${bad ? "bg-destructive" : "bg-foreground"}`} />
        <div className="grid min-w-0 gap-0.5">
          <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
          <p className="text-sm text-muted-foreground">{line}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

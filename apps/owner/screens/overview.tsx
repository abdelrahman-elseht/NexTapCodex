// Owner route screen "Home" (docs/specs/ui-refactor/HOME_SCREEN.md): what is wrong with one button to fix it or "All set",
// waiting changes, today's orders with the order switches, and a tile for each job. One counts-only read says it all
// (GET …/home); it leaves in the same batch as the switches' and the setup card's reads, and is asked again only when an
// order reaches this phone or the app comes back to the screen, never on a timer. No developer facts here.
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { ownerGet } from "../api";
import { useCopyEditingLink } from "../copy-editing-link";
import type { Access } from "../destinations";
import { KEPT_CHANGED } from "../order-history/changed";
import { OrderStopsCard } from "../order-stops/order-stops-card";
import { ownerStopsSource } from "../order-stops/sources";
import type { ContextProps } from "../types";
import { labels, pathFor, ShowPage } from "../ui";
import { HomeStatus } from "./home/status";
import type { HomeSummary } from "./home/texts";
import { HomeTiles } from "./home/tiles";
import { HomeToday } from "./home/today";
import { OnboardingHome } from "./onboarding/home-cards";

const PublishLine = lazy(() => import("./home/publish-line"));

/** Events closer together than this make one read. */
const QUIET_MS = 15_000;

export function useHomeSummary(businessId: string, pageId: string) {
  const [state, setState] = useState<{ key: string; summary?: HomeSummary; failed?: true } | null>(null);
  const key = `${businessId}/${pageId}`;
  const current = useRef(key);
  current.current = key;
  const last = useRef(0);
  const read = useCallback(async () => {
    last.current = Date.now();
    try {
      const summary = await ownerGet<HomeSummary>(businessId, pageId, "/home");
      if (current.current === key) setState({ key, summary });
    } catch {
      // What was read before stays on screen.
      if (current.current === key) setState((before) => before?.key === key && before.summary ? before : { key, failed: true });
    }
  }, [businessId, pageId, key]);
  useEffect(() => {
    void read();
    let timer: number | undefined;
    const soon = () => {
      if (timer !== undefined || document.visibilityState === "hidden") return;
      timer = window.setTimeout(() => { timer = undefined; void read(); }, Math.max(0, last.current + QUIET_MS - Date.now()));
    };
    window.addEventListener(KEPT_CHANGED, soon);
    window.addEventListener("online", soon);
    document.addEventListener("visibilitychange", soon);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(KEPT_CHANGED, soon);
      window.removeEventListener("online", soon);
      document.removeEventListener("visibilitychange", soon);
    };
  }, [read]);
  const mine = state?.key === key ? state : null;
  return { summary: mine?.summary ?? null, failed: Boolean(mine?.failed), read };
}

/** `runsPager` is true on a page that takes in-store orders; `access` is a team member's grants, null for the owner;
 *  `made` is the list of orders being made, which the workspace owns. */
export default function Overview({ businessId, pageId, locale, runsPager = false, access = null, made }: ContextProps & { runsPager?: boolean; access?: Access; made?: ReactNode }) {
  const en = locale === "en";
  const { summary, failed, read } = useHomeSummary(businessId, pageId);
  const { copied, copy } = useCopyEditingLink(businessId, pageId);
  const mayEdit = access === null || access.has("page:edit");
  const [hadChanges, setHadChanges] = useState("");
  // while the setup card is here it is the one way to publish a page that is not live yet
  const [setupCard, setSetupCard] = useState("");
  const onSetupCard = useCallback((shown: boolean) => setSetupCard(shown ? pageId : ""), [pageId]);
  if (summary?.unpublished && hadChanges !== pageId) setHadChanges(pageId);
  return (
    <div data-testid="owner-main" data-page="owner-overview" className="mx-auto grid w-full max-w-xl min-w-0 gap-4">
      <h1 className="sr-only">{labels[locale].overview}</h1>
      <HomeStatus businessId={businessId} pageId={pageId} locale={locale} summary={summary} failed={failed} mayEdit={mayEdit} inSetup={setupCard === pageId} onRetry={() => void read()} />
      {/* Loaded once changes wait, and kept so it can say "Published". */}
      {summary?.canPublish && (summary.unpublished || hadChanges === pageId) && (
        <Suspense fallback={null}><PublishLine key={pageId} businessId={businessId} pageId={pageId} locale={locale} draftRevision={summary.draftRevision} waiting={summary.unpublished} onDone={read} /></Suspense>
      )}
      {summary?.today && <HomeToday businessId={businessId} pageId={pageId} locale={locale} today={summary.today} />}
      {/* When the page could not be checked at all, one "Try again" above says it; the reads below would only repeat it. */}
      {!failed && runsPager && mayEdit && (
        <div className="empty:hidden" data-help="tour.home.orders">
          <OrderStopsCard variant="switches" locale={locale} source={ownerStopsSource(businessId, pageId)} publishHref={pathFor(businessId, pageId, "pages")} />
        </div>
      )}
      {made && <div className="empty:hidden [&>details]:mb-0">{made}</div>}
      {!failed && <div className="empty:hidden [&>div]:mb-0"><OnboardingHome businessId={businessId} pageId={pageId} locale={locale} access={access} onSetupCard={onSetupCard} /></div>}
      <HomeTiles businessId={businessId} pageId={pageId} locale={locale} runsPager={runsPager} access={access} summary={summary} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ShowPage />
        {/* A phone has this in More (screens/more.tsx). */}
        {mayEdit && (
          <Button type="button" size="sm" variant="outline" className="max-md:hidden" data-quick-action="copy-link" data-help="tour.home.copy" onClick={copy}>
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied ? (en ? "Copied" : "تم النسخ") : en ? "Copy the editing link" : "نسخ رابط التعديل"}
          </Button>
        )}
      </div>
    </div>
  );
}

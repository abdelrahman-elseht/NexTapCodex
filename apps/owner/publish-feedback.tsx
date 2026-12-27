// Owns what the owner app's publish buttons show while a publish runs, and how a lost answer is told apart from a refusal.
// Excludes what each screen says when its publish ends.
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { ApiRequestError } from "@/apps/shared/api-client";
import { OwnerAccessError, OwnerConflictError } from "./api";

type Locale = "en" | "ar";

/** After this long a publish adds one line, so the owner knows it is still running. */
export const SLOW_PUBLISH_MS = 8000;

export const publishingText = (locale: Locale) => locale === "ar" ? "جارٍ النشر…" : "Publishing…";
export const slowPublishText = (locale: Locale) => locale === "ar" ? "لا يزال النشر جاريًا. اترك هذه الشاشة مفتوحة." : "Still publishing. Keep this screen open.";
/** `lost`: the publish got no answer because the connection dropped, which is said first. */
export const publishUnconfirmedText = (locale: Locale, lost = false) => locale === "ar"
  ? lost ? "تعذّر الوصول إلى NexTap. تحقق من اتصالك بالإنترنت. قد يكون النشر قد تم، فراجع صفحتك أو انشر مرة أخرى."
    : "لم نتمكن من التأكد من النشر، وقد يكون تم. راجع صفحتك، أو انشر مرة أخرى."
  : lost ? "Couldn't reach NexTap. Check your internet connection. It may have been published, so check your page, or publish again."
    : "We couldn't confirm that it was published; it may have worked. Check your page, or publish again.";

/** True when the browser knows it has no connection. (It can also be true that there is none while this says false.) */
export const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** The inside of a publish button while it runs. */
export function PublishingLabel({ locale }: { locale: Locale }) {
  return <><Loader2 aria-hidden="true" className="motion-safe:animate-spin" />{publishingText(locale)}</>;
}

/** A runner that drops a call made while the last one is still going, so a second tap sends nothing even before the button
 *  is drawn disabled. Resolves to false for a dropped call. */
export function createSingleRun() {
  let running = false;
  return async (work: () => Promise<void>): Promise<boolean> => {
    if (running) return false;
    running = true;
    try { await work(); } finally { running = false; }
    return true;
  };
}

/** Calls `onSlow` after SLOW_PUBLISH_MS unless the returned stop is called first. */
export function whenSlow(onSlow: () => void): () => void {
  const timer = setTimeout(onSlow, SLOW_PUBLISH_MS);
  return () => clearTimeout(timer);
}

/** True once a publish has run for SLOW_PUBLISH_MS. */
export function useSlowPublish(busy: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const stop = whenSlow(() => setSlow(true));
    return () => { stop(); setSlow(false); };
  }, [busy]);
  return busy && slow;
}

/** True when a publish request ended with no word from the Worker on it (the connection dropped, a gateway or unexpected
 *  server error), so the publish may have gone through. False when the Worker refused it by name. */
export function publishUnconfirmed(error: unknown): boolean {
  if (error instanceof OwnerConflictError || error instanceof OwnerAccessError) return false;
  return !(error instanceof ApiRequestError) || error.code === "request_failed" || error.code === "internal_error";
}

/** Staff request states shared by staff feature screens; no transport or authorization logic. Error words: staff-error-words.ts. */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { useLocale } from "@/apps/shared/locale";
import { Button } from "@/apps/shared/components/ui/button";
import { Skeleton } from "@/apps/shared/components/ui/skeleton";
import { failed, type StaffFailure } from "./staff-error-words";

export { failed };
export type LoadState<T> = { status: "loading" } | { status: "error"; error: StaffFailure } | { status: "success"; data: T };
type StaffLocale = "en" | "ar";

/** Waits until typing pauses before a search value is used, so each keystroke does not send a request. */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}

export function useRequest<T>(load: (signal: AbortSignal) => Promise<{ data: T }>, key: string) {
  const locale = useLocale();
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    load(controller.signal).then((result) => setState({ status: "success", data: result.data }))
      .catch((error: unknown) => { if (!controller.signal.aborted) setState({ status: "error", error: failed(error, locale) }); });
    return () => controller.abort();
  }, [key, attempt, locale]);
  return { state, reload };
}

/** Error with a retry, in the staff locale; the request id stays visible so support can find the log line. */
export function StaffErrorState({ error, onRetry, locale }: { error: StaffFailure; onRetry: () => void; locale: StaffLocale }) {
  const ar = locale === "ar";
  return <div className="grid justify-items-start gap-3" role="alert">
    <p className="text-sm text-destructive">{error.summary ?? error.message}</p>
    {error.support
      ? <p className="text-xs text-muted-foreground">{ar ? "للدعم" : "For support"}: <bdi>{error.support}</bdi></p>
      : error.requestId && <p className="text-xs text-muted-foreground">{ar ? "رقم الطلب" : "Request ID"}: <bdi>{error.requestId}</bdi></p>}
    {/* Asking again cannot give a right: the button stays, grey, and the words above say who to ask. */}
    <Button type="button" onClick={onRetry} disabled={error.code === "forbidden"} variant="outline" size="lg"><RefreshCw aria-hidden="true" />{ar ? "إعادة المحاولة" : "Retry"}</Button>
  </div>;
}

export function AsyncRegion<T>({ state, onRetry, retry, empty, children }: { state: LoadState<T>; onRetry?: () => void; retry?: () => void; empty: ReactNode; children: (data: T) => ReactNode }) {
  const locale = useLocale();
  if (state.status === "loading") return <div className="grid gap-3" role="status" aria-label={locale === "ar" ? "جارٍ التحميل" : "Loading"}><Skeleton className="h-5 w-2/5" /><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>;
  if (state.status === "error") return <div data-testid="staff-retry"><StaffErrorState error={state.error} locale={locale} onRetry={onRetry ?? retry ?? (() => undefined)} /></div>;
  return state.data === null || (Array.isArray(state.data) && state.data.length === 0) ? empty : children(state.data);
}

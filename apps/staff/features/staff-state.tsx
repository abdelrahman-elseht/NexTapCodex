/** Staff request states shared by staff feature screens; no transport or authorization logic. */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ApiRequestError, ErrorState } from "@/apps/shared";
import type { ApiError } from "@/apps/shared";
import { Skeleton } from "@/apps/shared/components/ui/skeleton";

export type LoadState<T> = { status: "loading" } | { status: "error"; error: ApiError } | { status: "success"; data: T };
export const failed = (error: unknown): ApiError => error instanceof ApiRequestError
  ? { code: error.code, message: error.status === 401 ? "Cloudflare Access sign-in is required. Sign in, then retry." : error.status === 403 ? "Your staff account does not have access to this business or operation. Ask a NexTap administrator to review your grant." : error.status === 404 ? "This business or page is no longer available in your current staff scope." : error.message, ...(error.requestId ? { requestId: error.requestId } : {}) }
  : { code: "network_error", message: "The request could not reach the staff service. Check your connection and retry." };

export function useRequest<T>(load: (signal: AbortSignal) => Promise<{ data: T }>, key: string) {
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    load(controller.signal).then((result) => setState({ status: "success", data: result.data }))
      .catch((error: unknown) => { if (!controller.signal.aborted) setState({ status: "error", error: failed(error) }); });
    return () => controller.abort();
  }, [key, attempt]);
  return { state, reload };
}

export function AsyncRegion<T>({ state, onRetry, retry, empty, children }: { state: LoadState<T>; onRetry?: () => void; retry?: () => void; empty: ReactNode; children: (data: T) => ReactNode }) {
  if (state.status === "loading") return <div className="grid gap-3" role="status" aria-label="Loading"><Skeleton className="h-5 w-2/5" /><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>;
  if (state.status === "error") return <div data-testid="staff-retry"><ErrorState error={state.error} onRetry={onRetry ?? retry ?? (() => undefined)} /></div>;
  return state.data === null || (Array.isArray(state.data) && state.data.length === 0) ? empty : children(state.data);
}

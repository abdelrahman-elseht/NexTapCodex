import type { ReactNode } from "react";
import type { ApiError, AsyncState } from "./types";
import { Skeleton } from "@/apps/shared/components/ui/skeleton";
import { Button } from "@/apps/shared/components/ui/button";

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <div className="grid gap-3" role="status" aria-live="polite" aria-label={label}>
      <span className="sr-only">{label}</span>
      <Skeleton className="h-5 w-2/5" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <section className="grid justify-items-start gap-2 py-8" aria-labelledby="empty-state-title">
      <h2 id="empty-state-title" className="text-base font-semibold tracking-tight">{title}</h2>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
      {action}
    </section>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  return (
    <div className="grid justify-items-start gap-3" role="alert">
      <p className="text-sm text-destructive">{error.message}</p>
      {error.requestId && <p className="text-xs text-muted-foreground">Request ID: {error.requestId}</p>}
      <Button type="button" onClick={onRetry} variant="outline" size="lg">
        Retry
      </Button>
    </div>
  );
}

export function AsyncRegion<T>({ state, onRetry, empty, children }: {
  state: AsyncState<T>;
  onRetry: () => void;
  empty: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (state.status === "loading") return <LoadingState />;
  if (state.status === "error") return <ErrorState error={state.error} onRetry={onRetry} />;
  return state.data === null || (Array.isArray(state.data) && state.data.length === 0) ? empty : children(state.data);
}

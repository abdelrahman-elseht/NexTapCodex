/** Staff request states shared by staff feature screens; no transport or authorization logic. */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { ApiRequestError } from "@/apps/shared";
import type { ApiError } from "@/apps/shared";
import { useLocale } from "@/apps/shared/locale";
import { CATALOG_PRODUCT_LIMIT } from "@/workers/phase1-foundation/src/domain/catalog-limits";
import { Button } from "@/apps/shared/components/ui/button";
import { Skeleton } from "@/apps/shared/components/ui/skeleton";

export type LoadState<T> = { status: "loading" } | { status: "error"; error: ApiError } | { status: "success"; data: T };
type StaffLocale = "en" | "ar";

/** The staff app sets `<html lang>` from its locale toggle, so callers outside a hook still get the right language. */
const documentLocale = (): StaffLocale => globalThis.document?.documentElement?.lang === "ar" ? "ar" : "en";

const statusCopy: Record<number, [string, string]> = {
  401: ["Cloudflare Access sign-in is required. Sign in, then retry.", "يلزم تسجيل الدخول عبر Cloudflare Access. سجّل الدخول ثم أعد المحاولة."],
  403: ["Your staff account does not have access to this business or operation. Ask a NexTap administrator to review your grant.", "حسابك في فريق NexTap لا يملك صلاحية لهذا النشاط أو هذه العملية. اطلب من مسؤول NexTap مراجعة صلاحيتك."],
  404: ["This business or page is no longer available in your current staff scope.", "هذا النشاط أو هذه الصفحة لم تعد متاحة ضمن نطاقك الحالي."],
};

/** Plain wording for codes the Worker returns as a bare `{ error: "code" }`, which would otherwise show the raw code. */
const codeCopy: Record<string, [string, string]> = {
  revision_conflict: ["This changed since it was loaded. Refresh, check the latest version and try again.", "تغيّر هذا منذ تحميله. حدّث الصفحة وراجع أحدث نسخة ثم أعد المحاولة."],
  invalid_request: ["Some of the details are not valid. Check them and try again.", "بعض البيانات غير صحيحة. راجعها ثم أعد المحاولة."],
  catalog_product_limit: [`A catalog can have up to ${CATALOG_PRODUCT_LIMIT} products.`, `يمكن أن يحتوي الكتالوج على ${CATALOG_PRODUCT_LIMIT} منتج كحد أقصى.`],
  invalid_input: ["Some of the details are not valid. Check them and try again.", "بعض البيانات غير صحيحة. راجعها ثم أعد المحاولة."],
  rate_limited: ["Too many requests in a short time. Wait a moment and try again.", "طلبات كثيرة في وقت قصير. انتظر قليلاً ثم أعد المحاولة."],
  staff_unavailable: ["The staff service is not available right now. Try again in a moment.", "خدمة الفريق غير متاحة الآن. أعد المحاولة بعد قليل."],
  page_not_found: ["This page no longer exists or is outside your staff scope.", "هذه الصفحة لم تعد موجودة أو خارج نطاقك."],
  card_not_found: ["This card was not found for this business.", "لم يتم العثور على هذه البطاقة لهذا النشاط."],
  revision_or_idempotency_key_required: ["The page was not loaded fully. Refresh and try again.", "لم تُحمّل الصفحة بالكامل. حدّثها ثم أعد المحاولة."],
  wifi_leads_not_entitled: ["This page's plan does not include Wi-Fi leads.", "باقة هذه الصفحة لا تشمل بيانات زوار الواي فاي."],
  invitation_invalid: ["This invitation is no longer valid.", "هذه الدعوة لم تعد صالحة."],
  palette_contrast_failed: ["Some text would be hard to read in these colours. Use the colours the palette creator suggests.", "بعض النصوص ستكون صعبة القراءة بهذه الألوان. استخدم الألوان التي يقترحها منشئ اللوحة."],
};

const networkCopy: [string, string] = ["The request could not reach the staff service. Check your connection and retry.", "تعذر الوصول إلى خدمة الفريق. تحقق من الاتصال ثم أعد المحاولة."];

export const failed = (error: unknown, locale: StaffLocale = documentLocale()): ApiError => {
  const index = locale === "ar" ? 1 : 0;
  if (!(error instanceof ApiRequestError)) return { code: "network_error", message: networkCopy[index] };
  const known = statusCopy[error.status] ?? (error.message === error.code ? codeCopy[error.code] : undefined);
  return { code: error.code, message: known ? known[index] : error.message, ...(error.requestId ? { requestId: error.requestId } : {}) };
};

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
export function StaffErrorState({ error, onRetry, locale }: { error: ApiError; onRetry: () => void; locale: StaffLocale }) {
  const ar = locale === "ar";
  return <div className="grid justify-items-start gap-3" role="alert">
    <p className="text-sm text-destructive">{error.message}</p>
    {error.requestId && <p className="text-xs text-muted-foreground">{ar ? "رقم الطلب" : "Request ID"}: <bdi>{error.requestId}</bdi></p>}
    <Button type="button" onClick={onRetry} variant="outline" size="lg"><RefreshCw aria-hidden="true" />{ar ? "إعادة المحاولة" : "Retry"}</Button>
  </div>;
}

export function AsyncRegion<T>({ state, onRetry, retry, empty, children }: { state: LoadState<T>; onRetry?: () => void; retry?: () => void; empty: ReactNode; children: (data: T) => ReactNode }) {
  const locale = useLocale();
  if (state.status === "loading") return <div className="grid gap-3" role="status" aria-label={locale === "ar" ? "جارٍ التحميل" : "Loading"}><Skeleton className="h-5 w-2/5" /><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>;
  if (state.status === "error") return <div data-testid="staff-retry"><StaffErrorState error={state.error} locale={locale} onRetry={onRetry ?? retry ?? (() => undefined)} /></div>;
  return state.data === null || (Array.isArray(state.data) && state.data.length === 0) ? empty : children(state.data);
}

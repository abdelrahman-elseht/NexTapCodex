// Owns signing in again over an open page: a native modal that covers everything, windows and sheets included, so the page
// under it keeps what was typed and cannot be seen or pressed. The same email closes it; another email loads the app
// afresh. Also owns the line said after coming back on screens that have no place of their own for it. Excludes the sign-in
// form itself (screens/sign-in.tsx) and what the app sends meanwhile (nothing, api.ts).
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { LoadingState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { ErrorBoundary } from "@/apps/shared/screen-error";
import { holdHistory } from "./history-first";
import { isSignedOut, noteOwnerTyped, signedInAgain, useSignedInAgainElsewhere } from "./session";

const OwnerSignIn = lazy(() => import("./screens/sign-in"));
const RingStop = lazy(() => import("./counter-ring/ring-stop"));

type Locale = "en" | "ar";

// Heard before any screen, so it is known whether the open screen holds anything of the owner's (session.ts).
const COVER = "data-signed-out-cover";
for (const type of ["input", "change"]) {
  globalThis.document?.addEventListener(type, (event) => {
    if (!(event.target instanceof Element && event.target.closest(`[${COVER}]`))) noteOwnerTyped();
  }, true);
}

// A press here is not a press "outside" the window underneath, which would close it and lose what was typed.
const stop = (event: SyntheticEvent) => event.stopPropagation();

export function SignedOutCover({ locale, setLocale, email }: { locale: Locale; setLocale: (locale: Locale) => void; email: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // Above every open window: the browser's top layer, which also makes all else unpressable and hidden from readers.
    if (dialog.current && !dialog.current.open) dialog.current.showModal?.();
    const release = holdHistory();
    // Escape would close the window underneath.
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); } };
    window.addEventListener("keydown", onKey, true);
    return () => { release(); window.removeEventListener("keydown", onKey, true); };
  }, []);

  function onSignedIn(signedInAs: unknown) {
    if (signedInAs === email && signedInAgain()) return;
    // Another person, or nothing typed to keep: start the app again. Still signed out, so nothing leaves as the page
    // goes, and no "leave without saving?" may keep the last person's page on screen.
    window.addEventListener("beforeunload", (event) => event.stopImmediatePropagation(), true);
    if (signedInAs === email) window.location.reload(); else window.location.replace("/owner/");
  }

  return (
    <dialog ref={dialog} {...{ [COVER]: true }} data-testid="owner-signed-out-cover"
      className="pointer-events-auto fixed inset-0 m-0 size-full max-h-none max-w-none overflow-y-auto overscroll-contain border-0 bg-background p-0 text-foreground"
      onCancel={(event) => event.preventDefault()}
      // A phone's back button may close a modal whatever it is told; it opens again while still signed out.
      onClose={() => { if (isSignedOut()) dialog.current?.showModal(); }}
      onPointerDown={stop} onPointerUp={stop} onMouseDown={stop} onMouseUp={stop} onClick={stop}>
      <ErrorBoundary fallback={(
        <div className="grid min-h-full content-center justify-items-center gap-3 p-4 text-center">
          <p>{locale === "en" ? "You were signed out, and the sign-in didn't load." : "تم تسجيل خروجك، ولم تُحمّل صفحة الدخول."}</p>
          <Button type="button" size="touch" onClick={() => window.location.reload()}>{locale === "en" ? "Reload" : "إعادة التحميل"}</Button>
        </div>
      )}>
        <Suspense fallback={<LoadingState />}>
          <RingStop locale={locale} />
          <OwnerSignIn locale={locale} setLocale={setLocale} againAs={email} onSignedIn={onSignedIn} />
        </Suspense>
      </ErrorBoundary>
    </dialog>
  );
}

/** "Signed in again": at the top, above open windows, for a few seconds or until the next save. */
export function SignedInAgainNote({ locale }: { locale: Locale }) {
  const back = useSignedInAgainElsewhere();
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (!back) { setTimedOut(false); return; }
    const timer = window.setTimeout(() => setTimedOut(true), 8000);
    return () => window.clearTimeout(timer);
  }, [back]);
  // The top layer, so a window already open does not hide it.
  const lift = useCallback((element: HTMLParagraphElement | null) => { if (element && !element.matches("[popover]:popover-open")) element.showPopover?.(); }, []);
  if (!back || timedOut) return null;
  return (
    <p ref={lift} popover="manual" role="status" data-testid="owner-signed-in-again"
      className="pointer-events-none fixed inset-x-3 top-[calc(env(safe-area-inset-top)+0.75rem)] bottom-auto z-50 mx-auto my-0 h-fit w-fit max-w-md rounded-lg border-0 bg-foreground px-4 py-3 text-center text-sm font-medium text-background shadow-lg">
      {locale === "en" ? "Signed in again. Press Save or Send again if something didn't go through." : "تم تسجيل الدخول. اضغط «حفظ» أو «إرسال» مرة أخرى إذا لم يتم شيء."}
    </p>
  );
}

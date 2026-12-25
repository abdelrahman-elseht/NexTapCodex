// Owns what each "Sign out" button does: straight out, unless this phone holds orders nothing else has; then the sheet.
import { lazy, Suspense, useState } from "react";
import { signOutOwner } from "../session";
import type { PhoneOnly } from "./phone-only";

const SignOutSheet = lazy(() => import("./sheet"));

/** `sheet` must be rendered beside the button; it is empty until there is something to ask. */
export function useSignOut(locale: "en" | "ar") {
  const [found, setFound] = useState<PhoneOnly | null>(null);
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    let result: PhoneOnly;
    // Without this check nothing is removed: a part that fails to load means the app needs loading again.
    try { result = await (await import("./phone-only")).phoneOnlyOrders(); } catch { window.location.reload(); return; }
    if (!result.orders.length) { await signOutOwner(); return; }
    setFound(result);
    setBusy(false);
  };
  const sheet = found && <Suspense fallback={null}><SignOutSheet locale={locale} found={found} onSignOut={signOutOwner} onClose={() => setFound(null)} /></Suspense>;
  return { signOut: () => void signOut(), busy, sheet };
}

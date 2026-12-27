// Owns what each "Sign out" button does: straight out, unless this phone holds orders nothing else is known to have; then
// the sheet. When it cannot be done (no connection) it says so here, with nothing more to load, and removes nothing.
import { useState, type ComponentType } from "react";
import { signOutOwner } from "../session";
import type { PhoneOrders } from "./phone-only";
import { stillSignedIn } from "./words";

type Ask = { found: PhoneOrders; Sheet: ComponentType<Parameters<typeof import("./sheet").default>[0]> };

const reachable = () => fetch("/owner/", { method: "HEAD", cache: "no-store" }).then((answer) => answer.ok, () => false);

/** `sheet` must be rendered beside the button; it is empty until there is something to ask or to say. */
export function useSignOut(locale: "en" | "ar") {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [stayed, setStayed] = useState(false);
  const stay = () => { setStayed(true); setBusy(false); };
  const signOut = async () => {
    setBusy(true); setStayed(false);
    try {
      const found = await (await import("./phone-only")).phoneOrders();
      if (found.missing) {
        // loaded here, so a part that fails to arrive is caught below and not left to the screen
        setAsk({ found, Sheet: (await import("./sheet")).default });
        setBusy(false);
      } else if (!(await signOutOwner())) stay();
    } catch {
      // The connection works but the part still won't load (the browser remembers the failure, or an update replaced
      // it): only loading the app again helps. Without a connection that would show the browser's own error page.
      if (await reachable()) window.location.reload(); else stay();
    }
  };
  const sheet = <>
    {ask && <ask.Sheet locale={locale} found={ask.found} onSignOut={signOutOwner} onClose={() => setAsk(null)} />}
    {stayed && <div role="alert" dir={locale === "ar" ? "rtl" : "ltr"} className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md items-start gap-3 rounded-xl border bg-background p-3.5 text-start text-sm shadow-lg">
      <p className="min-w-0 flex-1">{stillSignedIn[locale]}</p>
      <button type="button" className="-m-2 min-h-11 shrink-0 p-2 font-semibold underline underline-offset-4" onClick={() => setStayed(false)}>{locale === "ar" ? "إغلاق" : "Close"}</button>
    </div>}
  </>;
  return { signOut: () => void signOut(), busy, sheet, asking: ask !== null };
}

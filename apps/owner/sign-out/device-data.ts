// Owns what the owner app leaves on this phone about the owner and their guests, and removing it at sign-out
// (docs/specs/ui-refactor/TEAM_SIGNIN_SCREEN.md, "Signing out clears this phone"). Choices about how the app behaves here
// (language, counter mode, ring, the order-phone connection) stay, so a connected phone keeps getting its alerts.

/** "all": someone pressed Sign out, here or on another phone. "guests": the session only ran out, so what exists nowhere
 * else (orders older than the account keeps, an unsaved setup draft) stays for the next sign-in. */
export type Cleared = "all" | "guests";

/** The pages this phone saw a helper hold (access-off/store.ts). */
const HELPER_PAGES_KEY = "nextap.owner.helperPages";

const FLAG = "nextap.owner.signedOut";
/** The account keeps full orders 45 days (ORDER_RECORD_DAYS); one day of margin, so an order only this phone has is
 * never taken for one the account holds. */
const ACCOUNT_KEEPS_MS = 44 * 86_400_000;
const WAIT_MS = 3000;

const read = (): string | null => { try { return localStorage.getItem(FLAG); } catch { return null; } };

/** Set from the moment this phone is cleared until a signed-in answer: nothing about guests is written meanwhile. */
export const clearedAs = (): Cleared | null => {
  const value = read();
  return value === "all" || value === "guests" ? value : null;
};

const personal = (key: string, how: Cleared): boolean => key === "nextap.owner.counterHandled" || key === "nextap.owner.unrung.opened" || key === "nextap.owner.orderGifts"
  || key.startsWith("nextap.sales.") || (key.startsWith("nextap.help.v1.") && key !== "nextap.help.v1.tours-offered")
  || (how === "all" && (key.startsWith("nextap.setup.") || key.startsWith("nextap.unsent.") || key === HELPER_PAGES_KEY));

function clearKeys(how: Cleared): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    for (const key of keys) if (key && personal(key, how)) localStorage.removeItem(key);
  } catch { /* no storage: nothing was kept */ }
}

/** Order notifications still on screen show guests. A phone connected for alerts keeps them, as it keeps getting them. */
async function closeShown(): Promise<void> {
  const registration = await globalThis.navigator?.serviceWorker?.getRegistration("/owner/");
  if (!registration || await registration.pushManager?.getSubscription()) return;
  for (const shown of await registration.getNotifications()) shown.close();
}

/** Never rejects and never takes longer than a few seconds, so a stuck store cannot hold up signing out. */
export async function clearDevice(how: Cleared, now = Date.now()): Promise<void> {
  // the flag first, so nothing still running writes it back
  const next: Cleared = clearedAs() === "all" ? "all" : how;
  try { localStorage.setItem(FLAG, next); } catch { /* private mode: the orders' own note below still stands */ }
  clearKeys(how);
  const orders = import("../order-history/store").then((store) => store.forgetOrders(how === "all" ? null : now - ACCOUNT_KEEPS_MS));
  await Promise.race([Promise.allSettled([orders, closeShown()]), new Promise((done) => setTimeout(done, WAIT_MS))]);
}

let looked = false;
/** A signed-in answer: this phone may keep orders again. Looks once per load, and again after any clearing. */
export function noteDeviceSignedIn(): void {
  if (looked && !read()) return;
  looked = true;
  try { localStorage.removeItem(FLAG); } catch { /* private mode */ }
  if (typeof indexedDB === "undefined") return;
  void import("../order-history/store").then((store) => store.keepOrdersAgain()).catch(() => undefined);
}

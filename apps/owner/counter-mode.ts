// Owns the owner app's note that this phone is in cashier mode. The Worker's cookie decides (routes/owner-counter.ts);
// this flag only lets the app open straight on the cashier screen without an extra request for every other owner.
const KEY = "nextap-counter-mode";

export function isCounterPhone(): boolean {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}

export function setCounterPhone(on: boolean) {
  try { if (on) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch { /* private mode: the 423 answer brings it back */ }
}

/** The Worker answers 423 counter_locked when a phone in cashier mode asks for anything else: open the cashier screen. */
export function noteCounterLocked(status: number) {
  if (status !== 423 || isCounterPhone()) return;
  setCounterPhone(true);
  window.location.replace("/owner/");
}

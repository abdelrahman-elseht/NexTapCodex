// Counter mode's one switch that the app shell reads at start: whether this phone wants counter mode. Kept tiny so the
// shell loads the counter-ring code (counter-ring-host.tsx) only on phones that turned it on.
import { useEffect, useState } from "react";

export const COUNTER_RING_KEY = "nextap.owner.counterRing";
export const COUNTER_RING_EVENT = "nextap-counter-ring";

let unsavedWanted: boolean | undefined;

export function counterRingWanted(): boolean {
  if (unsavedWanted !== undefined) return unsavedWanted;
  // A failed write may have left the previous value in localStorage.
  try {
    const fallback = sessionStorage.getItem(COUNTER_RING_KEY);
    if (fallback !== null) return fallback === "1";
  } catch { /* session storage unavailable */ }
  try { return localStorage.getItem(COUNTER_RING_KEY) === "1"; } catch { return false; }
}

export function setCounterRingWanted(on: boolean): void {
  unsavedWanted = undefined;
  let saved = false;
  try {
    if (on) localStorage.setItem(COUNTER_RING_KEY, "1");
    else localStorage.removeItem(COUNTER_RING_KEY);
    saved = true;
  } catch { /* local storage unavailable */ }
  try {
    if (saved) sessionStorage.removeItem(COUNTER_RING_KEY);
    else sessionStorage.setItem(COUNTER_RING_KEY, on ? "1" : "0");
  } catch { unsavedWanted = on; }
  window.dispatchEvent(new Event(COUNTER_RING_EVENT));
}

export function useCounterRingWanted(): boolean {
  const [wanted, setWanted] = useState(counterRingWanted);
  useEffect(() => {
    const update = () => setWanted(counterRingWanted());
    window.addEventListener(COUNTER_RING_EVENT, update);
    window.addEventListener("storage", update);
    return () => { window.removeEventListener(COUNTER_RING_EVENT, update); window.removeEventListener("storage", update); };
  }, []);
  return wanted;
}

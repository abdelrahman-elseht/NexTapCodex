// Counter mode's one switch that the app shell reads at start: whether this phone wants counter mode. Kept tiny so the
// shell loads the counter-ring code (counter-ring-host.tsx) only on phones that turned it on.
import { useEffect, useState } from "react";

export const COUNTER_RING_KEY = "nextap.owner.counterRing";
export const COUNTER_RING_EVENT = "nextap-counter-ring";

export function counterRingWanted(): boolean {
  try { return localStorage.getItem(COUNTER_RING_KEY) === "1"; } catch { return false; }
}

export function setCounterRingWanted(on: boolean): void {
  try { if (on) localStorage.setItem(COUNTER_RING_KEY, "1"); else localStorage.removeItem(COUNTER_RING_KEY); } catch { /* private mode */ }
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

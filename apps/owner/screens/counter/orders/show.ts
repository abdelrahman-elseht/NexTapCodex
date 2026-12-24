// The ringing screen (counter-ring/cashier-ring.tsx) asking the cashier screen for its orders: all of them, or one by key.
const SHOW = "nextap-cashier-show";

export const askToShow = (key?: string): void => { window.dispatchEvent(new CustomEvent(SHOW, { detail: key ?? "" })); };

export function onAskToShow(listener: (key: string) => void): () => void {
  const heard = (event: Event) => listener(String((event as CustomEvent).detail ?? ""));
  window.addEventListener(SHOW, heard);
  return () => window.removeEventListener(SHOW, heard);
}

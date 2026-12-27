// Owns saving what is still in a box when the browser leaves the app or hides it (a closed tab, Back to another address,
// switching apps): no box loses focus and no screen is closed then. Excludes leaving for another screen of the editor
// (each screen does that itself), what is saved, and keeping the request alive (the save calls ask for keepalive).
// `save` must send only what was typed and not sent yet: nothing that failed earlier goes out by itself.
import { useEffect, useRef } from "react";

export function useSaveOnPageLeave(save: () => unknown) {
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const leave = () => { void latest.current(); };
    const hidden = () => { if (document.visibilityState === "hidden") leave(); };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
}

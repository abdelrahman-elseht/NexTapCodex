// Owns when a page change still waiting on this phone (unsent-page.ts) is sent from a screen other than Your page: when the
// app is opened or moved to another screen, and when the connection comes back. It is in the app's first download, so it
// only looks for the copy and loads the sending when there is one.
import { useEffect } from "react";

/** Sign-out clears these by their start (sign-out/device-data.ts). */
export const unsentKey = (businessId: string, pageId: string) => `nextap.unsent.${businessId}.${pageId}`;

const waiting = (key: string): boolean => { try { return localStorage.getItem(key) !== null; } catch { return false; } };

export function useSendUnsent(businessId: string, pageId: string, onYourPage: boolean, place: string): void {
  useEffect(() => {
    if (!businessId || !pageId || onYourPage) return;
    const send = () => {
      if (waiting(unsentKey(businessId, pageId))) void import("./unsent-page").then((unsent) => unsent.sendUnsent(businessId, pageId)).catch(() => undefined);
    };
    if (navigator.onLine !== false) send();
    window.addEventListener("online", send);
    return () => window.removeEventListener("online", send);
  }, [businessId, pageId, onYourPage, place]);
}

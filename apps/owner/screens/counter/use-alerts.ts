// Order alerts on this phone: once a cashier or waiter signs in, the phone's push subscription is linked to them, so a
// waiter gets only the tables the owner gave them. Done by itself when notifications are already allowed; otherwise one
// button asks (the browser needs a tap for that).
import { useCallback, useEffect, useRef, useState } from "react";
import { pagerSupport, subscribeThisPhone } from "../../pager-devices";
import { counterBase, counterCall, type CounterState, type Lock } from "./counter-api";

/** `off`: not asked or not linked yet; `none`: this server or browser has no alerts to offer, so nothing is said. */
export type Alerts = "on" | "off" | "failed" | "blocked" | "ios" | "none";

export function useAlerts(lock: Extract<Lock, { locked: true; otherAccount?: undefined }>, state: CounterState): { alerts: Alerts; turnOn: () => Promise<void> } {
  const [linked, setLinked] = useState<"idle" | "on" | "failed">("idle");
  const linkedFor = useRef("");
  const signedInId = state.signedIn?.id ?? "";
  const turnOn = useCallback(async () => {
    if (!state.vapidPublicKey || !signedInId) return;
    try {
      if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") { setLinked("failed"); return; }
      const subscription = await subscribeThisPhone(state.vapidPublicKey);
      const answer = await counterCall(counterBase(lock) + "/pager-device", subscription);
      linkedFor.current = signedInId;
      setLinked(answer.ok ? "on" : "failed");
    } catch { setLinked("failed"); }
  }, [lock, state.vapidPublicKey, signedInId]);
  useEffect(() => {
    if (!signedInId || linkedFor.current === signedInId) return;
    setLinked("idle");
    if (typeof Notification !== "undefined" && Notification.permission === "granted") void turnOn();
  }, [signedInId, turnOn]);
  const pushable = typeof Notification !== "undefined" && "serviceWorker" in navigator && Boolean(state.vapidPublicKey);
  const alerts: Alerts = pagerSupport() === "ios-needs-home-screen" ? "ios"
    : typeof Notification !== "undefined" && Notification.permission === "denied" ? "blocked"
    : !pushable ? "none" : linked === "on" ? "on" : linked === "failed" ? "failed" : "off";
  return { alerts, turnOn };
}

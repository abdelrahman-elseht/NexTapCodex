// Owns the connected phones as the "arrive" screen of the new setup needs them: how many there are, whether this one
// rings, connecting it, the test ring and whether delivery and pickup orders ring. The same calls as the Pager devices
// screen (../../../pager-devices.ts), read on opening and again on coming back while no phone is connected yet (the counter
// phone is connected on that phone). Excludes the drawing (arrive.tsx) and the words (arrive-copy.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import {
  connectThisDevice, listPagerDevices, pagerErrorCode, pagerSupport, saveCounterRingRemote, testRing, thisPhoneHasPush, type PagerDevice,
} from "@/apps/owner/pager-devices";

export type Phones = { devices: PagerDevice[]; ringRemote: boolean; lost: boolean; noPush: boolean };
export type TestRing = "idle" | "sending" | "sent" | { problem: string };

/** The code a screen words: the Worker's or the browser's, else the message itself. */
const problemOf = (error: unknown): string => pagerErrorCode(error) ?? (error instanceof Error ? error.message : String(error));

export function usePhones(businessId: string, pageId: string, wanted: boolean) {
  const [phones, setPhones] = useState<Phones | null>(null);
  /** Why the phones could not be read (a code such as pager_branch_pages, or a message). */
  const [failed, setFailed] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectProblem, setConnectProblem] = useState<string | null>(null);
  const [test, setTest] = useState<TestRing>("idle");
  const [ringProblem, setRingProblem] = useState(false);
  // only the newest choice says what the server holds
  const chosen = useRef(0);
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  const read = useCallback(async () => {
    try {
      const result = await listPagerDevices(businessId, pageId);
      const noPush = result.devices.some((device) => device.thisDevice) && !(await thisPhoneHasPush());
      setPhones({ devices: result.devices, ringRemote: result.counterRingRemote, lost: result.lost, noPush });
      setFailed(null);
    } catch (error) {
      setFailed(problemOf(error));
    }
  }, [businessId, pageId]);

  useEffect(() => { if (wanted) void read(); }, [wanted, read]);
  const waiting = wanted && phones !== null && phones.devices.length === 0;
  useEffect(() => {
    if (!waiting) return;
    const back = () => { if (document.visibilityState === "visible") void read(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [waiting, read]);

  const connect = useCallback(async () => {
    setConnecting(true);
    setConnectProblem(null);
    setTest("idle");
    try {
      await connectThisDevice(businessId, pageId);
      // Orders start being saved on this phone now (order history), so ask the phone to keep that storage.
      void import("@/apps/owner/order-history/safety").then((safety) => safety.keepOnPhone()).catch(() => undefined);
    } catch (error) {
      setConnectProblem(problemOf(error));
    } finally {
      await read();
      setConnecting(false);
    }
  }, [businessId, pageId, read]);

  const sendTest = useCallback(async () => {
    setTest("sending");
    try {
      const result = await testRing(businessId, pageId);
      setTest(result.delivered ? "sent" : { problem: "no_devices" });
    } catch (error) {
      setTest({ problem: problemOf(error) });
    }
  }, [businessId, pageId]);

  /** Shows the choice at once and saves it; a refused save shows what the server still holds. */
  const chooseRemote = useCallback((ringRemote: boolean) => {
    const mine = ++chosen.current;
    setRingProblem(false);
    setPhones((current) => current && { ...current, ringRemote });
    saving.current = saving.current.then(() => saveCounterRingRemote(businessId, pageId, ringRemote)).catch(async () => {
      if (mine !== chosen.current) return;
      setRingProblem(true);
      await read();
    });
  }, [businessId, pageId, read]);

  return { phones, failed, retry: read, connecting, connectProblem, connect, support: pagerSupport, test, sendTest, ringProblem, chooseRemote };
}

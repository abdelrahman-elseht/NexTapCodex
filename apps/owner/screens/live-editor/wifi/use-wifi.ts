// Owns reading and writing the guest Wi-Fi: the network (GET and PUT /wifi-network, with the code drawn in this browser)
// and the form guests fill first (GET and PUT /wifi-form), one write at a time and after the screen's other saves; as the
// page is closed or hidden what waits leaves at once (../page-closing.ts).
// Excludes what is asked (wifi-screen.tsx, wifi-ask.tsx) and visitor answers (../../leads.tsx).
import { useCallback, useEffect, useRef, useState } from "react";
import { OwnerAccessError, OwnerConflictError, ownerGet, ownerPut } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import { mergeDraft } from "../merge-draft";
import type { EditorContext } from "../editors/photo-picker";
import { renderWifiQrSvg } from "../editors/wifi-qr-svg";
import { createLeavingQueue, sendNoted, usePageClosing } from "../page-closing";
import type { SaveState } from "../question-screen/question-screen";
import { createSavesOnWay } from "../saves-on-way";
import { wifiFormPart, wifiNetworkPart } from "@/workers/phase1-foundation/src/domain/content-print";

export type FieldType = "text" | "email" | "phone" | "number";
export type WifiField = { name: string; type: FieldType; required: boolean; label: string };
export type WifiForm = { revision: number; assigned: boolean; enabled: boolean; retentionDays: number; fields: WifiField[] };
export type Network = { ssid: string; password: string | null };
type LoadedNetwork = Network & { draftRevision: number; entitled: boolean };
/** The form of a plan without guest Wi-Fi: nothing is asked and nothing can be saved. */
const NO_FORM: WifiForm = { revision: 0, assigned: false, enabled: false, retentionDays: 7, fields: [] };

/** What the screen's boxes are put back to after the owner chose between this phone's change and another phone's. */
export type WifiReset = { version: number; network?: Network | undefined; form?: WifiForm | undefined };

export const MAX_FIELDS = 20;
export const daysOk = (days: number) => Number.isInteger(days) && days >= 1 && days <= 7;

export const ssidProblem = (ssid: string, locale: Locale): string | undefined =>
  ssid.trim().length >= 1 && ssid.trim().length <= 32 ? undefined : pick(locale, "Enter a network name from 1 to 32 characters.", "أدخل اسم شبكة من 1 إلى 32 حرفًا.");
/** A null password is a network without one. */
export const passwordProblem = (password: string | null, locale: Locale): string | undefined =>
  password === null || (password.length >= 8 && password.length <= 63) ? undefined
    : pick(locale, "A password is 8 to 63 characters. Or press “It has no password”.", "كلمة المرور من 8 إلى 63 حرفًا، أو اضغط «الشبكة بلا كلمة مرور».");

export type WifiWrites = {
  flush: () => Promise<void>;
  savedRevision: () => number;
  /** The network is part of the page's draft: the screen's copy takes it, or its next save would put the old one back. */
  adoptNetwork: (revision: number, network: Network & { qrSvg: string | null }) => void;
  reload: () => Promise<void>;
};

/** The code is drawn once per saved network. If it cannot be drawn, the network saves without it and the guest page draws one. */
export function wifiCode(network: Network): string | null {
  try { return renderWifiQrSvg(network.ssid, network.password); } catch { return null; }
}

function words(error: unknown, locale: Locale): string {
  if (error instanceof OwnerConflictError) return pick(locale, "This page was changed on another phone or tab, so this wasn't saved.", "تغيّرت هذه الصفحة على هاتف أو تبويب آخر، فلم يُحفظ هذا التعديل.");
  if (error instanceof OwnerAccessError && error.code === "wifi_leads_not_entitled") return pick(locale, "Visitor Wi-Fi is not included in your plan.", "الواي فاي للزوار غير مشمول في خطتك.");
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "invalid_wifi_network") return ssidProblem("", locale)!;
  if (code === "invalid_wifi_password") return passwordProblem("", locale)!;
  return asError(error).message;
}

export function useWifi(ctx: EditorContext, writes: WifiWrites, onSaved: () => void) {
  const { businessId, pageId, locale } = ctx;
  const [form, setForm] = useState<WifiForm | null>(null);
  const [network, setNetwork] = useState<LoadedNetwork | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [state, setState] = useState<SaveState>({ status: "idle" });
  const stored = useRef<{ form: WifiForm | null; network: Network }>({ form: null, network: { ssid: "", password: null } });
  const [queue] = useState(createLeavingQueue);
  const [onWay] = useState(() => ({ network: createSavesOnWay(), form: createSavesOnWay() }));
  const closing = usePageClosing(queue.push);
  const writesRef = useRef(writes);
  writesRef.current = writes;
  // What this phone typed while another phone's save stands in its way. Nothing is sent until the owner chooses.
  const clash = useRef<{ network?: Network; form?: WifiForm } | null>(null);
  const [clashed, setClashed] = useState(false);
  const [reset, setReset] = useState<WifiReset>({ version: 0 });
  // The choice is made later than the save that asked for it, so it calls the current function.
  const chooseRef = useRef<(keep: boolean) => Promise<void>>(() => Promise.resolve());

  const fetchSaved = useCallback(() => {
    const network = ownerGet<LoadedNetwork>(businessId, pageId, "/wifi-network");
    // Without guest Wi-Fi in the plan the form is refused, and the screen still has to open to say so. Every other
    // refusal stays an error.
    const form = ownerGet<WifiForm>(businessId, pageId, "/wifi-form").catch(async (error: unknown) => {
      if (error instanceof OwnerAccessError && error.status === 403 && !(await network).entitled) return NO_FORM;
      throw error;
    });
    return Promise.all([form, network]);
  }, [businessId, pageId]);
  const take = useCallback(([formValue, networkValue]: [WifiForm, LoadedNetwork]) => {
    stored.current = { form: formValue, network: { ssid: networkValue.ssid, password: networkValue.password } };
    setForm(formValue);
    setNetwork(networkValue);
  }, []);
  const read = useCallback(async () => {
    setLoadError(null);
    try {
      take(await fetchSaved());
    } catch (error) {
      setLoadError(asError(error).message);
    }
  }, [fetchSaved, take]);
  useEffect(() => { void read(); }, [read]);

  /** The save could not go through because of another phone: the two choices. */
  const ask = useCallback((error: unknown) => setState({
    status: "error", message: words(error, locale),
    onKeepMine: () => { void chooseRef.current(true); }, onTakeLatest: () => { void chooseRef.current(false); },
  }), [locale]);

  const write = useCallback((kind: "network" | "form", mine: { network?: Network; form?: WifiForm }, job: () => Promise<void>): Promise<boolean> => {
    if (clash.current) {
      Object.assign(clash.current, mine);
      return Promise.resolve(false);
    }
    setState({ status: "saving" });
    return queue.add(kind, async () => {
      // A save queued behind the one that clashed waits for the choice too.
      if (clash.current) {
        Object.assign(clash.current, mine);
        return false;
      }
      try {
        await job();
        setState({ status: "saved" });
        onSaved();
        return true;
      } catch (error) {
        if (error instanceof OwnerConflictError) {
          clash.current = Object.assign(clash.current ?? {}, mine);
          setClashed(true);
          ask(error);
        } else setState({ status: "error", message: words(error, locale), retry: () => { void write(kind, mine, job); } });
        return false;
      }
    }, closing());
  }, [locale, onSaved, ask, queue, closing]);

  const saveNetwork = useCallback((next: Network): Promise<boolean> => {
    const value = { ssid: next.ssid.trim(), password: next.password };
    return write("network", { network: value }, async () => {
      const now = stored.current.network;
      if (!onWay.network.unknown() && value.ssid === now.ssid && value.password === now.password) return;
      const qrSvg = wifiCode(value);
      // A closing page cannot wait: the screen's other saves may never answer.
      if (!closing()) await queue.unlessLeaving(writesRef.current.flush());
      const result = await sendNoted(onWay.network, wifiNetworkPart({ ...value, qrSvg }), writesRef.current.savedRevision(),
        (fence) => ownerPut<{ draftRevision: number }>(businessId, pageId, "/wifi-network", { ...fence, ...value, qrSvg }, { keepalive: true }));
      if (!result) return;
      stored.current.network = value;
      setNetwork((current) => current && { ...current, ...value });
      writesRef.current.adoptNetwork(result.draftRevision, { ...value, qrSvg });
    });
  }, [write, onWay, closing, businessId, pageId]);

  const saveForm = useCallback((next: WifiForm): Promise<boolean> => {
    const value = { ...next, fields: next.fields.map((field) => ({ ...field, label: field.label.trim() })) };
    setForm(value);
    return write("form", { form: value }, async () => {
      const now = stored.current.form!;
      if (!onWay.form.unknown() && JSON.stringify({ ...value, revision: now.revision }) === JSON.stringify(now)) return;
      const result = await sendNoted(onWay.form, wifiFormPart(value), now.revision,
        (fence) => ownerPut<{ revision?: number }>(businessId, pageId, "/wifi-form",
          { ...fence, enabled: value.enabled, retentionDays: value.retentionDays, fields: value.fields }, { keepalive: true }));
      if (!result) return;
      // The next save must name the revision the server holds now.
      const fresh = typeof result.revision === "number" ? { ...value, revision: result.revision } : await ownerGet<WifiForm>(businessId, pageId, "/wifi-form");
      stored.current.form = fresh;
      setForm(fresh);
    });
  }, [write, onWay, businessId, pageId]);

  /** After a clash, as on the money questions: this phone's own changes go on top of the other phone's save, or the other
   *  version is shown and this one is dropped. */
  chooseRef.current = async (keep) => {
    const mine = clash.current;
    if (!mine) return;
    setState({ status: "saving" });
    const base = stored.current;
    let latest: [WifiForm, LoadedNetwork];
    try {
      latest = await fetchSaved();
      await writesRef.current.reload();
    } catch (error) {
      ask(error);
      return;
    }
    take(latest);
    clash.current = null;
    setClashed(false);
    queue.reset();
    onWay.network.forget();
    onWay.form.forget();
    const theirs = { form: latest[0], network: { ssid: latest[1].ssid, password: latest[1].password } };
    if (!keep) {
      setState({ status: "idle" });
      setReset((current) => ({ version: current.version + 1, ...theirs }));
      return;
    }
    const next = {
      network: mine.network && mergeDraft(base.network, mine.network, theirs.network),
      form: mine.form && mergeDraft(base.form!, mine.form, theirs.form),
    };
    setReset((current) => ({ version: current.version + 1, ...next }));
    if (next.network) void saveNetwork(next.network);
    if (next.form) void saveForm(next.form);
  };

  // The connection is back: the save that did not go through goes again, as "Try again" would.
  const again = useRef<(() => void) | undefined>(undefined);
  again.current = state.status === "error" ? state.retry : undefined;
  useEffect(() => {
    const online = () => again.current?.();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);

  /** How the save on its way, or the last one, ended. A box saves when it is left, so Done asks here too. */
  const settled = useCallback((): Promise<boolean> => queue.settled(), [queue]);

  return { form, network, loadError, reload: read, state, saveNetwork, saveForm, settled, clashed, reset };
}

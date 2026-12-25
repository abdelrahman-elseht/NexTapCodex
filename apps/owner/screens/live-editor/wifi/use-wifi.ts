// Owns reading and writing the guest Wi-Fi: the network (GET and PUT /wifi-network, with the code drawn in this browser)
// and the form guests fill first (GET and PUT /wifi-form), one write at a time and after the screen's other saves.
// Excludes what is asked (wifi-screen.tsx, wifi-ask.tsx) and visitor answers (../../leads.tsx).
import { useCallback, useEffect, useRef, useState } from "react";
import { OwnerAccessError, OwnerConflictError, ownerGet, ownerPut } from "@/apps/owner/api";
import { asError } from "@/apps/owner/ui";
import { pick, type Locale } from "../copy";
import type { EditorContext } from "../editors/photo-picker";
import { renderWifiQrSvg } from "../editors/wifi-qr-svg";
import type { SaveState } from "../question-screen/question-screen";

export type FieldType = "text" | "email" | "phone" | "number";
export type WifiField = { name: string; type: FieldType; required: boolean; label: string };
export type WifiForm = { revision: number; assigned: boolean; enabled: boolean; retentionDays: number; fields: WifiField[] };
export type Network = { ssid: string; password: string | null };
type LoadedNetwork = Network & { draftRevision: number; entitled: boolean };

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
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const writesRef = useRef(writes);
  writesRef.current = writes;

  const read = useCallback(async () => {
    setLoadError(null);
    try {
      const [formValue, networkValue] = await Promise.all([
        ownerGet<WifiForm>(businessId, pageId, "/wifi-form"),
        ownerGet<LoadedNetwork>(businessId, pageId, "/wifi-network"),
      ]);
      stored.current = { form: formValue, network: { ssid: networkValue.ssid, password: networkValue.password } };
      setForm(formValue);
      setNetwork(networkValue);
    } catch (error) {
      setLoadError(asError(error).message);
    }
  }, [businessId, pageId]);
  useEffect(() => { void read(); }, [read]);

  const write = useCallback((job: () => Promise<void>): Promise<boolean> => {
    setState({ status: "saving" });
    const run = chain.current.then(async () => {
      try {
        await job();
        setState({ status: "saved" });
        onSaved();
        return true;
      } catch (error) {
        setState({
          status: "error", message: words(error, locale),
          retry: error instanceof OwnerConflictError
            ? () => { setState({ status: "idle" }); chain.current = Promise.resolve(true); void writesRef.current.reload().then(read); }
            : () => { void write(job); },
        });
        return false;
      }
    });
    chain.current = run;
    return run;
  }, [locale, onSaved, read]);

  const saveNetwork = useCallback((next: Network): Promise<boolean> => {
    const value = { ssid: next.ssid.trim(), password: next.password };
    return write(async () => {
      const now = stored.current.network;
      if (value.ssid === now.ssid && value.password === now.password) return;
      const qrSvg = wifiCode(value);
      await writesRef.current.flush();
      const result = await ownerPut<{ draftRevision: number }>(businessId, pageId, "/wifi-network",
        { expectedRevision: writesRef.current.savedRevision(), ...value, qrSvg }, { keepalive: true });
      stored.current.network = value;
      setNetwork((current) => current && { ...current, ...value });
      writesRef.current.adoptNetwork(result.draftRevision, { ...value, qrSvg });
    });
  }, [write, businessId, pageId]);

  const saveForm = useCallback((next: WifiForm): Promise<boolean> => {
    const value = { ...next, fields: next.fields.map((field) => ({ ...field, label: field.label.trim() })) };
    setForm(value);
    return write(async () => {
      const now = stored.current.form!;
      if (JSON.stringify({ ...value, revision: now.revision }) === JSON.stringify(now)) return;
      const result = await ownerPut<{ revision?: number }>(businessId, pageId, "/wifi-form",
        { expectedRevision: now.revision, enabled: value.enabled, retentionDays: value.retentionDays, fields: value.fields }, { keepalive: true });
      // The next save must name the revision the server holds now.
      const fresh = typeof result?.revision === "number" ? { ...value, revision: result.revision } : await ownerGet<WifiForm>(businessId, pageId, "/wifi-form");
      stored.current.form = fresh;
      setForm(fresh);
    });
  }, [write, businessId, pageId]);

  /** How the save on its way, or the last one, ended. A box saves when it is left, so Done asks here too. */
  const settled = useCallback((): Promise<boolean> => chain.current.then((ok) => ok !== false), []);

  return { form, network, loadError, reload: read, state, saveNetwork, saveForm, settled };
}

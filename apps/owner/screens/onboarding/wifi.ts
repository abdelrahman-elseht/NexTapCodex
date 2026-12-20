// Owns the quick-actions step's Wi-Fi in the profile-view draft: the page's own `wifi` (name, password, and the QR drawn in the owner's browser),
// which is what puts the Wi-Fi button on the page, written the way the Worker's own save does (domain/wifi-network.ts) and checked by the same
// rules (a name of 1 to 32 characters; no password, or one of 8 to 63, which is an open network). The visitor form is the live editor's
// Wi-Fi screen. Pure: no DOM, no network.
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { renderWifiQrSvg } from "@/apps/owner/screens/live-editor/editors/wifi-qr-svg";

export type WifiForm = { ssid: string; password: string };
export type WifiProblem = "name" | "password" | null;

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

export function readWifi(model: ProfileModel): WifiForm {
  const wifi = record(model.wifi);
  return { ssid: typeof wifi.ssid === "string" ? wifi.ssid : "", password: typeof wifi.password === "string" ? wifi.password : "" };
}

/** What is wrong with the typed Wi-Fi, or null when it can be saved (nothing typed is fine: no Wi-Fi). */
export function wifiProblem({ ssid, password }: WifiForm): WifiProblem {
  if (!ssid.trim() && !password) return null;
  if (ssid.trim().length < 1 || ssid.trim().length > 32) return "name";
  return password && (password.length < 8 || password.length > 63) ? "password" : null;
}

/** The QR code is drawn here; if the generator cannot hold the text the page draws the code itself. */
function qrOf(ssid: string, password: string | null): string | null {
  try { return renderWifiQrSvg(ssid, password); } catch { return null; }
}

/** Saves a valid Wi-Fi (an empty password is an open network) and keeps what the live editor's Wi-Fi screen set; an empty name removes it. */
export function writeWifi(model: ProfileModel, form: WifiForm): ProfileModel {
  const ssid = form.ssid.trim();
  const next: ProfileModel = { ...model };
  if (!ssid) { delete next.wifi; return next; }
  const wifi: Record<string, unknown> = { ...record(model.wifi), slug: typeof record(model.wifi).slug === "string" && record(model.wifi).slug ? record(model.wifi).slug : "wifi",
    skipEnabled: typeof record(model.wifi).skipEnabled === "boolean" ? record(model.wifi).skipEnabled : false, ssid };
  const password = form.password || null;
  if (password === null) delete wifi.password; else wifi.password = password;
  const qrSvg = qrOf(ssid, password);
  if (qrSvg) wifi.qrSvg = qrSvg; else delete wifi.qrSvg;
  next.wifi = wifi;
  return next;
}

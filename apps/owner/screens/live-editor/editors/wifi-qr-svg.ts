// Owns the Wi-Fi QR as an SVG, drawn in the owner's browser from the Wi-Fi payload in NexTap's default gold look
// (apps/shared/qr/branded-qr.ts draws it; the Wi-Fi QR never takes a business's staff-set profile QR style).
// Excludes saving (wifi-form-editor.tsx), publication (publication.ts writes the file) and the customer page (windows.js).
import { buildWifiPayload } from "@/workers/phase1-foundation/src/domain/wifi-payload";
import { LOGO_MAX_VERSION, qrSymbol, renderBrandedQrSvg, type QrSymbol } from "@/apps/shared/qr/branded-qr";

export { LOGO_MAX_VERSION };

/** The Wi-Fi QR keeps its logo off the centre alignment pattern, so every Wi-Fi code stays exactly as it was. */
const WIFI_RULE = { coverCentreAlignment: false } as const;
export type WifiQrSymbol = QrSymbol;

/** The code and logo placement for a payload byte string, in the default look. */
export function symbolFor(payload: string): WifiQrSymbol {
  return qrSymbol(payload, undefined, WIFI_RULE);
}

/** The Wi-Fi code as an SVG string. The payload is sent as UTF-8 bytes so Arabic names survive. */
export function renderWifiQrSvg(ssid: string, password: string | null): string {
  return renderBrandedQrSvg(String.fromCharCode(...new TextEncoder().encode(buildWifiPayload(ssid, password))), undefined, null, WIFI_RULE);
}

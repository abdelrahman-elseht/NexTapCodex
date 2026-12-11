// Owns the Wi-Fi join payload that a phone reads from the QR code. Excludes QR drawing (owner browser and customer page) and form handling.
// The customer page keeps the same escaping in windows.js (SiteWifiPayload); tests/unit/site-wifi-qr.test.ts pins both to the same strings.

/** WIFI: payload with backslash escaping of \ ; , : and "; open networks (no password) omit P:. */
export function buildWifiPayload(ssid: string, password: string | null): string {
  const esc = (value: string) => value.replace(/[\\;,:"]/g, "\\$&");
  return `WIFI:T:${password ? "WPA" : "nopass"};S:${esc(ssid)};${password ? `P:${esc(password)};` : ""};`;
}

// Owns a short print of a saved content, so a save sent as the owner's page closes can name the earlier save it follows
// without carrying it (domain/drafts.ts,
// domain/owner-features.ts, apps/owner/screens/live-editor/saves-on-way.ts). Both sides print the same JSON.
// Not a security check: it only tells this phone's own save from another phone's.
export function contentPrint(content: unknown): string {
  const text = JSON.stringify(content) ?? "";
  let low = 0x811c9dc5, high = 0xc9dc5118;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    low = Math.imul(low ^ code, 0x01000193);
    high = Math.imul(high ^ code, 0x85ebca6b);
  }
  return `${(low >>> 0).toString(36)}.${(high >>> 0).toString(36)}.${text.length.toString(36)}`;
}

// The parts of a save that the Wi-Fi and order type endpoints print, spelled one way on both sides.
export const wifiNetworkPart = (network: { ssid?: unknown; password?: unknown; qrSvg?: unknown }) =>
  [network.ssid ?? "", network.password ?? null, network.qrSvg ?? null];
export const wifiFormPart = (form: { enabled: boolean; retentionDays: number; fields: ReadonlyArray<{ name: string; type: string; required: boolean; label: string }> }) =>
  [form.enabled, form.retentionDays, form.fields.map((field) => [field.name, field.type, field.required, field.label])];
/** `orderRemote` is printed only when there is one, so a page without it prints as an older app version prints it. */
export const orderModesPart = (orderModes: unknown, orderTimes: unknown, orderRemote?: unknown) => [orderModes ?? null, orderTimes ?? {}, ...(orderRemote ? [orderRemote] : [])];

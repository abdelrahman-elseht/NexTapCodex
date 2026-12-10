// Covers the owner encoder input and the customer page's static QR data contract.
import { describe, expect, it, vi } from "vitest";
import type qrcode from "qrcode-generator";
import { createWifiQrSvg } from "../../apps/owner/screens/live-editor/editors/wifi-qr";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { isWifiQrSvg } from "../../workers/phase1-foundation/src/profile-ui/profile-wifi-qr";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";

const { encoderInput } = vi.hoisted(() => ({ encoderInput: vi.fn() }));
vi.mock("qrcode-generator", async (importOriginal) => {
  const { default: createQr } = await importOriginal<{ default: typeof qrcode }>();
  return { default: (...args: Parameters<typeof createQr>) => {
    const qr = createQr(...args);
    const addData = qr.addData;
    qr.addData = (payload) => {
      encoderInput(new TextDecoder().decode(Uint8Array.from(payload, (byte) => byte.charCodeAt(0))));
      addData(payload);
    };
    return qr;
  } };
});

describe("owner Wi-Fi QR and customer page", () => {
  it.each([
    ["Cafe Guest", "cafe-guest-2026", "WIFI:T:WPA;S:Cafe Guest;P:cafe-guest-2026;;"],
    ["شبكة;Cafe", 'guest:"2\\026', 'WIFI:T:WPA;S:شبكة\\;Cafe;P:guest\\:\\"2\\\\026;;'],
    ["Open Cafe", null, "WIFI:T:nopass;S:Open Cafe;P:;;"],
  ])("encodes %s with the expected Wi-Fi payload", (ssid, password, payload) => {
    expect(isWifiQrSvg(createWifiQrSvg(ssid, password))).toBe(true);
    expect(encoderInput).toHaveBeenLastCalledWith(payload);
  });

  it("keeps credentials at the supported Unicode length limits within the SVG cap", () => {
    expect(isWifiQrSvg(createWifiQrSvg("网".repeat(32), "字".repeat(63)))).toBe(true);
  });

  it("embeds the saved QR as escaped JSON and has no QR script reference", () => {
    const wifi = { ...northsideDemoProfile.wifi!, formId: "visitor-form" };
    const qrSvg = createWifiQrSvg(wifi.ssid, wifi.password ?? null);
    const html = renderSitePage({ ...northsideDemoProfile, wifi: { ...wifi, qrSvg } });
    const json = html.match(/<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/)?.[1];
    expect(json).toContain("\\u003csvg");
    expect(JSON.parse(json!).page.wifi).toMatchObject({ formId: "visitor-form", qrSvg });
    expect(html).not.toContain("qrcode-generator");
  });

  it.each([undefined, '<svg onload=""/>'])("keeps the network details without a safe QR (%s)", (qrSvg) => {
    const wifi = { ...northsideDemoProfile.wifi!, ...(qrSvg === undefined ? {} : { qrSvg }) };
    const html = renderSitePage({ ...northsideDemoProfile, wifi });
    const json = html.match(/<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/)?.[1];
    expect(JSON.parse(json!).page.wifi).toMatchObject({ ssid: wifi.ssid, password: wifi.password });
    expect(JSON.parse(json!).page.wifi).not.toHaveProperty("qrSvg");
  });
});

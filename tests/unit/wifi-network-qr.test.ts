import { describe, expect, it } from "vitest";
import { buildWifiPayload } from "../../workers/phase1-foundation/src/domain/wifi-payload";
import { isWifiQrSvg, validateWifiNetwork } from "../../workers/phase1-foundation/src/domain/wifi-network";
import { LOGO_MAX_VERSION, renderWifiQrSvg, symbolFor } from "../../apps/owner/screens/live-editor/editors/wifi-qr-svg";

const errorCode = (run: () => unknown): string | null => {
  try { run(); return null; } catch (error) { return (error as { code?: string }).code ?? null; }
};

describe("Wi-Fi payload (domain copy of the customer page builder)", () => {
  it("matches the strings pinned for the customer page in site-wifi-qr.test.ts", () => {
    expect(buildWifiPayload("Cafe Guest", "cafe-guest-2026")).toBe("WIFI:T:WPA;S:Cafe Guest;P:cafe-guest-2026;;");
    expect(buildWifiPayload('a;b,c:d"e\\f', 'p;w,o:r"d\\')).toBe(String.raw`WIFI:T:WPA;S:a\;b\,c\:d\"e\\f;P:p\;w\,o\:r\"d\\;;`);
    expect(buildWifiPayload("Guest", null)).toBe("WIFI:T:nopass;S:Guest;;");
  });
});

describe("generated Wi-Fi QR SVG", () => {
  it("draws the code as shapes and gradients only, within the stored size budget", () => {
    const svg = renderWifiQrSvg("Northside-Guest", "northside-guest-2026");
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 49 49">')).toBe(true);
    expect(svg.length).toBeLessThan(12_000);
    expect(isWifiQrSvg(svg)).toBe(true);
  });

  it("keeps UTF-8 network names and open networks valid", () => {
    expect(isWifiQrSvg(renderWifiQrSvg("كافيه نكست", "A-very-long-passphrase-2026-with-63-chars-abcdefghijklmnopqrstu"))).toBe(true);
    expect(isWifiQrSvg(renderWifiQrSvg("Guest", null))).toBe(true);
  });
});

describe("Wi-Fi network validation with a stored QR SVG", () => {
  const svg = renderWifiQrSvg("Cafe", "cafe-guest-2026");

  it("keeps the SVG with the network", () => {
    expect(validateWifiNetwork({ ssid: "Cafe", password: "cafe-guest-2026", qrSvg: svg })).toEqual({ ssid: "Cafe", password: "cafe-guest-2026", qrSvg: svg });
  });

  it("treats a missing SVG as none, so a save without one clears the stored code", () => {
    expect(validateWifiNetwork({ ssid: "Cafe", password: null }).qrSvg).toBeNull();
    expect(validateWifiNetwork({ ssid: "Cafe", password: null, qrSvg: null }).qrSvg).toBeNull();
  });

  it("rejects SVG with scripts, links, event handlers or other elements, and PNG or remote values", () => {
    const bad = [
      svg.replace("<rect", '<rect onload="x()"'),
      svg.replace("</svg>", '<a href="https://example.com"/></svg>'),
      svg.replace("</svg>", "<script>alert(1)</script></svg>"),
      svg.replace("<rect", '<image href="x.png"/><rect'),
      "data:image/png;base64,iVBORw0KGgo=",
      "https://example.com/qr.svg",
    ];
    for (const qrSvg of bad) {
      expect(errorCode(() => validateWifiNetwork({ ssid: "Cafe", password: null, qrSvg }))).toBe("invalid_wifi_qr");
    }
  });

  it("rejects an SVG over the 32,000 character cap", () => {
    const big = svg.replace("</svg>", `<path d="${"M1 1h1v1h-1z".repeat(3_000)}"/></svg>`);
    expect(big.length).toBeGreaterThan(32_000);
    expect(errorCode(() => validateWifiNetwork({ ssid: "Cafe", password: null, qrSvg: big }))).toBe("invalid_wifi_qr");
  });
});

describe("centre logo version rule", () => {
  it("keeps the logo only on codes up to the version cutoff, across every WPA password length", () => {
    for (let length = 8; length <= 63; length++) {
      const symbol = symbolFor(buildWifiPayload("Northside-Guest", "p".repeat(length)));
      if (symbol.logo) expect(symbol.version).toBeLessThanOrEqual(LOGO_MAX_VERSION);
    }
    expect(symbolFor(buildWifiPayload("Northside-Guest", "northside-guest-2026")).logo).not.toBeNull();
  });

  it("drops the logo for the long Arabic network and draws it without the N artwork", () => {
    const long = symbolFor(String.fromCharCode(...new TextEncoder().encode(buildWifiPayload("كافيه نكست فرع المعادي الكبير", "A-very-long-passphrase-2026-with-63-chars-abcdefghijklmnopqrstu"))));
    expect(long.logo).toBeNull();
    expect(long.version).toBeLessThanOrEqual(LOGO_MAX_VERSION);
    expect(renderWifiQrSvg("كافيه نكست فرع المعادي الكبير", "A-very-long-passphrase-2026-with-63-chars-abcdefghijklmnopqrstu")).not.toContain("<g transform");
  });
});

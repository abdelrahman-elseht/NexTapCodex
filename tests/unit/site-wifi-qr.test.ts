import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Loads the Wi-Fi window script without a DOM: with no site data it returns before any window code runs, after exposing the payload builder.
const script = new URL("../../workers/phase1-foundation/public/profile-assets/site/windows.js", import.meta.url);
const context = createContext({ document: { getElementById: () => null, querySelectorAll: () => [] }, TextEncoder });
runInContext(readFileSync(script, "utf8"), context);
const payload = (context as unknown as { SiteWifiPayload: { build(ssid: string, pass: string): string; modules(payload: string): number } }).SiteWifiPayload;
const build = payload.build;

describe("Wi-Fi QR payload", () => {
  it("builds a WPA join payload from the network name and password", () => {
    expect(build("Cafe Guest", "cafe-guest-2026")).toBe("WIFI:T:WPA;S:Cafe Guest;P:cafe-guest-2026;;");
  });

  it("escapes backslash, semicolon, comma, colon and double quote in both fields", () => {
    expect(build('a;b,c:d"e\\f', 'p;w,o:r"d\\')).toBe(String.raw`WIFI:T:WPA;S:a\;b\,c\:d\"e\\f;P:p\;w\,o\:r\"d\\;;`);
  });

  it("omits P: for an open network", () => {
    expect(build("Guest", "")).toBe("WIFI:T:nopass;S:Guest;;");
    expect(build("Guest", "")).not.toContain("P:");
  });

  it("keeps non-Latin network names unescaped", () => {
    expect(build("كافيه نكست", "كلمة-السر-2026")).toBe("WIFI:T:WPA;S:كافيه نكست;P:كلمة-السر-2026;;");
  });
  it("counts the modules of the level-H code both QR drawings make, so the code can fill its box", () => {
    expect(payload.modules("WIFI:T:WPA;S:Cafe Guest;P:cafe-guest-2026;;")).toBe(37);
    expect(payload.modules("x".repeat(52))).toBe(41);
    expect(payload.modules("x".repeat(7))).toBe(21);
    expect(payload.modules("x".repeat(8))).toBe(25);
  });
});

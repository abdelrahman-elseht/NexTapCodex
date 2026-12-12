import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { coveredModules, inLogoPad, isFunctionModule, LOGO_MAX_VERSION, qrSymbol, renderBrandedQrSvg } from "../../apps/shared/qr/branded-qr";
import { renderWifiQrSvg } from "../../apps/owner/screens/live-editor/editors/wifi-qr-svg";
import { isWifiQrSvg } from "../../workers/phase1-foundation/src/domain/wifi-network";
import { DEFAULT_QR_STYLE, QR_LOGO_SIZE_STEPS, qrColorsMayNotScan, readQrStyle, storedQrStyle, type QrStyle } from "../../workers/phase1-foundation/src/domain/qr-style";

/** Independent of qr-damage.ts: level H blocks for versions 1 to 13, copied from qrcode-generator's RS_BLOCK_TABLE. */
const H: number[][] = [[1, 26, 9], [1, 44, 16], [2, 35, 13], [4, 25, 9], [2, 33, 11, 2, 34, 12], [4, 43, 15], [4, 39, 13, 1, 40, 14],
  [4, 40, 14, 2, 41, 15], [4, 36, 12, 4, 37, 13], [6, 43, 15, 2, 44, 16], [3, 36, 12, 8, 37, 13], [7, 42, 14, 4, 43, 15], [12, 33, 11, 4, 34, 12]];

/**
 * For a drawn code: the most codewords any one block gets wrong once the logo pad is blanked, against what that block can
 * repair (half its error-correction codewords). Bit order follows the standard zigzag placement and block interleaving.
 * A decoder reads the pad as light modules, so a codeword is wrong only where a dark module was blanked; `covered` counts
 * every codeword the pad touches, the worst case.
 */
function damage(payload: string, style: QrStyle) {
  const { qr, version, n, logo } = qrSymbol(payload, style);
  if (!logo) return { version, logo, wrong: 0, covered: 0, repairable: 0 };
  const table = H[version - 1]!;
  const blocks: Array<{ total: number; data: number }> = [];
  for (let i = 0; i < table.length; i += 3) for (let j = 0; j < table[i]!; j++) blocks.push({ total: table[i + 1]!, data: table[i + 2]! });
  const sequence: number[] = [];
  for (let j = 0; j < Math.max(...blocks.map((b) => b.data)); j++) blocks.forEach((b, i) => { if (j < b.data) sequence.push(i); });
  const ec = blocks[0]!.total - blocks[0]!.data;
  for (let j = 0; j < ec; j++) blocks.forEach((_, i) => sequence.push(i));
  const wrong = new Map<number, Set<number>>();
  const touched = new Map<number, Set<number>>();
  let bit = 0;
  let up = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < n; step++) {
      const row = up ? n - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (isFunctionModule(row, c, n, version)) continue;
        const codeword = Math.floor(bit++ / 8);
        if (codeword >= sequence.length || !inLogoPad(logo, row, c)) continue;
        const block = sequence[codeword]!;
        (touched.get(block) ?? touched.set(block, new Set()).get(block)!).add(codeword);
        if (qr.isDark(row, c)) (wrong.get(block) ?? wrong.set(block, new Set()).get(block)!).add(codeword);
      }
    }
    up = !up;
  }
  const most = (map: Map<number, Set<number>>) => Math.max(0, ...[...map.values()].map((set) => set.size));
  return { version, logo, wrong: most(wrong), covered: most(touched), repairable: Math.floor(ec / 2) };
}

const style = (overrides: Partial<QrStyle>): QrStyle => ({ ...DEFAULT_QR_STYLE, ...overrides });
/** Profile links with slugs of 1 to 32 characters: up to 58 bytes, the most a version 6 code holds at level H. Longer links
 * need version 7 or more, where the logo covers the centre alignment pattern (the profile rule; the Wi-Fi QR keeps off it). */
const profileUrls = Array.from({ length: 32 }, (_, i) => `https://nextap.services/b/${"cafe-branch-name-long".repeat(4).slice(0, i + 1)}`);

describe("Wi-Fi QR is unchanged by the shared drawing", () => {
  it("draws the same 63 SVGs as before the move, byte for byte", () => {
    const cases: Array<[string, string | null]> = [];
    for (let i = 1; i <= 60; i++) cases.push(["Net" + "x".repeat(i), i % 3 ? "p".repeat(i) : null]);
    cases.push(["كافيه نكست", "A-very-long-passphrase-2026-with-63-chars-abcdefghijklmnopqrstu"], ["Guest", null], ["Cafe", "cafe-guest-2026"]);
    const all = cases.map(([ssid, password]) => renderWifiQrSvg(ssid, password)).join("");
    expect(createHash("sha256").update(all).digest("hex")).toBe("38ac3867f285041900789a9daf4009aca04ef5303187422e765525f8d3405426");
  });
});

describe("profile QR stays readable with every logo size and shape", () => {
  it("never covers more codewords in a block than it can repair, keeping a fifth spare, on every version that has a logo", () => {
    for (const logoShape of ["square", "circle"] as const) {
      for (let logoSize = 1; logoSize <= QR_LOGO_SIZE_STEPS.length; logoSize++) {
        for (let length = 1; length <= 230; length += 3) {
          const result = damage("x".repeat(length), style({ logoSize, logoShape }));
          if (!result.logo) continue;
          expect(result.version).toBeLessThanOrEqual(LOGO_MAX_VERSION);
          expect(result.covered * 5).toBeLessThanOrEqual(result.repairable * 4);
          expect(result.wrong).toBeLessThanOrEqual(result.covered);
        }
      }
    }
  });

  it("gives profile links a logo at every size, and the largest size is bigger than the Wi-Fi size on most link lengths", () => {
    let bigger = 0;
    for (const url of profileUrls) {
      const largest = qrSymbol(url, style({ logoSize: 5 }));
      const usual = qrSymbol(url, DEFAULT_QR_STYLE);
      const smallest = qrSymbol(url, style({ logoSize: 1 }));
      expect(largest.logo && usual.logo && smallest.logo).toBeTruthy();
      expect(largest.logo!.size).toBeGreaterThanOrEqual(usual.logo!.size);
      expect(smallest.logo!.size).toBeLessThanOrEqual(usual.logo!.size);
      if (largest.logo!.size > usual.logo!.size) bigger++;
    }
    expect(bigger).toBeGreaterThan(profileUrls.length / 2);
  });

  it("keeps the logo on long links (version 7 to 13) by covering only the centre alignment pattern, at the smallest version", () => {
    const demo = "https://super-dollop-pj7wpv995pxqfr4jp-5174.app.github.dev/b/synthetic-profile";
    for (const url of [demo, `https://nextap.services/b/${"a".repeat(40)}`, `https://nextap.services/b/${"a".repeat(150)}`]) {
      for (let logoSize = 1; logoSize <= QR_LOGO_SIZE_STEPS.length; logoSize++) {
        const drawn = qrSymbol(url, style({ logoSize }));
        expect(drawn.version).toBeGreaterThanOrEqual(7);
        expect(drawn.logo).not.toBeNull();
        expect(drawn.version).toBe(qrSymbol(url, style({ logo: "none" })).version);
        const middle = (drawn.n - 1) / 2;
        const off = coveredModules(drawn.logo!).filter(([row, col]) => isFunctionModule(row, col, drawn.n, drawn.version)
          && (Math.abs(row - middle) > 2 || Math.abs(col - middle) > 2));
        expect(off).toEqual([]);
      }
    }
    expect(qrSymbol(demo, DEFAULT_QR_STYLE, { coverCentreAlignment: false }).logo).toBeNull();
  });

  it("draws a link too long for any logo version as a plain code", () => {
    expect(qrSymbol(`https://nextap.services/b/${"a".repeat(300)}`, style({ logoSize: 5 })).logo).toBeNull();
  });

  it("a circle clears fewer modules than the square of the same pad", () => {
    const square = qrSymbol(profileUrls[20]!, style({ logoSize: 4 })).logo!;
    const circle = { ...square, circle: true };
    expect(coveredModules(circle).length).toBeLessThan(coveredModules(square).length);
  });
});

describe("profile QR drawing", () => {
  const url = "https://nextap.services/b/northside-maadi";

  it("draws the default look with the N mark and stays a safe shapes-only SVG", () => {
    const svg = renderBrandedQrSvg(url);
    expect(svg).toContain('<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#B88A32"/>');
    expect(svg).toContain("<g transform");
    expect(isWifiQrSvg(svg)).toBe(true);
    expect(svg.length).toBeLessThan(12_000);
  });

  it("follows the staff gradient and direction", () => {
    const svg = renderBrandedQrSvg(url, style({ colors: ["#112233", "#445566", "#778899"], direction: "vertical" }));
    expect(svg).toContain('<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#112233"/><stop offset=".5" stop-color="#445566"/><stop offset="1" stop-color="#778899"/>');
  });

  it("draws no logo for none, and for the business logo until its image is ready", () => {
    expect(renderBrandedQrSvg(url, style({ logo: "none" }))).not.toContain("<g transform");
    expect(renderBrandedQrSvg(url, style({ logo: "business" }))).not.toMatch(/<g transform|<image/);
    const image = { href: "data:image/png;base64,iVBORw0KGgo=", width: 200, height: 100 };
    const svg = renderBrandedQrSvg(url, style({ logo: "business", logoShape: "circle" }), image);
    expect(svg).toContain('<image x="');
    expect(svg).toContain('href="data:image/png;base64,iVBORw0KGgo="');
    expect(svg).toContain('xmlns:xlink="http://www.w3.org/1999/xlink"');
  });
});

describe("QR style values", () => {
  it("accepts a full style and upper-cases colors", () => {
    expect(readQrStyle({ ...DEFAULT_QR_STYLE, colors: ["#aabbcc", "#112233", "#445566"] })?.colors).toEqual(["#AABBCC", "#112233", "#445566"]);
  });

  it("rejects bad colors, sizes, shapes, logos and extra keys", () => {
    for (const bad of [
      { ...DEFAULT_QR_STYLE, colors: ["red", "#112233", "#445566"] },
      { ...DEFAULT_QR_STYLE, colors: ["#112233", "#445566"] },
      { ...DEFAULT_QR_STYLE, logoSize: 0 },
      { ...DEFAULT_QR_STYLE, logoSize: 6 },
      { ...DEFAULT_QR_STYLE, logoSize: 2.5 },
      { ...DEFAULT_QR_STYLE, logoShape: "star" },
      { ...DEFAULT_QR_STYLE, logo: "https://example.com/logo.png" },
      { ...DEFAULT_QR_STYLE, direction: "radial" },
      { ...DEFAULT_QR_STYLE, extra: 1 },
      null, [], "x",
    ]) expect(readQrStyle(bad)).toBeNull();
  });

  it("reads a missing or broken stored value as the default", () => {
    expect(storedQrStyle(null)).toEqual(DEFAULT_QR_STYLE);
    expect(storedQrStyle("{not json")).toEqual(DEFAULT_QR_STYLE);
    expect(storedQrStyle(JSON.stringify({ ...DEFAULT_QR_STYLE, logoSize: 5 })).logoSize).toBe(5);
  });

  it("warns only for gradients lighter than the Wi-Fi gold", () => {
    expect(qrColorsMayNotScan(DEFAULT_QR_STYLE.colors)).toBe(false);
    expect(qrColorsMayNotScan(["#111111", "#333333", "#222222"])).toBe(false);
    expect(qrColorsMayNotScan(["#FFF8E0", "#FFFFFF", "#FFF0C0"])).toBe(true);
  });
});

describe("profile QR files", () => {
  it("makes local addresses absolute and file names plain", async () => {
    const { absoluteProfileUrl, qrFileName } = await import("@/apps/shared/qr/profile-qr-files");
    expect(absoluteProfileUrl("/b/cafe", "https://owner.example")).toBe("https://owner.example/b/cafe");
    expect(absoluteProfileUrl("https://nextap.example/b/cafe", "https://owner.example")).toBe("https://nextap.example/b/cafe");
    expect(qrFileName("Downtown Branch!", "svg")).toBe("downtown-branch-qr.svg");
    expect(qrFileName("فرع المعادي", "png")).toBe("فرع-المعادي-qr.png");
    expect(qrFileName("***", "png")).toBe("nextap-qr.png");
  });
});

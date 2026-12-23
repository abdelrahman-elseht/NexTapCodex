import { describe, expect, it } from "vitest";
import { inLogoPad, qrSymbol } from "../../apps/shared/qr/branded-qr";
import { swarmLogoShare } from "../../apps/owner/screens/share/gold-swarm";
import { DEFAULT_QR_STYLE, QR_LOGO_SIZE_STEPS, type QrStyle } from "../../workers/phase1-foundation/src/domain/qr-style";

/**
 * The swarm's own rule for which dots its logo hides (gold-qr-swarm.js, layout): a dot is hidden when its square meets the
 * logo box, which is centred on the canvas, `share x size` wide and 322/413 of that tall. The settled swarm stays on the
 * owner's screen as the code, so it must hide no dot outside the pad the printed QR checked for reading.
 */
function swarmHidden(n: number, size: number, share: number): Array<[number, number]> {
  const cell = Math.max(2, Math.floor(size / (n + 4)));
  const dot = cell - Math.max(1, Math.round(cell * 0.12));
  const offset = Math.round((size - n * cell) / 2);
  const width = share * size;
  const height = width * (322 / 413);
  const left = size / 2 - width / 2;
  const top = size / 2 - height / 2;
  const hidden: Array<[number, number]> = [];
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const x = offset + col * cell;
      const y = offset + row * cell;
      if (width > 0 && x < left + width && x + dot > left && y < top + height && y + dot > top) hidden.push([row, col]);
    }
  }
  return hidden;
}

describe("owner Share animation keeps to the checked logo area", () => {
  const urls = [
    "https://super-dollop-pj7wpv995pxqfr4jp-5174.app.github.dev/b/synthetic-profile",
    ...Array.from({ length: 60 }, (_, i) => `https://nextap.services/b/${"northside-maadi-branch-".repeat(4).slice(0, i + 1)}`),
  ];
  it("hides only dots inside the printed QR's logo pad, for every size and shape, and still shows a logo", () => {
    for (const logoShape of ["square", "circle"] as const) {
      for (let logoSize = 1; logoSize <= QR_LOGO_SIZE_STEPS.length; logoSize++) {
        const style: QrStyle = { ...DEFAULT_QR_STYLE, logoSize, logoShape };
        for (const url of urls) {
          const symbol = qrSymbol(url, style);
          expect(symbol.logo).not.toBeNull();
          const hidden = swarmHidden(symbol.n, 240, swarmLogoShare(symbol, 240));
          expect(hidden.length).toBeGreaterThan(0);
          expect(hidden.filter(([row, col]) => !inLogoPad(symbol.logo, row, col))).toEqual([]);
        }
      }
    }
  });
});

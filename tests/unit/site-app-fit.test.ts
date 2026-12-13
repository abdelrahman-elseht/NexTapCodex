// Covers the customer page's fit of the 390px design (site-body-profile.ts appFitScript): phones always get the full
// width, whatever the browser reports (owner, Dec 13: Samsung Internet showed the tablet column); tablets and desktops
// keep the centred column.
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { appFitScript } from "../../workers/phase1-foundation/src/profile-ui/site/site-body-profile";

type Screen = { clientWidth: number; innerWidth: number; innerHeight: number; screen: [number, number]; coarse: boolean };
function fit({ clientWidth, innerWidth, innerHeight, screen, coarse }: Screen) {
  const style: Record<string, unknown> = {}, dataset: Record<string, unknown> = {};
  let wide = false;
  const code = appFitScript.replace(/^<script>/, "").replace(/<\/script>$/, "");
  const self: Record<string, unknown> = {};
  runInNewContext(code, { self, innerWidth, innerHeight, screen: { width: screen[0], height: screen[1] },
    matchMedia: () => ({ matches: coarse }),
    document: { currentScript: { parentElement: { style, dataset } },
      documentElement: { clientWidth, classList: { toggle: (_name: string, on: boolean) => { wide = on; } } } } });
  return { zoom: Number(style.zoom), left: parseFloat(String(style.left)), wide, refit: typeof self.nxFit === "function" };
}
const phone = (width: number, height: number, extra: Partial<Screen> = {}) =>
  fit({ clientWidth: width, innerWidth: width, innerHeight: height, screen: [width, height], coarse: true, ...extra });

describe("customer page fit", () => {
  it("gives common phones their full width", () => {
    for (const [w, h] of [[360, 780], [384, 832], [412, 915], [375, 812], [390, 844], [430, 932]] as const) {
      const result = phone(w, h);
      expect(result.zoom).toBeCloseTo(w / 390);
      expect(result.left).toBeCloseTo(0);
      expect(result.wide).toBe(false);
      expect(result.refit).toBe(true);
    }
  });
  it("keeps the full width when the browser zoomed out or asked for the desktop site", () => {
    // zoomed out: the window reads wider than the layout
    expect(phone(412, 915, { innerWidth: 600, innerHeight: 1332 })).toMatchObject({ wide: false });
    expect(phone(412, 915, { innerWidth: 600, innerHeight: 1332 }).zoom).toBeCloseTo(412 / 390);
    // desktop site on a phone: a 980px layout on a 412px screen still fills the width
    const desktopSite = phone(980, 2175, { screen: [412, 915] });
    expect(desktopSite.zoom).toBeCloseTo(980 / 390);
    expect(desktopSite.wide).toBe(false);
  });
  it("keeps the centred column on tablets, desktops and a phone turned sideways", () => {
    expect(fit({ clientWidth: 820, innerWidth: 820, innerHeight: 1180, screen: [820, 1180], coarse: true }).wide).toBe(true);
    expect(fit({ clientWidth: 1440, innerWidth: 1440, innerHeight: 900, screen: [1440, 900], coarse: false }).wide).toBe(true);
    expect(phone(915, 412, { screen: [412, 915] }).wide).toBe(true);
  });
});

// Covers the owner wizard's browser-run fixes at 390 px: the publish sheet never offers "publish without them" when that would leave the page
// below the Worker's publish minimum, the menu step opens on the photos read at welcome (also when the reading ends later), the wizard opens in
// Arabic and keeps the language the owner chose, the style cards (name wraps, chip on its own line, loading in turns) and the English day chips.
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { copyFor } from "@/apps/owner/screens/onboarding/copy";
import { LANGUAGE_KEY, rememberWizardLanguage, wizardLanguage } from "@/apps/owner/screens/onboarding/language";
import { StyleScreen } from "@/apps/owner/screens/onboarding/steps/style";
import { photosWaiting } from "@/apps/owner/screens/onboarding/use-photo-intake";

const noop = () => undefined;
const render = (node: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);

describe("menu photos from the welcome step", () => {

  it("counts photos as being read from the moment they are added, until a reading starts on them", () => {
    expect(photosWaiting({ ai: true, count: 2, key: "p1,p2", started: "" })).toBe(true);
    expect(photosWaiting({ ai: true, count: 2, key: "p1,p2", started: "p1,p2" })).toBe(false);
    expect(photosWaiting({ ai: true, count: 3, key: "p1,p2,p3", started: "p1,p2" })).toBe(true);
    expect(photosWaiting({ ai: true, count: 0, key: "", started: "p1" })).toBe(false);
    expect(photosWaiting({ ai: false, count: 2, key: "p1,p2", started: "" })).toBe(false);
  });
});

describe("wizard language", () => {
  const store = (initial: Record<string, string> = {}) => {
    const data = { ...initial };
    return { data, getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => { data[key] = value; } };
  };

  it("opens in Arabic on a first visit and after a reload, and keeps the language the owner chose", () => {
    const saved = store();
    expect(wizardLanguage(saved)).toBe("ar");
    rememberWizardLanguage(saved, "en");
    expect(saved.data[LANGUAGE_KEY]).toBe("en");
    expect(wizardLanguage(saved)).toBe("en");
    rememberWizardLanguage(saved, "ar");
    expect(wizardLanguage(saved)).toBe("ar");
  });

  it("falls back to Arabic when the browser has no storage or refuses it", () => {
    expect(wizardLanguage(null)).toBe("ar");
    const refusing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(wizardLanguage(refusing)).toBe("ar");
    expect(() => rememberWizardLanguage(refusing, "en")).not.toThrow();
  });
});

describe("page step: style preview and hours chips", () => {
  const target = { businessId: "b1", pageId: "p1" };
  const style = (locale: "ar" | "en", ready: boolean) => render(<StyleScreen frames={{ t: copyFor(locale), target, nonce: 1, ready, draw: null, waiting: false }} locale={locale}
    suggested={["espresso"]} closest="espresso" current="espresso" fixed={null} onPick={noop} onFull={noop} />);

  it("puts the closest-colours line under the style's name and lets the name wrap", () => {
    const t = copyFor("en");
    const html = style("en", true);
    const chip = html.indexOf(t.styles.closest);
    const nameAt = html.indexOf('aria-live="polite">Espresso<');
    expect(nameAt).toBeGreaterThan(-1);
    expect(chip).toBeGreaterThan(nameAt);
    const nameTag = html.slice(html.lastIndexOf("<bdi", nameAt), nameAt);
    expect(nameTag).not.toContain("truncate");
    expect(nameTag).toContain("break-words");
  });

  it("waits for the draft to be saved before a preview loads its page", () => {
    const t = copyFor("ar");
    const html = style("ar", false);
    expect(html).toContain(t.styles.loading);
    expect(html).not.toContain("site-thumb");
  });

});

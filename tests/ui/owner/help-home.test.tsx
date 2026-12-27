// Covers Help home: the few screens and jobs it puts forward for each plan tier, and the one quiet line after an address
// that named a topic this business does not have (or none at all). Excludes which topics a tier has
// (tests/unit/help-content.test.ts).
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { helpDocs } from "@/apps/owner/help/topics/docs";
import { visibleDocs, type HelpContext } from "@/apps/owner/help/visible";
import { defaultFeatureTiers } from "@/apps/owner/plan-features";
import { HelpHome } from "@/apps/owner/screens/help/home";

const context = { plan: null, store: true, role: "owner" as const, loyaltyOn: true, delivery: true };
const home = (locale: "en" | "ar", state?: { gone: true }) => renderToStaticMarkup(
  <MemoryRouter initialEntries={[{ pathname: "/help", state }]}>
    <HelpHome docs={[]} all={[]} context={context} locale={locale} base="/help" onBack={() => undefined} headingRef={() => undefined} />
  </MemoryRouter>);

const tier = (at: number): HelpContext => ({ ...context, plan: { tier: at, featureTiers: defaultFeatureTiers,
  features: Object.fromEntries(Object.entries(defaultFeatureTiers).map(([feature, from]) => [feature, at >= from])) } });
/** The words of each row or tile inside one part of Help home. */
function shown(at: number, part: string) {
  const html = renderToStaticMarkup(<MemoryRouter><HelpHome docs={visibleDocs(helpDocs, tier(at))} all={helpDocs} context={tier(at)} locale="en"
    base="/help" onBack={() => undefined} headingRef={() => undefined} /></MemoryRouter>);
  const section = html.slice(html.indexOf(`data-help="${part}"`)).split("</section>")[0]!;
  return Array.from(section.matchAll(/<span class="[^"]*break-words[^"]*">([^<]*)<\/span>/g), (found) => found[1]!.replace("&amp;", "&"));
}

describe("what Help home puts forward", () => {
  it.each([
    [1, ["Your page", "Share & QR code", "Wi-Fi setup", "Home"]],
    [2, ["Products", "Your page", "Wi-Fi setup", "Share & QR code"]],
    [3, ["Products", "Your page", "Orders and cashiers", "Wi-Fi setup"]],
    [4, ["Products", "Your page", "Orders and cashiers", "Wi-Fi setup"]],
  ])("shows tier %i the screens its owners open most", (at, screens) => {
    expect(shown(at, "tour.help.screens")).toEqual(screens);
  });

  it.each([1, 2, 3, 4])("offers guest Wi-Fi and the QR code among tier %i's jobs", (at) => {
    expect(shown(at, "tour.help.jobs")).toEqual(expect.arrayContaining(["set up guest Wi-Fi", "print my QR code"]));
  });
});

describe("Help home after a topic address that leads nowhere", () => {
  it.each([["en", "That help page is not for your plan, or it moved."], ["ar", "صفحة المساعدة هذه ليست في باقتك، أو نُقلت."]] as const)("says so (%s)", (locale, line) => {
    expect(home(locale, { gone: true })).toContain(line);
    expect(home(locale)).not.toContain(line);
  });
});

// Owns where a tap on a location card goes (the branch's map or another https link) and the link check on save.
import { describe, expect, it } from "vitest";
import { validateProfileBranchLinks, validateProfileContentFields } from "../../workers/phase1-foundation/src/domain/profile-validation";
import { renderSiteProfileBody } from "../../workers/phase1-foundation/src/profile-ui/site/site-body-profile";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";

const branch = { name: "A", address: "B", directionsHref: "https://maps.google.com/?q=a" };

describe("branch tap links", () => {
  it("accepts the map default and an https other link", () => {
    expect(() => validateProfileBranchLinks({ branches: [branch, { ...branch, tapTo: "maps" }, { ...branch, tapTo: "link", linkHref: "https://instagram.com/x" }] })).not.toThrow();
  });

  it("rejects other links that are not full https addresses", () => {
    for (const linkHref of ["http://x.com", "javascript:alert(1)", "//x.com", "https://", "x.com", 5]) {
      expect(() => validateProfileContentFields({ branches: [{ ...branch, tapTo: "link", linkHref }] })).toThrow(/invalid_profile_branch_link/);
    }
    expect(() => validateProfileBranchLinks({ branches: [{ ...branch, tapTo: "link" }] })).toThrow(/invalid_profile_branch_link/);
    expect(() => validateProfileBranchLinks({ branches: [{ ...branch, tapTo: "phone" }] })).toThrow(/invalid_profile_branch_link/);
  });

  it("makes each demo card open its map or its other link, with the same card look", () => {
    const html = renderSiteProfileBody(northsideDemoProfile);
    const cards = [...html.matchAll(/<(a|article) class="photo-card"(?: href="([^"]*)")? style="width:323px; height:226px;"/g)];
    expect(cards.map((card) => [card[1], card[2]])).toEqual([
      ["a", "https://maps.google.com/?q=1148+Queen+Street+West+Toronto"],
      ["a", "https://www.instagram.com/northside/"],
      ["a", "https://maps.google.com/?q=2705+Dundas+Street+West+Toronto"],
    ]);
  });

  it("keeps a plain card when the branch has no link", () => {
    const html = renderSiteProfileBody({ ...northsideDemoProfile, branches: [{ ...branch, directionsHref: "" }] });
    expect(html).toContain('<article class="photo-card" style="width:323px; height:226px;"');
  });

  it("shows the café's cover on a branch with no photo of its own", () => {
    const html = renderSiteProfileBody({ ...northsideDemoProfile, branches: [branch] });
    const card = /<a class="photo-card"[^>]*>([\s\S]*?)<\/a>/.exec(html)?.[1] ?? "";
    expect(card).toContain(northsideDemoProfile.cover.src);
    expect(card).toContain('alt="A"');
  });

  // Five to a row, every row filling the width: the style sheet lays them out (.qa-flow), so no button carries a position.
  it("puts the quick actions in a flowing row with no placed positions", () => {
    const tiles = (html: string) => [...html.matchAll(/<a class="qa"[^>]*>/g)].map((m) => m[0]);
    const five = renderSiteProfileBody(northsideDemoProfile);
    expect(five).toContain('<section class="quick quick-flow"');
    expect(five).toContain('<div class="qa-row qa-flow">');
    expect(tiles(five)).toHaveLength(5);
    const three: typeof northsideDemoProfile = { ...northsideDemoProfile, actions: { ...northsideDemoProfile.actions, reviews: "" } };
    delete three.wifi;
    const shown = tiles(renderSiteProfileBody(three));
    expect(shown).toHaveLength(3);
    expect([...tiles(five), ...shown].join("")).not.toContain("style=");
  });
});

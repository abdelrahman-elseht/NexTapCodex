import { describe, expect, it } from "vitest";
import { siteTemplates } from "../../workers/phase1-foundation/src/domain/site-templates";
import { cleanLogoColours, hexToOklab, oklabDistance, rankTemplatesByColour, templateScore, type TemplateColours } from "../../workers/phase1-foundation/src/onboarding/template-rank";

const template = (id: string, main: string, accent: string, page: string): TemplateColours => ({ id, colors: { main, onMain: "#ffffff", page, accent, ink: "#000000", muted: "#777777" } });

describe("template colour ranking", () => {
  it("converts sRGB to OKLab (white, black and a known red) and refuses what is not a hex colour", () => {
    expect(hexToOklab("#ffffff")!.map((value) => Number(value.toFixed(3)))).toEqual([1, 0, 0]);
    expect(hexToOklab("000000")).toEqual([0, 0, 0]);
    const red = hexToOklab("#ff0000")!;
    expect([red[0], red[1], red[2]].map((value) => Number(value.toFixed(3)))).toEqual([0.628, 0.225, 0.126]);
    for (const bad of ["", "red", "#fff", "#12345g", "#1234567"]) expect(hexToOklab(bad)).toBeNull();
    expect(oklabDistance(hexToOklab("#1f3d2b")!, hexToOklab("#1f3d2b")!)).toBe(0);
    expect(oklabDistance(hexToOklab("#000000")!, hexToOklab("#ffffff")!)).toBeCloseTo(1, 5);
  });

  it("keeps only valid, distinct, normalised logo colours, dominant first, at most six", () => {
    expect(cleanLogoColours(["#1F3D2B", "not a colour", "1f3d2b", "#C9A24A", "#fff"])).toEqual(["#1f3d2b", "#c9a24a"]);
    expect(cleanLogoColours(["#000001", "#000002", "#000003", "#000004", "#000005", "#000006", "#000007"])).toHaveLength(6);
    expect(cleanLogoColours(undefined)).toEqual([]);
  });

  const catalog = [template("red", "#aa1f2e", "#f7c948", "#fbe0dc"), template("green", "#1d4a2c", "#c8f04e", "#f8d3e3"), template("blue", "#2140c4", "#ffd400", "#d9e8fb")];

  it("ranks the template whose own colours are the logo's first, whatever the catalog order", () => {
    for (const order of [catalog, [...catalog].reverse()]) {
      expect(rankTemplatesByColour(["#2140c4", "#ffd400"], order)[0]!.id).toBe("blue");
      expect(rankTemplatesByColour(["#aa1f2e", "#f7c948", "#fbe0dc"], order)[0]!.id).toBe("red");
    }
    expect(rankTemplatesByColour(["#2140c4", "#ffd400"], catalog)[0]!.score).toBeCloseTo(0.0, 1);
  });

  it("limits the list, is deterministic, keeps catalog order on equal scores and gives nothing for an empty palette", () => {
    const twins = [template("a", "#112233", "#445566", "#778899"), template("b", "#112233", "#445566", "#778899")];
    expect(rankTemplatesByColour(["#112233"], twins).map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(rankTemplatesByColour(["#2140c4"], catalog, 2)).toHaveLength(2);
    expect(rankTemplatesByColour(["#2140c4", "#ffd400"], catalog)).toEqual(rankTemplatesByColour(["#2140c4", "#ffd400"], catalog));
    expect(rankTemplatesByColour([], catalog)).toEqual([]);
    expect(rankTemplatesByColour(["nope"], catalog)).toEqual([]);
    expect(templateScore(["#2140c4"], template("x", "bad", "bad", "bad"))).toBeNull();
  });

  it("weighs the main colour and accent above the page colour, and the first logo colour above the later ones", () => {
    // the logo is one blue: a template with that blue as its main colour beats one that has it only as its page colour
    const onMain = template("on-main", "#2140c4", "#111111", "#eeeeee"), onPage = template("on-page", "#111111", "#eeeeee", "#2140c4");
    expect(rankTemplatesByColour(["#2140c4"], [onPage, onMain]).map((entry) => entry.id)).toEqual(["on-main", "on-page"]);
    // two-colour logo, blue dominant: the template that has the dominant blue beats the one that has only the lesser green
    const hasBlue = template("has-blue", "#2140c4", "#111111", "#eeeeee"), hasGreen = template("has-green", "#1d8a3a", "#111111", "#eeeeee");
    expect(rankTemplatesByColour(["#2140c4", "#1d8a3a"], [hasGreen, hasBlue])[0]!.id).toBe("has-blue");
    expect(rankTemplatesByColour(["#1d8a3a", "#2140c4"], [hasBlue, hasGreen])[0]!.id).toBe("has-green");
  });

  it("puts ember in the six closest candidates for a dark green and gold logo (Griffin: #1f3d2b, #c9a24a)", () => {
    // Live run: ember fits Griffin best. With this metric ember is NOT in the top three (the plain OKLab distance weighs lightness fully and
    // ember's bright accent #ffd966 and cream page #ecdcaa are lighter than the logo's gold), but it is among the six candidates the
    // decision model picks the mood from, so the flow can still offer it.
    const ranked = rankTemplatesByColour(["#1f3d2b", "#c9a24a"], siteTemplates, 6).map((entry) => entry.id);
    expect(ranked).toHaveLength(6);
    expect(new Set(ranked).size).toBe(6);
    expect(ranked).toContain("ember");
    const ember = siteTemplates.find((entry) => entry.id === "ember")!;
    expect(ember.colors).toMatchObject({ main: "#0b3b32", accent: "#ffd966", page: "#ecdcaa" });
  });
});

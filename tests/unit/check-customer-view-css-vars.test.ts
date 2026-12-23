import { describe, expect, it } from "vitest";
import { checkCssVars } from "../../scripts/css-vars-scan.mjs";

// The css-vars-defined rule of scripts/check-customer-view.mjs: every var(--name) on the customer page needs a definition.
describe("css-vars-defined rule", () => {
  it("fails when a var() has no definition and no fallback", () => {
    const result = checkCssVars([
      { file: "site.css", text: ":root { --brand: #123; }\n.price { color: var(--brand); }\n.name { font: 1em var(--fs-body); }" },
    ]);
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]).toContain("--fs-body is used without a definition");
    expect(result.problems[0]).toContain("site.css:3");
  });

  it("passes when the var() is defined in a stylesheet, a script or a renderer string", () => {
    const result = checkCssVars([
      { file: "site.css", text: ":root { --brand: #123; }\n.price { color: var(--brand); }" },
      { file: "faq.js", text: 'root.style.setProperty("--faq-shift", `${extra}px`)\n.x { color: var(--faq-shift); }' },
      { file: "site-profile-top.ts", text: '<div style="--hero-h: 40px">x</div><p style="height: var(--hero-h)"></p>' },
    ]);
    expect(result.problems).toEqual([]);
    expect(result.counts).toEqual({ used: 3, defined: 3, fallbackOnly: 0 });
  });

  it("warns, without failing, when an undefined var() only has a fallback value", () => {
    const result = checkCssVars([{ file: "site.css", text: ".gap { margin: var(--gap-x, 12px); }" }]);
    expect(result.problems).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain("--gap-x is undefined and only used with a fallback");
    expect(result.counts.fallbackOnly).toBe(1);
  });

  it("ignores var() names in comments", () => {
    const result = checkCssVars([{ file: "site.css", text: "/* var(--old-token) was removed */ .a { color: red; }" }]);
    expect(result.problems).toEqual([]);
    expect(result.counts.used).toBe(0);
  });
});

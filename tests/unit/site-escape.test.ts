import { readdirSync, readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { scanHtmlValues } from "../../scripts/site-escape-scan.mjs";

// The customer page's escape rule: owner values written into innerHTML go through SiteEscape.html (catalog-data.js).
const siteDir = new URL("../../workers/phase1-foundation/public/profile-assets/site/", import.meta.url);
// catalog.js and windows.js are allow-listed by scripts/check-customer-view.mjs until their slice lands.
const UNDER_REVIEW = new Set(["catalog.js", "windows.js"]);

const sandbox: { SiteEscape?: { html: (value: unknown) => string } } = {};
runInContext(readFileSync(new URL("catalog-data.js", siteDir), "utf8"), createContext(sandbox));

describe("SiteEscape.html", () => {
  const escape = (value: unknown) => sandbox.SiteEscape!.html(value);

  it("turns markup into text", () => {
    expect(escape('<img src=x onerror=alert(1)>')).toBe("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("escapes quotes and ampersands for quoted attributes", () => {
    expect(escape(`a"b'c&d`)).toBe("a&quot;b&#39;c&amp;d");
  });
});

describe("escaped-innerhtml scan", () => {
  it("flags a raw page value and accepts a wrapped one", () => {
    expect(scanHtmlValues("const a = `<p>${name}</p>`;").map((v: { status: string }) => v.status)).toEqual(["unescaped"]);
    expect(scanHtmlValues("const a = `<p>${SiteEscape.html(name)}</p>`;").map((v: { status: string }) => v.status)).toEqual(["escaped"]);
  });

  it("checks values inside nested HTML templates and skips the outer expression", () => {
    const values = scanHtmlValues("const a = `<ul>${items.map(item => `<li>${item}</li>`).join('')}</ul>`;");
    expect(values).toEqual([{ line: 1, expr: "item", status: "unescaped" }]);
  });

  it("leaves non-HTML templates alone", () => {
    expect(scanHtmlValues("const key = `nextap:cart:${pageId}`;")).toEqual([]);
  });

  it("finds no unescaped page values in the customer page scripts outside the allow-list", () => {
    const scripts = readdirSync(siteDir).filter((name) => name.endsWith(".js") && !UNDER_REVIEW.has(name)).sort();
    const unescaped = scripts.flatMap((name) => scanHtmlValues(readFileSync(new URL(name, siteDir), "utf8"))
      .filter((value: { status: string }) => value.status === "unescaped")
      .map((value: { line: number; expr: string }) => `${name}:${value.line} \${${value.expr}}`));
    expect(unescaped).toEqual([]);
  });
});

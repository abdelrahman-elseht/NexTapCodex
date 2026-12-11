import { readFileSync, readdirSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Script } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
import { buildSiteAssets, minifySiteFile, profileAssetsRoot } from "../../scripts/build-site-assets.mjs";

const siteDir = join(profileAssetsRoot, "site");
const topLevelSite = readdirSync(siteDir, { withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(?:js|css)$/.test(entry.name))
  .map((entry) => entry.name);
const scripts = topLevelSite.filter((name) => name.endsWith(".js"));
const stylesheets = [...topLevelSite.filter((name) => name.endsWith(".css")), "fonts/fonts.css"];
const sourceOf = (name: string) => readFileSync(join(siteDir, name));

let outputs: string[] = [];
afterEach(async () => {
  await Promise.all(outputs.map((directory) => rm(directory, { recursive: true, force: true })));
  outputs = [];
});

describe("minified site assets", () => {
  it.each(scripts)("%s parses as a classic script and keeps its Site globals", (name) => {
    const source = sourceOf(name).toString("utf8");
    const minified = minifySiteFile(name, sourceOf(name)).toString("utf8");
    expect(() => new Script(minified, { filename: name })).not.toThrow();
    const globals = [...source.matchAll(/globalThis\.(Site\w*)\s*=/g)].map((match) => match[1]);
    for (const global of globals) expect(minified).toContain(global);
  });

  it.each(scripts)("%s has no block comments after minifying", (name) => {
    expect(minifySiteFile(name, sourceOf(name)).toString("utf8")).not.toContain("/*");
  });

  it.each(stylesheets)("%s keeps every custom property defined in its source", (name) => {
    const source = sourceOf(name).toString("utf8");
    const minified = minifySiteFile(name, sourceOf(name)).toString("utf8");
    const tokens = new Set([...source.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]));
    for (const token of tokens) expect(minified).toContain(`${token}:`);
  });

  it("site.css defines custom properties, so the token check is not vacuous", () => {
    expect([...sourceOf("site.css").toString("utf8").matchAll(/(--[\w-]+)\s*:/g)].length).toBeGreaterThan(0);
  });

  it("keeps the About scroll-linked highlight timeline and animation in the minified site.css", () => {
    const minified = minifySiteFile("site.css", sourceOf("site.css")).toString("utf8");
    const rule = minified.match(/\.about-hl span\{[^}]*\}/)?.[0] ?? "";
    expect(rule).toContain("animation-timeline:--about-para");
    expect(rule).toContain("animation-name:about-fill");
    expect(rule).toContain("animation-fill-mode:forwards");
    expect(rule).not.toMatch(/animation:[^;]*--about-para/);
  });

  it("buildSiteAssets writes minified files and copies vendor files unchanged", async () => {
    const outputRoot = join(await mkdtemp(join(tmpdir(), "site-assets-build-")), "profile-assets");
    outputs.push(join(outputRoot, ".."));
    const report = await buildSiteAssets({ outputRoot });
    expect(report.length).toBe(scripts.length + stylesheets.length);
    for (const entry of report) expect(entry.minifiedBytes).toBeLessThan(entry.sourceBytes);
    const vendor = "site/assets/vendor/gold-qr-swarm.js";
    expect(await readFile(join(outputRoot, vendor))).toEqual(await readFile(join(profileAssetsRoot, vendor)));
    const written = await readFile(join(outputRoot, "site/cart.js"), "utf8");
    expect(written).toBe(minifySiteFile("cart.js", sourceOf("cart.js")).toString("utf8"));
  });
});

// Guards Help's pictures (made by scripts/help-shots.mjs): each one a topic or Help home asks for is on disk in both
// languages at the size the page reserves for it, nothing else is left there, and a step without one shows no box.
import { readFileSync, readdirSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SCREEN_PICTURES } from "@/apps/owner/help/content";
import { picture } from "@/apps/owner/help/pictures";
import { lessonShotName, promisedShots, screenShotName } from "@/apps/owner/help/pictures/names";
import { PICTURE_SIZES } from "@/apps/owner/help/pictures/record";
import { helpDocs } from "@/apps/owner/help/topics/docs";
import type { Step } from "@/apps/owner/help/types";
import { HelpTopicPage } from "@/apps/owner/screens/help/topic";

const folder = new URL("../../apps/owner/help/pictures/", import.meta.url);
const promised = [...new Set([
  ...helpDocs.flatMap(promisedShots).filter((name) => name !== undefined),
  ...Object.keys(SCREEN_PICTURES).map((screen) => screenShotName(screen as keyof typeof SCREEN_PICTURES)),
])].sort();

/** The canvas size in a WebP header (extended, lossy or lossless layout). */
function sizeOf(file: string): [number, number] {
  const bytes = readFileSync(new URL(file, folder));
  const layout = bytes.toString("latin1", 12, 16);
  if (layout === "VP8X") return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
  if (layout === "VP8 ") return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  const bits = bytes.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
}

describe("help pictures", () => {
  it("has a record and both files for every promised picture, and nothing nobody asks for", () => {
    expect(promised).toContain("catalog_catalog-publish");
    expect(Object.keys(PICTURE_SIZES).sort()).toEqual(promised);
    expect(readdirSync(folder).filter((name) => name.endsWith(".webp")).sort())
      .toEqual(promised.flatMap((name) => [`${name}.ar.webp`, `${name}.en.webp`]).sort());
    expect(promised.filter((name) => !picture(name))).toEqual([]);
  });

  it("gives steps that look the same one picture, and keeps apart the same button in different windows", () => {
    const step = (screen: string, anchor: string, kind = "tap") => ({ screen, anchor, kind }) as Step;
    const name = (...steps: Step[]) => lessonShotName(steps, steps.length - 1);
    expect(name(step("catalog", "nav.pages"))).toBe(name(step("loyalty", "nav.pages")));
    const done = (window: string) => name(step("pages", window, "see"), step("pages", "editor.done"));
    expect(done("page.faq")).toBe(done("page.gallery"));
    const fields = (window: string) => name(step("pages", window, "see"), step("pages", "editor.fields", "see"));
    expect(fields("page.faq")).not.toBe(fields("page.gallery"));
  });

  it("records each file's real width and height, so the page keeps its place while it loads", () => {
    const wrong = promised.flatMap((name) => ["en", "ar"].map((locale) => `${name}.${locale}.webp`)
      .filter((file) => sizeOf(file).join("x") !== PICTURE_SIZES[name]!.join("x")));
    expect(wrong).toEqual([]);
  });

  it.each([["sold-out", true], ["install", false]] as const)("shows a picture box on the first step of %s only if there is a picture", (id, pictured) => {
    const doc = helpDocs.find((one) => one.id === id)!;
    const html = renderToStaticMarkup(createElement(HelpTopicPage, { doc, related: undefined, locale: "en", base: "/help", onBack: () => {}, headingRef: () => {} }));
    expect(html.includes("data-help-shot")).toBe(pictured);
    expect(html.includes("<img")).toBe(pictured);
    expect(html.includes("bg-muted p-2.5")).toBe(pictured);
  });
});

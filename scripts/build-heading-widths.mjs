// Owns how wide each letter of the guest page's heading faces is, measured once in Chromium and written to
// workers/phase1-foundation/src/profile-ui/site/heading-widths-data.ts, so the page's big names and titles get their size when the page
// is published (heading-fit.ts) and no phone ever measures them. Run it after a template or a heading face is added or changed:
//   node scripts/build-heading-widths.mjs [path to a Chromium]
// Excludes the sizing itself (heading-fit.ts). One character of a table is one width in fiftieths of the font size: its
// code minus 33, with ? left out, because a run of them reads as broken text to scripts/check-encoding.mjs.
/* global document, getComputedStyle */
import { readFileSync, writeFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

const worker = resolve("workers/phase1-foundation");
const bundle = await build({ stdin: { contents: `export { siteTemplates } from "./src/domain/site-templates"; export { siteTemplateMarkup } from "./src/profile-ui/site/site-template";`, resolveDir: worker, loader: "ts" },
  bundle: true, format: "esm", write: false });
const { siteTemplates, siteTemplateMarkup } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].contents).toString("base64")}`);
const types = { ".css": "text/css", ".woff2": "font/woff2" };
const browser = await chromium.launch({ ...(process.argv[2] ? { executablePath: process.argv[2] } : {}), args: ["--no-sandbox"] });
const page = await browser.newPage();
let html = "";
await page.route("**/*", (route) => {
  const path = new URL(route.request().url()).pathname;
  if (path === "/") return route.fulfill({ contentType: "text/html", body: html });
  try { return route.fulfill({ contentType: types[extname(path)] ?? "application/octet-stream", body: readFileSync(resolve(worker, "public", `.${path}`)) }); } catch { return route.fulfill({ status: 404, body: "" }); }
});

const tables = [], tableOf = (text) => { const at = tables.indexOf(text); return at < 0 ? tables.push(text) - 1 : at; };
const faces = {};
for (const template of siteTemplates) {
  faces[template.id] = {};
  for (const language of ["en", "ar"]) {
    const markup = siteTemplateMarkup(template.id, language), site = "/profile-assets/site";
    const sheets = language === "ar" ? [`${site}/site.css`, `${site}/site-rtl.css`] : markup.ownFonts ? [`${site}/site.css`] : [`${site}/fonts/fonts.css`, `${site}/site.css`];
    html = `<!DOCTYPE html><html lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}"><head>${sheets.map((href) => `<link rel="stylesheet" href="${href}">`).join("")}${markup.fontStyle}${markup.style}</head>`
      + '<body><h1 class="site-hero-name pop-sb">Aa ابج</h1><p class="footer-word"><svg><text>Aa ابج</text></svg></p></body></html>';
    await page.goto("http://widths.test/");
    const [name, footer] = await page.evaluate(async () => {
      const canvas = document.createElement("canvas").getContext("2d");
      const measured = [];
      for (const element of [document.querySelector("h1"), document.querySelector("text")]) {
        const { fontFamily, fontWeight } = getComputedStyle(element);
        canvas.font = `${fontWeight} 100px ${fontFamily}`;
        await document.fonts.load(canvas.font, "Aaابج");
        const ink = (text) => canvas.measureText(text).width / 2, code = (width) => { const at = Math.max(0, Math.min(92, Math.round(width))); return String.fromCharCode(33 + at + (at < 30 ? 0 : 1)); };
        const width = (text) => code(ink(text)), latin = Array.from({ length: 95 }, (_, i) => width(String.fromCharCode(32 + i))).join("");
        // A letter's width as it stands first, in the middle or last in joined letters, taken from its neighbours ب: every joined run has one
        // first and one last letter, so how the pair بب is shared between the two does not matter.
        const last = ink("بب") / 2, first = ink("بب") - last, ends = "اآأإدذرزوؤةىءلا";
        const letters = [...Array.from({ length: 42 }, (_, i) => String.fromCharCode(0x621 + i)), "لا"];
        const arabic = letters.map((letter) => width(letter) + (ends.includes(letter) ? width(letter).repeat(2) : code(ink(`${letter}ب`) - last) + code(ink(`ب${letter}ب`) - first - last))
          + (letter === "ء" ? width(letter) : code(ink(`ب${letter}`) - first))).join("");
        const digits = Array.from({ length: 10 }, (_, i) => width(String.fromCharCode(0x660 + i))).join("");
        measured.push(document.dir === "rtl" ? latin + arabic + digits : latin);
      }
      return measured;
    });
    faces[template.id][language] = [tableOf(name), tableOf(footer)];
  }
}
await browser.close();
const lines = Object.entries(faces).map(([id, { en, ar }]) => `  ${id}: { en: [${en.join(", ")}], ar: [${ar.join(", ")}] },`);
writeFileSync(resolve(worker, "src/profile-ui/site/heading-widths-data.ts"), [
  "// Data only, written by scripts/build-heading-widths.mjs (do not edit): how wide each letter of every guest template's heading faces is.",
  "// A table is ASCII 32 to 126, then on an Arabic page U+0621 to U+064A and لا in four forms each (alone, first, middle, last) and the digits ٠ to ٩.",
  `export const headingWidthTables = ${JSON.stringify(tables, null, 2)};`,
  "/** Per template and page language: the table of its big name and section titles, then of its footer word. */",
  "export const headingFaces: Record<string, Record<\"en\" | \"ar\", [title: number, footer: number]>> = {", ...lines, "};", "",
].join("\n"));
process.stdout.write(`${tables.length} tables for ${siteTemplates.length} templates\n`);

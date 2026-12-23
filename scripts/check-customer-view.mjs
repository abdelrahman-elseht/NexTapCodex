// Ownership: static guard for the customer view (/local/preview/site), the bound prototype page served from
// workers/phase1-foundation/public/profile-assets/site and rendered by src/profile-ui/site. Checks inline images,
// Brotli budgets, image caps, font families, asset paths, stylesheet loading and the protected prototype hash.
// Excludes browser behaviour (tests/e2e/customer-view.spec.ts) and the renderer's markup logic. Run via `npm run check:customer-view`.
// Budgets, known violations and the prototype hash live in customer-view-baseline.json next to this file.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync } from "node:zlib";
import { scanHtmlValues } from "./site-escape-scan.mjs";
import { checkCssVars } from "./css-vars-scan.mjs";
import { minifySiteFile } from "./build-site-assets.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const baseline = JSON.parse(readFileSync(join(root, "scripts/customer-view-baseline.json"), "utf8"));
const siteDir = join(root, "workers/phase1-foundation/public/profile-assets/site");
const assetRoot = join(root, "workers/phase1-foundation/public/profile-assets");
const rendererDir = join(root, "workers/phase1-foundation/src/profile-ui/site");

const listFiles = (dir, pattern) => readdirSync(dir).filter((name) => pattern.test(name)).map((name) => join(dir, name));
const rel = (file) => relative(siteDir, file).split(sep).join("/");
const text = (file) => readFileSync(file, "utf8");
const stripComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "");

// Top-level site CSS and JS are budgeted; fonts/fonts.css is a stylesheet too, so its families and paths are checked.
const siteCode = listFiles(siteDir, /\.(?:css|js)$/);
const allCode = [...siteCode, join(siteDir, "fonts/fonts.css")];
const notes = [];
const results = [];
const rule = (id, why, check) => {
  let problems;
  try { problems = check() || []; } catch (error) { problems = [`rule crashed: ${error.message}`]; }
  results.push({ id, why, problems });
};

rule("no-inline-images", "Images embedded as base64 doubled app.js (22 kB to 76 kB compressed) and could not be cached. Save the image under assets/ and reference the file.", () =>
  allCode.flatMap((file) => [...text(file).matchAll(/data:image\/(?:avif|webp|png|jpe?g|gif);base64,[A-Za-z0-9+/=]{200,}/g)]
    .map((match) => `${rel(file)}: inline ${match[0].length}-char base64 image`)));

rule("size-budget", "The page got heavy: every site script and stylesheet has a minified Brotli budget (minified size + 2%). The minified bytes are what customers download (scripts/build-site-assets.mjs). Raise a budget only with the owner's OK.", () => {
  const budgets = baseline.brotliBudget;
  const problems = siteCode.flatMap((file) => {
    const name = rel(file);
    const source = readFileSync(file);
    const minified = minifySiteFile(name, source);
    const size = brotliCompressSync(minified).length;
    notes.push(`size-budget: ${name} source ${brotliCompressSync(source).length} B Brotli, minified ${size} B Brotli (${minified.length} B raw)`);
    if (!(name in budgets)) return [`${name}: no Brotli budget in customer-view-baseline.json`];
    return size > budgets[name] ? [`${name}: ${size} B minified Brotli, budget ${budgets[name]} B`] : [];
  });
  for (const name of Object.keys(budgets)) if (!siteCode.some((file) => rel(file) === name)) problems.push(`${name}: budgeted file is missing`);
  return problems;
});

rule("minify-keeps-ios-fixes", "The CSS minifier once rewrote translate3d() to a 2D translate() and dropped -webkit-backdrop-filter, which undid iOS Safari fixes: the offer card text vanished while the row was swiped (Dec 11). The minified CSS must keep every 3D transform and every -webkit- property of the source.", () =>
  siteCode.filter((file) => file.endsWith(".css")).flatMap((file) => {
    const name = rel(file);
    const source = stripComments(text(file));
    const minified = minifySiteFile(name, readFileSync(file)).toString("utf8");
    const count = (css, pattern) => (css.match(pattern) || []).length;
    return [[/translate3d\(|translateZ\(/g, "3D transforms"], [/-webkit-[a-z-]+\s*:/g, "-webkit- properties"]]
      .filter(([pattern]) => count(minified, pattern) < count(source, pattern))
      .map(([pattern, what]) => `${name}: minified CSS has ${count(minified, pattern)} ${what}, source has ${count(source, pattern)}`);
  }));

rule("image-budget", "An 80 kB AVIF shipped on the prototype: site images are 16 kB max, at most 3, listed in the baseline, may be up to 25 kB (the largest photo spot cap in media-slots.ts), none above 25 kB. The list grows only with the owner's OK.", () => {
  const assetsDir = join(siteDir, "assets");
  const known = new Set(baseline.knownViolations.images);
  // Link-preview twins (<photo>-share.jpg) are read by WhatsApp and other apps from og:image, never loaded by the page,
  // so they have their own cap (baseline.imageCap.shareBytes) and are not page images.
  const shareTwin = /-share\.jpg$/;
  const shareProblems = readdirSync(assetsDir).filter((name) => shareTwin.test(name))
    .map((name) => [`assets/${name}`, statSync(join(assetsDir, name)).size])
    .filter(([, size]) => size > baseline.imageCap.shareBytes)
    .map(([name, size]) => `${name}: ${size} B, above the ${baseline.imageCap.shareBytes} B link-preview cap`);
  const images = readdirSync(assetsDir).filter((name) => /\.(?:avif|webp|png|jpe?g)$/i.test(name) && !shareTwin.test(name))
    .map((name) => [`assets/${name}`, statSync(join(assetsDir, name)).size]);
  const problems = shareProblems.concat(images.flatMap(([name, size]) => {
    // The hard cap holds for listed images too.
    if (size > baseline.imageCap.hardBytes) return [`${name}: ${size} B, above the ${baseline.imageCap.hardBytes} B hard cap`];
    if (known.has(name)) return [];
    if (size > baseline.imageCap.bytes) return [`${name}: ${size} B, above the ${baseline.imageCap.bytes} B cap (not in knownViolations)`];
    return [];
  }));
  const between = images.filter(([, size]) => size > baseline.imageCap.bytes && size <= baseline.imageCap.hardBytes);
  if (between.length > baseline.imageCap.maxBetween) problems.push(`${between.length} images between ${baseline.imageCap.bytes} and ${baseline.imageCap.hardBytes} B (max ${baseline.imageCap.maxBetween})`);
  for (const name of known) if (!images.some(([image]) => image === name)) notes.push(`knownViolations lists ${name}, which no longer exists; remove it from the baseline`);
  return problems;
});

// Families are read from font-family declarations (unquoted or quoted, comma lists) and quoted names in font shorthands.
const GENERIC = new Set(["sans-serif", "serif", "monospace", "system-ui", "cursive", "fantasy", "inherit", "initial", "unset", "revert"]);
function fontNames(source) {
  const names = [];
  const clean = stripComments(source);
  for (const match of clean.matchAll(/font-family\s*:\s*([^;{}]+)/g)) {
    for (const part of match[1].split(",")) {
      const name = part.trim().replace(/^['"]|['"]$/g, "").trim();
      if (name && !GENERIC.has(name.toLowerCase()) && !/^var\(|^\$\{/.test(name)) names.push(name);
    }
  }
  for (const match of clean.matchAll(/\bfont\s*:\s*[^;{}]*?((?:['"][^'"]+['"]\s*,?\s*)+)/g)) {
    for (const quoted of match[1].matchAll(/['"]([^'"]+)['"]/g)) names.push(quoted[1]);
  }
  return names;
}

rule("allowed-font-families", "Font sprawl: only Poppins (display), Open Sans (body), Tajawal (Arabic) and monospace fallbacks. Known extras are listed in the baseline and may not grow.", () => {
  const allowed = new Set(baseline.fontFamilies.map((name) => name.toLowerCase()));
  const known = new Set(baseline.knownViolations.fontFamilies.map((name) => name.toLowerCase()));
  return [...new Set(allCode.flatMap((file) => fontNames(text(file))
    .filter((name) => !allowed.has(name.toLowerCase()) && !known.has(name.toLowerCase()))
    .map((name) => `${rel(file)}: font family "${name}" is not allowed`)))];
});

rule("asset-paths-resolve", "Icons and fonts 404 when a url() or asset path points at a file that was renamed or never copied.", () => {
  const problems = [];
  for (const file of allCode) {
    const source = stripComments(text(file));
    const refs = new Set();
    for (const match of source.matchAll(/url\(\s*(["']?)([^"')]+)\1\s*\)/g)) refs.add(match[2].trim());
    for (const match of source.matchAll(/["'`](?:\/profile-assets\/|assets\/)[\w./-]+\.(?:avif|webp|png|jpe?g|svg|woff2|css|js)["'`]/g)) refs.add(match[0].slice(1, -1));
    for (const ref of refs) {
      if (!ref || /^(?:data:|https?:|#|mailto:|tel:|javascript:)/.test(ref) || ref.includes("${")) continue;
      const clean = ref.split(/[?#]/)[0];
      if (clean.startsWith("/") && !clean.startsWith("/profile-assets/")) continue;
      const target = clean.startsWith("/") ? join(assetRoot, clean.slice("/profile-assets/".length)) : join(dirname(file), clean);
      if (!existsSync(target)) problems.push(`${rel(file)}: ${ref} does not exist`);
    }
  }
  return [...new Set(problems)];
});

rule("stylesheet-blocks-page", "app.css loaded async once left an unstyled page and a tab bar measured without CSS. The site stylesheet stays a plain <link> in the rendered head.", () => {
  const problems = [];
  const shell = listFiles(rendererDir, /\.ts$/).map((file) => [relative(root, file).split(sep).join("/"), text(file)]);
  for (const [name, source] of shell) {
    for (const match of source.matchAll(/<link\b[^>]*>/g)) {
      const tag = match[0];
      if (/\.css\b/.test(tag) && /\bonload\s*=|media\s*=\s*["']print["']/.test(tag)) problems.push(`${name}: ${tag.slice(0, 100)} loads a stylesheet without blocking; keep it a plain stylesheet`);
    }
  }
  const renderer = shell.find(([name]) => name.endsWith("/render-site-page.ts"));
  if (!renderer || !renderer[1].includes('<link rel="stylesheet" href="${siteAssetBase}/site.css">')) problems.push("render-site-page.ts: plain <link rel=\"stylesheet\"> for site.css is missing");
  return problems;
});

rule("prototype-unchanged", "The owner's prototype index.html is the design and motion ground truth and must never change.", () => {
  const { path, sha256 } = baseline.prototype;
  if (!existsSync(path)) { notes.push(`prototype hash skipped: ${path} is absent (CI)`); return []; }
  const now = createHash("sha256").update(readFileSync(path)).digest("hex");
  return now === sha256 ? [] : [`${path} changed (sha256 ${now.slice(0, 12)})`];
});

rule("escaped-innerhtml", "Owner data written into innerHTML without escaping lets a product name like <img onerror> run script on every customer's phone. Wrap each value in SiteEscape.html(); fixed copy and numbers may stay bare.", () => {
  const problems = [];
  let values = 0;
  for (const file of siteCode.filter((name) => name.endsWith(".js"))) {
    for (const value of scanHtmlValues(text(file))) {
      values++;
      if (value.status !== "unescaped") continue;
      problems.push(`${rel(file)}:${value.line}: \${${value.expr}} is written into HTML without SiteEscape.html()`);
    }
  }
  notes.push(`escaped-innerhtml: ${values} HTML values checked`);
  return problems;
});

rule("css-vars-defined", "A var(--name) with no definition silently falls back to the browser default: an undefined --fs-body rendered option names in Times New Roman. Define the token, or give the var() a fallback value.", () => {
  const sourceFiles = [...siteCode, join(siteDir, "fonts/fonts.css"), ...listFiles(rendererDir, /\.ts$/)];
  const sources = sourceFiles.map((file) => ({ file: relative(root, file).split(sep).join("/"), text: text(file) }));
  const { problems, warnings, counts } = checkCssVars(sources);
  for (const warning of warnings) notes.push(`css-vars-defined warning: ${warning}`);
  notes.push(`css-vars-defined: ${counts.used} names used, ${counts.defined} defined, ${counts.fallbackOnly} fallback-only (warnings)`);
  return problems;
});

let failed = 0;
for (const result of results) {
  if (result.problems.length) failed++;
  console.log(`${result.problems.length ? "FAIL" : "pass"}  ${result.id}`);
  for (const problem of result.problems) console.log(`      - ${problem}`);
  if (result.problems.length) console.log(`      why: ${result.why}`);
}
for (const note of notes) console.log(`note  ${note}`);
console.log(`\n${results.length - failed}/${results.length} customer-view rules pass (${siteDir})`);
process.exit(failed ? 1 : 0);

import { DatabaseSync } from "node:sqlite";
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import { contactFileResponse } from "../workers/phase1-foundation/src/domain/contact.ts";
import { renderSitePage } from "../workers/phase1-foundation/src/profile-ui/site/render-site-page.ts";
import { plainSiteAssetHtml } from "../workers/phase1-foundation/src/domain/publication-site-assets.ts";
import { pageVersionOf } from "../workers/phase1-foundation/src/profile-ui/site/site-version.ts";
import { locateD1File, readR2Object, requireIntegrity, sha256, withLocalBindings } from "./local-backup.mjs";
import { buildSiteAssets, siteScriptTarget } from "./build-site-assets.mjs";
import { generateHeadersFile } from "./public-cache-policy.mjs";

const hashPattern = /^[a-f0-9]{64}$/;

// Every asset the profile HTML loads is fingerprinted so the public service worker can cache it for offline use.
const fingerprintedProfileAssets = ["profile-cart-routing.js"];

async function profileAssetNames(assetsRoot) {
  const names = [];
  const sources = [...fingerprintedProfileAssets];
  const site = join(assetsRoot, "site");
  async function collectSite(directory, prefix = "site/") {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await collectSite(path, `${prefix}${entry.name}/`);
      else if (entry.isFile() && /\.(?:css|js|woff2|png|jpe?g|webp|avif|svg)$/.test(entry.name)) sources.push(`${prefix}${entry.name}`);
    }
  }
  await collectSite(site).catch((error) => error.code === "ENOENT" ? undefined : Promise.reject(error));
  const contents = new Map(await Promise.all(sources.map(async (source) => [source, await readFile(join(assetsRoot, source))])));
  const namesBySource = new Map();
  for (const source of sources) {
    const extension = source.split(".").at(-1);
    const bytes = contents.get(source);
    const name = `${source.slice(0, -extension.length - 1)}.${sha256(bytes).slice(0, 16)}.${extension}`;
    namesBySource.set(source, name);
    names.push({ source, name, bytes });
  }
  for (const asset of names) {
    if (!asset.source.startsWith("site/") || !asset.source.endsWith(".css")) continue;
    let css = asset.bytes.toString("utf8");
    for (const [source, name] of namesBySource) css = css.replaceAll(`/profile-assets/${source})`, `/profile-assets/${name})`);
    asset.bytes = Buffer.from(css, "utf8");
    const extension = "css";
    asset.name = `${asset.source.slice(0, -extension.length - 1)}.${sha256(asset.bytes).slice(0, 16)}.${extension}`;
  }
  return names;
}

// Pages load the profile stylesheet and component assets as one bundle each; these match the renderer's tags.
const profileStylesheetPattern = /<link rel="stylesheet" href="\/profile-assets\/(site\/[^"]+\.css)">/g;
const profileComponentScriptPattern = /<script src="\/profile-assets\/(site\/[^"]+\.js)" defer><\/script>/g;
const relativeCssUrlPattern = /url\(\s*(["']?)(?![a-zA-Z][a-zA-Z0-9+.-]*:|\/|#)([^"')\s]+)\1\s*\)/g;

function absoluteCssUrls(css, source) {
  const directory = posix.dirname(source);
  return css.replace(relativeCssUrlPattern, (_, quote, reference) => {
    const resolved = posix.normalize(posix.join(directory, reference));
    if (resolved.startsWith("..")) fail(`Profile asset ${source} references outside the asset root`);
    return `url(${quote}/profile-assets/${resolved}${quote})`;
  });
}

function replaceFirstOnly(html, pattern, replacement) {
  let replaced = false;
  return html.replace(pattern, () => {
    const result = replaced ? "" : replacement;
    replaced = true;
    return result;
  });
}

async function bundleProfileAssets(html, bundles, assetsRoot) {
  // The prototype renderer loads its individual scripts in strict document order; static export fingerprints them separately.
  if (html.includes('href="/profile-assets/site/site.css"')) return html;
  const stylesheets = [...html.matchAll(profileStylesheetPattern)].map((match) => match[1]);
  const scripts = [...html.matchAll(profileComponentScriptPattern)].map((match) => match[1]);
  if (stylesheets.length === 0) fail("Profile HTML has no stylesheet to bundle");
  const cssSources = [];
  for (const source of stylesheets) {
    cssSources.push(absoluteCssUrls(await readFile(join(assetsRoot, source), "utf8"), source));
  }
  const css = (await transform(cssSources.join("\n"), { loader: "css", minify: true })).code;
  const cssName = `bundles/${sha256(Buffer.from(css)).slice(0, 16)}.css`;
  bundles.set(cssName, Buffer.from(css));
  let bundled = replaceFirstOnly(html, profileStylesheetPattern, `<link rel="stylesheet" href="/profile-assets/${cssName}">`);
  if (scripts.length > 0) {
    const jsSources = [];
    for (const source of scripts) {
      jsSources.push(`;(()=>{\n${await readFile(join(assetsRoot, source), "utf8")}\n})();`);
    }
    const js = (await transform(jsSources.join("\n"), { loader: "js", minify: true, target: siteScriptTarget })).code;
    const jsName = `bundles/${sha256(Buffer.from(js)).slice(0, 16)}.js`;
    bundles.set(jsName, Buffer.from(js));
    bundled = replaceFirstOnly(bundled, profileComponentScriptPattern, `<script src="/profile-assets/${jsName}" defer></script>`);
  }
  return bundled;
}

async function copyProfileAssets(output, fingerprinted, bundles, assetsRoot) {
  const destination = join(output, "profile-assets");
  await cp(assetsRoot, destination, { recursive: true });
  for (const { source, name, bytes: fingerprintedBytes } of fingerprinted) {
    const sourcePath = join(destination, source);
    const bytes = fingerprintedBytes ?? await readFile(sourcePath);
    await writeFileOnce(join(destination, name), bytes);
    if (!source.startsWith("site/")) await rm(sourcePath);
  }
  await mkdir(join(destination, "bundles"), { recursive: true });
  for (const [name, bytes] of bundles) await writeFileOnce(join(destination, name), bytes);
  await cp(fileURLToPath(new URL("../workers/phase1-foundation/public/sw.js", import.meta.url)), join(output, "sw.js"));
}

function fingerprintProfileReferences(html, fingerprinted) {
  return fingerprinted.reduce((result, { source, name }) =>
    result.replaceAll(`/profile-assets/${source}"`, `/profile-assets/${name}"`), html);
}

// lazy-loader.js fetches its groups' files by plain name after first paint. The page gets a JSON list from each of those
// names to its fingerprinted copy, so they load under long-cached names (and the cart's shared script, whose plain copy is
// removed below, still loads). A file is on the list when the loader's own source names it, or stamps.js (the films it loads),
// when cart.js or menu-times-view.js asks for it by name (order-ready.js, receipt.js, menu-times-window.js), or when group-cart.js
// names its whole path (group-after.js).
async function lazyAssetMap(html, fingerprinted, assetsRoot) {
  if (!html.includes('/profile-assets/site/lazy-loader.')) return html;
  const loader = (await Promise.all(["lazy-loader.js", "stamps.js"].map((name) => readFile(join(assetsRoot, "site", name), "utf8")))).join("\n");
  // the gift PIN's files too: order-ready.js names pin-ask.js by its whole path, and it and pin-card.js ask for pin-kit.js by name
  const [cart, group, times] = await Promise.all([["cart.js", "pin-ask.js", "pin-card.js"], ["group-cart.js", "order-ready.js"], ["menu-times-view.js"]]
    .map(async (names) => (await Promise.all(names.map((name) => readFile(join(assetsRoot, "site", name), "utf8")))).join("\n")));
  const named = ({ source }) => {
    if (!source.startsWith("site/")) return loader.includes(`/profile-assets/${source}`);
    const file = source.slice("site/".length);
    if (file.includes("/")) return false;
    if (file.endsWith(".css")) return loader.includes(file);
    const stem = file.slice(0, -3);   // the minified loader quotes names with " and the source with '
    return file.endsWith(".js") && (loader.includes(`'${stem}'`) || loader.includes(`"${stem}"`) || new RegExp(`(?<!\\.\\w+)\\(["']${stem}["'][,)]`).test(cart + times) || group.includes(`/profile-assets/${source}`));
  };
  const map = Object.fromEntries(fingerprinted.filter(named)
    .map(({ source, name }) => [`/profile-assets/${source}`, `/profile-assets/${name}`]));
  const json = JSON.stringify(map).replaceAll("<", "\\u003c");
  const end = html.lastIndexOf("</body>");
  if (end < 0) fail("Profile HTML has no closing body tag for the asset list");
  return `${html.slice(0, end)}<script type="application/json" id="nextap-asset-map">${json}</script>\n${html.slice(end)}`;
}

function fail(message) {
  throw new Error(message);
}

function isWithin(parent, child) {
  const path = relative(parent, child);
  return !path || (!isAbsolute(path) && path !== ".." && !path.startsWith(`..${sep}`));
}

function parseManifest(publication) {
  if (!publication.manifest_key || !publication.manifest_sha256 || !Number.isSafeInteger(publication.manifest_bytes)) {
    fail(`Publication ${publication.id} has no verifiable manifest reference`);
  }
  if (!hashPattern.test(publication.manifest_sha256)) fail(`Publication ${publication.id} has an invalid manifest hash`);
  let manifest;
  try {
    manifest = JSON.parse(publication.manifest_json);
  } catch {
    fail(`Publication ${publication.id} has invalid manifest JSON`);
  }
  if (manifest.schemaVersion !== 1 || manifest.publicationId !== publication.id
    || manifest.businessId !== publication.business_id || manifest.pageId !== publication.page_id
    || manifest.version !== publication.version || !Array.isArray(manifest.artifacts) || !Array.isArray(manifest.media)) {
    fail(`Publication ${publication.id} manifest identity or schema is invalid`);
  }
  return manifest;
}

function validateObjectReference(reference, label) {
  if (!reference || typeof reference.key !== "string" || !reference.key || !hashPattern.test(reference.sha256)
    || !Number.isSafeInteger(reference.byteLength) || reference.byteLength < 0) {
    fail(`Publication contains an invalid ${label} reference`);
  }
}

async function bytesForObject(env, bucket, reference) {
  return (await readR2Object(env, { bucket, key: reference.key, byteLength: reference.byteLength, sha256: reference.sha256 })).bytes;
}

function cleanSlug(slug) {
  if (typeof slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) fail(`Unsafe public slug ${slug}`);
  return slug;
}

function cleanToken(token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(token)) fail("Invalid active card token");
  return token;
}

function writeFileOnce(path, bytes) {
  return writeFile(path, bytes, { flag: "wx", mode: 0o644 });
}

export function activePages(db) {
  return db.prepare(`SELECT p.id AS page_id, p.business_id, p.slug, p.availability_state,
      p.deleted_at, p.published_publication_id, b.status AS business_status, b.plan_tier,
      pub.id, pub.page_id AS publication_page_id, pub.business_id AS publication_business_id,
      pub.version, pub.snapshot_json, pub.html_key, pub.html_bytes, pub.html_sha256, pub.manifest_json,
      pub.manifest_key, pub.manifest_sha256, pub.manifest_bytes, pub.catalog_revision
    FROM business_pages p
    JOIN businesses b ON b.id = p.business_id
    JOIN page_publications pub ON pub.id = p.published_publication_id
    WHERE p.published_publication_id IS NOT NULL AND p.deleted_at IS NULL
      AND p.availability_state = 'available' AND p.archived_at IS NULL AND b.status = 'active'
    ORDER BY p.id`).all();
}

function pageSlugs(db, page) {
  const entries = db.prepare("SELECT slug, kind FROM slug_registry WHERE page_id = ? ORDER BY kind, slug").all(page.page_id);
  const canonical = entries.filter(({ kind }) => kind === "canonical");
  if (canonical.length !== 1) fail(`Page ${page.page_id} must have exactly one canonical slug`);
  const slugs = [...new Set([cleanSlug(page.slug), ...entries.map(({ slug }) => cleanSlug(slug))])];
  return { canonical: cleanSlug(canonical[0].slug), slugs };
}

async function exportPage(db, env, page, output, fingerprintedAssets, bundles, assetsRoot) {
  if (page.publication_page_id !== page.page_id || page.publication_business_id !== page.business_id) {
    fail(`Active publication ${page.id} does not match its page pointer`);
  }
  const manifest = parseManifest(page);
  if (page.plan_tier === "T1" && (page.catalog_revision !== 0 || manifest.catalog)) {
    fail(`Tier 1 publication ${page.id} contains catalog output`);
  }
  let snapshot;
  try {
    snapshot = JSON.parse(page.snapshot_json);
  } catch {
    fail(`Publication snapshot is invalid for ${page.id}`);
  }
  const manifestBytes = Buffer.from(page.manifest_json, "utf8");
  const manifestReference = { key: page.manifest_key, byteLength: page.manifest_bytes, sha256: page.manifest_sha256 };
  validateObjectReference(manifestReference, "manifest");
  requireIntegrity(manifestBytes, manifestReference, `manifest ${page.id}`);
  const storedManifest = await bytesForObject(env, "PUBLIC_OUTPUT", manifestReference);
  if (!Buffer.from(storedManifest).equals(manifestBytes)) fail(`Stored manifest bytes differ for publication ${page.id}`);

  const artifacts = new Map();
  for (const artifact of manifest.artifacts) {
    validateObjectReference(artifact, "artifact");
    if (typeof artifact.contentType !== "string" || artifacts.has(artifact.key)) fail(`Invalid or duplicate artifact in ${page.id}`);
    const bytes = await bytesForObject(env, "PUBLIC_OUTPUT", artifact);
    artifacts.set(artifact.key, { ...artifact, bytes });
  }
  const html = artifacts.get(page.html_key);
  if (!html || html.byteLength !== page.html_bytes || html.sha256 !== page.html_sha256 || !html.contentType.startsWith("text/html")) {
    fail(`Active HTML does not match the publication row for ${page.id}`);
  }
  const { canonical, slugs } = pageSlugs(db, page);
  const rendererProfile = {
    ...snapshot.profile,
    mediaBasePath: "/media",
  };
  // Publication names site files by content hash (publication-site-assets.ts); the export compares with the renderer's
  // plain names and gives the files its own hashed names from its minified build below.
  const storedHtml = plainSiteAssetHtml(Buffer.from(html.bytes).toString("utf8"));
  // A page published with a menu version (site-version.ts) is rendered with one here, and its `v` file is exported beside it.
  const menuVersion = pageVersionOf(storedHtml);
  const expectedHtml = Buffer.from(renderSitePage(rendererProfile, { catalog: snapshot.catalog ?? null, version: menuVersion !== null }));
  if (!expectedHtml.equals(Buffer.from(storedHtml))) {
    fail(`Active profile artifact differs from the shared renderer for ${page.id}`);
  }
  const bundledHtml = await bundleProfileAssets(storedHtml, bundles, assetsRoot);
  const exportedHtml = Buffer.from(await lazyAssetMap(fingerprintProfileReferences(bundledHtml, fingerprintedAssets), fingerprintedAssets, assetsRoot));
  for (const slug of slugs) {
    const pageDirectory = join(output, "b", slug);
    await mkdir(pageDirectory, { recursive: true });
    await writeFileOnce(join(pageDirectory, "index.html"), exportedHtml);
    if (menuVersion) await writeFileOnce(join(pageDirectory, "v"), menuVersion);
  }
  const contactResponse = contactFileResponse(snapshot.profile?.contact
    ? { name: snapshot.profile.businessName, ...snapshot.profile.contact }
    : null);
  if (contactResponse.status !== 200) fail(`Publication ${page.id} has no usable public contact card`);
  const contactBody = Buffer.from(await contactResponse.arrayBuffer());
  for (const slug of slugs) {
    await writeFileOnce(join(output, "b", slug, "contact.vcf"), contactBody);
  }

  const catalog = manifest.catalog;
  if (catalog) {
    validateObjectReference(catalog, "catalog");
    if (!Number.isSafeInteger(catalog.revision) || catalog.revision !== page.catalog_revision
      || catalog.contentType !== "application/json") fail(`Catalog generation does not match publication ${page.id}`);
    const snapshot = await bytesForObject(env, "PUBLIC_OUTPUT", catalog);
    let catalogValue;
    let storedSnapshot;
    try {
      catalogValue = JSON.parse(Buffer.from(snapshot).toString("utf8"));
      storedSnapshot = JSON.parse(db.prepare(`SELECT snapshot_json FROM catalog_publications
        WHERE page_id = ? AND revision = ?`).get(page.page_id, catalog.revision)?.snapshot_json ?? "null");
    } catch {
      fail(`Catalog generation is invalid for publication ${page.id}`);
    }
    if (!storedSnapshot || catalogValue.pageId !== page.page_id || catalogValue.revision !== catalog.revision
      || JSON.stringify(catalogValue.categories) !== JSON.stringify(storedSnapshot.categories)
      || JSON.stringify(catalogValue.products) !== JSON.stringify(storedSnapshot.products)
      || JSON.stringify(catalogValue.tracking ?? { actions: [], productIds: [] })
        !== JSON.stringify(storedSnapshot.tracking ?? { actions: [], productIds: [] })) {
      fail(`Catalog artifact does not match its immutable D1 generation for ${page.id}`);
    }
    const catalogSha = sha256(snapshot);
    const encodedPageId = encodeURIComponent(page.page_id);
    const stableArtifactKey = `catalogs/${encodedPageId}/${catalogSha}.json`;
    const catalogDirectory = join(output, "catalogs", encodedPageId);
    await mkdir(catalogDirectory, { recursive: true });
    await writeFileOnce(join(catalogDirectory, `${catalogSha}.json`), snapshot);
    const currentReference = Buffer.from(JSON.stringify({
      pageId: page.page_id,
      revision: catalog.revision,
      artifactKey: stableArtifactKey,
      sha256: catalogSha,
      byteLength: snapshot.byteLength,
    }));
    await writeFileOnce(join(catalogDirectory, "current.json"), currentReference);
    const catalogPath = join(output, "b", canonical, "catalog.json");
    await writeFileOnce(catalogPath, snapshot);
    for (const slug of slugs.filter((entry) => entry !== canonical)) {
      await writeFileOnce(join(output, "b", slug, "catalog.json"), snapshot);
    }
  } else if (page.catalog_revision !== 0) {
    fail(`Publication ${page.id} has a catalog revision but no catalog artifact`);
  }

  for (const media of manifest.media) {
    validateObjectReference(media, "media");
    if (typeof media.id !== "string" || !/^[A-Za-z0-9_%.-]{1,500}$/.test(media.id)
      || typeof media.publicKey !== "string" || !/^[A-Za-z0-9_%.-]{1,520}$/.test(media.publicKey)
      || !["image/avif", "image/webp", "image/jpeg"].includes(media.contentType)) fail(`Unsupported public media reference in ${page.id}`);
    // image/jpeg: a cover's or logo's link-preview share copy (media_asset_share_images).
    const extension = media.contentType === "image/webp" ? "webp" : media.contentType === "image/jpeg" ? "jpg" : "avif";
    const asset = db.prepare(`SELECT privacy, media_role, deleted_at, object_key, content_type, sha256, byte_length
      FROM media_assets WHERE id = ? AND page_id = ?`).get(media.id, page.page_id);
    if (!asset || asset.deleted_at || asset.privacy !== "public" || asset.media_role !== "derivative"
      || asset.object_key !== media.key || asset.content_type !== media.contentType || asset.sha256 !== media.sha256 || asset.byte_length !== media.byteLength) {
      fail(`Publication media ${media.id} is not an active public derivative`);
    }
    const bytes = await bytesForObject(env, "PUBLIC_OUTPUT", media);
    const contentHash = sha256(bytes);
    if (contentHash !== media.sha256 || !media.key.endsWith(`/${contentHash}.${extension}`)
      || media.publicKey !== `${media.id}.${extension}`) fail(`Media hash mismatch for ${media.id}`);
    await mkdir(join(output, "media"), { recursive: true });
    const path = join(output, "media", media.publicKey);
    const existing = await readFile(path).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
    if (existing && !existing.equals(Buffer.from(bytes))) fail(`Conflicting public media bytes for ${contentHash}`);
    if (!existing) await writeFileOnce(path, bytes);
  }
  const storedMedia = db.prepare(`SELECT media_asset_id AS id, object_key AS key, sha256, byte_length AS byteLength
    FROM publication_media WHERE publication_id = ? ORDER BY media_asset_id`).all(page.id);
  const manifestMedia = manifest.media.map(({ id, key, sha256, byteLength }) => ({ id, key, sha256, byteLength }))
    .sort((left, right) => left.id.localeCompare(right.id));
  if (JSON.stringify(storedMedia) !== JSON.stringify(manifestMedia)) {
    fail(`Publication media inventory differs from the manifest for ${page.id}`);
  }
  return { pageId: page.page_id, publicationId: page.id, version: page.version, slugs, canonicalSlug: canonical };
}

async function exportCards(db, output, pagesById) {
  const cards = db.prepare(`SELECT c.token, c.state, c.assigned_page_id, p.slug, p.id AS page_id,
      p.availability_state, p.deleted_at, b.status AS business_status
    FROM cards c LEFT JOIN business_pages p ON p.id = c.assigned_page_id
    LEFT JOIN businesses b ON b.id = p.business_id
    ORDER BY c.token`).all();
  const redirects = {};
  for (const card of cards) {
    const token = cleanToken(card.token);
    const route = join(output, "c", token);
    await mkdir(route, { recursive: true });
    const assignedPage = pagesById.get(card.page_id);
    if (card.state === "active" && assignedPage && card.availability_state === "available"
      && !card.deleted_at && card.business_status === "active") {
      redirects[`/c/${token}`] = `/b/${assignedPage.canonicalSlug}/`;
    } else {
      await writeFileOnce(join(route, "index.html"), unavailableCardHtml());
    }
  }
  return redirects;
}

function unavailableCardHtml() {
  return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Card unavailable</title></head><body><main><h1>This card is unavailable</h1><p>Contact the business for an updated card.</p></main></body></html>\n";
}

export async function buildPublicationExport({ databasePath, outputDirectory, withBindings }) {
  const db = new DatabaseSync(databasePath, { readOnly: true });
  const assetsParent = await mkdtemp(join(tmpdir(), "nextap-site-assets-"));
  const assetsRoot = join(assetsParent, "profile-assets");
  try {
    await buildSiteAssets({ outputRoot: assetsRoot });
    const fingerprintedAssets = await profileAssetNames(assetsRoot);
    const bundles = new Map();
    const pages = activePages(db);
    const pageReports = [];
    const pagesById = new Map();
    for (const page of pages) {
      const report = await exportPage(db, withBindings, page, outputDirectory, fingerprintedAssets, bundles, assetsRoot);
      pageReports.push(report);
      pagesById.set(page.page_id, report);
    }
    await copyProfileAssets(outputDirectory, fingerprintedAssets, bundles, assetsRoot);
    const redirects = await exportCards(db, outputDirectory, pagesById);
    await writeFileOnce(join(outputDirectory, "_headers"), Buffer.from(generateHeadersFile(
      fingerprintedAssets.map(({ name }) => name),
      [...bundles.keys()],
    )));
    await writeFileOnce(join(outputDirectory, "redirects.json"), JSON.stringify(redirects));
    await writeFileOnce(join(outputDirectory, "404.html"), "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Profile not found</title></head><body><main><h1>Profile not found</h1><p>Check the address or contact the business.</p></main></body></html>\n");
    return { pages: pageReports, activePages: pageReports.length, activeCardRoutes: Object.keys(redirects).length };
  } finally {
    db.close();
    await rm(assetsParent, { recursive: true, force: true });
  }
}

export async function exportLocalPublication(stateDirectory, outputDirectory) {
  const state = await realpath(stateDirectory);
  if (!(await lstat(state)).isDirectory()) fail("Isolated state path must be a directory");
  const destination = resolve(outputDirectory);
  const parent = dirname(destination);
  await mkdir(parent, { recursive: true });
  const realParent = await realpath(parent);
  const target = join(realParent, basename(destination));
  if (isWithin(state, target) || isWithin(target, state)) fail("State and output directories must be separate");
  const existing = await lstat(target).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
  if (existing) fail(`Output directory already exists: ${target}`);

  const staging = await mkdtemp(join(realParent, ".nextap-static-export-"));
  try {
    await withLocalBindings(state, async (bindings) => {
      await bindings.initialize();
      const databasePath = await locateD1File(state);
      return buildPublicationExport({ databasePath, outputDirectory: staging, withBindings: bindings });
    }).then(async (report) => {
      await writeFile(join(staging, "export-manifest.json"), `${JSON.stringify({ generatedAt: new Date().toISOString(), ...report }, null, 2)}\n`, { flag: "wx", mode: 0o644 });
      await rename(staging, target);
      return report;
    });
    return target;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4) fail("Usage: node scripts/export-local-publication.mjs <isolated-state> <new-output-dir>");
  const result = await exportLocalPublication(process.argv[2], process.argv[3]);
  process.stdout.write(`${JSON.stringify({ outputDirectory: result })}\n`);
}

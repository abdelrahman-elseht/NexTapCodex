// Ownership: test-only reverse proxy for the 3G/weak-CPU review (tests/perf-3g). Sits on 127.0.0.1:8790 in front of the
// local Worker (127.0.0.1:8787) and serves what production would send over the wire: the customer-page site JS and CSS
// minified with the same function as the real build (scripts/build-site-assets.mjs, minifySiteFile) and every text
// response Brotli-compressed (quality 11 for /profile-assets/ files, which the CDN keeps; quality 5 for HTML and API
// answers, made per request). wrangler dev sends neither, so without this the throttled numbers would be several times
// too pessimistic. Changes no product code and no headers other than content-encoding, content-length and vary.
// PERF_TWINS=1 (test-only photo fixture, the demo page has no stored photos): the demo's AVIF photos are published at
// /media/perf-<name>.avif, the address shape the guest page (SitePhoto in services.js) maps to its WebP twin, and each one
// gets its twin at /media/perf-<name>.webp (made once with sharp from the same file, like the owner browser's twin).
// The page text is rewritten to those addresses; every other byte and header is what the Worker sent. A published page puts
// each twinned photo in <picture> (site-profile-helpers.ts sitePicture: AVIF <source>, WebP img), while the demo markup has
// plain imgs, so the HTML's demo imgs are rewritten to that same shape (not the gallery extras in their <template>, which a
// published page also keeps plain; services.js gives them the twin). Without this a browser without AVIF downloaded the
// AVIF of every markup photo, which no published page asks it to (the 766 vs 521 kB of the first no-AVIF pass).
// GET /__perf/wire: what crossed the wire (path, bytes, time, sec-fetch-dest: "empty" for the service worker's fetch()) since the last read, page and service worker alike; the spec
// reads it per visit, so a photo the service worker saves counts too (a CDP page session does not see those).
import http from "node:http";
import http2 from "node:http2";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";
import sharp from "sharp";
import { minifySiteFile } from "../../scripts/build-site-assets.mjs";

const upstream = { host: "127.0.0.1", port: 8787 };
const port = Number(process.env.PERF_PROXY_PORT || 8790);
const textType = /^(text\/|application\/(javascript|json|xml|manifest\+json)|image\/svg\+xml)/;
const minifiable = /^\/profile-assets\/site\/(?!assets\/vendor\/)[^/]+\.(js|css)$/;
const cache = new Map();
const twins = process.env.PERF_TWINS === "1";
const demoPhoto = /\/profile-assets\/site\/assets\/([A-Za-z0-9_-]+)\.avif/g;
const twinPhoto = /^\/media\/perf-([A-Za-z0-9_-]+)\.(avif|webp)$/;
const webpCache = new Map();
let wire = [];
const demoImg = /<img\b([^>]*?)(?<![-\w])src="\/profile-assets\/site\/assets\/([A-Za-z0-9_-]+)\.avif"([^>]*)>/g;
const asPictures = (html) => html.split(/(<template\b[\s\S]*?<\/template>)/).map((part, i) => (i % 2 ? part
  : part.replace(demoImg, '<picture><source type="image/avif" srcset="/media/perf-$2.avif"><img$1src="/media/perf-$2.webp"$3></picture>'))).join("");

async function serveTwin(match, request, response) {
  const [, name, extension] = match;
  try {
    const source = await fetch(`http://${upstream.host}:${upstream.port}/profile-assets/site/assets/${name}.avif`);
    if (!source.ok) throw new Error(`demo photo ${name} answered ${source.status}`);
    let body = Buffer.from(await source.arrayBuffer());
    if (extension === "webp") {
      if (!webpCache.has(name)) webpCache.set(name, await sharp(body).webp({ quality: 75, effort: 4 }).toBuffer());
      body = webpCache.get(name);
    }
    if (request.method !== "HEAD") wire.push({ path: `/media/perf-${name}.${extension}`, bytes: body.length, at: Date.now(), dest: request.headers["sec-fetch-dest"] || "" });
    response.writeHead(200, { "content-type": `image/${extension}`, "content-length": String(body.length), "cache-control": "public, max-age=31536000, immutable" });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch (error) { response.writeHead(502); response.end(String(error)); }
}

function compress(path, type, body) {
  const key = `${path}|${body.length}`;
  if (cache.has(key)) return cache.get(key);
  let bytes = body;
  if (minifiable.test(path)) {
    try { bytes = minifySiteFile(path, body); } catch { bytes = body; }
  }
  const quality = path.startsWith("/profile-assets/") ? 11 : 5;
  const out = brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: quality, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length } });
  if (path.startsWith("/profile-assets/")) cache.set(key, out);
  return out;
}

// PERF_H2=1: HTTPS with HTTP/2, as Cloudflare serves the page (a throwaway self-signed certificate for 127.0.0.1; the browser
// is told to accept it). Over plain HTTP Chrome speaks HTTP/1.1 and opens at most 6 connections to the host, so with Slow 3G's
// 2 s per request the page's ~25 first files queued six at a time (Dec 19 file order: catalog.js asked at 2.1 s, arrived 12.1 s).
const h2 = process.env.PERF_H2 === "1";
// headers HTTP/2 forbids (connection-specific), and the request's pseudo-headers, which HTTP/1.1 has no place for
const h1Only = ["connection", "keep-alive", "transfer-encoding", "upgrade", "proxy-connection"];
function tlsPair() {
  const dir = mkdtempSync(join(tmpdir(), "perf-tls-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem"),
    "-days", "2", "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1"], { stdio: "ignore" });
  return { key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) };
}
const handler = (request, response) => {
  if (request.url === "/__perf/wire") {
    const body = JSON.stringify(wire);
    wire = [];
    response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(body);
    return;
  }
  if (twins) {
    const match = twinPhoto.exec(new URL(request.url, "http://x").pathname);
    if (match) { void serveTwin(match, request, response); return; }
  }
  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => {
    const headers = Object.fromEntries(Object.entries(request.headers).filter(([name]) => !name.startsWith(":")));
    headers.host = `${upstream.host}:${upstream.port}`;
    delete headers["accept-encoding"];
    const forward = http.request({ ...upstream, method: request.method, path: request.url, headers }, (reply) => {
      const parts = [];
      reply.on("data", (chunk) => parts.push(chunk));
      reply.on("end", () => {
        let body = Buffer.concat(parts);
        const outHeaders = { ...reply.headers };
        const type = String(reply.headers["content-type"] || "");
        const path = new URL(request.url, "http://x").pathname;
        if (twins && textType.test(type)) {
          const text = body.toString("utf8");
          body = Buffer.from((/^text\/html/.test(type) ? asPictures(text) : text).replace(demoPhoto, "/media/perf-$1.avif"));
        }
        const wantsBrotli = /\bbr\b/.test(String(request.headers["accept-encoding"] || ""));
        if (wantsBrotli && textType.test(type) && body.length > 512 && !reply.headers["content-encoding"]) {
          body = compress(path, type, body);
          outHeaders["content-encoding"] = "br";
          outHeaders.vary = "accept-encoding";
        }
        for (const name of h1Only) delete outHeaders[name];
        outHeaders["content-length"] = String(body.length);
        if (request.method !== "HEAD") wire.push({ path, bytes: body.length, at: Date.now(), dest: request.headers["sec-fetch-dest"] || "" });
        response.writeHead(reply.statusCode || 502, outHeaders);
        response.end(request.method === "HEAD" ? undefined : body);
      });
    });
    forward.on("error", (error) => { response.writeHead(502); response.end(String(error)); });
    forward.end(Buffer.concat(chunks));
  });
};
(h2 ? http2.createSecureServer({ ...tlsPair(), allowHTTP1: true }, handler) : http.createServer(handler))
  .listen(port, "127.0.0.1", () => console.log(`perf proxy on ${port} (${h2 ? "https, HTTP/2" : "http, HTTP/1.1"}) -> ${upstream.port}`));

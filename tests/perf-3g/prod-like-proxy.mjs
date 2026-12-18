// Ownership: test-only reverse proxy for the 3G/weak-CPU review (tests/perf-3g). Sits on 127.0.0.1:8790 in front of the
// local Worker (127.0.0.1:8787) and serves what production would send over the wire: the customer-page site JS and CSS
// minified with the same function as the real build (scripts/build-site-assets.mjs, minifySiteFile) and every text
// response Brotli-compressed (quality 11 for /profile-assets/ files, which the CDN keeps; quality 5 for HTML and API
// answers, made per request). wrangler dev sends neither, so without this the throttled numbers would be several times
// too pessimistic. Changes no product code and no headers other than content-encoding, content-length and vary.
// PERF_TWINS=1 (test-only photo fixture, the demo page has no stored photos): the demo's AVIF photos are published at
// /media/perf-<name>.avif, the address shape the guest page (SitePhoto in services.js) maps to its WebP twin, and each one
// gets its twin at /media/perf-<name>.webp (made once with sharp from the same file, like the owner browser's twin).
// The page text is rewritten to those addresses; every other byte and header is what the Worker sent.
import http from "node:http";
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

http.createServer((request, response) => {
  if (twins) {
    const match = twinPhoto.exec(new URL(request.url, "http://x").pathname);
    if (match) { void serveTwin(match, request, response); return; }
  }
  const chunks = [];
  request.on("data", (chunk) => chunks.push(chunk));
  request.on("end", () => {
    const headers = { ...request.headers, host: `${upstream.host}:${upstream.port}` };
    delete headers["accept-encoding"];
    const forward = http.request({ ...upstream, method: request.method, path: request.url, headers }, (reply) => {
      const parts = [];
      reply.on("data", (chunk) => parts.push(chunk));
      reply.on("end", () => {
        let body = Buffer.concat(parts);
        const outHeaders = { ...reply.headers };
        const type = String(reply.headers["content-type"] || "");
        const path = new URL(request.url, "http://x").pathname;
        if (twins && textType.test(type)) body = Buffer.from(body.toString("utf8").replace(demoPhoto, "/media/perf-$1.avif"));
        const wantsBrotli = /\bbr\b/.test(String(request.headers["accept-encoding"] || ""));
        if (wantsBrotli && textType.test(type) && body.length > 512 && !reply.headers["content-encoding"]) {
          body = compress(path, type, body);
          outHeaders["content-encoding"] = "br";
          outHeaders.vary = "accept-encoding";
        }
        delete outHeaders["transfer-encoding"];
        outHeaders["content-length"] = String(body.length);
        response.writeHead(reply.statusCode || 502, outHeaders);
        response.end(request.method === "HEAD" ? undefined : body);
      });
    });
    forward.on("error", (error) => { response.writeHead(502); response.end(String(error)); });
    forward.end(Buffer.concat(chunks));
  });
}).listen(port, "127.0.0.1", () => console.log(`perf proxy on ${port} -> ${upstream.port}`));

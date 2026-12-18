// Ownership: test-only reverse proxy for the 3G/weak-CPU review (tests/perf-3g). Sits on 127.0.0.1:8790 in front of the
// local Worker (127.0.0.1:8787) and serves what production would send over the wire: the customer-page site JS and CSS
// minified with the same function as the real build (scripts/build-site-assets.mjs, minifySiteFile) and every text
// response Brotli-compressed (quality 11 for /profile-assets/ files, which the CDN keeps; quality 5 for HTML and API
// answers, made per request). wrangler dev sends neither, so without this the throttled numbers would be several times
// too pessimistic. Changes no product code and no headers other than content-encoding, content-length and vary.
import http from "node:http";
import { brotliCompressSync, constants } from "node:zlib";
import { minifySiteFile } from "../../scripts/build-site-assets.mjs";

const upstream = { host: "127.0.0.1", port: 8787 };
const port = Number(process.env.PERF_PROXY_PORT || 8790);
const textType = /^(text\/|application\/(javascript|json|xml|manifest\+json)|image\/svg\+xml)/;
const minifiable = /^\/profile-assets\/site\/(?!assets\/vendor\/)[^/]+\.(js|css)$/;
const cache = new Map();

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

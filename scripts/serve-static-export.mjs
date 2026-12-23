import { createReadStream } from "node:fs";
import { lstat, readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { cacheControlForPath, cacheControlFromHeaders } from "./public-cache-policy.mjs";

const contentTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".avif", "image/avif"],
  [".webp", "image/webp"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".vcf", "text/vcard; charset=utf-8"],
]);

function argumentsFrom(inputs) {
  if (inputs.length !== 3 || inputs[1] !== "--port") {
    throw new Error("Usage: node scripts/serve-static-export.mjs <output-dir> --port <port>");
  }
  const port = Number(inputs[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Port must be between 1 and 65535");
  return { directory: resolve(inputs[0]), port };
}

function fileForRequest(root, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes("\\") || decoded.includes("\0")) return null;
  const segments = decoded.split("/").filter(Boolean);
  if (segments.some((segment) => segment === "." || segment === "..")) return null;
  const candidate = resolve(root, ...segments);
  if (candidate !== root && !candidate.startsWith(`${root}${sep}`)) return null;
  return candidate.endsWith(sep) || pathname.endsWith("/") ? join(candidate, "index.html") : candidate;
}

export async function serveStaticExport(directory, port) {
  const root = await realpath(directory);
  if (!(await lstat(root)).isDirectory()) throw new Error("Output path must be a directory");
  const redirectFile = join(root, "redirects.json");
  const redirects = await readFile(redirectFile, "utf8").then((contents) => JSON.parse(contents)).catch((error) => {
    if (error.code === "ENOENT") return {};
    throw error;
  });
  if (!redirects || Array.isArray(redirects) || typeof redirects !== "object") throw new Error("Invalid static redirect map");
  for (const [source, target] of Object.entries(redirects)) {
    if (!/^\/c\/[A-Za-z0-9_-]{1,160}$/.test(source) || !/^\/b\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(target)) {
      throw new Error("Invalid route in static redirect map");
    }
  }
  const notFoundPage = await readFile(join(root, "404.html"), "utf8").catch((error) => {
    if (error.code === "ENOENT") return "Not Found";
    throw error;
  });
  const headerRules = await readFile(join(root, "_headers"), "utf8").catch((error) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  const respondNotFound = (response) => {
    response.writeHead(404, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    response.end(notFoundPage);
  };

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname === "/redirects.json" || url.pathname === "/export-manifest.json") {
      respondNotFound(response);
      return;
    }
    const route = url.pathname.endsWith("/") ? url.pathname.slice(0, -1) : url.pathname;
    const redirect = redirects[route];
    if (redirect && (request.method === "GET" || request.method === "HEAD")) {
      response.writeHead(302, { location: redirect, "cache-control": "public, max-age=60" });
      response.end();
      return;
    }
    let file = fileForRequest(root, url.pathname);
    if (!file || (request.method !== "GET" && request.method !== "HEAD")) {
      response.writeHead(file ? 405 : 400, { "content-type": "text/plain; charset=utf-8" });
      response.end(file ? "Method Not Allowed" : "Bad Request");
      return;
    }

    let details;
    try {
      const resolvedFile = await realpath(file);
      if (!resolvedFile.startsWith(`${root}${sep}`)) {
        respondNotFound(response);
        return;
      }
      details = await lstat(resolvedFile);
      if (resolvedFile !== file) {
        respondNotFound(response);
        return;
      }
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") {
        const routeDirectory = file && join(file, "index.html");
        try {
          if (!routeDirectory) throw error;
          const resolvedDirectoryIndex = await realpath(routeDirectory);
          if (!resolvedDirectoryIndex.startsWith(`${root}${sep}`)) throw error;
          details = await lstat(resolvedDirectoryIndex);
          file = routeDirectory;
        } catch (directoryError) {
          if (directoryError.code !== "ENOENT" && directoryError.code !== "ENOTDIR") throw directoryError;
          respondNotFound(response);
          return;
        }
      } else throw error;
    }
    if (details.isDirectory()) {
      try {
        const indexFile = join(file, "index.html");
        const resolvedIndex = await realpath(indexFile);
        if (!resolvedIndex.startsWith(`${root}${sep}`)) throw new Error("invalid_path");
        details = await lstat(resolvedIndex);
        file = indexFile;
      } catch (error) {
        if (error.code !== "ENOENT" && error.code !== "ENOTDIR" && error.message !== "invalid_path") throw error;
        respondNotFound(response);
        return;
      }
    }
    if (!details.isFile()) {
      respondNotFound(response);
      return;
    }

    const headers = {
      "content-length": details.size,
      "content-type": contentTypes.get(extname(file).toLowerCase()) ?? "application/octet-stream",
      "cache-control": cacheControlFromHeaders(url.pathname, headerRules) ?? cacheControlForPath(url.pathname),
      "x-content-type-options": "nosniff",
    };
    response.writeHead(200, headers);
    if (request.method === "HEAD") response.end();
    else createReadStream(file).pipe(response);
  });

  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolveListen);
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { directory, port } = argumentsFrom(process.argv.slice(2));
  const server = await serveStaticExport(directory, port);
  process.stdout.write(`Serving static export on http://127.0.0.1:${port}\n`);
  const stop = () => server.close(() => process.exit(0));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

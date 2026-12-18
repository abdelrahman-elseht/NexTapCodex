// Owns static-export URL cache classification and Pages _headers serialization.
const IMMUTABLE = "public, max-age=31536000, immutable";
const SHORT = "public, max-age=60, s-maxage=60";

export function cacheControlForPath(pathname) {
  if (pathname === "/sw.js") return "no-cache";
  if (/^\/catalogs\/[^/]+\/[a-f0-9]{64}\.json$/.test(pathname)) return IMMUTABLE;
  if (/^\/profile-assets\/(?:profile-cart-routing|waiter)\.[a-f0-9]{16}\.js$/.test(pathname)) return IMMUTABLE;
  if (/^\/profile-assets\/bundles\/[a-f0-9]{16}\.(?:css|js)$/.test(pathname)) return IMMUTABLE;
  if (/^\/profile-assets\/fonts\/(?:templates\/)?[A-Za-z0-9-]+\.[a-f0-9]{16}\.woff2$/.test(pathname)) return IMMUTABLE;
  if (/^\/profile-assets\/site\/(?:[A-Za-z0-9._/-]+)\.[a-f0-9]{16}\.(?:css|js|woff2|png|jpe?g|webp|avif|svg)$/.test(pathname)) return IMMUTABLE;
  return SHORT;
}

export function generateHeadersFile(assetNames = [], bundleNames = []) {
  const fingerprintRules = assetNames.filter((name) => /^profile-cart-routing\.[a-f0-9]{16}\.js$/.test(name))
    .map((name) => `/profile-assets/${name}\n  Cache-Control: ${IMMUTABLE}`);
  fingerprintRules.push(...assetNames.filter((name) => /^fonts\/templates\/[A-Za-z0-9._-]+\.[a-f0-9]{16}\.woff2$/.test(name))
    .map((name) => `/profile-assets/${name}\n  Cache-Control: ${IMMUTABLE}`));
  fingerprintRules.push(...assetNames.filter((name) => /^site\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+\.[a-f0-9]{16}\.(?:css|js|woff2|png|jpe?g|webp|avif|svg)$/.test(name))
    .map((name) => `/profile-assets/${name}\n  Cache-Control: ${IMMUTABLE}`));
  fingerprintRules.push(...bundleNames.filter((name) => /^bundles\/[a-f0-9]{16}\.(?:css|js)$/.test(name))
    .map((name) => `/profile-assets/${name}\n  Cache-Control: ${IMMUTABLE}`));
  return [
    "/*\n  Cache-Control: public, max-age=60, s-maxage=60",
    "/media/*\n  Cache-Control: public, max-age=60, s-maxage=60",
    "/catalogs/*/*.json\n  Cache-Control: public, max-age=31536000, immutable",
    ...fingerprintRules,
    "/catalogs/*/current.json\n  Cache-Control: public, max-age=60, s-maxage=60",
    "/sw.js\n  Cache-Control: no-cache",
    "",
  ].join("\n");
}

export function cacheControlFromHeaders(pathname, source) {
  const rules = source.split(/\r?\n/);
  let selected = null;
  let pattern = null;
  for (const line of rules) {
    if (line && !/^\s/.test(line)) {
      pattern = line;
      continue;
    }
    const match = /^\s+Cache-Control:\s*(.+)$/i.exec(line);
    if (!match || !pattern) continue;
    const expression = new RegExp(`^${pattern.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
    if (expression.test(pathname) && (!selected || pattern.replaceAll("*", "").length > selected.specificity)) {
      selected = { value: match[1], specificity: pattern.replaceAll("*", "").length };
    }
  }
  return selected?.value;
}

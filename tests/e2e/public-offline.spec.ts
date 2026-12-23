import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { expect, test, type Route } from "@playwright/test";

const publicRoot = "workers/phase1-foundation/public/profile-assets";

function fingerprintedAssets() {
  const files: string[] = ["profile-cart-routing.js"];
  const collect = (directory: string, prefix: string) => {
    for (const entry of readdirSync(join(publicRoot, directory), { withFileTypes: true })) {
      const source = `${prefix}${entry.name}`;
      if (entry.isDirectory()) collect(join(directory, entry.name), `${source}/`);
      else if (/\.(?:css|js|woff2|png|jpe?g|webp|avif|svg)$/.test(entry.name)) files.push(source);
    }
  };
  collect("site", "site/");
  const names = new Map(files.map((source) => [source, `${source.slice(0, source.lastIndexOf("."))}.${createHash("sha256").update(readFileSync(join(publicRoot, source))).digest("hex").slice(0, 16)}${extname(source)}`]));
  const assets = new Map<string, { source: string; bytes: Buffer }>();
  for (const source of files) {
    let bytes = readFileSync(join(publicRoot, source));
    if (source.endsWith(".css")) {
      let css = bytes.toString("utf8");
      for (const [original, name] of names) css = css.replaceAll(`/profile-assets/${original})`, `/profile-assets/${name})`);
      bytes = Buffer.from(css, "utf8");
    }
    const name = `${source.slice(0, source.lastIndexOf("."))}.${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}${extname(source)}`;
    assets.set(name, { source, bytes });
  }
  return assets;
}

test("published prototype profile and cart reopen from cache offline", {
  tag: ["@phase2", "@e2e", "@risk:high", "@env:local", "@mutation:read"],
}, async ({ page, context }) => {
  let offline = false;
  const online = (handler: (route: Route) => Promise<void>) => (route: Route) =>
    offline ? route.abort("internetdisconnected") : handler(route);
  const assets = fingerprintedAssets();

  await context.route("http://127.0.0.1:8787/b/synthetic-profile/", online(async (route) => {
    const response = await route.fetch({ url: "http://127.0.0.1:8787/local/live/b/synthetic-profile" });
    let html = await response.text();
    for (const [name, { source }] of assets) html = html.replaceAll(`/profile-assets/${source}"`, `/profile-assets/${name}"`);
    await route.fulfill({ response, body: html });
  }));
  await context.route("http://127.0.0.1:8787/profile-assets/*", online(async (route) => {
    const asset = assets.get(decodeURIComponent(new URL(route.request().url()).pathname.slice("/profile-assets/".length)));
    if (!asset) return route.fallback();
    const extension = extname(asset.source);
    const contentType = extension === ".css" ? "text/css" : extension === ".js" ? "text/javascript" : extension === ".svg" ? "image/svg+xml" : "application/octet-stream";
    await route.fulfill({ contentType, body: asset.bytes });
  }));

  // A site AVIF photo and the owner's Wi-Fi QR file must also come back offline once the page has loaded them.
  const avif = [...assets.entries()].find(([name]) => name.endsWith(".avif"));
  if (!avif) throw new Error("No AVIF file under the site assets");
  const [avifName, { bytes: avifBytes }] = avif;
  const avifPath = `/profile-assets/${avifName}`;
  const qrPath = `/publications/synthetic/page/v1/wifi-qr/${"d".repeat(64)}.svg`;
  await context.route(`http://127.0.0.1:8787${avifPath}`, online((route) => route.fulfill({ contentType: "image/avif", body: avifBytes })));
  await context.route(`http://127.0.0.1:8787${qrPath}`, online((route) =>
    route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>' })));
  const statuses = () => page.evaluate((paths) => Promise.all(paths.map((path) =>
    fetch(path).then((response) => response.status, () => 0))), [avifPath, qrPath]);

  await page.goto("http://127.0.0.1:8787/b/synthetic-profile/");
  await page.evaluate(async () => { await navigator.serviceWorker?.ready; });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
  expect(await statuses()).toEqual([200, 200]);
  await page.getByRole("button", { name: "Catalog" }).click();
  const product = page.locator(".product").first();
  await expect(product).toBeVisible();
  await product.click();
  await page.locator("#add-cart").click();
  await page.locator("#sheet-close").click();
  await page.getByRole("button", { name: "Cart", exact: true }).click();
  const cartItems = page.locator("#cart-items");
  await expect(cartItems.locator(".cart-item").first()).toBeVisible();

  offline = true;
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Cart", exact: true }).click();
  await expect(cartItems.locator(".cart-item").first()).toBeVisible();
  expect(await statuses()).toEqual([200, 200]);
});

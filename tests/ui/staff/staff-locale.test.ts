import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, expect as expectBrowser, type Browser, type Page } from "@playwright/test";
import { createServer as createViteServer, type ViteDevServer } from "vite";

describe("staff workspace locale switch", () => {
  let server: ViteDevServer;
  let browser: Browser;
  let page: Page;
  let origin: string;

  beforeAll(async () => {
    server = await createViteServer({ configFile: "apps/staff/vite.config.ts", server: { host: "127.0.0.1", port: 0, strictPort: false } });
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === "string") throw new Error("Staff Vite server did not expose a TCP address.");
    origin = `http://127.0.0.1:${address.port}`;
    browser = await chromium.launch({ headless: true });
    page = await browser.newPage();
    await page.route("**/admin/businesses**", (route) => route.fulfill({ json: { data: { businesses: [{ businessId: "biz-test", name: "Sample business", status: "active", branchCount: 1 }] } } }));
    await page.route("**/admin/businesses/biz-test/overview**", (route) => route.fulfill({ json: { data: { business: { businessId: "biz-test", name: "Sample business", status: "active", planTier: "T1", revision: 1, updatedAt: "2026-12-07T10:00:00.000Z" }, pages: [], recentActivity: [], cardsByState: [] } } }));
    await page.route("**/admin/businesses/biz-test/brand", (route) => route.fulfill({ json: { data: { businessId: "biz-test", revision: 1, paletteId: "default", logoAssetId: null, coverAssetId: null, updatedAt: "2026-12-07T10:00:00.000Z" } } }));
  }, 60_000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it("switches the directory and business overview to Arabic RTL", async () => {
    await page.goto(origin);
    await page.getByRole("button", { name: "Switch language to Arabic" }).click();
    await expectBrowser(page.locator("html")).toHaveAttribute("lang", "ar");
    await expectBrowser(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expectBrowser(page.getByRole("heading", { name: "دليل الأنشطة" })).toBeVisible();

    await page.getByRole("link", { name: "Sample business" }).click();
    await expectBrowser(page.getByRole("heading", { name: "نظرة عامة" })).toBeVisible();
    await expectBrowser(page.locator("html")).toHaveAttribute("dir", "rtl");
    expect(await page.evaluate(() => localStorage.getItem("nextap-staff-locale"))).toBe("ar");
  });
});

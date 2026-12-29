import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { chromium, type Browser, type Page } from "@playwright/test";
import { renderSitePage } from "../../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfile } from "../../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { siteDataFixture } from "../../../workers/phase1-foundation/src/profile-ui/site/site-data-fixture";

describe("prototype public order journey", () => {
  let server: ReturnType<typeof createServer>;
  let browser: Browser;
  let page: Page;
  let origin: string;
  let whatsappUrl = "";
  let pagerBody: Record<string, unknown> | null = null;

  beforeAll(async () => {
    const html = renderSitePage(northsideDemoProfile, { siteData: { ...siteDataFixture, publicPageSlug: "northside" } });
    server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
      const path = new URL(request.url || "/", "http://localhost").pathname;
      if (path === "/api/pager/northside" && request.method === "POST") {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(Buffer.from(chunk));
        pagerBody = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
        return void response.writeHead(202, { "content-type": "application/json" }).end(JSON.stringify({ accepted: true, ...(pagerBody.mode === "delivery" ? { unrung: true } : {}) }));   // a delivery that rang no staff phone goes to WhatsApp
      }
      if (path.startsWith("/profile-assets/")) {
        try {
          const file = await readFile(join("workers/phase1-foundation/public", path.slice(1)));
          const type = path.endsWith(".css") ? "text/css" : path.endsWith(".js") ? "text/javascript" : "application/octet-stream";
          return void response.writeHead(200, { "content-type": type }).end(file);
        } catch { return void response.writeHead(404).end(); }
      }
      response.writeHead(200, { "content-type": "text/html" }).end(html);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Public journey fixture server failed to bind");
    origin = `http://127.0.0.1:${address.port}`;
    browser = await chromium.launch({ headless: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.context().route("https://**/*", async (route) => {
      const url = route.request().url();
      if (new URL(url).hostname === "api.whatsapp.com" || new URL(url).hostname === "wa.me") {
        whatsappUrl = url;
        await route.abort();
      } else await route.continue();
    });
  }, 30_000);

  afterAll(async () => {
    await browser?.close();
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // The item window opens with nothing picked; Add to cart waits for each required group (size and milk) to have a choice.
  async function addCappuccino(): Promise<void> {
    await page.getByRole("button", { name: "Catalog" }).click();
    await page.locator('#chips .chip[aria-pressed="false"]', { hasText: "Coffee" }).click({ timeout: 2_000 }).catch(() => {});   // its category (chosen already the second time): All shows only a few items
    const product = page.locator('#sections .pc[aria-label^="House cappuccino"]').last();
    await product.waitFor({ state: "visible" });
    await product.click();
    await page.locator("#item-sheet").waitFor({ state: "visible" });
    await expect.poll(() => page.locator("#add-cart").textContent()).toBe("Add to cart");
    await page.locator("#option-groups").getByRole("radio", { name: "Small" }).click();
    await page.locator("#option-groups").getByRole("radio", { name: "Full cream" }).click();
    await page.locator("#add-cart").click();
    await expect.poll(() => page.locator("#cart-badge flow-number").getAttribute("value")).toBe("1");
    // Add keeps the item window open; close it so the tab bar is clickable.
    await page.locator("#sheet-close").click();
    await expect.poll(() => page.locator("#item-sheet").getAttribute("open")).toBeNull();
  }

  it("adds an item, changes order type, and intercepts WhatsApp handoff", async () => {
    await page.goto(origin);
    await addCappuccino();
    await page.getByRole("button", { name: "Cart", exact: true }).click();
    await expect.poll(() => page.locator("#cart-items").innerText()).toContain("House cappuccino");
    // a forced click does not wait for the page to stop sliding, so on a slow machine it landed beside the button
    await expect.poll(() => page.locator("#page-cart").evaluate((node) => Math.round(node.getBoundingClientRect().x)), { timeout: 5_000 }).toBe(0);
    // With details missing the button reads as disabled (aria-disabled) but a tap still shows what is missing, so the
    // click is forced past Playwright's enabled check.
    await page.locator("#cart-summary .cart-confirm").click({ force: true });
    await expect.poll(() => page.locator("#table-number").getAttribute("aria-invalid")).toBe("true");
    await page.locator("#table-number").fill("12");
    await page.locator("#cart-name").fill("Ahmed");
    await page.locator("#cart-summary .cart-confirm").click();
    await expect.poll(() => page.locator(".cf-stamp").textContent()).toBe("Sent");
    await expect.poll(() => pagerBody).toMatchObject({ tableNumber: "12", customerName: "Ahmed", items: [{ name: "House cappuccino", quantity: 1 }] });
    // a tap while the receipt still prints only finishes the printing (receipt.js), so on a busy machine Done is tapped again
    await vi.waitFor(async () => {
      if (await page.locator(".cf-overlay").count()) await page.locator(".cf-done").click({ timeout: 1_000 }).catch(() => undefined);
      expect(await page.locator(".cf-overlay").count()).toBe(0);
    }, { timeout: 15_000, interval: 500 });
    // A sent order empties the cart (its card stays on the cart screen), so the delivery order starts from a new item.
    await expect.poll(() => page.locator("#cart-heading").innerText()).toContain("Your cart is empty");
    await addCappuccino();
    await page.getByRole("button", { name: "Cart", exact: true }).click();
    await page.locator("#cart-receive [data-mode='1']").click();
    await expect.poll(() => page.locator("#cart-details").innerText()).toContain("Address");
    await page.locator("#cart-address").fill("12 Main Street");
    await page.locator("#cart-building").fill("Floor 2, apartment 4");
    await page.locator("#cart-name").fill("Ahmed");
    // delivery also asks for the guest's WhatsApp number (phone.js adds the field and its rule)
    await page.locator("#cart-phone").fill("01012345678");
    await page.locator("#cart-summary .cart-confirm").click();
    const receipt = page.locator(".cf-done");
    await page.locator("[data-cf-count]").waitFor({ state: "visible" });
    const href = await receipt.getAttribute("href");
    expect(href).toMatch(/^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//);
    await receipt.click();
    await expect.poll(() => whatsappUrl).toMatch(/^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//);
  });
});

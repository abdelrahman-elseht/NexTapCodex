// Covers a very big order whose notification was cut short: its page reads the rest from the order history, once; an ordinary
// order asks for nothing; and the "more items" line stays when the read fails or the order is not there. The real page and the
// real reader run in a browser; only the Worker's answers are stubbed.
import path from "node:path";
import { chromium, expect as expectBrowser, type Browser, type Page } from "@playwright/test";
import { build } from "esbuild";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const harness = `
  import { StrictMode } from "react";
  import { createRoot } from "react-dom/client";
  import { MemoryRouter } from "react-router-dom";
  import { OrderPage } from "@/apps/owner/screens/order-page";
  import { wholeItems } from "@/apps/owner/order-history/server";
  import { pagerOrderHash } from "@/apps/owner/screens/pager-order";
  window.open_ = (order, locale) => createRoot(document.getElementById("root")).render(
    <StrictMode><MemoryRouter initialEntries={["/owner/businesses/b/pages/p/pager-devices" + pagerOrderHash(order)]}>
      <OrderPage locale={locale} whole={(one) => wholeItems("b", "p", one)} />
    </MemoryRouter></StrictMode>);
`;

const id = "00000000-0000-4000-8000-000000000001";
const all = Array.from({ length: 20 }, (_, i) => ({ n: `قهوة رقم ${i + 1}`, q: 1, o: ["الحجم: كبير", "اللبن: شوفان"] }));
const cut = { id, table: "4", name: "Sara", items: all.slice(0, 8).map((item, i) => i === 7 ? { ...item, n: `${item.n} +12 more items` } : item), note: "", truncated: 12, receivedAt: Date.now() };
const saved = (orderId: string, items = all) => ({ id: orderId, at: cut.receivedAt, day: "2026-01-02", state: "waiting", kind: "dine_in", sale: { table: "4", items } });
const answer = (orders: unknown[], more: string | null = null) => ({ status: 200, contentType: "application/json", body: JSON.stringify({ data: { today: "2026-01-02", keptDays: 45, orders, more } }) });

describe("a very big order on its page", () => {
  let browser: Browser;
  let page: Page;
  let script = "";
  let reads: string[] = [];
  let history: (url: URL) => ReturnType<typeof answer> | null;

  beforeAll(async () => {
    const bundle = await build({
      stdin: { contents: harness, resolveDir: process.cwd(), loader: "tsx" }, bundle: true, write: false, format: "iife", jsx: "automatic",
      alias: { "@": path.resolve(process.cwd()) }, define: { "import.meta.env.DEV": "false", "process.env.NODE_ENV": '"development"' },
    });
    script = bundle.outputFiles[0]!.text;
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser.close(); });
  beforeEach(async () => {
    await page?.close();
    page = await browser.newPage();
    reads = [];
    await page.route("http://owner.test/**", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/pager/history")) {
        reads.push(url.search);
        const reply = history(url);
        return reply ? route.fulfill(reply) : route.abort("internetdisconnected");
      }
      return route.fulfill({ contentType: "text/html", body: `<!doctype html><div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script>` });
    });
    await page.goto("http://owner.test/");
  });

  const open = (order: unknown, locale = "en") => page.evaluate(([one, lang]) => (window as unknown as { open_: (o: unknown, l: unknown) => void }).open_(one, lang), [order, locale] as const);
  const lines = () => page.locator('[data-testid="order-page"] li[dir="auto"].min-w-0');
  const missing = () => page.getByText("did not fit in the notification");

  it("reads the rest once and lists every item with its choices", async () => {
    history = () => answer([saved(id)]);
    await open(cut);
    await expectBrowser(lines()).toHaveCount(20);
    await expectBrowser(missing()).toHaveCount(0);
    await expectBrowser(page.getByText("more items", { exact: false })).toHaveCount(0);
    await expectBrowser(lines().last()).toContainText("شوفان");
    expect(reads).toEqual([""]);
  });

  it("asks nothing for an order that arrived whole", async () => {
    history = () => answer([saved(id)]);
    await open({ ...cut, items: all.slice(0, 3), truncated: 0 });
    await expectBrowser(lines()).toHaveCount(3);
    await page.waitForTimeout(300);
    expect(reads).toEqual([]);
  });

  it("looks one step further back when the first answer stops short of the order", async () => {
    history = (url) => url.searchParams.has("before") ? answer([saved(id)]) : answer([saved("00000000-0000-4000-8000-000000000002")], "2026-01-02");
    await open(cut);
    await expectBrowser(lines()).toHaveCount(20);
    expect(reads).toEqual(["", "?before=2026-01-02"]);
  });

  for (const [when, reply] of [
    ["there is no internet", () => null],
    ["the read fails", () => ({ status: 500, contentType: "application/json", body: '{"error":"server_error"}' })],
    ["the account may not read history", () => ({ status: 403, contentType: "application/json", body: '{"error":"forbidden"}' })],
    ["the order is no longer on the server", () => answer([])],
  ] as const) {
    it(`keeps what arrived, and says how many are missing, when ${when}`, async () => {
      history = reply;
      await open(cut);
      await expect.poll(() => reads.length).toBeGreaterThan(0);
      await page.waitForTimeout(300);
      await expectBrowser(lines()).toHaveCount(8);
      await expectBrowser(page.getByText("12 more items did not fit in the notification.")).toBeVisible();
    });
  }
});

// The cashier's Ready tab as the customer's "I got it" arrives while the order is on screen (counter/orders/): it does not move
// from under a finger, a press meant for "Picked up" never lands on "Not picked up", and what "Not picked up" and "Remove now"
// do. The real page and the phone's real order store run in a browser.
import path from "node:path";
import { chromium, expect as expectBrowser, type Browser, type Page } from "@playwright/test";
import { build } from "esbuild";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const harness = `
  import { createRoot } from "react-dom/client";
  import { useEffect, useState, useSyncExternalStore } from "react";
  import { MemoryRouter } from "react-router-dom";
  import { OrdersPage } from "@/apps/owner/screens/counter/orders/orders-page";
  import { sessionState, subscribeSession } from "@/apps/owner/screens/counter/orders/session";
  import { buildTabs, collect } from "@/apps/owner/screens/counter/orders/tabs";
  import { KEPT_CHANGED } from "@/apps/owner/order-history/changed";
  import { listKeptOrders, markKeptFromWorker } from "@/apps/owner/order-history/store";
  import { useUnrung } from "@/apps/owner/unrung/use-unrung";
  const place = { base: "/owner/businesses/b/pages/p/counter", ar: false, pageTitle: "Cafe", loyalty: false, onSignedOut: () => undefined };
  const holding = { held: null, sending: [], failed: [] };
  window.got = (orderId) => markKeptFromWorker({ received: [orderId] });
  // the staff's live connection, played by the test
  window.WebSocket = class { constructor() { window.live = this; this.readyState = 1; } send() {} close() {} };
  window.keep = (rows) => new Promise((done) => {
    const open = indexedDB.open("nextap-orders", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("orders", { keyPath: "k" }).createIndex("at", "receivedAt");
    open.onsuccess = () => {
      const tx = open.result.transaction("orders", "readwrite");
      rows.forEach((row) => tx.objectStore("orders").put(row));
      tx.oncomplete = () => { open.result.close(); window.dispatchEvent(new Event(KEPT_CHANGED)); done(); };
    };
  });
  function App() {
    const [history, setHistory] = useState([]);
    const [view, setView] = useState({ tab: "ready", open: {} });
    const session = useSyncExternalStore(subscribeSession, sessionState);
    useUnrung({ path: () => place.base + "/live", role: "cashier", active: true });
    useEffect(() => {
      const read = () => void listKeptOrders("p").then(setHistory);
      read();
      window.addEventListener(KEPT_CHANGED, read);
    }, []);
    const entries = collect({ ring: [], handled: [], history, records: [...session.records.values()], held: [], linked: null });
    const orders = { ready: true, entries, tabs: buildTabs(entries, Date.now()), now: Date.now(), lateMinutes: 5, holding, session, moreLater: 0 };
    return <OrdersPage orders={orders} place={place} view={view} setView={setView} show={null} onShown={() => undefined} again={0} />;
  }
  createRoot(document.getElementById("root")).render(<MemoryRouter><App /></MemoryRouter>);
`;

describe("the customer's \"I got it\" while the order is on screen", () => {
  let browser: Browser;
  let page: Page;
  let script = "";

  beforeAll(async () => {
    const bundle = await build({
      stdin: { contents: harness, resolveDir: process.cwd(), loader: "tsx" }, bundle: true, write: false, format: "iife", jsx: "automatic",
      alias: { "@": path.resolve(process.cwd()) }, define: { "import.meta.env.DEV": "false", "import.meta.env.PROD": "false", "process.env.NODE_ENV": '"production"' },
    });
    script = bundle.outputFiles[0]!.text;
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser.close(); });
  beforeEach(async () => {
    await page?.context().close();
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route("http://owner.test/**", (route) => route.request().url().includes("/owner/")
      ? route.fulfill({ contentType: "application/json", body: "{}" })
      : route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script>` }));
    await page.goto("http://owner.test/");
    const now = Date.now();
    await page.evaluate((rows) => (window as unknown as { keep: (r: unknown) => Promise<void> }).keep(rows), [1, 2].map((n) => ({
      id: id(n), k: id(n), p: "p", table: String(n), name: `Guest ${n}`, items: [{ n: "Latte", q: 1 }], note: "", truncated: 0,
      receivedAt: now - (10 - n) * 60_000, state: "done", doneAt: now - 5 * 60_000, readyAt: now - (3 - n) * 60_000,
    })));
  });

  const got = (orderId: string) => page.evaluate((one) => (window as unknown as { got: (o: string) => Promise<void> }).got(one), orderId);
  const open = () => page.getByTestId("open-order");
  const heading = () => page.getByRole("heading", { name: "Picked up by customer" });
  const places = () => page.getByRole("tabpanel").locator(":scope > ul > li").allInnerTexts().then((rows) => rows.map((row) => /Guest \d|Picked up by customer/.exec(row)![0]));

  it("stays in place, offers Not picked up only after a moment, and goes back to waiting through a later read and a reload", async () => {
    await expectBrowser(open()).toContainText("Guest 1");
    await page.getByTestId("picked-up").focus();
    await got(id(1));
    await expectBrowser(open()).toContainText("Picked up by customer");
    // the same button, still focused, so a press meant for "Picked up" does what it meant
    await expectBrowser(page.getByTestId("remove-now")).toBeFocused();
    expect(await places()).toEqual(["Guest 1", "Guest 2"]);
    await expectBrowser(page.getByRole("tab", { name: "Ready 1", exact: true })).toBeVisible();

    await page.getByTestId("not-picked-up").click();
    await expectBrowser(open()).toContainText("Picked up by customer");
    await page.waitForTimeout(1_100);
    await page.getByTestId("not-picked-up").click();
    await expectBrowser(page.getByTestId("picked-up")).toBeVisible();
    await expectBrowser(open().getByRole("heading", { level: 2 })).toBeFocused();
    // the second tap of a double tap leaves it on the list
    await page.getByTestId("picked-up").click();
    await expectBrowser(open()).toContainText("Guest 1");
    await expectBrowser(page.getByRole("tab", { name: "Ready 2", exact: true })).toBeVisible();

    await got(id(1));
    await page.reload();
    await got(id(1));
    await expectBrowser(open()).toContainText("Not picked up yet.");
    await expectBrowser(heading()).toHaveCount(0);
    await expectBrowser(page.getByRole("tab", { name: "Ready 2", exact: true })).toBeVisible();
  });

  it("moves under the heading once another order is opened, and Remove now takes it off", async () => {
    await expectBrowser(open()).toContainText("Guest 1");
    await got(id(1));
    await expectBrowser(open()).toContainText("Picked up by customer");
    await page.getByTestId("order-row").filter({ hasText: "Guest 2" }).click();
    await expectBrowser(heading()).toBeVisible();
    expect(await places()).toEqual(["Guest 2", "Picked up by customer", "Guest 1"]);
    await page.getByTestId("order-row").filter({ hasText: "Guest 1" }).click();
    await page.getByTestId("remove-now").click();
    await expectBrowser(heading()).toHaveCount(0);
    await expectBrowser(page.getByText("Guest 1")).toHaveCount(0);
    await page.reload();
    await expectBrowser(open()).toContainText("Guest 2");
    await expectBrowser(page.getByText("Guest 1")).toHaveCount(0);
  });

  it("moves an order the live connection says was picked up, without a reload, and ignores one this phone does not have", async () => {
    await expectBrowser(open()).toContainText("Guest 1");
    const say = (orderId: string, age: number) => page.evaluate((data) => (window as unknown as { live: { onmessage: (event: { data: string }) => void } }).live.onmessage({ data }),
      JSON.stringify({ type: "picked", id: orderId, age }));
    await say(id(9), 0);
    await say(id(2), 3 * 60_000);
    await expectBrowser(heading()).toBeVisible();
    expect(await places()).toEqual(["Guest 1", "Picked up by customer", "Guest 2"]);
    await expectBrowser(page.getByText("Leaves by itself in 2 min")).toBeVisible();
  });

  it("moves an order that is not on screen at once", async () => {
    await expectBrowser(open()).toContainText("Guest 1");
    await got(id(2));
    await expectBrowser(heading()).toBeVisible();
    expect(await places()).toEqual(["Guest 1", "Picked up by customer", "Guest 2"]);
  });
});

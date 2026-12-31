// What a cashier phone's open screens do when an order is answered on another phone, heard over the live connection
// (apps/owner/unrung/cashier.tsx): the red screen and New say which order, once, the order that takes its place cannot be
// answered by a press already on its way, and this phone's own answer is not told back to it. A real browser runs the
// screens; the Worker and its socket are stood in here. The same with a real Worker: tests/e2e/journey-j6b-cashier-orders.spec.ts.
import path from "node:path";
import { chromium, expect as expectBrowser, type Browser, type Page, type WebSocketRoute } from "@playwright/test";
import { build } from "esbuild";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

/** The cashier screen's Orders page, foot, live connection and red screen, as cashier-work.tsx puts them together. */
const harness = `
  import { createRoot } from "react-dom/client";
  import { useState } from "react";
  import { MemoryRouter } from "react-router-dom";
  import CashierRing from "@/apps/owner/counter-ring/cashier-ring";
  import { readOrderMessage, receiveOrder, turnCounterRingOn } from "@/apps/owner/counter-ring/store";
  import { KEPT_CHANGED } from "@/apps/owner/order-history/changed";
  import { BottomBar } from "@/apps/owner/screens/counter/bottom-bar";
  import { OrdersPage } from "@/apps/owner/screens/counter/orders/orders-page";
  import { setStaff } from "@/apps/owner/screens/counter/orders/session";
  import { useOrders } from "@/apps/owner/screens/counter/orders/use-orders";
  import { useCashierUnrung } from "@/apps/owner/unrung/cashier";
  const base = "/owner/businesses/b/pages/p/counter";
  setStaff({ loyalty: false });
  function App() {
    const [view, setView] = useState({ tab: null, open: {} });
    const orders = useOrders({ base, pageId: "p", linked: null });
    useCashierUnrung({ ar: false, base, orders, alerts: "on", turnOn: async () => {}, onAllow: () => {}, onSee: () => {}, hold: true, onLater: () => {} });
    const place = { base, ar: false, pageTitle: "Cafe", loyalty: false, onSignedOut: () => {} };
    return <MemoryRouter initialEntries={["/owner/"]}>
      <button type="button" onClick={() => void turnCounterRingOn()}>Ring on</button>
      <OrdersPage orders={orders} place={place} view={view} setView={setView} show={null} onShown={() => {}} again={0} />
      <BottomBar ar={false} page="orders" onPage={() => {}} stamps={false} orders={orders} onScreen={undefined} onShow={() => {}} />
      <CashierRing locale="en" />
    </MemoryRouter>;
  }
  createRoot(document.getElementById("root")).render(<App />);
  /** A push's order: kept in the phone's history, then handed to the app. */
  window.arrive = (n, id) => new Promise((done) => {
    const order = { id, table: String(n), name: "Guest " + n, items: [{ n: "Latte", q: 1 }], note: "", truncated: 0, receivedAt: Date.now() - (10 - n) * 1000 };
    const open = indexedDB.open("nextap-orders", 1);
    open.onupgradeneeded = () => { open.result.createObjectStore("orders", { keyPath: "k" }).createIndex("at", "receivedAt"); };
    open.onsuccess = () => {
      const change = open.result.transaction("orders", "readwrite");
      change.objectStore("orders").put({ ...order, k: id, b: "b", p: "p" });
      change.oncomplete = async () => {
        open.result.close();
        const url = "/owner/businesses/b/pages/p/pager-devices#order=" + btoa(JSON.stringify(order)).replace(/[+]/g, "-").replace(/[/]/g, "_").replace(/=+$/, "");
        await receiveOrder(readOrderMessage({ type: "nextap-pager-order", tag: "pager-" + n + "-" + id, title: "", body: "", url }, location.origin), () => {});
        window.dispatchEvent(new Event(KEPT_CHANGED));
        done();
      };
    };
  });
`;

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type State = { state: "waiting" | "confirmed" | "ignored"; by?: string };

describe("an order answered on another phone, heard over the live connection", () => {
  let browser: Browser;
  let page: Page;
  let script = "";
  let socket: WebSocketRoute;
  /** What the Worker says of each order. */
  let states: Map<string, State>;
  /** Every Confirm or Ignore this phone sent. */
  let sent: string[];
  /** Holds the reply to the next check, which says what was true when it was asked. */
  let holdCheck: Promise<void> | null;

  beforeAll(async () => {
    const bundle = await build({
      stdin: { contents: harness, resolveDir: process.cwd(), loader: "tsx" }, bundle: true, write: false, format: "iife", jsx: "automatic",
      alias: { "@": path.resolve(process.cwd()) }, define: { "import.meta.env.DEV": "false", "process.env.NODE_ENV": '"production"' },
    });
    script = bundle.outputFiles[0]!.text;
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser.close(); });
  beforeEach(async () => {
    await page?.context().close();
    page = await (await browser.newContext()).newPage();
    states = new Map(); sent = []; holdCheck = null;
    // the ring starts off; a test of the red screen turns it on
    let joined = () => {};
    const connected = new Promise<void>((done) => { joined = done; });
    await page.routeWebSocket(/\/counter\/live/, (route) => { socket = route; route.send(JSON.stringify({ type: "hello", cashierPhone: true, open: [] })); joined(); });
    await page.route("http://owner.test/**", async (route) => {
      const request = route.request(), url = new URL(request.url());
      if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: `<!doctype html><div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script>` });
      const order = /\/counter\/orders\/([0-9a-f-]{36})$/.exec(url.pathname)?.[1];
      if (!order || request.method() !== "POST") return route.fulfill({ json: {} });
      const { action } = request.postDataJSON() as { action: string };
      const now = states.get(order) ?? { state: "waiting" };
      if (action === "check") {
        const held = holdCheck;
        holdCheck = null;
        await held;
        return route.fulfill({ json: { order: now } });
      }
      sent.push(order);
      states.set(order, { state: "confirmed", by: "Me" });
      // the Worker tells every screen, this one too, before this phone has its reply
      socket.send(JSON.stringify({ type: "answered", id: order }));
      await new Promise((done) => setTimeout(done, 300));
      return route.fulfill({ json: {} });
    });
    await page.goto("http://owner.test/");
    await connected;
  });

  const arrive = (n: number) => page.evaluate(([at, order]) => (window as unknown as { arrive: (at: number, order: string) => Promise<void> }).arrive(at as number, order as string), [n, id(n)]);
  const elsewhere = (n: number, state: State) => { states.set(id(n), state); socket.send(JSON.stringify({ type: "answered", id: id(n) })); };
  const ringOn = async () => {
    await page.getByRole("button", { name: "Ring on" }).click();
    await page.waitForFunction(() => localStorage.getItem("nextap.owner.counterRing") === "1");
  };
  const open = () => page.getByTestId("open-order");
  const confirm = () => page.getByTestId("confirm-order");
  const undoBar = () => page.getByTestId("undo-bar");
  const notices = () => page.getByTestId("cashier-notice");

  it("on the red screen: says which order, once, and the next order's Confirm rests before it can be pressed", async () => {
    await ringOn();
    await arrive(1);
    await arrive(2);
    const box = page.getByTestId("ring-order"), main = page.getByTestId("ring-confirm");
    await expectBrowser(box).toContainText("Guest 1");
    await expectBrowser(main).toBeEnabled();
    elsewhere(1, { state: "confirmed", by: "Nour" });
    await expectBrowser(box).toContainText("Guest 2");
    await expectBrowser(main).toBeDisabled();
    await expectBrowser(page.getByTestId("ring-notice")).toHaveText("Table 1 · Already confirmed by Nour.");
    await expectBrowser(page.getByTestId("ring-notice")).toHaveCount(1);
    await expectBrowser(notices()).toHaveCount(1);
    await expectBrowser(main).toBeEnabled();
    expect(sent).toEqual([]);
  });

  it("closes the red screen when it was the only order, and says so on Orders", async () => {
    await ringOn();
    await arrive(1);
    await expectBrowser(page.getByTestId("ring-confirm")).toBeEnabled();
    elsewhere(1, { state: "ignored" });
    await expectBrowser(page.getByRole("alertdialog")).toBeHidden();
    await expectBrowser(notices()).toHaveText(/^Table 1 · Ignored on another phone\./);
    await expectBrowser(notices()).toHaveCount(1);
  });

  it("in New: the order that takes the open one's place ignores a press for a second, not only for a double tap", async () => {
    await arrive(1);
    await arrive(2);
    await expectBrowser(open()).toContainText("Guest 1");
    elsewhere(1, { state: "confirmed", by: "Nour" });
    await expectBrowser(open()).toContainText("Guest 2");
    // past the rest that follows this phone's own answer
    await page.waitForTimeout(500);
    await confirm().click();
    await page.waitForTimeout(100);
    await expectBrowser(undoBar()).toHaveCount(0);
    await expectBrowser(notices()).toHaveText(/^Table 1 · Already confirmed by Nour\./);
    await expectBrowser(notices()).toHaveCount(1);
    await page.waitForTimeout(500);
    await confirm().click();
    await expectBrowser(undoBar()).toContainText("Table 2 confirmed");
  });

  it("after this phone's own Confirm the next is as quick as before, and nothing is told back", async () => {
    await arrive(1);
    await arrive(2);
    await arrive(3);
    await expectBrowser(open()).toContainText("Guest 1");
    await page.waitForTimeout(400);
    await confirm().click();
    await expectBrowser(open()).toContainText("Guest 2");
    await page.waitForTimeout(400);
    // sends Guest 1's, whose "answered" comes back over the connection while the reply is still on its way
    await confirm().click();
    await expectBrowser(undoBar()).toContainText("Table 2 confirmed");
    await expectBrowser(open()).toContainText("Guest 3");
    await expect.poll(() => sent).toEqual([id(1)]);
    await page.waitForTimeout(800);
    await expectBrowser(notices()).toHaveCount(0);
  });

  it("asks again when a check asked before the answer is still on its way", async () => {
    let release = () => {};
    holdCheck = new Promise<void>((done) => { release = done; });
    await arrive(1);
    await expectBrowser(open()).toContainText("Guest 1");
    await page.waitForTimeout(300);
    elsewhere(1, { state: "confirmed", by: "Nour" });
    await page.waitForTimeout(300);
    release();
    await expectBrowser(notices()).toHaveText(/^Table 1 · Already confirmed by Nour\./);
    await expectBrowser(open()).toHaveCount(0);
    await expectBrowser(notices()).toHaveCount(1);
  });
});

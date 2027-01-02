// What a cashier phone's open screens do when an order is answered on another phone, heard over the live connection
// (apps/owner/unrung/cashier.tsx): the red screen and New say which order, once, the order that takes its place cannot be
// answered by a press already on its way, and this phone's own answer is not told back to it. Also a
// reload before the phone has saved its own Confirm, and a phone that lost what its answer became. A real browser runs the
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
  /** Every check this phone asked. */
  let checks: string[];
  /** Checks get no reply. */
  let deaf: boolean;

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
    states = new Map(); sent = []; checks = []; deaf = false; holdCheck = null;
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
        checks.push(order);
        if (deaf) return route.abort();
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

  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  const handled = () => page.evaluate(() => JSON.parse(localStorage.getItem("nextap.owner.counterHandled") ?? "[]") as Array<{ answeredAt?: number }>);
  /** Confirms the one ringing order on the red screen, and waits for the server's reply. */
  const confirmRinging = async () => {
    await ringOn();
    await arrive(1);
    await page.getByTestId("ring-confirm").click();
    await expect.poll(() => sent, { timeout: 8000 }).toEqual([id(1)]);
    await expect.poll(async () => (await handled()).length).toBe(1);
  };
  /** A phone reloaded by an older app between the two writes: answered in the ring's list, no state in the history. */
  const loseOutcome = async () => {
    await confirmRinging();
    await expect.poll(async () => (await handled())[0]?.answeredAt).toBeGreaterThan(0);
    await page.evaluate((key) => new Promise<void>((done) => {
      const open = indexedDB.open("nextap-orders");
      open.onsuccess = () => {
        const change = open.result.transaction("orders", "readwrite"), store = change.objectStore("orders");
        store.get(key).onsuccess = (event) => { const row = { ...(event.target as IDBRequest<Record<string, unknown>>).result }; delete row.state; delete row.doneAt; store.put(row); };
        change.oncomplete = () => { open.result.close(); done(); };
      };
    }), id(1));
    checks = [];
  };

  it("keeps its own Confirm as answered only once the history has it, so a reload in between loses nothing", async () => {
    await ringOn();
    await arrive(1);
    await expectBrowser(page.getByTestId("ring-confirm")).toBeEnabled();
    // from here the history never finishes opening
    await page.evaluate(() => { IDBFactory.prototype.open = () => ({}) as IDBOpenDBRequest; });
    await page.getByTestId("ring-confirm").click();
    await expect.poll(() => sent, { timeout: 8000 }).toEqual([id(1)]);
    await expectBrowser(page.getByRole("alertdialog")).toBeHidden();
    await expectBrowser(tab("Making 1")).toBeVisible();
    await expect.poll(async () => (await handled()).length).toBe(1);
    expect((await handled())[0]!.answeredAt).toBeUndefined();
    await page.reload();
    await expectBrowser(tab("Making 1")).toBeVisible();
    await expectBrowser(page.getByRole("alertdialog")).toBeHidden();
  });

  it("asks once about an order it answered and lost, and shows it in Making with no news line", async () => {
    await loseOutcome();
    let release = () => {};
    holdCheck = new Promise<void>((done) => { release = done; });
    await page.reload();
    await expect.poll(() => checks).toEqual([id(1)]);
    // not New and no ring while nobody knows
    await expectBrowser(tab("New 0")).toBeVisible();
    await expectBrowser(page.getByRole("alertdialog")).toBeHidden();
    release();
    await expectBrowser(tab("Making 1")).toBeVisible();
    await expectBrowser(notices()).toHaveCount(0);
    // it is saved now: with another order open, so no open card asks for itself, the next opening has nothing to ask about it
    await arrive(2);
    await expectBrowser(tab("New 1")).toBeVisible();
    await page.reload();
    await expectBrowser(tab("Making 1")).toBeVisible();
    await expect.poll(() => checks).toContain(id(2));
    await page.waitForTimeout(500);
    expect(checks.filter((one) => one === id(1))).toHaveLength(1);
  });

  it("puts a lost order back in New, without ringing, when the server says it still waits, and drops an ignored one", async () => {
    await loseOutcome();
    states.set(id(1), { state: "waiting" });
    await page.reload();
    await expectBrowser(tab("New 1")).toBeVisible();
    await expectBrowser(page.getByRole("alertdialog")).toBeHidden();
    expect((await handled())[0]!.answeredAt).toBeUndefined();
    states.set(id(1), { state: "ignored" });
    await page.reload();
    await expectBrowser(tab("New 0")).toBeVisible();
    await expectBrowser(tab("Making 0")).toBeVisible();
  });

  it("asks about a lost order again when the connection is back, if its check got no reply", async () => {
    await loseOutcome();
    deaf = true;
    await page.reload();
    await expect.poll(() => checks.length).toBe(1);
    await page.waitForTimeout(300);
    expect(checks).toHaveLength(1);
    deaf = false;
    await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
    await expectBrowser(tab("Making 1")).toBeVisible();
    expect(checks).toHaveLength(2);
  });
});

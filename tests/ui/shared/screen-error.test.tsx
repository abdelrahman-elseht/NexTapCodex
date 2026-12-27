import path from "node:path";
import { chromium, expect as expectBrowser, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { build } from "esbuild";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

/** A menu and two screens, the first one's file failing to load, as a dropped connection or a removed file does. */
const harness = `
  import { lazy, Suspense, useState } from "react";
  import { createRoot } from "react-dom/client";
  import { LocaleProvider } from "@/apps/shared/locale";
  import { latePart, ScreenBoundary } from "@/apps/shared/screen-error";
  const Broken = lazy(() => Promise.reject(new TypeError("Failed to fetch dynamically imported module")));
  // a part beside the screen whose file only loads with a connection
  const Late = latePart(() => navigator.onLine && !location.search.includes("gone")
    ? Promise.resolve({ default: () => <p id="late">Being made</p> }) : Promise.reject(new TypeError("Failed to fetch dynamically imported module")));
  const locale = location.search.includes("ar") ? "ar" : "en";
  const orders = location.search.includes("orders");
  function App() {
    const [screen, setScreen] = useState("broken");
    return <LocaleProvider locale={locale}>
      <nav><button onClick={() => setScreen("fine")}>Fine screen</button><button onClick={() => setScreen("broken")}>Broken screen</button></nav>
      <main><ScreenBoundary resetKey={screen} menu={!orders} ordersWaiting={orders}>
        {screen === "fine" ? <p id="fine">All good</p> : <Suspense fallback={null}><Broken /></Suspense>}
      </ScreenBoundary></main>
    </LocaleProvider>;
  }
  function Beside() {
    const [shown, setShown] = useState(false);
    return <LocaleProvider locale={locale}><button onClick={() => setShown(true)}>Show part</button>{shown && <Late />}</LocaleProvider>;
  }
  createRoot(document.getElementById("root")).render(location.search.includes("late") ? <Beside /> : <App />);
`;

describe("a screen that cannot open", () => {
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  let script = "";
  let loads = 0;

  beforeAll(async () => {
    const bundle = await build({
      stdin: { contents: harness, resolveDir: process.cwd(), loader: "tsx" }, bundle: true, write: false, format: "iife", jsx: "automatic",
      alias: { "@": path.resolve(process.cwd()) }, define: { "process.env.NODE_ENV": '"production"' },
    });
    script = bundle.outputFiles[0]!.text;
    browser = await chromium.launch({ headless: true });
  }, 60_000);

  beforeEach(async () => {
    await context?.close();
    context = await browser.newContext();
    page = await context.newPage();
    loads = 0;
    await page.route("http://app.test/**", (route) => {
      if (route.request().url().endsWith("/app.js")) return route.fulfill({ contentType: "text/javascript", body: script });
      loads += 1;
      return route.fulfill({ contentType: "text/html", body: '<!doctype html><meta charset="utf-8"><div id="root"></div><script src="/app.js"></script>' });
    });
  });

  afterAll(async () => { await browser?.close(); });

  it("says so under the menu, and clears when the person goes to another screen", async () => {
    await page.goto("http://app.test/");
    await expectBrowser(page.getByRole("alert")).toContainText("This screen couldn't open");
    await page.getByRole("button", { name: "Fine screen" }).click();
    await expectBrowser(page.locator("main")).toHaveText("All good");
    expect(await page.evaluate(() => document.querySelector("#fine")!.parentElement!.tagName)).toBe("MAIN");
    await page.getByRole("button", { name: "Broken screen" }).click();
    await expectBrowser(page.getByRole("alert")).toContainText("This screen couldn't open");
    expect(loads).toBe(1);
  });

  it("loads the page again only when Try again is pressed", async () => {
    await page.goto("http://app.test/");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => loads).toBe(2);
    await expectBrowser(page.getByRole("alert")).toBeVisible();
    await page.waitForTimeout(300);
    expect(loads).toBe(2);
  });

  it("stays on the page when offline instead of reloading into the browser's error page", async () => {
    await page.goto("http://app.test/");
    await expectBrowser(page.getByRole("alert")).toBeVisible();
    await context.setOffline(true);
    await page.getByRole("button", { name: "Try again" }).click();
    await expectBrowser(page.getByRole("alert")).toContainText("You're offline");
    expect(loads).toBe(1);
  });

  it("tells a cashier that orders may be waiting, in Arabic too", async () => {
    await page.goto("http://app.test/?orders");
    await expectBrowser(page.getByRole("alert")).toContainText("Orders may be waiting: reload now");
    await expectBrowser(page.getByRole("button", { name: "Reload" })).toBeVisible();
    await page.goto("http://app.test/?orders-ar");
    await expectBrowser(page.getByRole("alert")).toContainText("طلبات في الانتظار");
  });

  it("says nothing about a part that could not load offline, and loads it when the connection returns", async () => {
    await page.goto("http://app.test/?late");
    await context.setOffline(true);
    await page.getByRole("button", { name: "Show part" }).click();
    await page.waitForTimeout(300);
    await expectBrowser(page.getByRole("alert")).toHaveCount(0);
    await context.setOffline(false);
    await expectBrowser(page.locator("#late")).toHaveText("Being made");
    expect(loads).toBe(1);
  });

  it("still says orders may be waiting when a part fails with a connection", async () => {
    await page.goto("http://app.test/?late&gone");
    await page.getByRole("button", { name: "Show part" }).click();
    await expectBrowser(page.getByRole("alert")).toContainText("Orders may be waiting");
  });
});

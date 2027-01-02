// The cashier phone's example orders (apps/owner/screens/counter/examples/) are the real open order with made-up data: each case
// has every part its tour lights, and nothing of it can be pressed, asked, sent or kept.
import path from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import { build } from "esbuild";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EXAMPLE_IDS, exampleTours } from "@/apps/owner/help/topics/example-tours";

let browser: Browser, page: Page, script: string;
type Fake = { touched: string[]; mount: (mount: object) => void; held: () => unknown; reconnect: () => void };

beforeAll(async () => {
  const bundle = await build({ entryPoints: [path.resolve("tests/ui/owner/cashier-examples-harness.tsx")], bundle: true, write: false, format: "iife", jsx: "automatic",
    outdir: "out", loader: { ".css": "empty" }, alias: { "@": path.resolve(process.cwd()) }, logLevel: "error",
    define: { "import.meta.env.DEV": "false", "import.meta.env.PROD": "false", "import.meta.env": "{}", "process.env.NODE_ENV": '"production"' } });
  script = bundle.outputFiles.find((file) => file.path.endsWith(".js"))!.text;
  browser = await chromium.launch();
}, 60_000);
afterAll(() => browser?.close());
beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  // an address of its own, so storage and the order history work
  await page.route("https://cafe.test/**", (route) => route.fulfill({ contentType: "text/html", body: '<!doctype html><main id="root"></main>' }));
  await page.goto("https://cafe.test/owner/help/examples");
  await page.addScriptTag({ content: script });
  return () => page.close();
});
const mount = (props: object) => page.evaluate((given) => (window as unknown as Fake).mount(given), props);
const EMPTY = { records: [], notices: 0, answers: { held: null, sending: [], failed: [] }, ring: 0, handled: 0 };

describe("example orders", () => {
  it.each(EXAMPLE_IDS.flatMap((id) => [[id, "en"], [id, "ar"]] as const))("%s (%s) shows what its tour lights, and nothing of it works", async (id, locale) => {
    const errors: string[] = [], requests: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("request", (request) => requests.push(request.url()));
    await mount({ id, ar: locale === "ar" });
    await page.getByTestId("example-order").waitFor();
    const shown = await page.locator("[data-help]").evaluateAll((all) => all.map((one) => one.getAttribute("data-help")));
    for (const step of exampleTours[EXAMPLE_IDS.indexOf(id)]!.steps) expect(shown, step.say.en).toContain(step.anchor);
    expect(await page.getByTestId("example-label").innerText()).toBe(locale === "ar" ? "مثال، ليس طلبًا حقيقيًا" : "Example, not a real order");

    // a finger and the keyboard find nothing in it
    const box = page.getByTestId("example-order");
    expect(await box.evaluate((element) => (element as HTMLElement).inert)).toBe(true);
    // past the settle time of a just opened order, then every button and link pressed by a script, which `inert` does not stop
    await page.waitForTimeout(1100);
    const before = await box.innerHTML();
    const pressed = await box.evaluate((element) => { const all = [...element.querySelectorAll<HTMLElement>("button, a")]; all.forEach((one) => one.click());
      element.querySelectorAll("form").forEach((form) => form.requestSubmit()); return all.length; });
    expect(pressed).toBeGreaterThan(2);
    await page.evaluate(() => (window as unknown as Fake).reconnect());
    await page.waitForTimeout(200);
    expect(await box.innerHTML()).toBe(before);
    expect(await page.evaluate(() => (window as unknown as Fake).touched)).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as Fake).held())).toEqual(EMPTY);
    expect(requests).toEqual([]);
    expect(errors).toEqual([]);
  });

  it("lists every case under its tab, without those about what the café does not have", async () => {
    const listed = () => page.locator("[data-example]").evaluateAll((all) => all.map((one) => one.getAttribute("data-example")));
    await mount({});
    expect(await listed()).toEqual([...EXAMPLE_IDS]);
    expect(await page.locator("h2").allInnerTexts()).toEqual(["New", "Making", "Ready", "Later", "Problems"]);
    await mount({ stamps: false, lateMinutes: 0 });
    expect(await listed()).toEqual(EXAMPLE_IDS.filter((id) => !["gift", "number", "late"].includes(id)));
  });
});

// The setup's photo reading in a real browser, with the reader's answers made up: no screenshot is left unread in silence,
// a failed style read is said and tried again alone, and how many reads each press asks for.
import path from "node:path";
import { chromium, expect as expectBrowser, type Browser, type Page, type Route } from "@playwright/test";
import { build } from "esbuild";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const harness = `
  import { createRoot } from "react-dom/client";
  import { useCallback, useState } from "react";
  import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
  import { emptyStatuses } from "@/apps/owner/screens/onboarding/types";
  import { ReadingProvider } from "@/apps/owner/screens/setup/reading";
  import { ReadingNotice } from "@/apps/owner/screens/setup/reading-notice";
  import SendScreen from "@/apps/owner/screens/setup/screens/send";
  import { SetupContext, StepFrameContext } from "@/apps/owner/screens/setup/step";
  function App() {
    const [at, setAt] = useState("send");
    const [model, setModel] = useState(() => normalizeProfileModel({}, "ltr"));
    const [fields, setFields] = useState(emptyStatuses);
    const [frame, setFrame] = useState(null);
    // one function for the screen's whole life, as the frame gives it
    const register = useCallback((next) => { window.frame = next; setFrame((now) => now?.primary === next?.primary ? now : next); }, []);
    const state = { businessId: "b1", pageId: "p1", locale: "en", ctx: {}, plan: { catalog: true }, aiAvailable: true,
      position: { at }, go: setAt, model, update: setModel, fields, setFields };
    return <SetupContext.Provider value={state}><StepFrameContext.Provider value={register}>
      <ReadingProvider>
        <ReadingNotice />
        {at === "send" ? <SendScreen /> : <button type="button" onClick={() => setAt("send")}>Back to send</button>}
      </ReadingProvider>
      <button type="button" data-main onClick={async () => { if (await window.frame.onPrimary() !== false && at === "send") setAt("cafe"); }}>{frame?.primary ?? "Continue"}</button>
    </StepFrameContext.Provider></SetupContext.Provider>;
  }
  createRoot(document.getElementById("root")).render(<App />);
`;

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const shots = (count: number) => Array.from({ length: count }, (_, index) => ({ name: `shot-${index + 1}.png`, mimeType: "image/png", buffer: PNG }));

describe("new setup: reading the screenshots", () => {
  let browser: Browser;
  let page: Page;
  let script = "";
  /** Every read asked of the reader, as `route:photos`. */
  let reads: string[] = [];
  const fail = { brand: false };
  let unclear = false;

  const answer = (url: string, body: { images?: unknown[] } | undefined): { status: number; body: unknown } => {
    const read = /\/onboarding\/(profile|brand)$/.exec(url)?.[1];
    if (!read) return { status: 200, body: {} };
    reads.push(`${read}:${body?.images?.length ?? 0}`);
    if (read === "brand") return fail.brand ? { status: 500, body: { error: "down" } } : { status: 200, body: { serviceOptions: [] } };
    return { status: 200, body: { fields: {}, logoCandidate: null, coverCandidate: null, skipped: unclear ? [{ imageIndex: 0, reason: "unreadable_photo" }] : [] } };
  };
  const serve = (route: Route) => {
    const request = route.request();
    if (!request.url().includes("/owner/")) return route.fulfill({ contentType: "text/html", body: `<!doctype html><div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script>` });
    if (request.url().endsWith("/owner/batch")) {
      const { parts } = request.postDataJSON() as { parts: Array<{ path: string; body?: { images?: unknown[] } }> };
      return route.fulfill({ json: { parts: parts.map((part) => answer(part.path, part.body)) } });
    }
    const { status, body } = answer(request.url(), request.method() === "POST" ? request.postDataJSON() as { images?: unknown[] } : undefined);
    return route.fulfill({ status, json: body });
  };

  beforeAll(async () => {
    const bundle = await build({
      stdin: { contents: harness, resolveDir: process.cwd(), loader: "tsx" }, bundle: true, write: false, format: "iife", jsx: "automatic",
      alias: { "@": path.resolve(process.cwd()) }, loader: { ".css": "empty" }, define: { "import.meta.env.DEV": "false", "process.env.NODE_ENV": '"production"' },
    });
    script = bundle.outputFiles[0]!.text;
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser.close(); });
  beforeEach(async () => {
    await page?.context().close();
    page = await browser.newPage();
    reads = [];
    fail.brand = false;
    unclear = false;
    await page.route("https://owner.test/**", serve);
    await page.goto("https://owner.test/");
  });

  const pick = (count: number) => page.locator("input[data-input=social]").setInputFiles(shots(count));
  const held = () => page.locator("[data-tile=social] [data-tile-status]");
  /** Presses the main button and gives the reads it asked for, once nothing more follows. */
  const press = async (expected: string[]) => {
    reads = [];
    await page.locator("[data-main]").click();
    await expect.poll(() => reads.length, { timeout: 20_000 }).toBeGreaterThanOrEqual(expected.length);
    await page.waitForTimeout(1000);
    expect(reads).toEqual(expected);
    reads = [];
  };
  const toSend = () => page.getByRole("button", { name: "Back to send" }).click();
  const removeOne = async () => {
    await page.locator("[data-tile=social] button").click();
    // no styles here, so the sheet's backdrop lies over it: the buttons are pressed directly
    await page.getByRole("button", { name: "Remove photo" }).first().dispatchEvent("click");
    await page.getByRole("button", { name: "Close" }).dispatchEvent("click");
  };

  it("takes only as many screenshots as one reading takes, says so, and reads a swapped one on the next press", async () => {
    await pick(12);
    await expectBrowser(held()).toHaveText("6 screenshots");
    await expectBrowser(page.locator("[data-banner]")).toHaveText("6 screenshots at most. 6 not added. Remove one to add another.");
    expect(reads).toEqual([]);
    // as many reads as before the limit was said: twelve added used to ask these two and drop six
    await press(["profile:6", "brand:6"]);

    await toSend();
    await pick(1);
    await expectBrowser(page.locator("[data-banner]")).toHaveText("6 screenshots at most. 1 not added. Remove one to add another.");
    await press([]);

    await toSend();
    await removeOne();
    await pick(1);
    await expectBrowser(held()).toHaveText("6 screenshots");
    await expectBrowser(page.locator("[data-banner]")).toHaveCount(0);
    expect(reads).toEqual([]);
    await press(["profile:1"]);
  });

  it("takes a clearer screenshot in the place of an unclear one while all six are held", async () => {
    unclear = true;
    await pick(6);
    await press(["profile:6", "brand:6"]);
    await toSend();
    const chooser = page.waitForEvent("filechooser");
    await page.locator("[data-problem] button").click();
    await (await chooser).setFiles(shots(1));
    await expectBrowser(held()).toHaveText("6 screenshots");
    await expectBrowser(page.locator("[data-banner]")).toHaveCount(0);
  });

  it("says that the style and services were not read, on every screen, and Try again reads only them", async () => {
    fail.brand = true;
    await pick(2);
    await press(["profile:2", "brand:2"]);
    await expectBrowser(page.locator("[data-reading-notice]")).toContainText("We could not read your photos");

    await toSend();
    await expectBrowser(page.locator("[data-problem]")).toContainText("We could not read your photos");
    fail.brand = false;
    await page.locator("[data-problem] button").click();
    await expect.poll(() => reads.length, { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
    await page.waitForTimeout(1000);
    expect(reads).toEqual(["brand:2"]);
    await expectBrowser(page.locator("[data-problem]")).toHaveCount(0);
  });
});

import path from "node:path";
import { chromium, expect as expectBrowser, type Browser, type Page } from "@playwright/test";
import { build } from "esbuild";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { TAP_QUIET_MS } from "@/apps/owner/unrung/busy";

/** A screen whose fields already hold saved values, as the connected phones page does. "?later" holds the order back. */
const harness = `
  import { createRoot } from "react-dom/client";
  import { useState } from "react";
  import { ownerRequest } from "@/apps/owner/api";
  import { UnrungLine, UnrungWindow, useUnrungWindow } from "@/apps/owner/unrung/window";
  function App() {
    const [ids, setIds] = useState(location.search === "?later" ? [] : ["one"]);
    window.arrive = () => setIds(["one"]);
    const view = useUnrungWindow(ids, false);
    const [tables, setTables] = useState("8");
    return <main>
      {view.line && <UnrungLine ar={false} count={view.count} onShow={view.show} />}
      <label>Tables <input inputMode="numeric" value={tables} onChange={(event) => setTables(event.target.value)} /></label>
      <label>Phone <input type="tel" defaultValue="01012345678" /></label>
      <label>About <textarea defaultValue="Coffee and cake" /></label>
      <button type="button" onClick={() => void ownerRequest("/owner/save", { method: "PUT", body: "{}" })}>Save</button>
      <p>Somewhere else</p>
      <UnrungWindow ar={false} open={view.visible} count={view.count} why="No phone rang." oldest={undefined} onSee={view.see} onLater={view.later} />
    </main>;
  }
  createRoot(document.getElementById("root")).render(<App />);
`;

describe("when the window about an order that rang no phone opens", () => {
  let browser: Browser;
  let page: Page;
  let script = "";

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
    await page?.close();
    page = await browser.newPage();
    await page.route("http://owner.test/**", (route) => route.request().url().includes("/owner/")
      ? route.fulfill({ contentType: "application/json", body: "{}" })
      : route.fulfill({ contentType: "text/html", body: `<!doctype html><div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script>` }));
  });

  const opened = () => page.getByTestId("unrung-window");
  const line = () => page.getByTestId("unrung-line");

  it("opens on a screen whose fields only show saved values", async () => {
    await page.goto("http://owner.test/");
    await expectBrowser(opened()).toBeVisible();
  });

  it("waits while what someone typed is not saved, and opens once it is", async () => {
    await page.goto("http://owner.test/?later");
    await page.getByLabel("Tables").fill("12");
    await page.getByText("Somewhere else").click();
    await page.evaluate(() => (window as unknown as { arrive: () => void }).arrive());
    // longer than the quiet moment after a tap, so only the unsaved number holds it
    await page.waitForTimeout(TAP_QUIET_MS + 600);
    await expectBrowser(line()).toBeVisible();
    await expectBrowser(opened()).toBeHidden();
    await page.getByRole("button", { name: "Save" }).click();
    await expectBrowser(opened()).toBeVisible({ timeout: 10_000 });
  });
});

import { createServer } from "node:http";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, describe, expect, it } from "vitest";
import { renderProfilePage } from "../../workers/phase1-foundation/src/profile-ui/profile-renderer";

const profile = {
  analyticsPageId: "catalog-page", catalogEnabled: true, language: "en" as const, direction: "ltr" as const,
  brandName: "Catalog fixture", businessName: "Catalog fixture", logo: { src: "/logo.svg", alt: "Logo" },
  cover: { src: "/cover.webp", alt: "Cover" }, location: "Cairo", openStatus: "Open", rating: "5.0",
  contact: { phone: "+201000000000" }, actions: { directions: "https://example.invalid/maps" }, services: [], topPicks: [],
  testimonials: [], about: { heading: "About", body: "Fixture" }, gallery: [], socialLinks: [], openingHours: [],
  branches: [], faqs: [], payments: [], footerLogo: { src: "/logo.svg", alt: "Logo" },
};

const execFileAsync = promisify(execFile);
const commandTimeoutMs = 10_000;

async function stopBrowser(browser: ChildProcess, stderr: string): Promise<void> {
  if (browser.exitCode !== null || browser.signalCode !== null) return;
  const exited = new Promise<void>((resolve) => browser.once("exit", () => resolve()));
  if (process.platform === "win32") {
    try { await execFileAsync("taskkill", ["/pid", String(browser.pid), "/t", "/f"]); } catch { browser.kill(); }
  } else if (browser.pid) {
    try { process.kill(-browser.pid, "SIGTERM"); } catch { browser.kill("SIGTERM"); }
  }
  await Promise.race([exited, delay(5_000)]);
  if (browser.exitCode === null && browser.signalCode === null) browser.kill("SIGKILL");
  if (browser.exitCode === null && browser.signalCode === null) await Promise.race([exited, delay(1_000)]);
  if (browser.exitCode === null && browser.signalCode === null) throw new Error(`Chromium did not exit during cleanup. stderr: ${stderr || "<empty>"}`);
}

describe("same-page public catalog", () => {
  let server: ReturnType<typeof createServer> | undefined;
  let browser: ReturnType<typeof spawn> | undefined;
  let temp: string | undefined;
  let socket: WebSocket | undefined;
  let browserStderr = "";
  let browserFailure: Error | undefined;
  afterEach(async () => {
    socket?.close();
    if (browser) await stopBrowser(browser, browserStderr);
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    if (temp) await rm(temp, { recursive: true, force: true });
  });

  it("loads once in the same document and summarizes selected product actions without Worker posts", async () => {
    const html = renderProfilePage(profile);
    const script = await readFile("workers/phase1-foundation/public/profile-assets/profile.js", "utf8");
    const sha256 = "a".repeat(64);
    const reference = { pageId: "catalog-page", revision: 1, sha256, artifactKey: `catalogs/catalog-page/${sha256}.json` };
    const payload = { pageId: "catalog-page", products: [
      { id: "picked", productCode: "P1", title: { en: "Picked" }, options: [{ name: { en: "Size" }, values: [{ en: "Large" }] }], priceMinor: 1250 },
      { id: "not-picked", productCode: "P2", title: { en: "Not picked" }, options: [], priceMinor: 500 },
    ], tracking: { productIds: ["picked"] } };
    const requests: string[] = [];
    server = createServer((request, response) => {
      requests.push(`${request.method} ${request.url}`);
      if (request.url === "/profile-assets/profile.js") return void response.writeHead(200, { "content-type": "text/javascript" }).end(script);
      if (request.url === "/catalogs/catalog-page/current.json") return void response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(reference));
      if (request.url === `/${reference.artifactKey}`) return void response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(payload));
      response.writeHead(200, { "content-type": "text/html" }).end(html);
    });
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    const address = server.address(); if (!address || typeof address === "string") throw new Error("Fixture server did not bind");
    const candidates = [
      process.env.CHROME_BIN,
      process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, "Google/Chrome/Application/chrome.exe"),
      process.env["PROGRAMFILES(X86)"] && join(process.env["PROGRAMFILES(X86)"], "Google/Chrome/Application/chrome.exe"),
      process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Google/Chrome/Application/chrome.exe"),
      "/usr/bin/google-chrome",
      "/usr/bin/chromium",
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ].filter((path): path is string => Boolean(path));
    const executable = candidates.find((path) => existsSync(path));
    if (!executable) throw new Error("Chrome or Chromium not found; set CHROME_BIN to its executable path");
    temp = await mkdtemp(join(tmpdir(), "nextap-public-catalog-ui-"));
    browser = spawn(executable, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=0", `--user-data-dir=${temp}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"], detached: process.platform !== "win32" });
    browser.stderr?.setEncoding("utf8");
    browser.stderr?.on("data", (chunk: string) => { browserStderr = (browserStderr + chunk).slice(-4_000); });
    browser.once("error", (error) => { browserFailure = error; });
    browser.once("exit", (code, signal) => { if (code !== null || signal) browserFailure = new Error(`Chromium exited unexpectedly (code=${code}, signal=${signal}); stderr: ${browserStderr || "<empty>"}`); });
    const portFile = join(temp, "DevToolsActivePort");
    let port = 0;
    for (let i = 0; i < 200 && !port; i++) { try { port = Number((await readFile(portFile, "utf8")).split("\n")[0]); } catch { await delay(50); } }
    if (!port) throw new Error("Chromium DevTools port was not created");
    let target: { webSocketDebuggerUrl: string } | undefined;
    for (let i = 0; i < 200 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json() as Array<{ type: string; webSocketDebuggerUrl: string }>).find((entry) => entry.type === "page"); } catch { await delay(50); } }
    if (!target) throw new Error("Chromium page target was not created");
    socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise<void>((resolve, reject) => { socket!.addEventListener("open", () => resolve(), { once: true }); socket!.addEventListener("error", () => reject(new Error("CDP connection failed")), { once: true }); });
    interface CdpResponse { id?: number; error?: { message?: string }; result?: { result?: { value?: unknown } } }
    let sequence = 0; const pending = new Map<number, { resolve: (message: CdpResponse) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
    const rejectPending = (error: Error) => { for (const request of pending.values()) { clearTimeout(request.timer); request.reject(error); } pending.clear(); };
    socket.addEventListener("message", (event) => { const message = JSON.parse(String(event.data)) as CdpResponse; if (message.id) { const request = pending.get(message.id); if (request) { clearTimeout(request.timer); pending.delete(message.id); if (message.error) request.reject(new Error(`CDP command failed: ${message.error.message || "unknown error"}`)); else request.resolve(message); } } });
    socket.addEventListener("close", () => rejectPending(new Error("CDP socket closed")));
    socket.addEventListener("error", () => rejectPending(new Error("CDP socket failed")));
    const send = (method: string, params: object = {}) => new Promise<CdpResponse>((resolve, reject) => { if (browserFailure) return reject(browserFailure); const id = ++sequence; const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP ${method} timed out after ${commandTimeoutMs}ms${browserStderr ? `; Chromium stderr: ${browserStderr}` : ""}`)); }, commandTimeoutMs); pending.set(id, { resolve, reject, timer }); try { socket!.send(JSON.stringify({ id, method, params })); } catch (error) { clearTimeout(timer); pending.delete(id); reject(error instanceof Error ? error : new Error(String(error))); } });
    const evaluate = async (expression: string): Promise<unknown> => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
    await send("Page.enable"); await send("Runtime.enable"); await send("Page.navigate", { url: `http://127.0.0.1:${address.port}/profile` });
    for (let i = 0; i < 200 && !(await evaluate("document.readyState === 'complete'")); i++) await delay(50);
    await evaluate("window.__gaEvents=[]; window.gtag=(...args)=>window.__gaEvents.push(args)");
    const originalHref = await evaluate("location.href");
    await evaluate("document.querySelector('[data-profile-view=catalog]').click()");
    for (let i = 0; i < 200 && !(await evaluate("document.querySelector('[data-catalog-content] h2')?.textContent === 'Picked'")); i++) await delay(50);
    expect(await evaluate("document.querySelector('[data-profile-panel=home]').hidden && !document.querySelector('[data-profile-panel=catalog]').hidden")).toBe(true);
    expect(await evaluate("Boolean(document.querySelector('[data-catalog-content] [data-analytics-product=picked]') && !document.querySelector('[data-catalog-content] article:nth-of-type(2) [data-analytics-product]'))")).toBe(true);
    await evaluate("document.querySelector('[data-profile-view=home]').click(); document.querySelector('[data-profile-view=catalog]').click(); document.querySelector('[data-analytics-product=picked]').click(); document.querySelector('[data-profile-view=home]').click(); document.querySelector('[data-profile-view=catalog]').click(); [...document.querySelectorAll('[data-catalog-content] button:not([data-analytics-product])')][0].click(); document.querySelector('[data-profile-view=home]').click(); window.dispatchEvent(new Event('pagehide')); window.dispatchEvent(new Event('pagehide'))");
    expect(await evaluate("location.href")).toBe(originalHref);
    expect(requests.filter((url) => url.includes("/catalogs/")).sort()).toEqual(["GET /catalogs/catalog-page/current.json", `GET /${reference.artifactKey}`].sort());
    expect(requests.filter((url) => url.startsWith("POST "))).toEqual([]);
    expect(await evaluate("window.__gaEvents")).toEqual([["event", "profile_session_summary", { page_id: "catalog-page", items: [{ item_id: "picked", quantity: 1 }] }]]);
  });
});

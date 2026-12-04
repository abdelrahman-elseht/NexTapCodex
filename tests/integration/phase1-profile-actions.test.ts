import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { existsSync } from "node:fs";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, describe, expect, it } from "vitest";
import { renderCatalogPage, renderProfilePage } from "../../workers/phase1-foundation/src/profile-ui/profile-renderer";

const profile = {
  language: "en" as const,
  direction: "ltr" as const,
  brandName: "Analytics fixture",
  businessName: "Analytics fixture",
  analyticsPageId: "page-fixture-1",
  analyticsActions: ["phone", "directions"] as Array<"phone" | "whatsapp" | "directions">,
  logo: { src: "/logo.svg", alt: "Analytics fixture" },
  cover: { src: "/cover.webp", alt: "Fixture cover" },
  location: "Toronto",
  openStatus: "Open",
  rating: "5.0",
  contact: { phone: "+14165550148", whatsapp: "https://wa.me/14165550148" },
  actions: { directions: "https://maps.example.test/fixture" },
  services: [],
  topPicks: [],
  testimonials: [],
  about: { heading: "About", body: "A local browser fixture." },
  gallery: [],
  socialLinks: [],
  openingHours: [],
  branches: [],
  faqs: [],
  payments: [],
  footerLogo: { src: "/logo.svg", alt: "Analytics fixture" },
};

interface CdpMessage {
  id?: number;
  method?: string;
  result?: Record<string, unknown>;
  error?: { message?: string };
  params?: Record<string, unknown>;
}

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

class DevToolsPage {
  private nextId = 0;
  private readonly pending = new Map<number, (message: CdpMessage) => void>();
  private readonly eventListeners = new Map<string, Array<(params: Record<string, unknown>) => void>>();

  constructor(private readonly socket: WebSocket) {
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as CdpMessage;
      if (message.id !== undefined) {
        this.pending.get(message.id)?.(message);
        this.pending.delete(message.id);
      } else if (message.method && message.params) {
        for (const listener of this.eventListeners.get(message.method) || []) listener(message.params);
      }
    });
    const fail = (message: string) => { for (const [id, resolve] of this.pending) { this.pending.delete(id); resolve({ error: { message } }); } };
    socket.addEventListener("close", () => fail("CDP socket closed"));
    socket.addEventListener("error", () => fail("CDP socket failed"));
  }

  static async connect(url: string): Promise<DevToolsPage> {
    const socket = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", () => reject(new Error("Unable to connect to the local browser")), { once: true });
    });
    return new DevToolsPage(socket);
  }

  async send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const id = ++this.nextId;
    const response = new Promise<CdpMessage>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP ${method} timed out after ${commandTimeoutMs}ms`)); }, commandTimeoutMs);
      this.pending.set(id, (message) => { clearTimeout(timer); resolve(message); });
    });
    try { this.socket.send(JSON.stringify({ id, method, params })); } catch (error) { this.pending.delete(id); throw error; }
    const message = await response;
    if (message.error) throw new Error(`${message.error.message || `Browser command failed: ${method}`}`);
    return message.result || {};
  }

  async evaluate<T>(expression: string): Promise<T> {
    const result = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    const exception = result.exceptionDetails as { text?: string } | undefined;
    if (exception) throw new Error(exception.text || "Browser evaluation failed");
    return (result.result as { value: T }).value;
  }

  on(method: string, listener: (params: Record<string, unknown>) => void): void {
    const listeners = this.eventListeners.get(method) || [];
    listeners.push(listener);
    this.eventListeners.set(method, listeners);
  }

  close(): void {
    this.socket.close();
  }
}

async function waitFor<T>(read: () => Promise<T | undefined>, description: string): Promise<T> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const result = await read();
    if (result !== undefined) return result;
    await delay(50);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

describe("public profile action analytics in Chromium", () => {
  let browser: ChildProcess | undefined;
  let devTools: DevToolsPage | undefined;
  let temporaryDirectory: string | undefined;
  let server: ReturnType<typeof createServer> | undefined;
  let browserStderr = "";
  let browserFailure: Error | undefined;
  const actionRequests: Array<{ body: string; contentType: string | undefined }> = [];
  const workerRequests: string[] = [];

  afterEach(async () => {
    devTools?.close();
    if (browser) await stopBrowser(browser, browserStderr);
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
    actionRequests.length = 0;
  });

  it("collects clicks locally, emits one GA4 session summary, and leaves links usable without JavaScript", async () => {
    const html = renderProfilePage({ ...profile, catalogEnabled: false });
    const catalog = renderCatalogPage({
      language: "en", direction: "ltr", brandName: "Analytics fixture", heading: "Menu",
      searchLabel: "Search", filterLabel: "Filter", categories: [], offers: [], footerLogo: profile.footerLogo,
      analyticsPageId: "page-fixture-1", products: [
        { id: "tracked-item", name: "Tracked", description: "Selected", price: "$1", image: profile.logo, analyticsTracked: true },
        { id: "untracked-item", name: "Untracked", description: "Not selected", price: "$2", image: profile.logo },
      ],
    });
    const script = await readFile("workers/phase1-foundation/public/profile-assets/profile.js", "utf8");
    server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
      if (request.url === "/profile-assets/profile.js") {
        response.writeHead(200, { "content-type": "text/javascript" }).end(script);
        return;
      }
      if (request.url === "/api/analytics/action" && request.method === "POST") {
        actionRequests.push({ body: await readBody(request), contentType: request.headers["content-type"] });
        response.writeHead(204).end();
        return;
      }
      if (request.url?.startsWith("/api/")) workerRequests.push(`${request.method} ${request.url}`);
      if (request.url === "/catalog") {
        response.writeHead(200, { "content-type": "text/html" }).end(catalog);
        return;
      }
      response.writeHead(200, { "content-type": "text/html" }).end(html);
    });
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Fixture server did not bind a TCP port");

    const browserConfigPath = join(process.env.HOME || process.env.USERPROFILE || "", ".codex/playwright.json");
    const configuredBrowser = existsSync(browserConfigPath)
      ? (JSON.parse(await readFile(browserConfigPath, "utf8")) as { browser: { launchOptions: { executablePath: string } } }).browser.launchOptions.executablePath
      : process.env.CHROME_BIN || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "");
    if (!configuredBrowser) throw new Error("Set CHROME_BIN or provide ~/.codex/playwright.json with a Chromium executable path");
    temporaryDirectory = await mkdtemp(join(tmpdir(), "nextap-profile-actions-"));
    browser = spawn(configuredBrowser, [
      "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
      "--remote-debugging-port=0", `--user-data-dir=${temporaryDirectory}`, "about:blank",
    ], {
      stdio: ["ignore", "ignore", "pipe"],
      detached: process.platform !== "win32",
      env: {
        ...process.env,
        LD_LIBRARY_PATH: "/home/supabase/.local/share/playwright-runtime/usr/lib/x86_64-linux-gnu",
      },
    });
    browser.stderr?.setEncoding("utf8");
    browser.stderr?.on("data", (chunk: string) => { browserStderr = (browserStderr + chunk).slice(-4_000); });
    browser.once("error", (error) => { browserFailure = error; });
    browser.once("exit", (code, signal) => { if (code !== null || signal) browserFailure = new Error(`Chromium exited unexpectedly (code=${code}, signal=${signal}); stderr: ${browserStderr || "<empty>"}`); });
    const activePortFile = join(temporaryDirectory, "DevToolsActivePort");
    const activePort = await waitFor(async () => {
      if (browserFailure) throw browserFailure;
      try {
        return Number((await readFile(activePortFile, "utf8")).split("\n")[0]);
      } catch {
        return undefined;
      }
    }, "Chromium DevTools port");
    const target = await waitFor(async () => {
      try {
        const response = await fetch(`http://127.0.0.1:${activePort}/json/list`);
        const targets = await response.json() as Array<{ type: string; webSocketDebuggerUrl: string }>;
        return targets.find((entry) => entry.type === "page");
      } catch {
        return undefined;
      }
    }, "Chromium page target");
    devTools = await DevToolsPage.connect(target.webSocketDebuggerUrl);
    await devTools.send("Page.enable");
    await devTools.send("Runtime.enable");
    await devTools.send("Network.enable");
    await devTools.send("Page.navigate", { url: `http://127.0.0.1:${address.port}/b/fixture?card=synthetic-token` });
    await waitFor(async () => devTools!.evaluate<boolean>("document.readyState === 'complete' ? true : undefined"), "profile document");

    const hrefs = await devTools.evaluate<Record<string, string>>(`Object.fromEntries(
      [...document.querySelectorAll('.quick-actions a')].map((link) => [link.textContent.trim().toLowerCase(), link.getAttribute('href')])
    )`);
    expect(hrefs).toEqual({
      call: "tel:+14165550148",
      whatsapp: "https://wa.me/14165550148",
      directions: "https://maps.example.test/fixture",
    });
    expect(await devTools.evaluate<string[]>(`[...document.querySelectorAll('.quick-actions a[data-analytics-action]')].map((link) => link.dataset.analyticsAction).sort()`)).toEqual(["directions", "phone"]);

    await devTools.evaluate(`(() => {
      document.addEventListener('click', (event) => {
        window.__navigationWasPrevented = event.defaultPrevented;
        event.preventDefault();
      });
    })()`);
    await devTools.evaluate(`window.__gaEvents=[]; window.gtag=(...args)=>window.__gaEvents.push(args)`);
    await devTools.evaluate(`document.querySelector('a[data-analytics-action="phone"]').click()`);
    await devTools.evaluate(`document.querySelector('a[data-analytics-action="phone"]').click()`);
    await devTools.evaluate(`document.querySelector('.quick-actions a[href^="https://wa.me/"]').click()`);
    await devTools.evaluate(`document.querySelector('a[data-analytics-action="directions"]').click()`);
    expect(actionRequests).toHaveLength(0);
    await devTools.evaluate(`window.dispatchEvent(new Event('pagehide')); window.dispatchEvent(new Event('pagehide'))`);
    expect(await devTools.evaluate<unknown[][]>("window.__gaEvents")).toHaveLength(1);
    expect(await devTools.evaluate<unknown[][]>("window.__gaEvents[0]")).toEqual([
      "event", "profile_session_summary", { page_id: "page-fixture-1", items: [], phone_clicks: 2, directions_clicks: 1 },
    ]);
    expect(await devTools.evaluate<boolean>("window.__navigationWasPrevented === false")).toBe(true);
    expect(await devTools.evaluate<boolean>("document.querySelectorAll('.bottom-navigation .bottom-tab').length === 1")).toBe(true);

    await devTools.send("Page.navigate", { url: `http://127.0.0.1:${address.port}/catalog` });
    await waitFor(async () => devTools!.evaluate<boolean>("document.readyState === 'complete' ? true : undefined"), "catalog document");
    await devTools.evaluate(`window.__gaEvents=[]; window.gtag=(...args)=>window.__gaEvents.push(args)`);
    await devTools.evaluate(`document.querySelector('[data-analytics-product="tracked-item"]').click()`);
    await devTools.evaluate(`document.querySelector('[data-open-product="untracked-item"]').click()`);
    await devTools.evaluate(`document.dispatchEvent(new Event('click', { bubbles: true }))`);
    await devTools.evaluate(`window.dispatchEvent(new Event('pagehide')); window.dispatchEvent(new Event('pagehide'))`);
    expect(await devTools.evaluate<unknown[][]>("window.__gaEvents")).toEqual([[
      "event", "profile_session_summary", { page_id: "page-fixture-1", items: [{ item_id: "tracked-item", quantity: 1 }] },
    ]]);
    expect(workerRequests).toEqual([]);

    await devTools.send("Page.navigate", { url: `http://127.0.0.1:${address.port}/b/fixture` });
    await waitFor(async () => devTools!.evaluate<boolean>("document.readyState === 'complete' ? true : undefined"), "profile without gtag");
    await devTools.evaluate(`window.__gaEvents=[]`);
    await devTools.evaluate(`document.querySelector('a[data-analytics-action="phone"]').click(); window.dispatchEvent(new Event('pagehide'))`);
    expect(await devTools.evaluate<boolean>("typeof window.__gaEvents === 'undefined' || window.__gaEvents.length === 0")).toBe(true);
    await devTools.send("Page.navigate", { url: `http://127.0.0.1:${address.port}/b/fixture` });
    await waitFor(async () => devTools!.evaluate<boolean>("document.readyState === 'complete' ? true : undefined"), "profile with failing gtag");
    await devTools.evaluate(`window.__gaEvents=[]; window.gtag=()=>{throw new Error('blocked')}; document.querySelector('a[data-analytics-action="phone"]').click(); window.dispatchEvent(new Event('pagehide'))`);
    expect(await devTools.evaluate<unknown[][]>("window.__gaEvents")).toEqual([]);
    expect(workerRequests).toEqual([]);

    await devTools.send("Emulation.setScriptExecutionDisabled", { value: true });
    await devTools.send("Page.navigate", { url: `http://127.0.0.1:${address.port}/b/fixture?card=synthetic-token` });
    await waitFor(async () => devTools!.evaluate<boolean>("document.readyState === 'complete' ? true : undefined"), "JavaScript-disabled profile");
    const javascriptDisabledHrefs = await devTools.evaluate<Record<string, string>>(`Object.fromEntries(
      [...document.querySelectorAll('.quick-actions a')].map((link) => [link.textContent.trim().toLowerCase(), link.getAttribute('href')])
    )`);
    expect(javascriptDisabledHrefs).toEqual(hrefs);
    expect(actionRequests).toHaveLength(0);
  });
});

// The Wi-Fi window's lead sending (site/windows.js submitLead), run on its own: the rest of the window needs a DOM.
// Job 7: each Get Wi-Fi made another lead, and a retry after a failed request must keep its idempotency key.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/windows.js", import.meta.url), "utf8");
const part = source.slice(source.indexOf("  const newKey = () =>"), source.indexOf("  // The window is as tall as the side it shows"));

// store: this browser's localStorage, kept between "visits" (a harness run is one page load)
function harness(store = new Map<string, string>()) {
  const input = { value: "01012345678" };
  const sent: Array<{ url: string; idempotencyKey: string; values: Record<string, string> }> = [];
  let answer: () => Promise<{ ok: boolean; status: number }> = async () => ({ ok: true, status: 201 });
  let n = 0;
  const online: Array<() => void> = [];
  const context = createContext({
    WIFI: { formId: "form-1" }, WIFI_FIELDS: [{ key: "phone", input, tidy: (v: string) => v }],
    crypto: { randomUUID: () => `key-${++n}` }, JSON,
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
    addEventListener: (type: string, run: () => void) => { if (type === "online") online.push(run); },
    fetch: (url: string, init: { body: string }) => { sent.push({ url, ...JSON.parse(init.body) }); return answer(); },
  });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  runInContext(`${part}; globalThis.submitLead = submitLead;`, context);
  const submit = async () => { (context as unknown as { submitLead(): void }).submitLead(); await tick(); };
  return {
    input, sent, store, submit, tick,
    goOnline: async () => { online.forEach((run) => run()); await tick(); },
    fail: () => { answer = async () => { throw new TypeError("offline"); }; },
    succeed: () => { answer = async () => ({ ok: true, status: 201 }); },
    answer: (status: number) => { answer = async () => ({ ok: status < 300, status }); },
  };
}

describe("Wi-Fi lead sending", () => {
  it("sends the same details once per visit, and new details as a new lead", async () => {
    const page = harness();
    await page.submit();
    await page.submit();
    expect(page.sent).toHaveLength(1);
    page.input.value = "01198765432";
    await page.submit();
    expect(page.sent.map((lead) => lead.idempotencyKey)).toEqual(["key-1", "key-2"]);
  });

  it("retries a lead that wasn't sent with the same key, so the Worker stores it once", async () => {
    const page = harness();
    page.fail();
    await page.submit();
    page.succeed();
    await page.submit();
    await page.submit();
    expect(page.sent.map((lead) => lead.idempotencyKey)).toEqual(["key-1", "key-1"]);
  });

  it("keeps a lead sent with no connection and sends it, with its key, once the phone is online again", async () => {
    const page = harness();
    page.fail();
    await page.submit();
    expect(page.store.size).toBe(1);
    page.answer(503);
    await page.goOnline();
    expect(page.store.size).toBe(1);   // a server error keeps it waiting
    page.succeed();
    await page.goOnline();
    await page.goOnline();
    expect(page.store.size).toBe(0);
    expect(page.sent.map((lead) => lead.idempotencyKey)).toEqual(["key-1", "key-1", "key-1"]);
    expect(page.sent.at(-1)).toMatchObject({ url: "/api/wifi-forms/form-1/leads", values: { phone: "01012345678" } });
  });

  it("sends a waiting lead on the next visit's page load, and drops one the Worker refused", async () => {
    const first = harness();
    first.fail();
    await first.submit();
    const next = harness(first.store);
    await next.tick();
    expect(next.sent).toEqual([expect.objectContaining({ idempotencyKey: "key-1" })]);
    expect(next.store.size).toBe(0);

    const refused = harness();
    refused.fail();
    await refused.submit();
    refused.answer(422);
    await refused.goOnline();
    expect(refused.store.size).toBe(0);
  });

  it("stores nothing when the lead went through, and a page with nothing waiting sends nothing on load", async () => {
    const page = harness();
    await page.tick();
    expect(page.sent).toHaveLength(0);
    await page.submit();
    await page.goOnline();
    expect(page.store.size).toBe(0);
    expect(page.sent).toHaveLength(1);
  });
});

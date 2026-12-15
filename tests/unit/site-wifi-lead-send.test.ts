// The Wi-Fi window's lead sending (site/windows.js submitLead), run on its own: the rest of the window needs a DOM.
// Job 7: each Get Wi-Fi made another lead, and a retry after a failed request must keep its idempotency key.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/windows.js", import.meta.url), "utf8");
const part = source.slice(source.indexOf("  const newKey = () =>"), source.indexOf("  // The window is as tall as the side it shows"));

function harness() {
  const input = { value: "01012345678" };
  const sent: Array<{ idempotencyKey: string; values: Record<string, string> }> = [];
  let answer: () => Promise<{ ok: boolean }> = async () => ({ ok: true });
  let n = 0;
  const context = createContext({
    WIFI: { formId: "form-1" }, WIFI_FIELDS: [{ key: "phone", input, tidy: (v: string) => v }],
    crypto: { randomUUID: () => `key-${++n}` }, JSON,
    fetch: (_url: string, init: { body: string }) => { sent.push(JSON.parse(init.body)); return answer(); },
  });
  runInContext(`${part}; globalThis.submitLead = submitLead;`, context);
  const submit = async () => { (context as unknown as { submitLead(): void }).submitLead(); await new Promise((r) => setTimeout(r, 0)); };
  return { input, sent, submit, fail: () => { answer = async () => { throw new TypeError("offline"); }; }, succeed: () => { answer = async () => ({ ok: true }); } };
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
});

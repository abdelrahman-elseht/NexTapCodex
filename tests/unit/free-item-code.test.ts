// Owns the free-item link in the WhatsApp count message and the cashier's reading of a scanned free-item code
// (apps/owner/screens/guest-card-share.ts freeItemAddress, freeCodeToken, countMessage, readOrderStamp); the page and
// the cashier routes are covered in tests/integration/phase1-loyalty-free-item.test.ts.
import { describe, expect, it } from "vitest";
import { renderFreeItemPage } from "../../workers/phase1-foundation/src/profile-ui/site/free-item-page";
import { countMessage, freeCodeToken, freeItemAddress, readOrderStamp } from "../../apps/owner/screens/guest-card-share";

const token = "Ab-_".repeat(16);

describe("free-item link", () => {
  it("puts the token after #t= on the page address plus /free, on the cafe's own host or relative locally", () => {
    expect(freeItemAddress("https://cafe.example/b/nile-cafe", token)).toBe(`https://cafe.example/b/nile-cafe/free#t=${token}`);
    expect(freeItemAddress("https://cafe.example/b/nile-cafe/?x=1", token)).toBe(`https://cafe.example/b/nile-cafe/free#t=${token}`);
    expect(freeItemAddress("/local/live/b/nile-cafe", token, "https://dev.example")).toBe(`https://dev.example/local/live/b/nile-cafe/free#t=${token}`);
    expect(freeItemAddress(null, token)).toBeNull();
    expect(freeItemAddress("https://cafe.example/b/nile-cafe", "short")).toBeNull();
    expect(freeItemAddress("javascript:alert(1)", token)).toBeNull();
  });

  it("adds the link to the message only while a free item is ready, in English and Arabic, and keeps the rest", () => {
    const freeLink = `https://cafe.example/b/nile-cafe/free#t=${token}`;
    expect(countMessage({ ar: false, firstName: "Ali", stamps: 8, stampsNeeded: 8, rewardsReady: 1, reward: "free latte", place: "Nile Cafe", freeLink }))
      .toBe(`Hi Ali, thank you from Nile Cafe!\nYour free latte is ready. Show this message on your next visit.\nYour free item code for the cashier: ${freeLink}`);
    expect(countMessage({ ar: true, stamps: 8, stampsNeeded: 8, rewardsReady: 1, reward: "مشروب مجاني", freeLink }))
      .toBe(`أهلًا، شكرًا لك!\nهديتك جاهزة: مشروب مجاني. اعرض هذه الرسالة في زيارتك القادمة.\nكود هديتك للكاشير: ${freeLink}`);
    expect(countMessage({ ar: false, stamps: 3, stampsNeeded: 8, rewardsReady: 0, freeLink })).not.toContain("/free");
  });

  it("builds the order stamp's free link from the answer's card link once a free item is ready", () => {
    const answer = { card: { firstName: null, stamps: 8, stampsNeeded: 8, rewardsReady: 1 }, rewardEn: "A free drink", rewardAr: "مشروب مجاني",
      link: { token, url: "https://cafe.example/b/nile-cafe" } };
    expect(readOrderStamp(answer, false).freeLink).toBe(`https://cafe.example/b/nile-cafe/free#t=${token}`);
    expect(readOrderStamp({ ...answer, card: { ...answer.card, stamps: 7, rewardsReady: 0 } }, false).freeLink).toBeNull();
  });

  it("reads a scanned code: the raw token, an order's one-time code, or a free-item address with #t=, nothing else", () => {
    expect(freeCodeToken(token)).toBe(token);
    expect(freeCodeToken("Q-_9".repeat(11))).toBe("Q-_9".repeat(11));
    expect(freeCodeToken("Q".repeat(45))).toBeNull();
    expect(freeCodeToken(` https://cafe.example/b/nile-cafe/free#t=${token} `)).toBe(token);
    expect(freeCodeToken(`https://cafe.example/b/nile-cafe/free?t=${token}`)).toBeNull();
    expect(freeCodeToken("https://cafe.example/b/nile-cafe")).toBeNull();
    expect(freeCodeToken("WIFI:T:WPA;S:Cafe;P:secret;;")).toBeNull();
    expect(freeCodeToken(token + "x")).toBeNull();
  });

  it("draws the page's code in a deeper gold for NexTap's own colours, and in the café's colours otherwise (owner, Dec 22)", async () => {
    const page = { language: "en" as const, businessName: "Nile Cafe" };
    const html = async (colours: { primary?: string; secondary?: string }) => (await renderFreeItemPage({ ...page, ...colours } as never, { slug: "nile", pageUrl: null })).html;
    expect(await html({ primary: "#491024", secondary: "#D7AD58" })).toContain('data-qr="#6e4c14,#a77a28,#7f5d1c"');
    expect(await html({})).toContain('data-qr="#6e4c14,#a77a28,#7f5d1c"');
    expect(await html({ primary: "#123456", secondary: "#ABCDEF" })).toContain('data-qr="#123456,#0b2035,#123456"');
  });

  it("offers a gift that works in the cart on the guest's own order: this phone keeps its code and the menu opens", async () => {
    const { html } = await renderFreeItemPage({ language: "en", businessName: "Nile Cafe" } as never, { slug: "nile", pageUrl: null });
    expect(html).toContain('<a class="use" id="use" href="/b/nile" hidden>Use it in your order</a>');
    const script = /<script>([^]*?)<\/script>/.exec(html)![1]!;
    const open = async (answer: object, kept: Record<string, string> = {}) => {
      const store = new Map(Object.entries(kept)), link = { hidden: true, tap: () => undefined as void, addEventListener: (_: string, fn: () => void) => { link.tap = fn; } };
      const element = { dataset: { template: "{reward}", fallback: "", label: "" }, hidden: false, textContent: "", append: () => undefined, remove: () => undefined };
      const asked: unknown[] = [];
      new Function("document", "location", "localStorage", "fetch", "matchMedia", "setTimeout", script)(
        { body: { dataset: { slug: "nile", api: "/api" } }, readyState: "complete", documentElement: { dir: "ltr" }, querySelectorAll: () => [], getElementById: (id: string) => (id === "use" ? link : element) },
        { hash: `#t=${token}` }, { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
        async (_: string, init: { body: string }) => { asked.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => answer }; }, () => ({ matches: true }), () => 0);
      for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setImmediate(resolve));
      return { store, link, asked };
    };
    const ready = { state: "card", rewardsReady: 1, rewardEn: "A free latte", gift: { deal: { kind: "buy_get" } } };
    const { store, link, asked } = await open(ready, { "nextap:card:nile": '"mine"' });
    expect([asked, link.hidden]).toEqual([[{ token, gift: 1 }], false]);
    link.tap();
    expect(JSON.parse(store.get("nextap:stamps:nile")!)).toEqual({ at: 0, t: "", d: 0, card: ready, code: token.slice(0, 44) });
    expect(store.get("nextap:use:nile")).toBe(JSON.stringify(token.slice(0, 44)));
    expect(store.has("nextap:card:nile")).toBe(false);
    // only words, or a phone with a gift of its own: the code for the cashier stays the one way
    expect((await open({ ...ready, gift: undefined })).link.hidden).toBe(true);
    expect((await open(ready, { "nextap:stamps:nile": JSON.stringify({ code: "own" }) })).link.hidden).toBe(true);
  });
});

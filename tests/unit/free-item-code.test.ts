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
});

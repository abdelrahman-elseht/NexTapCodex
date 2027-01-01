// A ready free item on a browser without its one-time code (gift-help.js, owner Dec 30): when the stamps card gets "Use my free item",
// what its window says, and when cart.js asks for the file. Runs the files with a small stand-in DOM. Excludes the
// card itself (site-stamps.test.ts) and the window's motion and focus (browser checks).
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { siteCopy } from "../../workers/phase1-foundation/src/profile-ui/site/site-copy";

const read = (name: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/site/${name}`, import.meta.url), "utf8");
const escapeLine = /globalThis\.SiteEscape = .*;/.exec(read("catalog-data.js"))?.[0] ?? "";
const settle = () => new Promise((resolve) => setImmediate(resolve));
const card = { state: "card", stamps: 0, stampsNeeded: 5, rewardsReady: 1 };

type Node = Record<string, unknown> & { attributes: Record<string, string>; textContent: string; click?: () => unknown };
const node = (): Node => {
  const made: Node = { attributes: {}, textContent: "", setAttribute: (name: string, value: string) => { made.attributes[name] = value; },
    addEventListener: (type: string, fn: () => unknown) => { if (type === "click") made.click = fn; }, append: () => undefined };
  return made;
};

function page(kept: unknown, lang: "en" | "ar" = "en") {
  let stored = JSON.stringify(kept), button: Node | null = null;
  const styles: string[] = [], dialogs: Node[] = [];
  // the button goes before the stamps' own heading, the line that follows the ready gift
  const section = { querySelector: (selector: string) => selector === ".gift-help" ? button : selector === "p ~ .cart-line" ? { before: (made: Node) => { button = Object.assign(made, { remove: () => { button = null; } }); } } : null };
  const document = { documentElement: { lang }, querySelector: (selector: string) => selector === "#cart-stamps section" ? section : selector === ".cart-have" ? null : { append: (made: Node) => { dialogs.push(made); } },
    createElement: () => node(), head: { append: (style: { textContent: string }) => { styles.push(style.textContent); } } };
  const context = createContext({ document, localStorage: { getItem: () => stored },
    SiteCopy: { t: (key: string) => siteCopy(lang)(key) }, __nextapSiteData: { publicPageSlug: "cafe" }, queueMicrotask,
    MutationObserver: class { observe() {} } });
  runInContext("globalThis.window = globalThis", context);
  runInContext(escapeLine, context);
  runInContext(read("gift-help.js"), context);
  return { styles, dialogs, button: () => button,
    /** The card is painted again with what this phone now keeps. */
    repaint: async (next: unknown) => { stored = JSON.stringify(next); (context.SiteGiftHelp as () => void)(); await settle(); } };
}

describe("a ready free item on a browser without its code", () => {
  it("gets a button that opens the help, in the page's language", async () => {
    for (const [lang, words] of [["en", "Use my free item"], ["ar", "استخدم هديتي"]] as const) {
      const p = page({ card }, lang);
      await settle();
      expect(p.button()?.textContent).toBe(words);
      expect(p.button()?.attributes).toMatchObject({ "data-md-trigger": "", "aria-controls": "gift-help", "aria-haspopup": "dialog" });
    }
  });

  it("leaves a browser that has the code as it was, also when the code arrives later", async () => {
    const p = page({ card, code: "Q" });
    await settle();
    expect(p.button()).toBeNull();
    await p.repaint({ card });
    expect(p.button()?.textContent).toBe("Use my free item");
    await p.repaint({ card, code: "Q" });
    expect(p.button()).toBeNull();
  });

  it("has no button while an order holds the gift, and none before one is ready", async () => {
    const p = page({ card });
    await settle();
    await p.repaint({ card: { ...card, held: true } });
    expect(p.button()).toBeNull();
    await p.repaint({ card: { ...card, rewardsReady: 0 } });
    expect(p.button()).toBeNull();
  });

  it("opens one window that keeps the cashier's way in words that hold, with no button but Close", async () => {
    for (const [lang, words] of [
      ["en", "<b>Or tell the cashier your number</b>. You type your PIN on the phone you ordered from, or a manager gives you the item."],
      ["ar", "<b>أو قل رقمك للكاشير</b>. ستكتب الرقم السري على الهاتف الذي طلبت منه، أو يعطيك المدير الهدية."],
    ] as const) {
      const p = page({ card }, lang);
      await settle();
      await p.repaint({ card });
      expect(p.dialogs).toHaveLength(1);
      const html = p.dialogs[0]!.innerHTML as string;
      expect(html).toContain(`<p class="gift-say">${words}</p></div>`);
      expect(html.match(/<button/g)).toHaveLength(1);
      expect(html).toContain("data-md-close");
    }
  });
});

describe("who downloads gift-help.js", () => {
  it("is a phone with a ready gift and no code, asked by cart.js after each paint of the card; pin-card.js, any phone with a card", () => {
    const gift = /gift: shared => \{([\s\S]*?)\n {4}\} \};/.exec(read("cart.js"))![1]!;
    for (const [kept, files] of [[null, []], [{ card: { ...card, rewardsReady: 0 } }, ["pin-card"]], [{ card }, ["gift-help", "pin-card"]], [{ card, code: "Q" }, ["pin-card"]], [{ card: { ...card, gift: {} }, code: "Q" }, ["gift", "gift-line", "pin-card"]]] as const) {
      const asked: string[] = [];
      let looked = 0;
      runInContext(gift, createContext({ shared: undefined, SITE_RAW: { publicPageSlug: "cafe" }, localStorage: { getItem: () => kept && JSON.stringify(kept) }, lateFile: (name: string) => { asked.push(name); }, window: { SiteGiftHelp: () => { looked += 1; } } }));
      expect([asked, looked], JSON.stringify(kept)).toEqual([files, 1]);
    }
  });
});

describe("Have a gift? under the empty cart", () => {
  const source = () => read("cart.js");
  const empty = (kept: Record<string, string> | null, { loyalty = true, lang = "en" as "en" | "ar" } = {}) => {
    const part = /const keepsCard = [\s\S]*?\n {4}const itemsHTML = \(\) => \{[\s\S]*?\n {4}\};/.exec(source())![0];
    const context = createContext({ ITEMS: [], SITE_RAW: { publicPageSlug: "cafe", loyalty: loyalty ? { line: null } : undefined }, SiteCopy: { t: (key: string) => siteCopy(lang)(key) },
      localStorage: { getItem: (key: string) => { if (!kept) throw new Error("blocked"); return kept[key] ?? null; } } });
    return runInContext(`${part}; itemsHTML()`, context) as string;
  };

  it("is one quiet link, only with stamps on and only on a browser that keeps no card and no token", () => {
    for (const [lang, words] of [["en", "Have a gift? Get it with your number and PIN"], ["ar", "لديك هدية؟ احصل عليها برقمك والرقم السري"]] as const) {
      expect(empty({}, { lang })).toContain(`</section><button class="cart-act cart-have">${words}</button>`);
    }
    // an emptied key counts as gone, as everywhere
    expect(empty({ "nextap:stamps:cafe": "" })).toContain("cart-have");
    for (const html of [empty({ "nextap:stamps:cafe": "{}" }), empty({ "nextap:card:cafe": "t" }), empty({}, { loyalty: false })]) {
      expect(html).toContain("cart-empty");
      expect(html).not.toContain("cart-have");
    }
  });

  it("asks for the two files only when it is tapped, gift-help.js first", () => {
    const handler = /cartPage\.addEventListener\('click', e => \{[\s\S]*?\n {4}\}\);/.exec(source())![0];
    const tap = (selector: string) => {
      const asked: string[] = [];
      let click: (e: unknown) => void = () => undefined;
      runInContext(handler, createContext({ cartPage: { addEventListener: (_: string, fn: typeof click) => { click = fn; } }, loadPhone: () => undefined,
        lateFile: (name: string) => { asked.push(name); }, document: { querySelector: () => ({ click: () => undefined }) } }));
      click({ target: { closest: (wanted: string) => (wanted === selector ? {} : null) } });
      return asked;
    };
    expect([tap(".cart-have"), tap(".bill"), tap("[data-browse]")]).toEqual([["gift-help", "pin-card"], [], []]);
  });
});

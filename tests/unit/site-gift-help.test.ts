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
  const classes = new Set<string>(), styles: string[] = [], dialogs: Node[] = [];
  const section = { classList: { toggle: (name: string, on: boolean) => { if (on) classes.add(name); else classes.delete(name); } },
    // the button goes before the stamps' own heading, the line that follows the ready gift
    querySelector: (selector: string) => selector === ".gift-help" ? button : selector === "p ~ .cart-line" ? { before: (made: Node) => { button = Object.assign(made, { remove: () => { button = null; } }); } } : null };
  const document = { documentElement: { lang }, querySelector: (selector: string) => selector === "#cart-stamps section" ? section : { append: (made: Node) => { dialogs.push(made); } },
    createElement: () => node(), head: { append: (style: { textContent: string }) => { styles.push(style.textContent); } } };
  const context = createContext({ document, localStorage: { getItem: () => stored },
    SiteCopy: { t: (key: string) => siteCopy(lang)(key) }, __nextapSiteData: { publicPageSlug: "cafe" }, queueMicrotask });
  runInContext("globalThis.window = globalThis", context);
  runInContext(escapeLine, context);
  runInContext(read("gift-help.js"), context);
  return { classes, styles, dialogs, button: () => button,
    /** The card is painted again with what this phone now keeps. */
    repaint: async (next: unknown) => { stored = JSON.stringify(next); (context.SiteGiftHelp as () => void)(); await settle(); } };
}

describe("a ready free item on a browser without its code", () => {
  it("gets a button that opens the help, in place of the claim line, in the page's language", async () => {
    for (const [lang, words] of [["en", "Use my free item"], ["ar", "استخدم هديتي"]] as const) {
      const p = page({ card }, lang);
      await settle();
      expect(p.button()?.textContent).toBe(words);
      expect(p.button()?.attributes).toMatchObject({ "data-md-trigger": "", "aria-controls": "gift-help", "aria-haspopup": "dialog" });
      expect([...p.classes]).toEqual(["is-away"]);
      expect(p.styles.join()).toContain(".is-away>.cart-desc{display:none}");
    }
  });

  it("leaves a browser that has the code as it was, also when the code arrives later", async () => {
    const p = page({ card, code: "Q" });
    await settle();
    expect([p.button(), [...p.classes]]).toEqual([null, []]);
    await p.repaint({ card });
    expect(p.button()?.textContent).toBe("Use my free item");
    await p.repaint({ card, code: "Q" });
    expect([p.button(), [...p.classes]]).toEqual([null, []]);
  });

  it("has no button and no claim line while an order holds the gift, and none before one is ready", async () => {
    const p = page({ card });
    await settle();
    await p.repaint({ card: { ...card, held: true } });
    expect([p.button(), [...p.classes]]).toEqual([null, ["is-away"]]);
    await p.repaint({ card: { ...card, rewardsReady: 0 } });
    expect([p.button(), [...p.classes]]).toEqual([null, []]);
  });

  it("opens one window that says to tell the cashier your number, with no button but Close", async () => {
    for (const [lang, main, other] of [
      ["en", "<b>Tell the cashier your number</b> and they&#39;ll find your free item and give it to you.", "If you have a &quot;Show my code&quot; button in another browser, you can use that too."],
      ["ar", "<b>قل رقمك للكاشير</b>، وسيجد هديتك ويعطيها لك.", "لو كان عندك زر «اعرض الكود» في متصفح آخر، يمكنك استخدامه أيضًا."],
    ] as const) {
      const p = page({ card }, lang);
      await settle();
      await p.repaint({ card });
      expect(p.dialogs).toHaveLength(1);
      const html = p.dialogs[0]!.innerHTML as string;
      expect(html).toContain(`<p class="gift-say">${main}</p><p class="pay-note">${other}</p>`);
      expect(html.match(/<button/g)).toHaveLength(1);
      expect(html).toContain("data-md-close");
    }
  });
});

describe("who downloads gift-help.js", () => {
  it("is a phone with a ready gift and no code, asked by cart.js after each paint of the card", () => {
    const gift = /gift: \(\) => \{([\s\S]*?)\n {4}\} \};/.exec(read("cart.js"))![1]!;
    for (const [kept, files] of [[null, []], [{ card: { ...card, rewardsReady: 0 } }, []], [{ card }, ["gift-help"]], [{ card, code: "Q" }, []], [{ card: { ...card, gift: {} }, code: "Q" }, ["gift", "gift-line"]]] as const) {
      const asked: string[] = [];
      let looked = 0;
      runInContext(gift, createContext({ SITE_RAW: { publicPageSlug: "cafe" }, localStorage: { getItem: () => kept && JSON.stringify(kept) }, lateFile: (name: string) => { asked.push(name); }, window: { SiteGiftHelp: () => { looked += 1; } } }));
      expect([asked, looked], JSON.stringify(kept)).toEqual([files, 1]);
    }
  });
});

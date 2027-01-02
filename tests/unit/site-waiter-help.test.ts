import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Help on the waiter scan page (public/profile-assets/waiter-help.js), with the page's script (waiter.js) that fetches it.
// Both real scripts run over a minimal page; the look, focus and the real camera are not covered here.
const source = (path: string) => readFileSync(new URL(`../../workers/phase1-foundation/public/profile-assets/${path}`, import.meta.url), "utf8");

type Script = { src: string; onload(): void; onerror(): void; remove(): void };
type Press = { target: { closest(): { dataset: Record<string, string> } } };

function page(lang: "en" | "ar") {
  const fetched: Script[] = [];
  const windows: Array<{ innerHTML: string; open: boolean }> = [];
  const scanWindow = { open: false, addEventListener() {} };
  const status = { textContent: "" };
  let click: (event: Press) => void = () => {};
  const names = lang === "ar" ? { scan: "امسح كود الطلب", open: "مفتوحة", done: "تمت" } : { scan: "Scan order code", open: "Open", done: "Done" };
  const heading = (text: string) => ({ innerHTML: "", previousElementSibling: { textContent: text } });
  const parts: Record<string, unknown> = {
    "[data-w-dialog]": scanWindow, "[data-w-status]": status, '[data-w="scan"]': { textContent: names.scan },
    '[data-w-list="open"]': heading(names.open), '[data-w-list="done"]': heading(names.done),
    ".brand": { insertAdjacentHTML() {}, querySelector: () => null }, main: { insertAdjacentHTML() {} },
  };
  const context = createContext({
    navigator: { userAgent: "Mozilla/5.0 (Linux; Android 14) SamsungBrowser/25.0" },
    localStorage: { getItem: () => null, setItem() {} },
    document: {
      documentElement: { lang }, body: { dataset: { slug: "cafe" }, append() {} },
      head: { append: (script: Script) => fetched.push(script) },
      getElementById: () => ({ textContent: "{}" }),
      querySelector: (selector: string) => parts[selector],
      addEventListener: (type: string, handler: (event: Press) => void) => { if (type === "click") click = handler; },
      createElement: (tag: string) => {
        if (tag === "script") return { remove() {} };
        let press: (event: Press) => void = () => {};
        const box = { innerHTML: "", open: false, setAttribute() {}, querySelector: () => null,
          addEventListener: (type: string, handler: (event: Press) => void) => { if (type === "click") press = handler; },
          showModal() { this.open = true; }, press: (dataset: Record<string, string>) => press({ target: { closest: () => ({ dataset }) } }) };
        windows.push(box);
        return box;
      },
    },
  });
  runInContext(source("waiter.js"), context);
  const tapHelp = () => click({ target: { closest: () => ({ dataset: { w: "help" }, focus() {} }) } } as Press);
  const arrive = () => { runInContext(source("waiter-help.js"), context); fetched.at(-1)!.onload(); };
  const help = () => windows[0] as unknown as { innerHTML: string; press(dataset: Record<string, string>): void };
  return { context, fetched, windows, scanWindow, status, tapHelp, arrive, help, names };
}

/** Every screen of the Help window: the list, each topic's steps, and for the camera each phone's steps. */
function walk(view: ReturnType<typeof page>) {
  const help = view.help(), screens: string[] = [help.innerHTML], shape: number[][] = [];
  const steps = () => {
    let count = 1;
    for (screens.push(help.innerHTML); help.innerHTML.includes('data-h="next"'); count++) { help.press({ h: "next" }); screens.push(help.innerHTML); }
    return count;
  };
  for (let i = 0; help.innerHTML.includes(`data-i="${i}"`); i++) {
    help.press({ h: "topic", i: String(i) });
    const phones = [...help.innerHTML.matchAll(/data-h="phone" data-i="(\w+)"/g)].map((match) => match[1]!);
    if (!phones.length) shape.push([steps()]);
    else {
      expect(phones, "the person's own phone first").toEqual(["samsung", "iphone", "android"]);
      screens.push(help.innerHTML);
      shape.push(phones.map((phone) => {
        help.press({ h: "list" });
        help.press({ h: "topic", i: String(i) });
        help.press({ h: "phone", i: phone });
        return steps();
      }));
    }
    help.press({ h: "list" });
  }
  return { screens, shape };
}

describe("waiter page Help", () => {
  it("is fetched only when the waiter taps Help, once, and says so when it does not arrive", () => {
    const view = page("en");
    expect(view.fetched).toHaveLength(0);
    view.tapHelp();
    view.tapHelp();   // a second tap while it is on its way
    expect(view.fetched.map((script) => script.src)).toEqual(["/profile-assets/waiter-help.js"]);
    view.fetched[0]!.onerror();
    expect(view.status.textContent).toBe("Help did not open. Check the connection and try again.");
    view.tapHelp();
    expect(view.fetched).toHaveLength(2);
  });

  it("has the same five topics in English and Arabic, naming the buttons the page shows", () => {
    const shapes = (["en", "ar"] as const).map((lang) => {
      const view = page(lang);
      view.tapHelp();
      view.arrive();
      const { screens, shape } = walk(view);
      const text = screens.join("\n");
      expect(text).not.toContain("undefined");
      const buttons = lang === "ar" ? ["تم", "إعادة فتح", "إلى الكاشير", "أرسل على واتساب", "الفاتورة", "حذف", "حفظ", "تغيير رقم الكاشير", "إضافة الطلب", "التقط صورة للكود"]
        : ["Done", "Reopen", "To cashier", "Send on WhatsApp", "The bill", "Remove", "Save", "Change cashier number", "Add order", "Take a photo of the code"];
      for (const name of [...buttons, view.names.scan]) expect(text, name).toContain(lang === "ar" ? `«${name}»` : name);
      if (lang === "ar") for (const screen of screens) expect(screen).toMatch(/[؀-ۿ]/);
      return shape;
    });
    expect(shapes[0]).toEqual(shapes[1]);
    expect(shapes[0]).toHaveLength(5);
  });

  it("says each part of the tour in at most 12 words, in both languages, with the button names the page shows", () => {
    type Words = { SiteWaiterHelp: { words(b: unknown): Array<[string, string]> } };
    const said = (["en", "ar"] as const).map((lang) => {
      const view = page(lang);
      view.tapHelp();
      view.arrive();
      const names = new Proxy({ scan: view.names.scan, doneName: view.names.done } as Record<string, string>, { get: (known, key) => known[String(key)] ?? "x" });
      return (view.context as unknown as Words).SiteWaiterHelp.words(names);
    });
    expect(said[0]!.length).toBeGreaterThan(30);
    expect(said[0]!.length).toBe(said[1]!.length);
    for (const [, sentence] of said.flat()) {
      expect(sentence.split(/\s+/).length, sentence).toBeLessThanOrEqual(12);
      expect(sentence).not.toMatch(/[\u2014\u2013]|\bPOS\b|undefined/);
    }
    for (const [, sentence] of said[1]!) expect(sentence).toMatch(/[\u0600-\u06FF]/);
    // a button named in a sentence is one waiter.js draws
    const drawn = source("waiter.js");
    for (const name of said[1]!.flatMap(([, sentence]) => [...sentence.matchAll(/«([^»]+)»/g)].map((match) => match[1]!))) expect(drawn, name).toContain(`'${name}'`);
  });

  it("never opens over the scan window: an order comes first", () => {
    const view = page("en");
    view.tapHelp();
    view.scanWindow.open = true;   // the waiter tapped Scan while the file was on its way
    view.arrive();
    expect(view.windows).toHaveLength(0);
  });
});

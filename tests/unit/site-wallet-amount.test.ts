// The wallet window's amount (site/windows.js Wallets), run on the window the server really draws, for Vodafone Cash and
// Orange Cash. Dec 28: a dropped point sent 12190 for a bill of 121.90, and a page published before Dec 25 dropped ١٢١.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { newContactEntry, withContactEntries } from "../../workers/phase1-foundation/src/domain/profile-contacts";

const source = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/windows.js", import.meta.url), "utf8");
const part = source.slice(source.indexOf("  const latinDigits ="), source.indexOf("  // A payment with an account"));

interface Part { value: string; textContent: string; hidden: boolean; disabled: boolean; className: string; oninput?: (event?: { isComposing: boolean }) => void; onchange?: () => void; onclick?: () => void; classList: { toggle(name: string, on: boolean): void } }
/** One wallet window of the page, its parts in the page's order, driven as a guest does. */
function walletWindow(code: string) {
  const node = (className: string): Part => {
    const part: Part = { value: "", textContent: "", hidden: false, disabled: false, className, classList: { toggle: (name, on) => { part.className = on ? `${className} ${name}` : className; } } };
    return part;
  };
  const amount = node("pay-input"), shown = node("pay-code"), note = node("pay-note"), sent = node(""), dial = node("pay-btn primary"), copyButton = node("pay-btn");
  const dialog = { dataset: { ussd: code }, querySelectorAll: () => [amount, shown, note, sent, dial, copyButton] };
  const location = { href: "" };
  runInContext(`{ ${part} }`, createContext({
    document: { querySelectorAll: () => [dialog] }, location, copyText: () => undefined,
  }));
  return {
    compose: (text: string) => { amount.value = text; amount.oninput?.({ isComposing: true }); return { field: amount.value, code: shown.textContent }; },
    composed: () => { amount.onchange?.(); return { field: amount.value, code: shown.textContent }; },
    type: (text: string) => { amount.value = text; amount.oninput?.(); return { field: amount.value, code: shown.textContent, says: note.hidden ? "" : String(sent.textContent), ready: !dial.disabled && !copyButton.disabled }; },
    dial: () => { dial.onclick?.(); return decodeURIComponent(location.href); },
  };
}

const page = withContactEntries(northsideDemoProfile, [newContactEntry("vodafone-cash", "01098765432", "one"), newContactEntry("orange-cash", "01233333333", "two")]);
const html = renderSitePage(page);
const codes = [...html.matchAll(/data-ussd="([^"]*)"/g)].map((match) => match[1]!);

describe("wallet amount", () => {
  it("draws both wallets with the parts windows.js looks for, in its order", () => {
    expect(codes).toEqual(["*9*7*01098765432*", "*7115*7*01233333333*"]);
    const windows = html.match(/<dialog class="md-dialog is-center" id="vf-sheet[\s\S]*?<\/dialog>/g)!;
    expect(windows).toHaveLength(2);
    for (const window of windows) {
      expect([...window.matchAll(/<input|class="pay-code|role="status"|<b>|class="pay-btn/g)].map(([found]) => found))
        .toEqual(["<input", 'class="pay-code', 'role="status"', "<b>", 'class="pay-btn', 'class="pay-btn']);
      expect(window).toContain('inputmode="decimal"');
    }
  });

  it.each(codes)("sends the same amount from Arabic, Persian and English digits: %s", (code) => {
    const wallet = walletWindow(code);
    for (const text of ["121", "١٢١", "۱۲۱", "١2١", "121.00", "١٢١٫٠٠"]) expect(wallet.type(text)).toMatchObject({ code: `${code}121#`, says: "", ready: true });
    expect(wallet.type("١٢١").field).toBe("121");
    expect(wallet.dial()).toBe(`tel:${code}121#`);
  });

  it.each(codes)("rounds piastres up and says the amount, never a hundred times it: %s", (code) => {
    const wallet = walletWindow(code);
    for (const text of ["121.90", "١٢١٫٩٠", "١٢١.٩٠", "121,90", "١٢١،٩٠", "121.9", "121.01", "EGP 121.90", "١٢١٫٩٠ ج.م", "ج.م 121.90"]) {
      expect(wallet.type(text)).toMatchObject({ code: `${code}122#`, says: "122", ready: true });
    }
    expect(wallet.type("١٢١٫٩٠").field).toBe("121.90");
    wallet.type("121.90");
    expect(wallet.dial()).toBe(`tel:${code}122#`);
    expect(wallet.type("121")).toMatchObject({ code: `${code}121#`, says: "" });
  });

  it("keeps up with every key of an amount", () => {
    const wallet = walletWindow(codes[0]!);
    expect(["١", "١٢", "121", "121٫", "121.٩", "121.9٠"].map((text) => { const now = wallet.type(text); return [now.field, now.code.slice(codes[0]!.length)]; }))
      .toEqual([["1", "1#"], ["12", "12#"], ["121", "121#"], ["121.", "121#"], ["121.9", "122#"], ["121.90", "122#"]]);
  });

  it("leaves the box alone while a keyboard composes, and tidies it after", () => {
    const wallet = walletWindow(codes[0]!);
    expect(wallet.compose("١٢١")).toEqual({ field: "١٢١", code: `${codes[0]}121#` });
    expect(wallet.composed()).toEqual({ field: "121", code: `${codes[0]}121#` });
  });

  it("reads grouped thousands as thousands", () => {
    const wallet = walletWindow(codes[0]!);
    for (const text of ["1250", "1,250", "١٬٢٥٠", "1 250", "1,250.00"]) expect(wallet.type(text).code).toBe(`${codes[0]}1250#`);
    expect(wallet.type("1,250.50")).toMatchObject({ code: `${codes[0]}1251#`, says: "1251" });
    expect(wallet.type("60,000").code).toBe(`${codes[0]}60000#`);
  });

  it("never cuts a long number short", () => {
    expect(walletWindow(codes[0]!).type("121900")).toMatchObject({ field: "121900", code: `${codes[0]}121900#` });
  });

  it("waits for an amount it can read", () => {
    const wallet = walletWindow(codes[0]!);
    for (const text of ["", "0", "0.00", ".", "abc", "1,2,3", "1.2.3"]) expect(wallet.type(text)).toMatchObject({ code: `${codes[0]}…#`, says: "", ready: false });
  });

  it("says the rounding in the page's language", () => {
    expect(html).toContain("<span>This code sends whole pounds:</span> <b></b>");
    expect(renderSitePage({ ...page, language: "ar" })).toContain("<span>هذا الكود يرسل جنيهات كاملة:</span> <b></b>");
  });
});

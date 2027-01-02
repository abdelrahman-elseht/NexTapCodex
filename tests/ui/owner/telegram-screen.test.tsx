// Covers the owner's "Telegram bot" screen in English and Arabic: not connected (one page, and choosing a page and a
// helper), the link for the owner and for a collaborator, cancelling it, noticing the connection on coming back or with Check
// now, connected (with the Telegram account's name) and Disconnect, refusals, a lost connection, a double press, switching
// business, the plan lock, a server with no bot, a failed load, and that only the owner is offered it. The real screen runs in
// a browser; the Worker's answers are stubbed. Excludes the Worker's routes (tests/integration/phase1-telegram-link.test.ts).
import path from "node:path";
import { chromium, expect as expectBrowser, type Browser, type Page, type Route } from "@playwright/test";
import { build } from "esbuild";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { offered } from "@/apps/owner/destinations";
import { moreScreens } from "@/apps/owner/screens/more";

const harness = `
  import { createRoot } from "react-dom/client";
  import { MemoryRouter } from "react-router-dom";
  import { LocaleProvider } from "@/apps/shared/locale";
  import TelegramBot from "@/apps/owner/screens/telegram";
  let root;
  window.open_ = (locale, pages, businessId, cafe) => (root ??= createRoot(document.getElementById("root"))).render(
    <MemoryRouter><LocaleProvider locale={locale}><TelegramBot businessId={businessId} pageId="main" locale={locale} pages={pages} cafe={cafe} /></LocaleProvider></MemoryRouter>);
`;

const MAIN = { pageId: "main", pageKind: "main", title: "Nile Cafe", slug: "nile" };
const BRANCH = { pageId: "branch", pageKind: "branch", title: "Maadi", slug: "maadi" };
const helper = (id: string, email: string, ...pages: string[]) => ({ membershipId: id, membershipRevision: 1, email, active: 1,
  grants: pages.map((pageId) => ({ pageId, capability: "page:read", active: 1 })) });
const linked = { email: "owner@example.test", membershipId: "m-owner", membershipKind: "owner", pageId: "main", linkedAt: "2026-12-30T10:00:00.000Z" };
const URL_ = "https://t.me/nile_cafe_bot?start=abcdefghij0123456789AB";

const account = { name: "Sara", username: "sara" };

type Locale = "en" | "ar";
const words = {
  en: { connect: "Connect Telegram", open: "Open Telegram", again: "Make a new link", expired: "That link has expired.", copy: "Copy link", disconnect: "Disconnect",
    keep: "Keep it", connected: "Connected", unavailable: "The Telegram bot isn't available yet.", retry: "Retry", me: "Me", tier: "included from tier 3", pro: "Comes with Pro",
    connecting: "Making the link…", check: "Check now", notYet: "Not connected yet.", cancel: "Cancel this link", on: "On Telegram", wrong: "Not the right person?", helperCan: "only what you allow",
    missing: "Someone missing?", one: "One person at a time", noAccess: "This person can't see that page.", gone: "no longer there", offline: "connection" },
  ar: { connect: "ربط تيليجرام", open: "افتح تيليجرام", again: "رابط جديد", expired: "انتهت صلاحية هذا الرابط.", copy: "نسخ الرابط", disconnect: "إلغاء الربط",
    keep: "إبقاء الربط", connected: "متصل", unavailable: "بوت تيليجرام غير متاح بعد.", retry: "أعد المحاولة", me: "أنا", tier: "متوفر في الباقة 3 فأعلى", pro: "متوفر مع Pro",
    connecting: "جارٍ تجهيز الرابط…", check: "تحقق الآن", notYet: "لم يتم الربط بعد.", cancel: "إلغاء هذا الرابط", on: "على تيليجرام", wrong: "ليس الشخص الصحيح؟", helperCan: "في حدود ما تسمح",
    missing: "لا ترى أحد مساعديك؟", one: "شخص واحد فقط", noAccess: "هذا الشخص لا يرى هذه الصفحة.", gone: "لم يعد موجودًا", offline: "اتصالك" },
} as const;

describe("Telegram bot screen", () => {
  let browser: Browser, page: Page, script = "";
  let status: { configured: boolean; link: typeof linked | null; account?: typeof account | null };
  let team: ReturnType<typeof helper>[];
  let plan: { tier: number; pro: boolean };
  let sent: Array<{ method: string; path: string; body: unknown }>;
  let failing = false, ttlMs = 600_000;
  /** The next change (not a read) is refused with this, or never answered ("offline"). */
  let refuse: [string, number] | "offline" | null;
  let hold: Promise<void> | null;
  let reads = 0;

  const answer = (route: Route, body: unknown, code = 200) => route.fulfill({ status: code, contentType: "application/json", body: JSON.stringify(body) });

  beforeAll(async () => {
    const bundle = await build({
      stdin: { contents: harness, resolveDir: process.cwd(), loader: "tsx" }, bundle: true, write: false, format: "iife", jsx: "automatic",
      alias: { "@": path.resolve(process.cwd()) }, define: { "import.meta.env.DEV": "false", "process.env.NODE_ENV": '"production"' }, loader: { ".css": "empty" },
    });
    script = bundle.outputFiles[0]!.text;
    browser = await chromium.launch();
  });
  afterAll(async () => { await browser.close(); });
  beforeEach(async () => {
    await page?.close();
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    status = { configured: true, link: null };
    team = [];
    plan = { tier: 3, pro: true };
    sent = [];
    failing = false;
    refuse = null;
    hold = null;
    reads = 0;
    ttlMs = 600_000;
    await page.route("https://owner.test/**", async (route) => {
      const request = route.request(), at = new URL(request.url()).pathname;
      if (at === "/") return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8"><div id="root"></div><script>${script.replaceAll("</script", "<\\/script")}</script>` });
      if (at === "/owner/batch") return answer(route, { error: "not_found" }, 404);   // each read then goes alone
      if (request.method() !== "GET") sent.push({ method: request.method(), path: at, body: request.postDataJSON() });
      if (request.method() !== "GET" && hold) await hold;
      if (request.method() !== "GET" && refuse) return refuse === "offline" ? route.abort("internetdisconnected") : answer(route, { error: refuse[0] }, refuse[1]);
      if (at === "/owner/businesses/c/telegram") return answer(route, { configured: true, link: null, account: null });
      if (at === "/owner/businesses/c/collaborators") return answer(route, { collaborators: [], invitations: [] });
      if (at.endsWith("/plan-usage")) return answer(route, { tier: plan.tier, pro: plan.pro, entitlements: { features: {} }, proFeatures: { telegramBot: plan.tier === 3 && plan.pro } });
      if (failing) return answer(route, { error: "server_error" }, 500);
      if (at === "/owner/businesses/b/telegram") { reads += 1; return answer(route, status); }
      if (at === "/owner/businesses/b/collaborators") return answer(route, { collaborators: team, invitations: [] });
      if (at === "/owner/businesses/b/telegram/link-code") return answer(route, { url: URL_, expiresAt: new Date(Date.now() + ttlMs).toISOString() }, 201);
      if (at === "/owner/businesses/b/telegram/link") { status = { ...status, link: null, account: null }; return answer(route, { closed: true }); }
      return answer(route, { error: "not_found" }, 404);
    });
    await page.goto("https://owner.test/");
  });

  const open = (locale: Locale, pages = [MAIN], business = "b", cafe?: string) => page.evaluate(([lang, list, id, name]) =>
    (window as unknown as { open_: (...all: unknown[]) => void }).open_(lang, list, id, name ?? undefined), [locale, pages, business, cafe ?? null] as const);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  /** What the phone does when the owner returns from Telegram. */
  const comeBack = async () => {
    await page.waitForTimeout(450);   // two returns within a moment count as one
    await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
  };

  for (const locale of ["en", "ar"] as const) {
    const t = words[locale];

    it(`${locale}: not connected, one page and no helpers: one button, no choices`, async () => {
      await open(locale);
      await expectBrowser(button(t.connect)).toBeVisible();
      await expectBrowser(page.getByRole("radio")).toHaveCount(0);
      expect(sent).toEqual([]);
    });

    it(`${locale}: gives the owner an Open Telegram link, then notices the connection on coming back`, async () => {
      await open(locale);
      await button(t.connect).click();
      const link = page.getByRole("link", { name: t.open });
      await expectBrowser(link).toHaveAttribute("href", URL_);
      await expectBrowser(link).toHaveAttribute("target", "_blank");
      expect(sent).toEqual([{ method: "POST", path: "/owner/businesses/b/telegram/link-code", body: { pageId: "main" } }]);
      await expectBrowser(button(t.connect)).toHaveCount(0);
      status = { configured: true, link: linked, account };
      const before = reads;
      await comeBack();
      await expectBrowser(page.getByTestId("telegram-connected")).toContainText("owner@example.test");
      expect(reads).toBe(before + 1);   // the two events of one return make one read
      await expectBrowser(link).toHaveCount(0);
    });

    it(`${locale}: an expired link is said so and a new one can be made`, async () => {
      ttlMs = 1_200;
      await open(locale);
      await button(t.connect).click();
      await expectBrowser(page.getByText(t.expired)).toBeVisible();
      await expectBrowser(page.getByRole("link", { name: t.open })).toHaveCount(0);
      ttlMs = 600_000;
      await button(t.again).click();
      await expectBrowser(page.getByRole("link", { name: t.open })).toBeVisible();
      expect(sent).toHaveLength(2);
    });

    it(`${locale}: offers only helpers who see the chosen page, and gives a helper's link to copy, not to open here`, async () => {
      team = [helper("m-1", "sara@example.test", "main"), helper("m-2", "omar@example.test", "branch")];
      await open(locale, [MAIN, BRANCH]);
      await expectBrowser(page.getByRole("radio", { name: "Nile Cafe" })).toBeChecked();
      await expectBrowser(page.getByRole("radio", { name: t.me })).toBeChecked();
      await expectBrowser(page.getByRole("radio", { name: "omar@example.test" })).toHaveCount(0);
      await page.getByRole("radio", { name: "Maadi" }).check();
      await page.getByRole("radio", { name: "omar@example.test" }).check();
      await button(t.connect).click();
      await expectBrowser(button(t.copy)).toBeVisible();
      await expectBrowser(page.getByText(URL_)).toBeVisible();
      await expectBrowser(page.getByRole("link", { name: t.open })).toHaveCount(0);
      expect(sent.at(-1)?.body).toEqual({ pageId: "branch", membershipId: "m-2" });
      await expectBrowser(page.getByTestId("telegram-link")).toContainText("Maadi");
      await expectBrowser(page.getByRole("radio")).toHaveCount(0);   // the link is for the choice it was made with
      await expectBrowser(page.getByText(t.helperCan)).toHaveCount(0);
      status = { configured: true, link: { ...linked, email: "omar@example.test", membershipId: "m-2", membershipKind: "staff", pageId: "branch" }, account: null };
      await button(t.check).click();
      const card = page.getByTestId("telegram-connected");
      await expectBrowser(card).toContainText("omar@example.test");
      await expectBrowser(card).toContainText("Maadi");
      await expectBrowser(card).not.toContainText(t.on);   // Telegram could not say which account it is
      await expectBrowser(page.getByText(t.wrong)).toHaveCount(0);
    });

    it(`${locale}: says who can do what, and a helper with no access to the page is pointed to People & access`, async () => {
      team = [helper("m-1", "sara@example.test", "main"), helper("m-2", "omar@example.test")];
      await open(locale);
      await expectBrowser(page.getByText(t.one)).toBeVisible();
      await expectBrowser(page.getByText(t.helperCan)).toHaveCount(0);
      await page.getByRole("radio", { name: "sara@example.test" }).check();
      await expectBrowser(page.getByText(t.helperCan)).toContainText(t.one);
      await expectBrowser(page.getByText(t.missing)).toBeVisible();
      await expectBrowser(page.getByRole("link")).toHaveAttribute("href", /\/main\/collaborators$/);
      await expectBrowser(page.getByRole("radio")).toHaveCount(2);
    });

    it(`${locale}: Check now says "not yet", and Cancel this link ends it`, async () => {
      await open(locale);
      await button(t.connect).click();
      await button(t.check).click();
      await expectBrowser(page.getByText(t.notYet)).toBeVisible();
      await button(t.cancel).click();
      await expectBrowser(button(t.connect)).toBeVisible();
      await expectBrowser(page.getByText(t.notYet)).toHaveCount(0);
      expect(sent.map((one) => one.method)).toEqual(["POST", "DELETE"]);
    });

    it(`${locale}: a double press makes one link`, async () => {
      let go = () => {};
      hold = new Promise((done) => { go = done; });
      await open(locale);
      await button(t.connect).dblclick();
      await expectBrowser(button(t.connecting)).toBeDisabled();
      go();
      await expectBrowser(page.getByRole("link", { name: t.open })).toBeVisible();
      expect(sent).toHaveLength(1);
    });

    for (const [why, answerWith, says] of [["a helper who lost the page", ["telegram_link_target_no_page_access", 409], "noAccess"],
      ["a person who is gone", ["telegram_link_target_not_found", 404], "gone"], ["a plan that changed", ["feature_not_entitled", 403], "plan"], ["no connection", "offline", "offline"]] as const) {
      it(`${locale}: ${why}: says so, and Connect can be pressed again`, async () => {
        refuse = answerWith === "offline" ? answerWith : [...answerWith];
        await page.evaluate((lang) => { document.documentElement.lang = lang; }, locale);
        await open(locale);
        await button(t.connect).click();
        await expectBrowser(page.getByRole("alert")).toContainText(says === "plan" ? (locale === "en" ? "Your plan" : "باقتك") : t[says]);
        refuse = null;
        await button(t.connect).click();
        await expectBrowser(page.getByRole("link", { name: t.open })).toBeVisible();
        await expectBrowser(page.getByRole("alert")).toHaveCount(0);
      });
    }

    it(`${locale}: a link that arrives after switching business never shows on the other one, which names its business`, async () => {
      let go = () => {};
      hold = new Promise((done) => { go = done; });
      await open(locale, [MAIN], "b", "Nile Cafe");
      await expectBrowser(page.getByText("Nile Cafe")).toBeVisible();
      await button(t.connect).click();
      await expectBrowser(button(t.connecting)).toBeVisible();
      await open(locale, [MAIN], "c", "Delta Roasters");
      await expectBrowser(page.getByText("Delta Roasters")).toBeVisible();
      const answered = page.waitForResponse((one) => one.url().endsWith("/link-code"));
      go();
      await answered;
      await page.waitForTimeout(100);
      await expectBrowser(button(t.connect)).toBeEnabled();
      await expectBrowser(page.getByTestId("telegram-link")).toHaveCount(0);
      await expectBrowser(page.getByText("Nile Cafe")).toHaveCount(0);
    });

    it(`${locale}: a Disconnect that fails says so and stays connected`, async () => {
      status = { configured: true, link: linked, account };
      refuse = "offline";
      await open(locale);
      await button(t.disconnect).click();
      await page.getByRole("alertdialog").getByRole("button", { name: t.disconnect }).press("Enter");
      await expectBrowser(page.getByRole("alert")).toBeVisible();
      await expectBrowser(page.getByTestId("telegram-connected")).toBeVisible();
      await expectBrowser(button(t.disconnect)).toBeEnabled();
    });

    it(`${locale}: connected shows to whom, the page and since when, and asks before disconnecting`, async () => {
      status = { configured: true, link: linked, account };
      await open(locale, [MAIN, BRANCH]);
      const card = page.getByTestId("telegram-connected");
      await expectBrowser(card).toContainText(t.connected);
      await expectBrowser(card).toContainText("owner@example.test");
      await expectBrowser(card).toContainText("Nile Cafe");
      await expectBrowser(card).toContainText(t.on);
      await expectBrowser(card).toContainText("Sara (@sara)");
      await expectBrowser(page.getByText(t.wrong)).toBeVisible();
      await expectBrowser(card).toContainText(locale === "en" ? "30 Dec 2026" : "٢٠٢٦");
      await button(t.disconnect).click();
      await page.getByRole("alertdialog").getByRole("button", { name: t.keep }).press("Enter");
      await expectBrowser(page.getByRole("alertdialog")).toHaveCount(0);
      expect(sent).toEqual([]);
      await button(t.disconnect).click();
      await page.getByRole("alertdialog").getByRole("button", { name: t.disconnect }).press("Enter");
      await expectBrowser(button(t.connect)).toBeVisible();
      expect(sent.map((one) => [one.method, one.path])).toEqual([["DELETE", "/owner/businesses/b/telegram/link"]]);
    });

    for (const [name, without, says] of [["below tier 3", { tier: 2, pro: true }, t.tier], ["without Pro", { tier: 3, pro: false }, t.pro]] as const) {
      it(`${locale}: ${name} shows the plan lock and no Connect, and a linked bot can still be disconnected`, async () => {
        plan = without;
        await open(locale);
        await expectBrowser(page.getByTestId("owner-feature-locked")).toContainText(says);
        await expectBrowser(button(t.connect)).toHaveCount(0);
        status = { configured: true, link: linked };
        await comeBack();
        await expectBrowser(button(t.disconnect)).toBeVisible();
        await expectBrowser(page.getByTestId("owner-feature-locked")).toBeVisible();
      });
    }

    it(`${locale}: a server with no bot says it is not available yet, with no button and no lock`, async () => {
      status = { configured: false, link: null };
      plan = { tier: 1, pro: false };
      await open(locale);
      await expectBrowser(page.getByTestId("telegram-unavailable")).toHaveText(t.unavailable);
      await expectBrowser(page.getByRole("button")).toHaveCount(0);
      await expectBrowser(page.getByTestId("owner-feature-locked")).toHaveCount(0);
    });

    it(`${locale}: a failed load offers to try again`, async () => {
      failing = true;
      await open(locale);
      await expectBrowser(page.getByRole("alert")).toBeVisible();
      await expectBrowser(button(t.connect)).toHaveCount(0);
      failing = false;
      await button(t.retry).click();
      await expectBrowser(button(t.connect)).toBeVisible();
      await expectBrowser(page.getByRole("alert")).toHaveCount(0);
    });
  }
});

describe("who is offered the Telegram bot screen", () => {
  it("is the owner alone, in More's settings, on pages with and without orders", () => {
    for (const store of [true, false]) {
      expect(offered("telegram", store, null)).toBe(true);
      expect(offered("telegram", store, new Set(["page:read", "page:edit", "page:publish"]))).toBe(false);
      expect(moreScreens(store, null).find((group) => group.en === "Settings")?.screens).toContain("telegram");
    }
  });
});

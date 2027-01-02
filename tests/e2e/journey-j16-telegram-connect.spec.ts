// Journey J16: the owner connects the Telegram bot on the owner app's "Telegram bot" screen, against the real local Worker and
// its real webhook; only Telegram itself is played (journey-telegram.ts). The owner's own link, a price and a sold-out item
// changed from the chat, the used link opened by somebody else, Disconnect, a helper's link and what the helper may do and
// see, a cancelled link, and the connected screen in Arabic. Excludes the bot's other commands (tests/integration/phase1-telegram-*)
// and the screen's rarer states (tests/ui/owner/telegram-screen.test.tsx).
import { expect, test, type Page } from "@playwright/test";
import { createCafe, evidenceDir, isPhoneProject, MOBILE, openOwner, OWNER_APP, ownerApi, ownerRoute, shot } from "./journey-helpers";
import { proxyLocalWorker } from "./local-worker";
import { seedCollaborator } from "./journey-push";
import { account, BOT_NAME, playTelegram } from "./journey-telegram";

const SPEC = "journey-j16-telegram-connect";
test.use({ viewport: MOBILE, deviceScaleFactor: 2, hasTouch: true, isMobile: true, actionTimeout: 10_000 });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info()), "Journeys run once on the 390x844 phone project."); });
test.beforeAll(() => { evidenceDir(SPEC); });

const USED_UP = "اللينك ده مش شغال", LET_GO = "البوت اتفصل عن حسابك", NO_RIGHT = "حسابك معندوش صلاحية";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const connected = (page: Page) => page.getByTestId("telegram-connected");
/** What the phone does when its owner returns from Telegram. */
const comeBack = async (page: Page) => {
  await page.waitForTimeout(500);   // two returns within a moment count as one
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
};

test("J16 the owner connects Telegram, changes the menu from the chat, disconnects, and hands it to a helper", async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  const cafe = await createCafe(request, { name: "Nile Corner Cafe", menu: 6, languageSwitch: true });
  const helper = seedCollaborator(cafe.businessId, cafe.pageId, ["page:read", "page:edit"], "sara");
  const api = ownerApi(request, cafe);
  const price = async (id: string) => (await api.get<{ products: Array<{ id: string; priceMinor: number }> }>("/catalog")).json.products.find((one) => one.id === id)?.priceMinor;
  const espresso = cafe.productIds[0]!;
  const karim = account("Karim", "karim_nile"), stranger = account("Nour", "nour_other"), sara = account("Sara", "sara_nile");
  const telegram = await playTelegram(request, [karim, stranger, sara]);
  const openScreen = () => page.goto(`${OWNER_APP}${ownerRoute(cafe, "telegram")}`);
  const helperPhone = await browser.newContext({ viewport: MOBILE, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  let ownersLink = "";
  try {
    await test.step("1. More, Telegram bot, Connect: the link shows", async () => {
      await openOwner(page, ownerRoute(cafe, "overview"));
      await expect(page.getByTestId("owner-main")).toBeVisible({ timeout: 60_000 });   // the dev server builds the app on its first visit
      await page.getByRole("navigation").getByText("More", { exact: true }).click();
      await page.getByRole("link", { name: "Telegram bot" }).click();
      await expect(button(page, "Connect Telegram")).toBeVisible({ timeout: 20_000 });
      await shot(page, SPEC, "01-ready");
      await button(page, "Connect Telegram").click();
      const link = page.getByRole("link", { name: "Open Telegram" });
      await expect(link).toHaveAttribute("href", new RegExp(`^https://t\\.me/${BOT_NAME}\\?start=[\\w-]{22}$`));
      ownersLink = (await link.getAttribute("href"))!;
      await shot(page, SPEC, "02-link");
    });

    await test.step("2. Start in Telegram: the chat is welcomed by the café's name, and the screen says who is connected", async () => {
      await button(page, "Check now").click();
      await expect(page.getByText("Not connected yet.")).toBeVisible();
      const [welcome, ...more] = await telegram.start(karim, ownersLink);
      expect(welcome?.text).toContain(cafe.name);
      expect(more).toEqual([]);
      await comeBack(page);
      await expect(connected(page)).toContainText("Karim (@karim_nile)");
      await expect(connected(page)).toContainText("You · owner@example.test");
      await shot(page, SPEC, "03-connected");
    });

    await test.step("3. a price and a sold-out item from the chat show in the owner app", async () => {
      expect(await price(espresso)).toBe(4500);
      const [question] = await telegram.say(karim, "سعر الإسبريسو 50");
      expect(question?.text).toContain("من 45 جنيه لـ 50 جنيه");
      expect(await price(espresso), "nothing changes before Yes").toBe(4500);
      const [done] = await telegram.press(karim, question!.buttons[0]!);
      expect(done?.text).toContain("50 جنيه");
      expect(await price(espresso)).toBe(5000);
      const [soldOut] = await telegram.say(karim, "الفلات وايت خلص");
      expect(soldOut?.text).toContain("فلات وايت خلصان النهارده");

      await page.goto(`${OWNER_APP}${ownerRoute(cafe, "catalog")}`);
      const row = (at: number) => page.locator(`[data-help="catalog.product"][data-help-item="${cafe.productIds[at]}"]`);
      await expect(row(0).getByRole("textbox", { name: /^Price of Espresso/ })).toHaveValue(/^50(\.00)?$/, { timeout: 20_000 });
      await expect(row(1).getByRole("switch", { name: "Sold out today: Flat white" })).toBeChecked();
      await expect(row(0).getByRole("switch", { name: "Sold out today: Espresso" })).not.toBeChecked();
      await shot(page, SPEC, "04-products-after-chat");
    });

    await test.step("4. the used link is refused to another account, and the first stays", async () => {
      expect((await telegram.start(stranger, ownersLink)).map(({ text }) => text)).toEqual([expect.stringContaining(USED_UP)]);
      expect(await telegram.say(stranger, "سعر الإسبريسو 10")).toEqual([]);
      await openScreen();
      await expect(connected(page)).toContainText("Karim (@karim_nile)", { timeout: 20_000 });
    });

    await test.step("5. Disconnect: the chat is told once, and then the bot neither answers nor changes anything", async () => {
      const before = telegram.messages(karim).length;
      await button(page, "Disconnect").click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Disconnect" }).click();
      await expect(button(page, "Connect Telegram")).toBeVisible();
      await expect.poll(() => telegram.messages(karim).slice(before).map(({ text }) => text)).toEqual([expect.stringContaining(LET_GO)]);
      expect(await telegram.say(karim, "سعر الإسبريسو 70")).toEqual([]);
      expect(await price(espresso)).toBe(5000);
    });

    await test.step("6. a helper's link, made for them, connects them and only what they may do", async () => {
      await page.getByRole("radio", { name: helper.email }).check();
      await button(page, "Connect Telegram").click();
      const made = page.getByTestId("telegram-link");
      await expect(made).toContainText(helper.email);
      await expect(page.getByRole("link", { name: "Open Telegram" })).toHaveCount(0);
      const link = (await made.getByText(/^https:\/\/t\.me\//).textContent())!;
      await shot(page, SPEC, "05-helper-link");
      expect((await telegram.start(sara, link))[0]?.text).toContain(cafe.name);
      await button(page, "Check now").click();
      await expect(connected(page)).toContainText(helper.email);
      await expect(connected(page)).toContainText("Sara (@sara_nile)");
      await expect(connected(page)).not.toContainText("You ·");
      await shot(page, SPEC, "06-helper-connected");

      const asked = [...await telegram.say(sara, "سعر الإسبريسو 60")];
      if (asked[0]?.buttons.length) asked.push(...await telegram.press(sara, asked[0].buttons[0]!));
      expect(asked.at(-1)?.text).toContain(NO_RIGHT);
      expect(await price(espresso)).toBe(5000);
    });

    await test.step("6b. the helper's own browser: who to ask, no request, no menu entry", async () => {
      const phone = await helperPhone.newPage(), asked: string[] = [];
      phone.on("request", (one) => { if (/\/telegram(\/|$)/.test(new URL(one.url()).pathname) && one.resourceType() !== "document") asked.push(one.url()); });
      await proxyLocalWorker(phone, { "x-local-test-owner": helper.subject, "x-local-test-owner-email": helper.email });
      await phone.goto(`${OWNER_APP}${ownerRoute(cafe, "telegram")}`);
      await expect(phone.getByText("Ask the business owner.")).toBeVisible({ timeout: 20_000 });
      await expect(button(phone, "Connect Telegram")).toHaveCount(0);
      await expect(button(phone, "Disconnect")).toHaveCount(0);
      await shot(phone, SPEC, "07-helper-view");
      await phone.getByRole("navigation").getByText("More", { exact: true }).click();
      await expect(phone.getByRole("link", { name: "How to use" })).toBeVisible();
      await expect(phone.getByRole("link", { name: "Telegram bot" })).toHaveCount(0);
      expect(asked.filter((url) => !/\.tsx?/.test(url))).toEqual([]);
    });

    await test.step("8. the connected screen in Arabic", async () => {
      await button(page, "العربية").click();
      await expect(connected(page)).toContainText("على تيليجرام");
      await expect(connected(page)).toContainText("Sara");
      await shot(page, SPEC, "08-connected-ar");
      await button(page, "English").click();
    });

    await test.step("7. a cancelled link connects nobody", async () => {
      await button(page, "Disconnect").click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Disconnect" }).click();
      await page.getByRole("radio", { name: "Me" }).check();   // the helper is still the one chosen
      await button(page, "Connect Telegram").click();
      const link = (await page.getByRole("link", { name: "Open Telegram" }).getAttribute("href"))!;
      await button(page, "Cancel this link").click();
      await expect(button(page, "Connect Telegram")).toBeVisible();
      expect((await telegram.start(karim, link)).map(({ text }) => text)).toEqual([expect.stringContaining(USED_UP)]);
      await openScreen();
      await expect(button(page, "Connect Telegram")).toBeVisible({ timeout: 20_000 });
      await expect(connected(page)).toHaveCount(0);
    });
  } finally {
    await helperPhone.close();
    await telegram.close();
  }
});

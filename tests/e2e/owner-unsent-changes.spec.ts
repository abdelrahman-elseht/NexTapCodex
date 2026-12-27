// Owner changes made while the connection is cut: the words stay on the phone and say "Not saved yet", are sent when the
// connection is back, on "Try again" or after a reload, and Publish says plainly that nothing was published. In English and
// Arabic at 390 and 320 px.
// Publish asks "Orders will follow your hours" first only while the live page does not follow order times yet. A page's
// first publish turns them on, so a café made today is published at once; a page that was already live without them is asked.
import { expect, test, type APIRequestContext, type Page, type Route } from "@playwright/test";
import { createCafe, hasHorizontalScroll, isPhoneProject, openOwner, ownerHeaders, ownerRoute, shot, specName, WORKER, type Cafe } from "./journey-helpers";

const APP = /127\.0\.0\.1:4194\/owner\//;
const cutRoute = (route: Route) => (route.request().resourceType() === "document" ? route.fallback() : route.abort("internetdisconnected"));

async function cut(page: Page) {
  await page.route(APP, cutRoute);
  await page.context().setOffline(true);
}
/** The connection is back: the browser says so with its "online" event. */
async function restore(page: Page) {
  await page.unroute(APP, cutRoute);
  await page.context().setOffline(false);
}

const WORDS = {
  en: {
    more: "Everything else", about: /^About/, back: "Back", done: "Done", publish: "Publish", tryAgain: "Try again", notSaved: "Not saved yet",
    nothing: "Nothing was published.", live: "Your page is live.", keep: "Keep my change", home: "Home", stay: "Stay", leaveAsk: "Leave without saving?", follow: "Orders will follow your hours", first: "Fresh rolls every morning at 7.", second: "We roast our own beans on Sundays.",
  },
  ar: {
    more: "كل الباقي", about: /^(عن|نبذة)/, back: "رجوع", done: "تم", publish: "نشر", tryAgain: "حاول مرة أخرى", notSaved: "لم يُحفظ بعد",
    nothing: "لم يُنشر شيء.", live: "صفحتك على الإنترنت.", keep: "احتفظ بتعديلي", home: "الرئيسية", stay: "البقاء", leaveAsk: "المغادرة دون حفظ؟", follow: "ستتبع الطلبات مواعيدك", first: "مخبوزات طازجة كل يوم من السابعة.", second: "نحمّص البن بأنفسنا كل أحد.",
  },
} as const;
type Lang = keyof typeof WORDS;

async function profile(request: APIRequestContext, cafe: Cafe) {
  const read = await request.get(`${WORKER}/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/draft`, { headers: ownerHeaders });
  return await read.json() as { draftRevision: number; publishedRevision: number; sections: Array<{ kind: string; content: Record<string, unknown> & { about: { body: string } } }> };
}
const about = async (request: APIRequestContext, cafe: Cafe) => (await profile(request, cafe)).sections.find((section) => section.kind === "profile-view")!.content.about.body;
const orderModesUrl = (cafe: Cafe) => `${WORKER}/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/order-modes`;
const followsTimes = async (request: APIRequestContext, cafe: Cafe) =>
  (await (await request.get(orderModesUrl(cafe), { headers: ownerHeaders })).json() as { followsTimes: boolean }).followsTimes;
/** A page that was live before order times: no publish can make one now, so the app is told the live page does not follow
 *  them and the order types keep the opening hours. A later cut() still wins over this answer. */
async function liveWithoutTimes(page: Page, request: APIRequestContext, cafe: Cafe) {
  const answer = await (await request.get(orderModesUrl(cafe), { headers: ownerHeaders })).json() as Record<string, unknown>;
  await page.route("**/order-modes", (route) => (route.request().method() === "GET" ? route.fulfill({ json: { ...answer, followsTimes: false, orderTimes: {} } }) : route.fallback()));
}
const kept = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("nextap.unsent.")));

async function open(page: Page, request: APIRequestContext, lang: Lang, width: number) {
  const cafe = await createCafe(request, { name: "Mazaj Corner Cafe" });
  await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
  await page.addInitScript((value) => window.localStorage.setItem("nextap.owner.locale", value), lang);
  await openOwner(page, ownerRoute(cafe, "pages"));
  await page.getByRole("button", { name: WORDS[lang].more }).click();
  return cafe;
}
const openAbout = async (page: Page) => { await page.locator('[data-help="part.about"]').click(); await expect(page.locator("#about-body")).toBeVisible(); };
/** Types in the About box and leaves by the screen's own Back. */
async function typeAndLeave(page: Page, lang: Lang, words: string) {
  await openAbout(page);
  await page.locator("#about-body").fill(words);
  await page.getByTestId("page-about").getByRole("button", { name: WORDS[lang].back }).click();
}
const bar = (page: Page) => page.getByTestId("page-bar");
const publishButton = (page: Page, lang: Lang) => bar(page).getByRole("button", { name: WORDS[lang].publish, exact: true });

test.describe("changes typed while the connection is cut", () => {
  test.beforeEach(() => test.skip(!isPhoneProject(test.info()), "phone screens"));
  // a request still on its way when a test ends must not fail it (the proxy in local-worker.ts answers on the closing page)
  test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

  for (const lang of ["en", "ar"] as const) {
    for (const width of [390, 320]) {
      test(`says it is not saved, keeps the words and sends them when the connection is back (${lang}, ${width})`, async ({ page, request }) => {
        const t = WORDS[lang];
        const cafe = await open(page, request, lang, width);
        const before = await about(request, cafe);
        await cut(page);
        await typeAndLeave(page, lang, t.first);
        await expect(bar(page).getByText(t.notSaved)).toBeVisible();
        await expect(bar(page).getByRole("button", { name: t.tryAgain })).toBeVisible();
        expect(await about(request, cafe)).toBe(before);
        expect(await kept(page)).toHaveLength(1);
        expect(await hasHorizontalScroll(page)).toBe(false);
        await shot(page, specName(test.info()), `not-saved-${lang}-${width}`);

        await restore(page);
        await expect.poll(() => about(request, cafe)).toBe(t.first);
        await expect(bar(page).getByText(t.notSaved)).toHaveCount(0);
        await expect(publishButton(page, lang)).toBeVisible();
        expect(await kept(page)).toHaveLength(0);
      });

      for (const asked of [false, true]) {
        const after = asked ? "asks about order times once back" : "publishes at once when back";
        test(`Publish while cut says nothing was published, and ${after} (${lang}, ${width})`, async ({ page, request }) => {
          const t = WORDS[lang];
          const cafe = await open(page, request, lang, width);
          expect(await followsTimes(request, cafe)).toBe(true);
          if (asked) await liveWithoutTimes(page, request, cafe);
          // one change saved and waiting, a newer one not saved
          await typeAndLeave(page, lang, t.first);
          await expect(publishButton(page, lang)).toBeVisible();
          const published = (await profile(request, cafe)).publishedRevision;
          await cut(page);
          await typeAndLeave(page, lang, t.second);
          await expect(bar(page).getByText(t.notSaved)).toBeVisible();
          await publishButton(page, lang).click();
          // the check for order times cannot be read, and says so in its own window
          await expect(page.getByRole("dialog").getByText(t.nothing.replace(".", ""))).toBeVisible();
          expect((await profile(request, cafe)).publishedRevision).toBe(published);
          expect(await hasHorizontalScroll(page)).toBe(false);
          await shot(page, specName(test.info()), `publish-cut-${lang}-${width}`);
          await page.keyboard.press("Escape");
          await expect(page.getByRole("dialog")).toHaveCount(0);

          await restore(page);
          await expect.poll(() => about(request, cafe)).toBe(t.second);
          await publishButton(page, lang).click();
          if (asked) {
            const window = page.getByRole("dialog").filter({ hasText: t.follow });
            await expect(window).toBeVisible();
            expect((await profile(request, cafe)).publishedRevision).toBe(published);
            expect(await hasHorizontalScroll(page)).toBe(false);
            await shot(page, specName(test.info()), `publish-asks-${lang}-${width}`);
            await window.getByRole("button", { name: t.publish, exact: true }).click();
          }
          // with no window to answer, the one press is all it takes
          await expect(bar(page).getByText(t.live)).toBeVisible();
          await expect(page.getByRole("dialog")).toHaveCount(0);
          const guest = await (await request.get(`${WORKER}/local/live/b/${cafe.slug}`)).text();
          expect(guest).toContain(t.second);
        });
      }
    }

    test(`Try again sends the words (${lang})`, async ({ page, request }) => {
      const t = WORDS[lang];
      const cafe = await open(page, request, lang, 390);
      await page.route(APP, cutRoute); // the server cannot be reached, and the browser does not know
      await openAbout(page);
      await page.locator("#about-body").fill(t.first);
      await page.getByTestId("page-about").getByRole("button", { name: t.done, exact: true }).click();
      await expect(page.getByTestId("page-about").getByText(t.notSaved)).toBeVisible();
      await page.unroute(APP, cutRoute);
      await page.getByTestId("page-about").getByRole("button", { name: t.tryAgain }).click();
      await expect.poll(() => about(request, cafe)).toBe(t.first);
      expect(await kept(page)).toHaveLength(0);
    });

    test(`the words come back after a reload and are sent (${lang})`, async ({ page, request }) => {
      const t = WORDS[lang];
      const cafe = await open(page, request, lang, 390);
      await page.route(APP, cutRoute);
      await typeAndLeave(page, lang, t.first);
      await expect(bar(page).getByText(t.notSaved)).toBeVisible();
      await page.unroute(APP, cutRoute);
      await page.reload();
      await expect.poll(() => about(request, cafe)).toBe(t.first);
      await expect(publishButton(page, lang)).toBeVisible();
      expect(await kept(page)).toHaveLength(0);
    });
  }

  test("asks which to keep when the page changed elsewhere while this phone was cut", async ({ page, request }) => {
    const t = WORDS.en;
    const cafe = await open(page, request, "en", 390);
    await page.route(APP, cutRoute);
    await typeAndLeave(page, "en", t.first);
    await expect(bar(page).getByText(t.notSaved)).toBeVisible();
    const server = await profile(request, cafe);
    const content = server.sections.find((section) => section.kind === "profile-view")!.content;
    const other = await request.put(`${WORKER}/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/sections/profile-view`, {
      headers: ownerHeaders, data: { expectedRevision: server.draftRevision, content: { ...content, about: { ...content.about, body: t.second } } },
    });
    expect(other.status()).toBe(200);
    await page.unroute(APP, cutRoute);
    await page.reload();
    await expect(bar(page).getByRole("button", { name: t.keep })).toBeVisible();
    expect(await about(request, cafe)).toBe(t.second);
    await bar(page).getByRole("button", { name: t.keep }).click();
    await expect.poll(() => about(request, cafe)).toBe(t.first);
  });

  for (const asked of [false, true]) {
    test(`sends from another screen, and Home never publishes the older page without saying so${asked ? ", after asking about order times" : ""}`, async ({ page, request }) => {
      const t = WORDS.en;
      const cafe = await open(page, request, "en", 390);
      if (asked) await liveWithoutTimes(page, request, cafe);
      await typeAndLeave(page, "en", t.first);
      await expect(publishButton(page, "en")).toBeVisible();
      await page.route(APP, cutRoute);
      await typeAndLeave(page, "en", t.second);
      await expect(bar(page).getByText(t.notSaved)).toBeVisible();
      await page.unroute(APP, cutRoute);
      // only the page's own save still fails, so the words are still waiting on Home
      const saveFails = (route: Route) => (route.request().method() === "PUT" ? route.abort("internetdisconnected") : route.fallback());
      const save = "**/sections/profile-view";
      await page.route(save, saveFails);
      await page.getByRole("link", { name: "Home", exact: true }).click();
      const changes = page.getByTestId("home-changes");
      const published = (await profile(request, cafe)).publishedRevision;
      await changes.getByRole("button", { name: t.publish }).click();
      if (asked) await page.getByRole("dialog").filter({ hasText: t.follow }).getByRole("button", { name: t.publish, exact: true }).click();
      await expect(changes.getByRole("alert")).toContainText(t.nothing);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(await about(request, cafe)).toBe(t.first);
      expect((await profile(request, cafe)).publishedRevision).toBe(published);
      await page.unroute(save, saveFails);
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect.poll(() => about(request, cafe)).toBe(t.second);
      expect(await kept(page)).toHaveLength(0);
    });
  }

  for (const lang of ["en", "ar"] as const) {
    test(`Wi-Fi typed while cut says not saved, asks before leaving and is sent when the connection is back (${lang})`, async ({ page, request }) => {
      const t = WORDS[lang];
      const cafe = await open(page, request, lang, 320);
      const network = async () => (await (await request.get(`${WORKER}/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/wifi-network`, { headers: ownerHeaders })).json() as { ssid: string }).ssid;
      await page.locator('[data-help="part.wifi"]').click();
      const screen = page.getByTestId("page-wifi");
      const boxes = screen.locator("input");
      await expect(boxes.first()).toBeVisible();
      const address = page.url();
      await page.route(APP, cutRoute);
      await boxes.nth(0).fill("Mazaj-Guest");
      await boxes.nth(1).fill("datecake2026");
      await screen.getByRole("button", { name: t.done, exact: true }).click();
      await expect(screen.getByText(t.notSaved)).toBeVisible();
      expect(await hasHorizontalScroll(page)).toBe(false);
      const question = page.getByRole("alertdialog").filter({ hasText: t.leaveAsk });
      // the screen's own Back, the phone's Back and a tab each ask
      for (const leave of [() => screen.getByRole("button", { name: t.back }).click(), () => page.goBack(), () => page.getByRole("link", { name: t.home, exact: true }).click()]) {
        await leave();
        await expect(question).toBeVisible();
        await question.getByRole("button", { name: t.stay }).click();
        await expect(question).toHaveCount(0);
        expect(page.url()).toBe(address);
      }
      await page.unroute(APP, cutRoute);
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect.poll(network).toBe("Mazaj-Guest");
      await expect(screen.getByText(t.notSaved)).toHaveCount(0);
      await screen.getByRole("button", { name: t.back }).click();
      await expect(screen).toBeHidden();
    });
  }

  test("Products: Publish with no connection says it was not published", async ({ page, request }) => {
    const cafe = await createCafe(request, { name: "Mazaj Corner Cafe" });
    await page.addInitScript(() => window.localStorage.setItem("nextap.owner.locale", "en"));
    await openOwner(page, ownerRoute(cafe, "catalog"));
    await page.getByText("Flat white", { exact: true }).first().click();
    await page.getByRole("button", { name: "Duplicate" }).click();
    const publish = page.getByRole("button", { name: "Publish changes" });
    await expect(publish).toBeVisible();
    await cut(page);
    await publish.click();
    await expect(page.getByTestId("catalog-publish-status")).toContainText("Not published. Couldn't reach NexTap.");
    await restore(page);
  });

  test("the help card does not sit on Publish after the page style is chosen", async ({ page, request }) => {
    const cafe = await createCafe(request, { name: "Mazaj Corner Cafe" });
    await page.addInitScript(() => window.localStorage.setItem("nextap.owner.locale", "en"));
    await openOwner(page, ownerRoute(cafe, "pages"));
    await page.getByText("Choose your page style").click();
    await page.getByRole("button", { name: "Use this style" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Use this style" }).click();
    await expect(publishButton(page, "en")).toBeVisible();
    // the card is offered after two looks a second apart
    await page.waitForTimeout(3500);
    await expect(page.locator(".nx-offer")).toHaveCount(0);
    await publishButton(page, "en").click({ trial: true });
  });
});

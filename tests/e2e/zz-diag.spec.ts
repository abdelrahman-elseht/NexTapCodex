import { test, type Page } from "@playwright/test";
import { counterApi, createLiveCafe, createStaff, lockCounterPhone, setLoyalty } from "./journey-cashier";
import { isPhoneProject, MOBILE, republish, uid } from "./journey-helpers";
import { addItem, chooseMode, openGuest, tab } from "./journey-guest";
import { waitForPushes } from "./journey-push";
test.use({ viewport: MOBILE });
test.beforeEach(() => { test.skip(!isPhoneProject(test.info())); });
const value = (page: Page) => page.evaluate(() => document.querySelector("#cart-summary .cart-sum-total flow-number")?.getAttribute("value") + "|" + (document.querySelector("#cart-summary .cart-sum-total") as HTMLElement)?.innerText?.replace(/\s+/g, "").slice(0, 20));
test("diag total", async ({ page, request }) => {
  test.setTimeout(100_000); const out: string[] = []; page.on("pageerror", (e) => out.push("ERR " + e.message)); page.on("console", (m) => { if (m.type() === "error") out.push("CON " + m.text().slice(0, 160)); });
  const { cafe, sink } = await createLiveCafe(request, { name: `Diag ${uid()}` });
  await openGuest(page, cafe.slug); await addItem(page, "Flat white", 1); await tab(page, 2).click(); await page.waitForTimeout(500); out.push("onsite " + await value(page));
  const t0 = Date.now(); await chooseMode(page, 1); for (const wait of [0, 20, 50, 100, 200, 400, 1000, 2000]) { await page.waitForTimeout(wait); out.push(`${Date.now() - t0}ms ${await value(page)}`); }
  out.push(await page.evaluate(() => JSON.stringify({ vis: document.visibilityState, idle: typeof requestIdleCallback })));
  out.push("raf " + await page.evaluate(() => new Promise<string>((r) => { const t = performance.now(); requestAnimationFrame(() => { const a = performance.now() - t; setTimeout(() => r(`${a.toFixed(0)} then ${(performance.now() - t).toFixed(0)}`)); }); })));
  await sink.close(); throw new Error("DIAG\n" + out.join("\n"));
});
test("diag gift", async ({ page, request }) => {
  test.setTimeout(150_000); const out: string[] = []; page.on("pageerror", (e) => out.push("ERR " + e.message)); page.on("console", (m) => { if (m.type() === "error") out.push("CON " + m.text().slice(0, 160)); });
  page.on("response", async (r) => { if (/api\/loyalty|gift/.test(r.url())) out.push(`${r.status()} ${r.url().split("8787")[1]!.slice(0, 80)} ${/api/.test(r.url()) ? (await r.text().catch(() => "?")).slice(0, 300) : ""}`); });
  const { cafe, sink } = await createLiveCafe(request, { name: `Gift ${uid()}` });
  const staff = await createStaff(request, cafe); await setLoyalty(request, cafe, { stampsNeeded: 2, gift: { kind: "deal", deal: { kind: "order_off", pct: 50 } } } as never); await republish(request, cafe);
  const lock = await lockCounterPhone(request, cafe), counter = counterApi(request, cafe, lock.token); await counter.post("/sign-in", { cashierId: staff.cashierId, pin: staff.cashierPin });
  const phone = `0115${String(Math.floor(Math.random() * 9_000_000) + 1_000_000)}`; await counter.post("/stamp", { phone, idempotencyKey: uid("stamp") });
  await openGuest(page, cafe.slug);
  const store = () => page.evaluate(() => JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter((k) => /stamps|use|sent|made/.test(k)).map((k) => [k.slice(7, 14), localStorage.getItem(k)!.slice(0, 420)])))); 
  await addItem(page, "Flat white", 2); await tab(page, 2).click(); await page.locator("#table-number").fill("5"); await page.locator("#cart-name").fill("Nour"); await page.locator("#cart-phone").fill(phone);
  await page.locator("#cart-summary .cart-confirm").click(); await page.locator(".cf-overlay").waitFor({ timeout: 15_000 }); await page.locator(".cf-done").click();
  const id = ((await waitForPushes(sink, 1)).at(-1)!.payload as { o: string }).o; out.push("confirm " + (await counter.post(`/orders/${id}`, { action: "done", stamp: {} })).text.slice(0, 200));
  await page.getByRole("button", { name: "Done" }).click({ timeout: 30_000 }).catch(() => out.push("no film")); out.push("before reload " + await store()); await page.reload(); await page.waitForTimeout(3000);
  await addItem(page, "Flat white", 2); await tab(page, 2).click(); await page.waitForTimeout(6000); out.push("after " + await store());
  out.push(await page.evaluate(() => JSON.stringify({ gl: document.querySelector(".gl")?.textContent, line: typeof (window as never as { SiteGiftLine: unknown }).SiteGiftLine, gift: typeof (window as never as { SiteGift: unknown }).SiteGift, stamps: document.querySelector("#cart-stamps")?.textContent, scripts: [...document.scripts].map((s) => s.src.split("/").pop()).filter((s) => /gift|stamps|cart/.test(s!)) })));
  await sink.close(); throw new Error("DIAG\n" + out.join("\n"));
});

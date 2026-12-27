import { expect, type Page } from "@playwright/test";

const workerOrigin = "http://127.0.0.1:8787";

/** Sends same-origin application API calls through the synthetic local Worker. */
export async function proxyLocalWorker(page: Page, identity: Record<string, string>) {
  // A route cannot touch a WebSocket. Signed in for real, its handshake carries the sign-in cookie as any request does, so
  // the staff apps' live connection gets the same identity here.
  await page.setExtraHTTPHeaders(identity);
  await page.route(/https?:\/\/127\.0\.0\.1:419[34]\/.*|https?:\/\/localhost:419[34]\/.*|^\/(admin|owner|api)\//, async (route) => {
    const request = route.request();
    const source = new URL(request.url());
    if (!/\/(admin|owner|api|local)\//.test(source.pathname)) return route.continue();
    if (source.pathname.startsWith("/owner/") && request.headers().accept?.includes("text/html")) return route.continue();
    const target = `${workerOrigin}${source.pathname}${source.search}`;
    // The apps and the Worker share one origin in production; here they are on different ports, so the browser's Origin
    // (and Sec-Fetch-Site) would make every write look cross-site and the Worker refuse it (security/request-guards.ts).
    const sameOrigin = { origin: workerOrigin, "sec-fetch-site": "same-origin" };
    try {
      const upstream = await route.fetch({ url: target, headers: { ...request.headers(), ...sameOrigin, ...identity } });
      await route.fulfill({ response: upstream });
    } catch (error) {
      // A request still in flight when the test ends (its page is closed) has nothing left to answer.
      if (page.isClosed()) return;
      throw error;
    }
  });
}

/** A tier 3 business that has not picked its page template shows the picker above the Pages preview, leaving the preview
 * no room to tap. The owner picks once, so editor specs pick the classic page first, as that owner would have. */
export async function pickTemplateOnce(page: Page, identity: Record<string, string>) {
  const base = `${workerOrigin}/owner/businesses/biz-test-001`;
  const read = await page.request.get(`${base}/profile-palettes`, { headers: identity });
  expect(read.status()).toBe(200);
  const value = await read.json() as { canChooseTemplate: boolean; brand: { revision: number } };
  if (!value.canChooseTemplate) return;
  const picked = await page.request.put(`${base}/site-template`, { headers: { ...identity, "content-type": "application/json" },
    data: { expectedRevision: value.brand.revision, siteTemplateId: "classic" } });
  expect(picked.status()).toBe(200);
}

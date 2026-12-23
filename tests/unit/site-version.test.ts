import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { pageVersionOf, siteDataVersion } from "../../workers/phase1-foundation/src/profile-ui/site/site-version";
import type { PublishedCatalog } from "../../workers/phase1-foundation/src/domain/catalog";

// The menu version a published guest page carries (site-version.ts): the token its `/v` file holds. The file and the guest-side
// check are tests/integration/phase1-menu-version.test.ts and tests/unit/site-menu-refresh.test.ts.
const catalog = (priceMinor: number, soldOutUntilUtc?: string) => ({ pageId: "np", revision: 1, categories: [], products: [{ id: "latte", productCode: "latte",
  title: { en: "Latte" }, options: [], priceMinor, visible: true, priceVisible: true, position: 1, categoryIds: [], ...(soldOutUntilUtc ? { soldOutUntilUtc } : {}) }] }) as unknown as PublishedCatalog;
const render = (price: number, options: { version?: boolean; soldOutUntilUtc?: string } = {}) =>
  renderSitePage(northsideDemoProfile, { catalog: catalog(price, options.soldOutUntilUtc), ...(options.version === false ? {} : { version: true }) });

describe("menu version of a published page", () => {
  it("is 14 hex characters, the same for the same data, and different when a price or a sold-out mark changes", () => {
    const token = pageVersionOf(render(100));
    expect(token).toMatch(/^[0-9a-f]{14}$/);
    expect(pageVersionOf(render(100))).toBe(token);
    expect(pageVersionOf(render(150))).not.toBe(token);
    expect(pageVersionOf(render(100, { soldOutUntilUtc: "2999-01-01T00:00:00Z" }))).not.toBe(token);
  });

  it("is absent from a preview or demo render, and an Arabic page has its own", () => {
    expect(pageVersionOf(render(100, { version: false }))).toBeNull();
    expect(pageVersionOf(renderSitePage(northsideDemoProfile))).toBeNull();
    const arabic = pageVersionOf(renderSitePage(northsideDemoProfileAr, { catalog: catalog(100), version: true }));
    expect(arabic).toMatch(/^[0-9a-f]{14}$/);
    expect(arabic).not.toBe(pageVersionOf(render(100)));
  });

  it("adds nothing but the token to the page's data block, and the token is not part of what it hashes", () => {
    const html = render(100);
    const data = JSON.parse(/id="nextap-site-data">([\s\S]*?)<\/script>/.exec(html)![1]!) as Record<string, unknown>;
    const { v, ...rest } = data;
    expect(siteDataVersion(JSON.stringify(rest))).toBe(v);
    const plain = JSON.parse(/id="nextap-site-data">([\s\S]*?)<\/script>/.exec(render(100, { version: false }))![1]!) as Record<string, unknown>;
    expect(rest).toEqual(plain);
  });

  it("reads a token only from the end of the page's own data block", () => {
    expect(pageVersionOf('<script type="application/json" id="nextap-site-data">{"a":1,"v":"0123456789abcd"}</script>')).toBe("0123456789abcd");
    expect(pageVersionOf('<script type="application/json" id="nextap-site-data">{"v":"0123456789abcd","a":1}</script>')).toBeNull();
    expect(pageVersionOf("<html>no data</html>")).toBeNull();
  });
});

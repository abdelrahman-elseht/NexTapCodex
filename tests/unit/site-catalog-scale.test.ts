// Scale and hostile-text checks for the bound customer page (renderSitePage with a published catalog).
// Owns the catalog fixture builder and the server-render assertions only: render time, embedded data count, escaping in the data block.
// Client-side DOM insertion in catalog.js is not exercised here. Length limits are reported from the validators, not enforced.
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { CATALOG_SNAPSHOT_MAX_BYTES } from "../../workers/phase1-foundation/src/domain/catalog-limits";
import type { PublishedCatalog } from "../../workers/phase1-foundation/src/domain/catalog";
import type { SiteData } from "../../workers/phase1-foundation/src/profile-ui/site/site-data";

type Product = PublishedCatalog["products"][number];

const PRODUCT_COUNT = 120;
const CATEGORY_COUNT = 12;
// Categories 1 to 11 hold the products (ten get 11, one gets 10); category 12 stays empty.
const EMPTY_CATEGORY = "cat-12";
const LONG_NAME = "A".repeat(200);
const LONG_DESCRIPTION = "B".repeat(1000);
const HOSTILE_NAME = '<script>alert("x")</script>';
const HOSTILE_DESCRIPTION = `Tom & Jerry's "best" <img src=x onerror=alert(1)>`;

function buildProduct(index: number): Product {
  const categoryId = `cat-${(index % 11) + 1}`;
  const edge: { en: string; ar?: string; description?: string; imageAssetId?: string | null; priceMinor?: number | null } = {
    en: `Product ${index}`,
    description: `Item ${index} description`,
  };
  if (index === 0) edge.en = LONG_NAME;
  if (index === 1) { edge.en = HOSTILE_NAME; edge.description = HOSTILE_DESCRIPTION; }
  if (index === 2) edge.en = "Iced ☕ 🧊 latte";
  if (index === 3) { edge.en = "Arabic house blend"; edge.ar = "قهوة مختصة"; }
  if (index === 4) { edge.en = `Quote "x" and 'y'`; edge.description = LONG_DESCRIPTION; }
  if (index === 5) edge.imageAssetId = null;
  if (index === 6) edge.priceMinor = 0;
  if (index === 7) edge.priceMinor = 9999999;
  const options = [0, 1, 2].map((group) => ({
    id: `group-${group}`,
    title: { en: `Group ${group}` },
    values: [0, 1, 2, 3].map((option) => ({ label: { en: `Option ${group}-${option}` }, priceMinorDelta: option * 50 })),
    selection: "single",
    required: group === 0,
  }));
  return {
    id: `p-${index}`,
    productCode: `code-${index}`,
    title: edge.ar ? { en: edge.en, ar: edge.ar } : { en: edge.en },
    description: { en: edge.description ?? `Item ${index}` },
    options,
    statusLabels: {},
    position: index,
    imageAssetId: edge.imageAssetId === undefined ? `img-${index}` : edge.imageAssetId,
    categoryIds: [categoryId],
    priceMinor: edge.priceMinor === undefined ? 100 + index : edge.priceMinor,
  } as unknown as Product;
}

function buildScaleCatalog(productCount = PRODUCT_COUNT): PublishedCatalog {
  return {
    pageId: "scale-page",
    revision: 1,
    categories: Array.from({ length: CATEGORY_COUNT }, (_, index) => ({
      id: `cat-${index + 1}`,
      title: { en: `Category ${index + 1}` },
      position: index,
    })) as PublishedCatalog["categories"],
    products: Array.from({ length: productCount }, (_, index) => buildProduct(index)),
  };
}

const context = createContext({});
runInContext(readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/catalog-data.js", import.meta.url), "utf8"), context);
const adapter = (context as unknown as {
  SiteCatalogData: { map(data: SiteData, now: number): { PRODUCTS: Array<{ id: string; section: string; name: string; photo: string; price: number; options: Array<{ choices: unknown[] }> }>; SECTIONS: Array<{ id: string }> } };
}).SiteCatalogData;
const NOW = Date.parse("2026-12-08T18:35:00Z");

function embeddedSiteData(html: string): SiteData {
  const match = html.match(/<script type="application\/json" id="nextap-site-data">([\s\S]*?)<\/script>/);
  if (!match) throw new Error("nextap-site-data block missing");
  return JSON.parse(match[1]!) as SiteData;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

describe("customer page with a 120-product catalog", () => {
  const catalog = buildScaleCatalog();

  it("renders all 120 products across 12 categories with an empty category, under 200 ms median", () => {
    const timings: number[] = [];
    let html = "";
    for (let run = 0; run < 5; run += 1) {
      const started = performance.now();
      html = renderSitePage(northsideDemoProfile, { catalog });
      timings.push(performance.now() - started);
    }
    const bytes = Buffer.byteLength(html, "utf8");
    const data = embeddedSiteData(html);
    const mapped = adapter.map(data, NOW);
    const numbers = {
      renderMedianMs: Number(median(timings).toFixed(2)),
      renderRunsMs: timings.map((ms) => Number(ms.toFixed(2))),
      htmlBytes: bytes,
      dataCategories: data.catalog.categories.length,
      dataProducts: data.catalog.products.length,
      mappedProducts: mapped.PRODUCTS.length,
      mappedSections: mapped.SECTIONS.length,
      productsInEmptyCategory: mapped.PRODUCTS.filter((product) => product.section === EMPTY_CATEGORY).length,
      productsWithPhoto: mapped.PRODUCTS.filter((product) => product.photo !== "").length,
      optionGroupsPerProduct: [...new Set(mapped.PRODUCTS.map((product) => product.options.length))],
      choicesPerGroup: [...new Set(mapped.PRODUCTS.flatMap((product) => product.options.map((group) => group.choices.length)))],
    };
    console.log(`SCALE_NUMBERS ${JSON.stringify(numbers)}`);

    expect(median(timings)).toBeLessThan(200);
    expect(data.catalog.products).toHaveLength(PRODUCT_COUNT);
    expect(data.catalog.categories).toHaveLength(CATEGORY_COUNT);
    expect(mapped.PRODUCTS).toHaveLength(PRODUCT_COUNT);
    expect(mapped.PRODUCTS.some((product) => product.section === EMPTY_CATEGORY)).toBe(false);
    expect(mapped.PRODUCTS.every((product) => product.options.length === 3 && product.options.every((group) => group.choices.length === 4))).toBe(true);
  });

  it("keeps hostile product text out of the markup as raw tags and round-trips it exactly in the data block", () => {
    const html = renderSitePage(northsideDemoProfile, { catalog });
    expect(html.split(HOSTILE_NAME)).toHaveLength(1);
    expect(html.split("<img src=x onerror=alert(1)>")).toHaveLength(1);
    expect(html.split("<script>alert").length - 1).toBe(0);
    const data = embeddedSiteData(html);
    expect(data.catalog.products[1]?.title.en).toBe(HOSTILE_NAME);
    expect(data.catalog.products[1]?.description?.en).toBe(HOSTILE_DESCRIPTION);
    expect(data.catalog.products[2]?.title.en).toBe("Iced ☕ 🧊 latte");
    expect(data.catalog.products[3]?.title.ar).toBe("قهوة مختصة");
  });

  it("carries the 200-character name, 1000-character description, and price edges without truncation", () => {
    const html = renderSitePage(northsideDemoProfile, { catalog });
    const data = embeddedSiteData(html);
    expect(data.catalog.products[0]?.title.en).toBe(LONG_NAME);
    expect(data.catalog.products[4]?.description?.en).toBe(LONG_DESCRIPTION);
    expect(data.catalog.products[5]?.imageAssetId).toBeNull();
    expect(data.catalog.products[6]?.priceMinor).toBe(0);
    expect(data.catalog.products[7]?.priceMinor).toBe(9999999);
  });
});

// Photo loading at the catalog cap (CATALOG_PRODUCT_LIMIT, 300). The server HTML carries no catalog card: the cards are built by
// catalog.js from the data block, so the product photos in the markup are the gallery's `product-photo` cards, and the
// card template is checked in the script's source. Owns loading attributes only; the queue itself is in docs/known-issues/customer-site.md.
describe("photo loading with a 300-product catalog", () => {
  const imgTags = (html: string, className: string) => [...html.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]).filter((tag) => new RegExp(`class="${className}[ "]`).test(tag));
  const gallery = Array.from({ length: 8 }, (_, index) => ({ ...northsideDemoProfile.gallery[index % northsideDemoProfile.gallery.length]!, extras: [] }));
  const profile = { ...northsideDemoProfile, gallery };
  const catalog = buildScaleCatalog(300);

  it("keeps the markup small, with the 300 products in the data block only", () => {
    const html = renderSitePage(profile, { catalog });
    const bytes = Buffer.byteLength(html, "utf8");
    console.log(`PHOTO_LOADING_NUMBERS ${JSON.stringify({ htmlBytes: bytes, dataProducts: embeddedSiteData(html).catalog.products.length })}`);
    expect(embeddedSiteData(html).catalog.products).toHaveLength(300);
    expect(bytes).toBeLessThan(CATALOG_SNAPSHOT_MAX_BYTES * 4);
  });

  it("gives the first two gallery photos high priority and every later one lazy loading with async decoding", () => {
    const cards = imgTags(renderSitePage(profile, { catalog }), "product-photo");
    expect(cards).toHaveLength(8);
    cards.forEach((tag, index) => {
      expect(tag).toContain('decoding="async"');
      expect(tag).toContain('loading="lazy"');   // the first two are lazy too: the gallery is below the first screen, and carousel.js starts its row's photos when it nears
      if (index < 2) expect(tag).toContain('fetchpriority="high"');
      else expect(tag).not.toContain("fetchpriority");
    });
  });

  it("builds each catalog card photo with its size and no src, so no request starts before startPhoto", () => {
    const source = readFileSync(new URL("../../workers/phase1-foundation/public/profile-assets/site/catalog.js", import.meta.url), "utf8");
    const template = source.match(/<img class="product-photo"[^`]*?>/)?.[0] ?? "";
    expect(template).toContain('data-src="${SiteEscape.html(p.photo)}"');
    expect(template).toContain('width="350" height="440"');
    expect(template).toContain('decoding="async"');
    expect(template).not.toMatch(/\ssrc=/);
    const startPhoto = source.slice(source.indexOf("function startPhoto"), source.indexOf("function warmPhoto"));
    expect(startPhoto.indexOf("img.loading = 'eager'")).toBeLessThan(startPhoto.indexOf("img.src = img.dataset.src"));
    expect(source).toMatch(/<img class="chip-photo" data-src="[^"]*" alt="" decoding="async"/);
  });
});

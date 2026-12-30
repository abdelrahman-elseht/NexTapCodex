// Owns the shared setup of the journey specs (journey-*.spec.ts): evidence files, staff and owner API wrappers, and the
// café builder that makes a real-looking published business through the Worker's own routes. Excludes guest-page actions
// (journey-guest.ts), the cashier phone (journey-cashier.ts) and the pager sink (journey-push.ts).
//
// Map: constants, evidence (evidenceDir, shot, record), api (staffApi, ownerApi), cafe (createCafe, republish, setTier,
// uploadPhoto, cafeProfile), screens (openOwner, openStaff).
// Each createCafe call makes its own business, page and slug, so any one test can run alone and in any order.
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { expect, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";
import { proxyLocalWorker } from "./local-worker";

export const WORKER = "http://127.0.0.1:8787";
export const STAFF_APP = "http://127.0.0.1:4193";
export const OWNER_APP = "http://127.0.0.1:4194";
export const MOBILE = { width: 390, height: 844 } as const;

export const staffIdentity = { "x-local-test-staff": "test-admin" };
export const staffHeaders = { ...staffIdentity, "content-type": "application/json" };
/** The owner identity the Worker provisions for every business a local test staff member creates. */
export const ownerIdentity = { "x-local-test-owner": "local-browser-owner", "x-local-test-owner-email": "owner@example.test" };
export const ownerFences = {
  "x-owner-grant-revision": "1", "x-owner-service-revision": "1", "x-owner-assignment-revision": "1",
  "x-owner-module-revision": "1", "x-owner-page-grant-revision": "0", "x-owner-page-publish-module-revision": "1",
};
export const ownerHeaders = { ...ownerIdentity, ...ownerFences, "content-type": "application/json" };

// ---------------------------------------------------------------- evidence
const EVIDENCE_ROOT = process.env.NEXTAP_EVIDENCE_DIR ?? "E:\\nextap-evidence\\product-s7";

/** The spec's name without .spec.ts, which names its evidence folder. */
export const specName = (info: TestInfo) => basename(info.file).replace(/\.spec\.ts$/, "");

export function evidenceDir(spec: string): string {
  const dir = join(EVIDENCE_ROOT, spec);
  mkdirSync(dir, { recursive: true });
  return dir;
}

const safe = (text: string) => text.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 80);

/** Saves a viewport screenshot to E:\nextap-evidence\product-s7\<spec>\<name>.png and returns the path. */
export async function shot(page: Page, spec: string, name: string, options: { fullPage?: boolean } = {}): Promise<string> {
  const path = join(evidenceDir(spec), `${safe(name)}.png`);
  await page.screenshot({ path, fullPage: options.fullPage ?? false });
  return path;
}

/** Appends one JSON line of measured numbers to results.jsonl (one line per test step that measures something). */
export function record(spec: string, test: string, data: Record<string, unknown>): void {
  mkdirSync(EVIDENCE_ROOT, { recursive: true });
  appendFileSync(join(EVIDENCE_ROOT, "results.jsonl"), `${JSON.stringify({ at: new Date().toISOString(), spec, test, ...data })}\n`);
}

/** Saves a finished recording (close its page first). The recording is evidence only: if it cannot be saved, the test goes on,
 *  says so in the log and gets null. */
export async function keepRecording(video: ReturnType<Page["video"]>, path: string): Promise<string | null> {
  if (!video) return null;
  try {
    await video.saveAs(path);
    return path;
  } catch (error) {
    console.warn(`Recording ${path} was not saved: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    return null;
  }
}

/** Closes the page and saves its recording as <name>.webm in the spec's evidence folder (the runner converts it with ffmpeg). */
export async function saveVideo(page: Page, spec: string, name: string): Promise<string | null> {
  const video = page.video();
  await page.close();
  if (!video) return null;
  return keepRecording(video, join(evidenceDir(spec), `${safe(name)}.webm`));
}

export const uid = (prefix = "e") => `${prefix}${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;

/** The journeys run once, on the 390x844 phone project: call test.skip(!isPhoneProject(test.info()), ...) in beforeEach. */
export const isPhoneProject = (info: TestInfo) => info.project.name === "mobile-chromium";

// ---------------------------------------------------------------- api
export type ApiResult<T> = { status: number; json: T; text: string; headers: Record<string, string> };

async function call<T>(request: APIRequestContext, method: string, url: string, headers: Record<string, string>, data?: unknown): Promise<ApiResult<T>> {
  const response = await request.fetch(url, { method, headers, ...(data === undefined ? {} : { data }) });
  const text = await response.text();
  let json = {} as T;
  try { json = JSON.parse(text) as T; } catch { /* not JSON */ }
  return { status: response.status(), json, text, headers: response.headers() };
}

export type Json = Record<string, unknown>;

export function staffApi(request: APIRequestContext) {
  const send = <T = Json>(method: string, path: string, data?: unknown) => call<T>(request, method, `${WORKER}${path}`, staffHeaders, data);
  return {
    get: <T = Json>(path: string) => send<T>("GET", path),
    post: <T = Json>(path: string, data?: unknown) => send<T>("POST", path, data ?? {}),
    put: <T = Json>(path: string, data?: unknown) => send<T>("PUT", path, data ?? {}),
  };
}

/** Owner API of one page. A path starting with /owner/ is used as given (business level routes). */
export function ownerApi(request: APIRequestContext, cafe: { businessId: string; pageId: string }, headers: Record<string, string> = ownerHeaders) {
  const url = (path: string) => `${WORKER}${path.startsWith("/owner/") ? path : `/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}${path}`}`;
  const send = <T = Json>(method: string, path: string, data?: unknown, extra: Record<string, string> = {}) =>
    call<T>(request, method, url(path), { ...headers, ...extra }, data);
  return {
    get: <T = Json>(path: string) => send<T>("GET", path),
    post: <T = Json>(path: string, data?: unknown, extra?: Record<string, string>) => send<T>("POST", path, data ?? {}, extra),
    put: <T = Json>(path: string, data?: unknown) => send<T>("PUT", path, data ?? {}),
    patch: <T = Json>(path: string, data?: unknown) => send<T>("PATCH", path, data ?? {}),
    del: <T = Json>(path: string) => send<T>("DELETE", path),
    raw: send,
  };
}

// ---------------------------------------------------------------- café builder
export type Cafe = { businessId: string; pageId: string; slug: string; name: string; nameAr: string; tier: 1 | 2 | 3; photoIds: string[]; productIds: string[] };

export type CafeOptions = {
  tier?: 1 | 2 | 3;
  /** Pro on or off; default: on for tier 3, off below. */
  pro?: boolean;
  name?: string;
  slug?: string;
  cover?: boolean;
  logo?: boolean;
  update?: boolean;
  services?: boolean;
  /** Which quick actions exist. The directions tile is always drawn. Publishing needs the phone or the WhatsApp number. */
  quick?: { phone?: boolean; whatsapp?: boolean; reviews?: boolean; wifi?: boolean };
  /** Number of menu items; false or 0 = no menu at all. */
  menu?: number | false;
  categories?: number;
  /** Business type preset; "restaurant" gives on-site, pickup and delivery. */
  preset?: string | null;
  /** Table count for the pager (tier 2 and up). */
  tables?: number | null;
  languageSwitch?: boolean;
  /** Publish the page and the menu (default true). */
  publish?: boolean;
  /** Skip the first-use setup of order types and charges. */
  noOrdering?: boolean;
  /** Extra profile fields merged last. */
  profile?: Json;
};

const ASSET_DIR = resolve(process.cwd(), "workers/phase1-foundation/public/profile-assets/site/assets");
export const CARD_PHOTOS = ["espresso-bar-card", "flat-white-card", "croissant-card", "iced-caramel-card", "focaccia-card", "morning-bun-card", "pistachio-cloud-card", "pour-over-card"];
export const photoBytes = (file: string) => readFileSync(join(ASSET_DIR, `${file}.avif`));

/** A valid AVIF with its own hash: the bundled photo plus a trailing "free" box that carries the number (so each counts as one more image). */
export function distinctAvif(file: string, n: number): Buffer {
  const payload = Buffer.from(`e2e-distinct-${n}-${Math.random()}`);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + payload.length, 0);
  header.write("free", 4, "ascii");
  return Buffer.concat([photoBytes(file), header, payload]);
}

const ITEM_NAMES: Array<[string, string, number]> = [
  ["Espresso", "إسبريسو", 4500], ["Flat white", "فلات وايت", 6500], ["Cappuccino", "كابتشينو", 6000], ["Iced caramel latte", "لاتيه كراميل مثلج", 8500],
  ["Pour over", "قهوة مقطرة", 7500], ["Butter croissant", "كرواسون بالزبدة", 5500], ["Cardamom bun", "كعكة الهيل", 5000], ["Focaccia", "فوكاتشيا", 9500],
  ["Pistachio cloud", "سحابة الفستق", 11000], ["Mint lemonade", "ليمون بالنعناع", 5000], ["Shakshuka", "شكشوكة", 12000], ["Halloumi sandwich", "ساندويتش حلوم", 10500],
];
const CATEGORY_NAMES: Array<[string, string]> = [["Coffee", "القهوة"], ["Cold drinks", "مشروبات باردة"], ["Bakery", "المخبوزات"], ["Breakfast", "الفطور"]];

export function cafeProfile(name: string, nameAr: string, options: CafeOptions = {}): Json {
  const quick = { phone: true, whatsapp: true, reviews: true, wifi: true, ...options.quick };
  const asset = (file: string) => `/profile-assets/site/assets/${file}`;
  const week = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 480, endMinute: 1380, allDay: false }));
  const profile: Json = {
    language: "en", direction: "ltr", brandName: name, businessName: name,
    logo: options.logo === false ? { src: "", alt: "" } : { src: asset("logo-photo.avif"), srcLarge: asset("logo-photo-view.avif"), alt: `${name} logo` },
    cover: options.cover === false ? { src: "", alt: "" } : { src: asset("morning-bun-cover.avif"), alt: "" },
    location: "Zamalek, Cairo", openStatus: "Open now", rating: "4.8",
    contact: { phone: quick.phone ? "+201550000001" : "", ...(quick.whatsapp ? { whatsapp: "https://wa.me/201550000001" } : {}) },
    actions: { directions: "https://maps.google.com/?q=Zamalek+Cairo", ...(quick.reviews ? { reviews: "https://www.google.com/search?q=Cafe+reviews" } : {}) },
    services: options.services === false ? [] : [
      { id: "brews", title: "Thoughtful brews", description: "Espresso, batch brew and single origins.", points: ["Espresso and batch brew", "Single origins", "Brewed to order"], price: "60.00 EGP", image: { src: asset("espresso-bar-service.avif"), alt: "" } },
      { id: "catering", title: "Bring the bar", description: "Coffee and pastries for your gathering.", points: ["Barista and bar", "Pastries", "Up to 50 guests"], price: "2500.00 EGP", image: { src: asset("catering-service.avif"), alt: "" } },
    ],
    testimonials: [{ quote: "The best flat white in Zamalek.", author: "MAYA R.", rating: "5.0", note: "Regular since 2022" }],
    about: { heading: `About ${name}`, body: `${name} is a neighbourhood cafe and bakery in Zamalek.` },
    gallery: [{ src: asset("espresso-bar-gallery.avif"), alt: "The bar" }, { src: asset("croissant-gallery.avif"), alt: "Croissants" }],
    socialLinks: [{ label: "Instagram", href: "https://www.instagram.com/testcafe/", icon: asset("icon-instagram.svg"), handle: "@testcafe" }],
    openingWeek: { timezone: "Africa/Cairo", intervals: week },
    openingHours: [{ day: "EVERY DAY", hours: "8:00 AM - 11:00 PM" }],
    branches: [], faqs: [{ question: "Do you have oat milk?", answer: "Yes, always." }],
    payments: [], footerLogo: { src: asset("logo.svg"), alt: "NexTap" },
    ...(options.noOrdering ? {} : {
      orderModes: ["onsite", "pickup", "delivery"],
      orderCharges: { delivery: { taxPercent: 14, deliveryFeeMinor: 1500 }, onsite: { taxPercent: 14, servicePercent: 12 }, pickup: { taxPercent: 14 } },
      // Orders are taken at any hour, so a journey does not depend on when it runs (the opening hours above still show).
      orderTimes: { onsite: { kind: "always" }, delivery: { kind: "always" }, pickup: { kind: "always" } },
    }),
  };
  if (options.update !== false) profile.update = { label: "TODAY'S UPDATE", age: "15 MIN AGO", message: "Fresh pastries are out at 7:30 AM." };
  if (options.languageSwitch) {
    profile.languageSwitch = true;
    profile.i18n = { ar: { businessName: nameAr, brandName: nameAr, location: "الزمالك، القاهرة" } };
  }
  return { ...profile, ...options.profile };
}

/** Uploads one bundled card photo through the owner media route and returns its asset id. */
export async function uploadPhoto(request: APIRequestContext, cafe: Pick<Cafe, "businessId" | "pageId">, file: string, bytes?: Buffer): Promise<string> {
  const response = await request.fetch(`${WORKER}/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/media`, {
    method: "POST", headers: { ...ownerHeaders, "content-type": "image/avif" }, data: bytes ?? photoBytes(file),
  });
  expect(response.status(), `photo upload ${file}: ${await response.text()}`).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

export type ProductDraft = { id: string; productCode: string; title: Record<string, string>; description?: Record<string, string>; options: unknown[];
  priceMinor: number | null; visible: boolean; priceVisible: boolean; imageAssetId?: string | null; categoryIds?: string[] };

/**
 * Menu rows for `count` items over `categories` categories. Names repeat with a number once the base list runs out.
 * Item and category ids are unique across the whole database (the owner app uses random UUIDs), so they start with
 * `scope`: pass the café's pageId to keep the same ids when the same café saves its menu again.
 */
export function menuDraft(count: number, categories: number, photoIds: string[], tag = "", scope = uid("menu")): { categories: Array<{ id: string; title: Record<string, string> }>; products: ProductDraft[] } {
  const cats = Array.from({ length: categories }, (_, i) => {
    const [en, ar] = CATEGORY_NAMES[i % CATEGORY_NAMES.length]!;
    const suffix = i < CATEGORY_NAMES.length ? "" : ` ${i + 1}`;
    return { id: `${scope}-cat-${i + 1}`, title: { en: `${en}${suffix}`, ar: `${ar}${suffix}` } };
  });
  const products = Array.from({ length: count }, (_, i): ProductDraft => {
    const [en, ar, price] = ITEM_NAMES[i % ITEM_NAMES.length]!;
    const suffix = i < ITEM_NAMES.length ? "" : ` ${Math.floor(i / ITEM_NAMES.length) + 1}`;
    const photo = photoIds.length ? photoIds[i % photoIds.length] : null;
    return {
      id: `${scope}-item-${tag}${i + 1}`, productCode: `P${tag}${String(i + 1).padStart(3, "0")}`,
      title: { en: `${en}${suffix}`, ar: `${ar}${suffix}` },
      description: { en: `${en}, made fresh to order.`, ar: `${ar}، يُحضّر طازجًا عند الطلب.` },
      options: [], priceMinor: price, visible: true, priceVisible: true, ...(photo ? { imageAssetId: photo } : {}),
      categoryIds: [cats[i % cats.length]!.id],
    };
  });
  return { categories: cats, products };
}

/** Saves the owner catalog (needs tier 2 or more) and returns the new revision. */
export async function saveCatalog(request: APIRequestContext, cafe: Pick<Cafe, "businessId" | "pageId">,
  body: { categories: unknown[]; products: unknown[] }): Promise<ApiResult<Json>> {
  const owner = ownerApi(request, cafe);
  const current = await owner.get<{ revision: number }>("/catalog");
  expect(current.status, `catalog read: ${current.text}`).toBe(200);
  return owner.put("/catalog", { expectedRevision: current.json.revision, ...body });
}

/** Publishes the saved draft of the page and of its menu, with fresh revisions and unique keys. */
export async function republish(request: APIRequestContext, cafe: Pick<Cafe, "businessId" | "pageId">, options: { menu?: boolean } = {}): Promise<void> {
  const staff = staffApi(request);
  const pagePath = `/admin/businesses/${cafe.businessId}/pages/${cafe.pageId}`;
  if (options.menu !== false) {
    const catalog = await staff.get<{ revision: number; products?: unknown[] }>(`${pagePath}/catalog`);
    if (catalog.status === 200 && (catalog.json.products?.length ?? 0) > 0) {
      const published = await staff.post(`${pagePath}/catalog/publish`, { expectedRevision: catalog.json.revision });
      expect(published.status, `catalog publish: ${published.text}`).toBeLessThan(300);
    }
  }
  const page = await staff.get<{ draftRevision: number }>(pagePath);
  expect(page.status, `page read: ${page.text}`).toBe(200);
  const key = uid("pub");
  const result = await staff.post(`${pagePath}/publish`, { expectedDraftRevision: page.json.draftRevision, operationId: key, idempotencyKey: key });
  expect(result.status, `page publish: ${result.text}`).toBeLessThan(300);
}

/** Moves the business to another tier through the staff route (as the staff plan screen does). */
export async function setTier(request: APIRequestContext, cafe: Pick<Cafe, "businessId">, tier: 1 | 2 | 3, reason = "E2E tier change", pro?: boolean): Promise<ApiResult<Json>> {
  const staff = staffApi(request);
  const path = `/admin/businesses/${cafe.businessId}/plan-tier`;
  const current = await staff.get<{ revision: number }>(path);
  expect(current.status, `plan tier read: ${current.text}`).toBe(200);
  return staff.put(path, { tier, ...(pro === undefined ? {} : { pro }), reason, expectedRevision: current.json.revision });
}

/** Sets the Wi-Fi network on the draft (the Wi-Fi quick action tile). */
export async function setWifi(request: APIRequestContext, cafe: Pick<Cafe, "businessId" | "pageId">, ssid = "Cafe-Guest", password = "coffee-2026"): Promise<void> {
  const staff = staffApi(request);
  const entitlement = await staff.get<{ revision: number }>(`/admin/businesses/${cafe.businessId}/wifi-leads-entitlement`);
  expect(entitlement.status, `wifi entitlement read: ${entitlement.text}`).toBe(200);
  const granted = await staff.put(`/admin/businesses/${cafe.businessId}/wifi-leads-entitlement`, { expectedRevision: entitlement.json.revision, enabled: true });
  expect(granted.status, `wifi entitlement: ${granted.text}`).toBe(200);
  const owner = ownerApi(request, cafe);
  const current = await owner.get<{ draftRevision: number }>("/wifi-network");
  expect(current.status, `wifi read: ${current.text}`).toBe(200);
  const saved = await owner.put("/wifi-network", { expectedRevision: current.json.draftRevision, ssid, password, qrSvg: null });
  expect(saved.status, `wifi save: ${saved.text}`).toBe(200);
}

/**
 * Makes one business with one published page: real-looking profile, logo, cover, update text, five quick actions, two
 * services, and (tier 2 and up) a menu with photos, order types and charges. Everything goes through the Worker's routes.
 */
export async function createCafe(request: APIRequestContext, options: CafeOptions = {}): Promise<Cafe> {
  const tier = options.tier ?? 3;
  // Pro is its own switch; the staff create route leaves it off. Tier 3 has it unless the caller says otherwise.
  const pro = options.pro ?? tier === 3;
  const id = uid("c");
  const name = options.name ?? `E2E Cafe ${id}`;
  const nameAr = `مقهى الاختبار ${id}`;
  const slug = options.slug ?? `e2e-${id}`;
  const businessId = `biz-${id}`;
  const pageId = `page-${id}`;
  const staff = staffApi(request);
  const made = await staff.post("/admin/businesses", { businessId, name, imagePlanTier: `T${tier}` });
  expect(made.status, `business: ${made.text}`).toBe(201);
  if (pro) {
    const plan = await setTier(request, { businessId }, tier, "E2E Pro on", true);
    expect(plan.status, `plan: ${plan.text}`).toBe(200);
  }
  const preset = options.preset === undefined ? "restaurant" : options.preset;
  const page = await staff.post(`/admin/businesses/${businessId}/pages`, {
    pageId, title: name, slug, language: "en", templateId: "profile-default",
    initialProfile: cafeProfile(name, nameAr, options), ...(preset ? { businessTypePresetId: preset } : {}),
  });
  expect(page.status, `page: ${page.text}`).toBe(201);
  const cafe: Cafe = { businessId, pageId, slug, name, nameAr, tier, photoIds: [], productIds: [] };
  const owner = ownerApi(request, cafe);
  if (options.quick?.wifi !== false) await setWifi(request, cafe);

  const wantMenu = options.menu === undefined ? 12 : options.menu;
  if (wantMenu && tier >= 2) {
    cafe.photoIds = [];
    for (const file of CARD_PHOTOS) cafe.photoIds.push(await uploadPhoto(request, cafe, file));
    const menu = menuDraft(wantMenu, options.categories ?? 4, cafe.photoIds, "", pageId);
    const saved = await saveCatalog(request, cafe, menu);
    expect(saved.status, `catalog: ${saved.text}`).toBeLessThan(300);
    cafe.productIds = menu.products.map((product) => product.id);
  }
  if (options.tables && tier >= 2) {
    const set = await owner.put("/pager/settings", { tableCount: options.tables });
    expect(set.status, `pager settings: ${set.text}`).toBe(200);
  }
  if (options.publish !== false) await republish(request, cafe, { menu: Boolean(wantMenu) && tier >= 2 });
  return cafe;
}

// ---------------------------------------------------------------- screens
/** Opens an owner app route as the café's owner (headers added by the proxy, the way the other specs do it). */
export async function openOwner(page: Page, route: string): Promise<void> {
  await proxyLocalWorker(page, ownerIdentity);
  await page.goto(`${OWNER_APP}${route}`);
}

export const ownerRoute = (cafe: Pick<Cafe, "businessId" | "pageId">, screen: string) =>
  `/owner/businesses/${cafe.businessId}/pages/${cafe.pageId}/${screen}`;

export async function openStaff(page: Page, route = "/"): Promise<void> {
  await proxyLocalWorker(page, staffIdentity);
  await page.goto(`${STAFF_APP}${route}`);
}

/** True when the page scrolls sideways. */
export const hasHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);

/** Replaces the page's saved profile draft with a rebuilt one (new texts, a field emptied) and re-adds the Wi-Fi network. Publish afterwards with republish(). */
export async function rewriteProfile(request: APIRequestContext, cafe: Cafe, options: CafeOptions): Promise<void> {
  const staff = staffApi(request);
  const pagePath = `/admin/businesses/${cafe.businessId}/pages/${cafe.pageId}`;
  const page = await staff.get<{ draftRevision: number }>(pagePath);
  expect(page.status, page.text).toBe(200);
  const saved = await staff.put(`${pagePath}/sections/profile-view`, { expectedRevision: page.json.draftRevision, content: cafeProfile(options.name ?? cafe.name, cafe.nameAr, options) });
  expect(saved.status, `profile save: ${saved.text}`).toBeLessThan(300);
  if (options.quick?.wifi !== false) await setWifi(request, cafe);
}

/** Staff set the guest page template of a business (null is the classic page); publish the page afterwards for the page to change. */
export async function setTemplate(request: APIRequestContext, cafe: Pick<Cafe, "businessId">, siteTemplateId: string | null): Promise<void> {
  const staff = staffApi(request);
  const brand = await staff.get<{ revision: number; paletteId: string }>(`/admin/businesses/${cafe.businessId}/brand`);
  expect(brand.status, `brand read: ${brand.text}`).toBe(200);
  const saved = await staff.put(`/admin/businesses/${cafe.businessId}/brand`, { expectedRevision: brand.json.revision, paletteId: brand.json.paletteId, logoAssetId: null, coverAssetId: null, siteTemplateId });
  expect(saved.status, `template ${siteTemplateId}: ${saved.text}`).toBeLessThan(300);
}

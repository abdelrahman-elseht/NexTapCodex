// Help's documents, who sees them, search and old addresses (docs/specs/HELP_AND_LESSONS_SPEC.md, sections 4 and 6).
import { describe, expect, it } from "vitest";
import { JOB_ORDER, SCREEN_NAMES, SCREEN_ORDER } from "@/apps/owner/help/content";
import { search, words } from "@/apps/owner/help/search";
import { topics } from "@/apps/owner/help/topics";
import { helpDocs } from "@/apps/owner/help/topics/docs";
import type { HelpDoc, Need } from "@/apps/owner/help/types";
import { certain, visibleDocs, type HelpContext } from "@/apps/owner/help/visible";
import { CONTACT_WHATSAPP, contactUrl } from "@/apps/owner/contact";
import { defaultFeatureTiers, type PlanFeature, type PlanFeatureState } from "@/apps/owner/plan-features";
import { oldAddress } from "@/apps/owner/screens/help/address";

const PRO = new Set(["analyticsPack", "aiOnboarding", "fullSales", "guestAdvice", "telegramBot"]);
const plan = (tier: number): PlanFeatureState => ({
  tier,
  // Pro is on from tier 2 here and off on tier 1, as for the cafés moved from the old tiers.
  features: Object.fromEntries(Object.entries(defaultFeatureTiers).map(([feature, from]) => [feature, tier >= from && (tier >= 2 || !PRO.has(feature))])),
  featureTiers: defaultFeatureTiers,
});
const at = (tier: number, more: Partial<HelpContext> = {}): HelpContext => ({ plan: plan(tier), store: true, role: "owner", loyaltyOn: true, delivery: true, ...more });
const ids = (context: HelpContext) => visibleDocs(helpDocs, context).map((doc) => doc.id);
const byId = (context: HelpContext, id: string) => visibleDocs(helpDocs, context).find((doc) => doc.id === id);

// The guest page lessons (help/topics/docs-page-lessons.ts). `page-style` is the owner's own job, like `people`.
const PAGE_LESSONS = ["page-name", "page-logo", "page-cover", "page-hours", "page-special-day", "page-contact", "page-links", "page-gallery", "page-service",
  "page-question", "page-payments", "page-branch", "page-button-texts", "page-move-section", "page-style", "page-guest-view", "page-publish", "page-delete-photo",
  "page-news", "page-about", "page-review"];
// The owner's own screens (help/topics/docs-owner.ts): planned changes, sharing, Wi-Fi, and the short ones.
const OWNER_DOCS = ["planned-changes", "planned-edit", "planned-cancel", "share-link", "share", "page-link", "wifi", "wifi-details", "signups", "signup-delete",
  "my-plan", "switch-page", "language", "sign-out", "app-update"];
const TIER_1 = [...PAGE_LESSONS, ...OWNER_DOCS, "edit", "install", "undo", "people", "member-access", "invite-again", "missing-button", "old-page"];
const TIER_2 = ["change-price", "sold-out", "order-times", "order-types", "order-charges", "checkout-offer", "whatsapp-messages", "missing-item", "old-price",
  "add-product", "product-words", "product-photo", "hide-product", "delete-product", "move-product", "copy-product", "order-products",
  "product-choices", "sold-out-choice", "waiter-link", "product-details", "add-category", "rename-category", "move-category", "delete-category",
  "publish-products", "make-offer", "change-offer", "plan-offer", "end-offer", "product-offer", "ready-time"];
const TIER_3 = ["stats", "stop-orders", "first-day", "red-screen", "new-order", "ring", "allow-notifications", "ready", "pager", "sold-out-counter", "history", "sales", "cashiers", "cashier-mode", "change-pin", "cashier-off", "counter-phone-off", "pin", "cashier-prices", "no-ring", "order-waiting", "old-orders",
  "fake-order", "cancel-order", "counter-ring", "counter-sign-out", "counter-leave", "table-count"];
const TIER_4 = ["stamp", "counter-stamp", "free-code", "order-gift", "undo-stamp", "new-guest", "counter-name", "loyalty-setup", "free-item", "minimum-order", "stamp-limits", "group-stamps", "fix-stamps", "remove-guest", "stamps-off",
  "waiter-tables", "no-stamp", "menu-times", "special-menu"];
const same = (a: readonly string[], b: readonly string[]) => expect([...a].sort()).toEqual([...b].sort());

/** Every `{ en, ar }` sentence pair in a value. A step's picture holds file addresses, not words (help-pictures.test.ts). */
function pairs(value: unknown): Array<{ en: string; ar: string }> {
  if (!value || typeof value !== "object") return [];
  if ("en" in value || "ar" in value) return [value as { en: string; ar: string }];
  return Object.entries(value).flatMap(([key, one]) => (key === "picture" ? [] : pairs(one)));
}
function needs(value: unknown): Need[] {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, one]) => (key === "need" ? [one as Need] : needs(one)));
}

describe("Help documents", () => {
  it("says everything in both languages, with no empty text, and every topic has steps or an answer", () => {
    for (const doc of helpDocs) {
      for (const { en, ar } of pairs(doc)) {
        expect(en.trim().length, doc.id).toBeGreaterThan(3);
        expect(ar.trim(), en).toMatch(/[؀-ۿ]/);
      }
      expect(doc.steps.length + (doc.answer?.length ?? 0), doc.id).toBeGreaterThan(0);
    }
  });

  it("keeps the 13 old topics and the 8 added ones, each once", () => {
    const all = helpDocs.map((doc) => doc.id);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toEqual(expect.arrayContaining(["new-order", "ring", "stamp", "ready", "pin", "install", "pager", "cashiers", "history", "sold-out", "edit", "share", "undo",
      "loyalty-setup", "order-types", "order-charges", "whatsapp-messages", "wifi", "planned-changes", "people", "page-link"]));
  });

  it("names only real needs, lessons, questions, screens and jobs", () => {
    for (const need of needs(helpDocs)) {
      for (const key of Object.keys(need)) expect(["feature", "store", "owner", "setting"]).toContain(key);
      if (need.feature) expect(Object.keys(defaultFeatureTiers)).toContain(need.feature satisfies PlanFeature);
      if (need.setting) expect(["loyalty", "delivery"]).toContain(need.setting);
    }
    for (const doc of helpDocs) {
      if (doc.lesson) expect(topics[doc.lesson], doc.id).toBeDefined();
      if (doc.related) expect(helpDocs.find((one) => one.id === doc.related)?.answer, doc.id).toBeDefined();
      expect(Object.keys(SCREEN_NAMES)).toContain(doc.screen);
    }
    for (const id of JOB_ORDER) expect(helpDocs.map((doc) => doc.id)).toContain(id);
    for (const order of Object.values(SCREEN_ORDER)) expect([...order].sort()).toEqual(Object.keys(SCREEN_NAMES).sort());
  });

  it("shows a topic with a lesson the lesson's own steps", () => {
    for (const doc of helpDocs.filter((one) => one.lesson)) {
      expect(doc.steps.map((step) => step.title), doc.id).toEqual(topics[doc.lesson!]!.steps.map((step) => step.say));
    }
  });

  it("covers every platform where the steps differ", () => {
    for (const id of ["install", "pager", "undo", "allow-notifications"]) {
      const rows = helpDocs.find((doc) => doc.id === id)!.steps.flatMap((step) => step.platforms ?? []);
      expect(rows.map((row) => row.device).sort()).toEqual(["android", "computer", "iphone", "mac", "samsung"]);
      for (const row of rows) for (const how of [row.how.en, row.how.ar]) expect(how.trim().length).toBeGreaterThan(10);
    }
  });
});

describe("who sees what", () => {
  it("shows each tier its own topics and no locked ones", () => {
    same(ids(at(1)), TIER_1);
    same(ids(at(2)), [...TIER_1, ...TIER_2, ...TIER_3]);
    same(ids(at(3)), [...TIER_1, ...TIER_2, ...TIER_3, ...TIER_4]);
  });

  it("uses no feature above the tier in anything it shows", () => {
    for (const tier of [1, 2, 3]) {
      for (const need of needs(visibleDocs(helpDocs, at(tier)))) if (need.feature) expect(plan(tier).features[need.feature], `tier ${tier}, ${need.feature}`).toBe(true);
    }
  });

  it("never names a feature the tier does not have, in any line it shows", () => {
    const named: Array<[PlanFeature, RegExp]> = [
      ["catalog", /\bproducts?\b|\bprices?\b|منتج|المنيو|سعر|أسعار/i],
      ["cart", /\bcart\b|\bcheckout\b|السلة/i],
      ["offers", /\boffers?\b|العرض(?!\p{L})|عروض/iu],
      ["groupOrders", /group orders?|الطلبات الجماعية/i],
      ["waiterScan", /\bwaiters?\b|ويتر/i],
      ["cashierRing", /\bcashiers?\b|pager devices|order history|counter mode|كاشير|الكاونتر|أجهزة الاستدعاء|سجل الطلبات/i],
      ["analyticsPack", /tap counts?|عدّ الضغطات/i],
      ["loyalty", /\bstamps?\b|\bloyalty\b|ختم|أختام|الأختام|الولاء/i],
      ["staffExtras", /waiter sections?|late orders|order limits?|أقسام الويتر/i],
      ["aiOnboarding", /setup assistant|مساعد التجهيز/i],
    ];
    // Below tier 3 the cashier phone is set up on the screen the menu calls Loyalty stamps, so that name is true there.
    const screenName = ["Open Loyalty stamps", "افتح «أختام الولاء»", "Without stamps, the screen that opens is called Cashier phone.", "بدون أختام، يكون اسم الشاشة التي تفتح «هاتف الكاشير».",
      "The owner can also tap Turn off next to the phone, in Loyalty stamps.", "ويمكن للمالك أيضًا ضغط «إيقاف» بجانب الهاتف، من «أختام الولاء».",
      // The menu has Pager devices wherever the page serves in store, from the Menu plan: its waiter page line is there.
      "Tap Pager devices.", "اضغط «أجهزة الاستدعاء»."];
    const shown = (doc: HelpDoc) => pairs([doc.title, doc.job, doc.answer, doc.steps.map((one) => [one.title, one.line, one.careful, one.tips, one.platforms])]);
    const wrong = [1, 2, 3].flatMap((tier) => visibleDocs(helpDocs, at(tier)).flatMap((doc) => shown(doc).flatMap(({ en, ar }) =>
      [en, ar].flatMap((text) => named.filter(([feature, word]) => !plan(tier).features[feature] && !screenName.includes(text) && word.test(text))
        .map(([feature]) => `tier ${tier}, ${doc.id}, ${feature}: ${text}`)))));
    expect(wrong).toEqual([]);
  });

  it("links a topic only to a question this tier can open", () => {
    for (const tier of [1, 2, 3]) {
      const seen = visibleDocs(helpDocs, at(tier));
      for (const doc of seen) if (doc.related) expect(seen.map((one) => one.id), `tier ${tier}, ${doc.id}`).toContain(doc.related);
    }
  });

  it("hides the owner's own jobs from a team member", () => {
    const staff = ids(at(3, { role: "staff" }));
    for (const id of ["cashiers", "people"]) expect(staff).not.toContain(id);
    expect(staff).toEqual(expect.arrayContaining(["new-order", "stamp", "pin", "loyalty-setup", "change-price"]));
    expect(byId(at(3, { role: "staff" }), "loyalty-setup")!.steps.map((step) => step.title.en)).not.toContain("Then add your cashiers");
  });

  it("shows no order topics or lines on a page that takes no orders in the store", () => {
    const none = at(3, { store: false });
    for (const id of ["pager", "cashiers", "history", "ready", "new-order", "stamp"]) expect(ids(none)).not.toContain(id);
    expect(byId(none, "undo")!.steps.map((step) => step.title.en).join(" ")).not.toMatch(/Pager devices|cashier mode/);
    expect(byId(at(1), "undo")!.steps.map((step) => step.title.en).join(" ")).not.toMatch(/Pager devices|cashier mode/);
  });

  it("follows the stamps and delivery settings", () => {
    const off = ids(at(3, { loyaltyOn: false }));
    expect(off).not.toContain("stamp");
    expect(off).toContain("loyalty-setup");
    expect(byId(at(3, { delivery: false }), "new-order")!.steps.flatMap((step) => step.tips ?? [])).toEqual([]);
    expect(byId(at(3, { delivery: false }), "order-charges")!.steps.map((step) => step.title.en)).not.toContain("Type the delivery fee");
  });

  it("keeps everything reachable when nothing could be read, and puts no locked feature forward", () => {
    const unknown: HelpContext = { plan: null, store: null, role: null, loyaltyOn: null, delivery: null };
    expect(ids(unknown)).toEqual(helpDocs.map((doc) => doc.id));
    const forward = helpDocs.filter((doc) => certain(doc.need, unknown)).map((doc) => doc.id);
    same(forward, TIER_1.filter((id) => !["people", "member-access", "invite-again", "page-style"].includes(id)));
  });
});

describe("Help search", () => {
  const first = (query: string) => search(helpDocs, query)[0]?.id;

  it("folds Arabic spelling and digits", () => {
    expect(words("الأَسْعَـار إضافة ٤")).toEqual(words("الاسعار اضافه 4"));
    expect(words("مستوى")).toEqual(words("مستوي"));
    expect(words("للطلب")).toEqual(words("الطلب"));
    expect(first("سعر")).toBe("change-price");
    expect(first("السِّعْر")).toBe("change-price");
    expect(first("اضافه كاشير")).toBe("cashiers");
    expect(first("واى فاى")).toBe("wifi");
  });

  it("forgives a small typing mistake and reads both languages", () => {
    expect(first("pirce")).toBe("change-price");
    expect(first("chashier")).toBeDefined();
    expect(first("price")).toBe("change-price");
    expect(search(helpDocs, "price").map((doc) => doc.id)).toEqual(expect.arrayContaining(["old-price", "cashier-prices"]));
    expect(first("how to print my qr")).toBe("share");
    expect(first("فلوس")).toBe("change-price");
  });

  it("reads \"why\" as people say it", () => {
    const found = (query: string) => search(helpDocs, query).map((doc) => doc.id);
    expect(found("لماذا").length).toBeGreaterThan(3);
    expect(found("ليه")).toEqual(found("لماذا"));
    expect(found("ليش")).toEqual(found("لماذا"));
    expect(found("ليش الهاتف لا يرن")).toEqual(found("لماذا الهاتف لا يرن"));
  });

  // What two owners typed, and the topic that has to lead (tier 3 unless said).
  it.each([
    ["sold out", "sold-out"], ["خلص", "sold-out"], ["نفد", "sold-out"],
    ["change my page name", "page-name"], ["change page name", "page-name"], ["اغير اسم الصفحه", "page-name"],
    ["أقل طلب", "minimum-order"], ["اقل طلب", "minimum-order"], ["minimum order", "minimum-order"],
    ["printer", "share"], ["طابعة", "share"],
  ])("puts the topic meant by \"%s\" first", (query, id) => {
    const seen = visibleDocs(helpDocs, at(3));
    expect(search(seen, query, helpDocs).filter((doc) => !doc.answer)[0]?.id).toBe(id);
  });

  it("lists the item that runs out before the one choice", () => {
    expect(search(helpDocs, "sold out").map((doc) => doc.id).slice(0, 2)).toEqual(["sold-out", "sold-out-choice"]);
  });

  it.each(["منيو", "عرض", "كاشير", "menu", "offer", "cashier"])("finds nothing for \"%s\" where the plan has none of it, rather than a topic that only mentions it", (query) => {
    expect(search(visibleDocs(helpDocs, at(1)), query, helpDocs)).toEqual([]);
    expect(search(visibleDocs(helpDocs, at(3)), query, helpDocs).length).toBeGreaterThan(0);
  });

  it.each(["printer", "phone number", "واي فاي", "مواعيد", "photo"])("still answers \"%s\" on the smallest plan", (query) => {
    expect(search(visibleDocs(helpDocs, at(1)), query, helpDocs).length).toBeGreaterThan(0);
  });

  it("finds nothing for nonsense or an empty box, and only what was given to it", () => {
    expect(search(helpDocs, "zzzzqqq")).toEqual([]);
    expect(search(helpDocs, "   ")).toEqual([]);
    expect(search(visibleDocs(helpDocs, at(1)), "stamp").map((doc) => doc.id)).not.toContain("stamp");
  });
});

describe("old Help addresses", () => {
  const seen = visibleDocs(helpDocs, at(3));

  it("opens every old topic on its own page", () => {
    for (const id of ["new-order", "ring", "stamp", "ready", "pin", "install", "pager", "cashiers", "history", "sold-out", "edit", "share", "undo"]) {
      expect(oldAddress(`#${id}`, null, seen, helpDocs)).toBe(`/${id}`);
    }
  });

  it("keeps the two part links and the page headers' links", () => {
    expect(oldAddress("#cashier", null, seen, helpDocs)).toBe("?screen=orders");
    expect(oldAddress("#owner", null, seen, helpDocs)).toBe("?all=jobs");
    for (const [topic, screen] of [["sold-out", "catalog"], ["history", "orders"], ["share", "share"], ["pager", "orders"], ["cashiers", "loyalty"]] as const) {
      expect(oldAddress("", topic, seen, helpDocs)).toBe(`?screen=${screen}`);
    }
  });

  it("sends a topic this business lacks to Help home, and leaves lesson and current addresses alone", () => {
    expect(oldAddress("#stamp", null, visibleDocs(helpDocs, at(1)), helpDocs)).toBe("");
    expect(oldAddress("#lesson=change-price", null, seen, helpDocs)).toBeNull();
    expect(oldAddress("", null, seen, helpDocs)).toBeNull();
  });
});

describe("Contact NexTap", () => {
  it("opens the one NexTap number with words that carry no business data", () => {
    for (const about of ["help", "plan"] as const) {
      for (const locale of ["en", "ar"] as const) {
        const url = new URL(contactUrl(about, locale));
        expect(url.origin + url.pathname).toBe(`https://wa.me/${CONTACT_WHATSAPP}`);
        expect(url.searchParams.get("text")).not.toMatch(/biz-|page-|\{|\d{3}/);
      }
    }
    expect(CONTACT_WHATSAPP).toBe("201004060919");
  });
});

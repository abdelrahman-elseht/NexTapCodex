// Owner-renamed titles and buttons (profile-view `labels`) and the owner-chosen Book now (page `bookNow`, each service's
// `cta` and `actionLabel`): validation, the guest page markup and site data, the language rule and the tap counter id.
import { describe, expect, it } from "vitest";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";
import { renderSitePage, siteDataForProfile } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { renderSiteProfileBody } from "../../workers/phase1-foundation/src/profile-ui/site/site-body-profile";
import { fillCtaMessage, serviceCtaLink } from "../../workers/phase1-foundation/src/profile-ui/site/site-cta";
import { localizeStaticMarkup, siteCopy } from "../../workers/phase1-foundation/src/profile-ui/site/site-copy";
import { validateProfileLabels, labelCopy } from "../../workers/phase1-foundation/src/domain/profile-labels";
import { resolvedCta, validateProfileCtas } from "../../workers/phase1-foundation/src/domain/profile-cta";
import { rebasedProfile, translatedProfile, validateProfileTranslations } from "../../workers/phase1-foundation/src/domain/profile-translations";
import { isTrackingActionId, pageActionGroups } from "../../workers/phase1-foundation/src/domain/profile-tracking";

const base = northsideDemoProfile;
const service = (extra: Partial<BusinessProfileViewModel["services"][number]> = {}) => ({ ...base.services[0]!, ...extra });
const page = (extra: Partial<BusinessProfileViewModel>): BusinessProfileViewModel => ({ ...base, ...extra });
const linkOf = (model: BusinessProfileViewModel) => serviceCtaLink(model, model.services[0]!);

describe("labels: validation", () => {
  it("takes known labels within their limits, in both languages", () => {
    expect(() => validateProfileLabels({ labels: { servicesTitle: "Our menu", call: "Ring us", i18n: { ar: { servicesTitle: "قائمتنا" } } } })).not.toThrow();
    expect(() => validateProfileLabels({})).not.toThrow();
  });

  it("refuses unknown labels, long text and markup characters", () => {
    for (const labels of [{ nope: "x" }, { call: "x".repeat(11) }, { bookNow: "<b>Go</b>" }, { bookNow: 'Say "hi"' }, { i18n: { fr: {} } }, []]) {
      expect(() => validateProfileLabels({ labels })).toThrow(expect.objectContaining({ code: "invalid_profile_labels" }));
    }
  });

  it("turns labels into copy overrides, one group at a time", () => {
    const labels = { servicesTitle: " Our menu ", addToCart: "Add it", call: "  " };
    expect(labelCopy(labels)).toEqual({ Services: "Our menu", "Add to cart": "Add it" });
    expect(labelCopy(labels, ["menu", "cart"])).toEqual({ "Add to cart": "Add it" });
  });
});

describe("labels: on the guest page", () => {
  it("shows the owner's titles and buttons, escaped, on English and Arabic pages", () => {
    const html = renderSiteProfileBody(page({ labels: { servicesTitle: "Fish & chips", call: "Ring", addContact: "Save us" } }));
    expect(html).toContain("<span>Fish &#38; chips</span></h2>");
    expect(html).toContain('<span class="qa-label">Ring</span>');
    expect(html).toContain("<span>Save us</span>");
    expect(html).toContain("<span>Gallery</span></h2>");
    const ar = renderSiteProfileBody(page({ language: "ar", direction: "rtl", labels: { reviewsTitle: "آراء ضيوفنا" } }));
    expect(ar).toContain("<span>آراء ضيوفنا</span></h2>");
    expect(ar).toContain("<span>معرض الصور</span></h2>");
  });

  it("puts renamed menu and cart words in the scripts' copy and the static screens, and leaves the rest alone", () => {
    const model = page({ labels: { addToCart: "Add it", confirm: "Send", servicesTitle: "Our menu" } });
    const data = siteDataForProfile(model);
    expect(data.copy).toEqual({ "Add to cart": "Add it", "Send order": "Send" });
    expect(siteDataForProfile(base).copy).toEqual({});
    const html = renderSitePage(model);
    expect(html).toContain('id="add-cart" type="button">Add it</button>');
    const ar = siteDataForProfile(page({ language: "ar", direction: "rtl", labels: { addToCart: "زوّد" } }));
    expect(ar.copy?.["Add to cart"]).toBe("زوّد");
    expect(ar.copy?.["Browse the menu"]).toBe("تصفح القائمة");
  });

  it("keeps a renamed text that reads like another built-in word as the owner wrote it", () => {
    const markup = "<b>Add to cart</b><i>Send order</i>";
    expect(localizeStaticMarkup(markup, "ar", { "Add to cart": "Send order" })).toBe("<b>Send order</b><i>أرسل الطلب</i>");
    expect(siteCopy("en", { Services: "{name} menu" })("Services", { name: "x" })).toBe("{name} menu");
  });

  it("leaves the public page unchanged when no label is set", () => {
    expect(renderSiteProfileBody(page({ labels: {} }))).toBe(renderSiteProfileBody(base));
  });
});

describe("Book now: validation", () => {
  it("takes every target with a suitable address", () => {
    const ok = [{ to: "whatsapp", address: "+20 100 000 0000" }, { to: "call" }, { to: "sms", address: "01000000000" },
      { to: "email", address: "book@example.test", subject: "Booking {service}" }, { to: "link", address: "https://example.test/book" }];
    for (const bookNow of ok) expect(() => validateProfileCtas({ bookNow })).not.toThrow();
    expect(() => validateProfileCtas({ services: [{ cta: { to: "email", address: "a@b.co" }, actionLabel: "Reserve" }] })).not.toThrow();
  });

  it("refuses an unknown target, a wrong address, a plain http link, extra keys and long button text", () => {
    const bad = [{ bookNow: { to: "fax" } }, { bookNow: { to: "email", address: "not-an-email" } }, { bookNow: { to: "link", address: "http://example.test" } },
      { bookNow: { to: "whatsapp", address: "call me" } }, { bookNow: { to: "call", extra: 1 } }, { services: [{ actionLabel: "x".repeat(19) }] },
      { services: [{ actionLabel: "<b>" }] }];
    for (const content of bad) expect(() => validateProfileCtas(content)).toThrow(expect.objectContaining({ code: "invalid_profile_cta" }));
  });

  it("lets a service's choice fall back to the page default, address only for the same target", () => {
    expect(resolvedCta({ to: "sms", address: "0100" }, undefined, "Hi")).toEqual({ to: "sms", address: "0100", subject: "", message: "Hi" });
    expect(resolvedCta({ to: "sms", address: "0100" }, { to: "email", address: "a@b.co" }, "Hi").address).toBe("a@b.co");
    expect(resolvedCta({ to: "sms", address: "0100" }, { to: "call" }, "Hi").address).toBe("");
    expect(resolvedCta(undefined, { message: "Own" }, "Hi")).toEqual({ to: "whatsapp", address: "", subject: "", message: "Own" });
  });
});

describe("Book now: the link built at publish", () => {
  it("converts Egyptian local WhatsApp numbers with the shared phone normalizer", () => {
    expect(linkOf(page({ bookNow: { to: "whatsapp", address: "01012345678" } })).href).toMatch(/^https:\/\/wa\.me\/201012345678\?text=/);
  });
  it("keeps the old rule with no choice: WhatsApp when the page has it, else a call, else no link", () => {
    expect(linkOf(base)).toMatchObject({ href: expect.stringMatching(/^https:\/\/wa\.me\/14165550148\?text=/), newTab: true, action: "whatsapp" });
    expect(linkOf(page({ contact: { phone: "+1 416 555 0148" } }))).toEqual({ href: "tel:+14165550148", newTab: false, action: "phone" });
    expect(linkOf(page({ contact: { phone: "" } })).href).toBe("");
  });

  it("goes where the owner chose, with the message filled in", () => {
    const one = (cta: NonNullable<BusinessProfileViewModel["bookNow"]>, extra: Partial<BusinessProfileViewModel> = {}) =>
      linkOf(page({ bookNow: cta, services: [service({ title: "Catering", price: "2500.00 EGP" })], ...extra }));
    expect(one({ to: "sms", address: "+20 100 000 0000" }).href).toBe(`sms:+201000000000?&body=${encodeURIComponent("Hi Northside Coffee, I'd like to book: Catering, from 2500.00 EGP")}`);
    expect(one({ to: "email", address: "book@example.test", subject: "Booking: {service}" }, { visitorMessages: { bookNow: "{service} at {price}, please" } }))
      .toEqual({ href: `mailto:book@example.test?subject=${encodeURIComponent("Booking: Catering, from 2500.00 EGP")}&body=${encodeURIComponent("Catering at 2500.00 EGP, please")}`, newTab: false, action: "booking" });
    expect(one({ to: "link", address: "https://example.test/book" })).toEqual({ href: "https://example.test/book", newTab: true, action: "booking" });
    expect(one({ to: "call", address: "0100 000 0000" })).toEqual({ href: "tel:01000000000", newTab: false, action: "phone" });
    expect(one({ to: "whatsapp", address: "+44 7700 900000" }).href).toMatch(/^https:\/\/wa\.me\/447700900000\?text=/);
  });

  it("uses a service's own target, message and button text over the page default", () => {
    const model = page({ bookNow: { to: "sms", address: "0100000000" }, services: [service({ cta: { to: "link", address: "https://example.test/a" }, actionLabel: "Reserve" })] });
    expect(linkOf(model).href).toBe("https://example.test/a");
    const html = renderSiteProfileBody(model);
    expect(html).toContain('<a class="flip-cta" href="https://example.test/a" target="_blank" rel="noopener"');
    expect(html).toContain("<span>Reserve</span>");
  });

  it("fills {business} {service} {price} {branch} {link}", () => {
    const model = page({ pageUrl: "https://nextap.example/b/northside" });
    const text = fillCtaMessage("{business}|{service}|{price}|{branch}|{link}", model, service({ title: "Latte", price: "60.00 EGP" }));
    expect(text).toBe(`Northside Coffee|Latte|60.00 EGP|${base.branches[0]?.name ?? base.location}|https://nextap.example/b/northside`);
    expect(fillCtaMessage("{service}", model, service({ title: "Latte", price: "60.00 EGP" }))).toBe("Latte, from 60.00 EGP");
  });

  it("opens a call, SMS or email in the same tab and gives no link without an address", () => {
    const html = renderSiteProfileBody(page({ bookNow: { to: "email" } }));
    expect(html).toContain('<a class="flip-cta" style="--i:');
    const sms = renderSiteProfileBody(page({ bookNow: { to: "sms" } }));
    expect(sms).toContain('<a class="flip-cta" href="sms:+14165550148?&amp;body=');
    expect(sms).not.toMatch(/flip-cta" href="sms:[^"]*" target/);
  });
});

describe("Book now and labels: the other language", () => {
  const profile = page({
    labels: { servicesTitle: "Our menu", call: "Ring", i18n: { ar: { call: "اتصل بنا" } } },
    bookNow: { to: "email", address: "a@b.co", subject: "Booking", i18n: { ar: { subject: "حجز" } } },
    services: [service({ actionLabel: "Reserve", cta: { message: "Table for {service}" }, i18n: { ar: { title: "لاتيه" } } } as Partial<ReturnType<typeof service>>)],
  } as Partial<BusinessProfileViewModel>);

  it("shows the owner's translation or that language's built-in words, never the other language's text", () => {
    const ar = translatedProfile(profile, "ar") as BusinessProfileViewModel;
    expect(ar.labels).toEqual({ call: "اتصل بنا" });
    expect(ar.bookNow).toEqual({ to: "email", address: "a@b.co", subject: "حجز" });
    expect(ar.services[0]?.actionLabel).toBeUndefined();
    expect(ar.services[0]?.cta).toEqual({});
    const html = renderSiteProfileBody(ar);
    expect(html).toContain("<span>الخدمات</span></h2>");
    expect(html).toContain('<span class="qa-label">اتصل بنا</span>');
  });

  it("moves untranslated text under the old language when the page is shown first in the other one", () => {
    const rebased = rebasedProfile(profile, "ar") as BusinessProfileViewModel & { labels: Record<string, unknown> };
    expect(rebased.labels).toEqual({ call: "اتصل بنا", i18n: { en: { call: "Ring", servicesTitle: "Our menu" } } });
    const back = translatedProfile(rebased, "en") as BusinessProfileViewModel;
    expect(back.labels).toEqual({ call: "Ring", servicesTitle: "Our menu" });
    expect(() => validateProfileTranslations(rebased)).not.toThrow();
  });
});

describe("Book now: tap counter", () => {
  it("counts Book now to an email or a link as its own button", () => {
    expect(isTrackingActionId("booking")).toBe(true);
    const ids = (profile: Record<string, unknown>) => pageActionGroups(profile, false).flatMap((group) => group.options.map((option) => option.id));
    expect(ids({ services: [{}] })).not.toContain("booking");
    expect(ids({ bookNow: { to: "link" }, services: [{}] })).toContain("booking");
    expect(ids({ services: [{ cta: { to: "email" } }] })).toContain("booking");
  });
});

// Owns the page's numbers and links: what a page without a list reads and shows, the list's mirror into the older
// fields, the saved contact, wallet windows and the save checks.
import { describe, expect, it } from "vitest";
import { validateProfileContacts, contactEntries, newContactEntry, withContactEntries, withStoredPayments, type ContactEntry } from "../../workers/phase1-foundation/src/domain/profile-contacts";
import { savedContactOf, vcardText } from "../../workers/phase1-foundation/src/profile-ui/site/site-saved-contact";
import { renderSitePage } from "../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { renderSiteProfileBody } from "../../workers/phase1-foundation/src/profile-ui/site/site-body-profile";
import { northsideDemoProfile } from "../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import type { BusinessProfileViewModel } from "../../workers/phase1-foundation/src/profile-ui/profile-view-model";

const old: BusinessProfileViewModel = {
  ...northsideDemoProfile,
  contact: { phone: "01012345678", whatsapp: "https://wa.me/201012345678" },
  actions: { directions: "https://maps.google.com/?q=a", reviews: "https://g.page/r/x/review" },
  socialLinks: [{ label: "Instagram", href: "https://instagram.com/northside", handle: "@northside" }],
  payments: [{ src: "", alt: "Vodafone Cash" }, { src: "", alt: "InstaPay" }, { src: "", alt: "Cash at the door" }],
  vodafoneCash: { number: "01098765432" },
};
const entry = (kind: ContactEntry["kind"], value: string, more: Partial<ContactEntry> = {}): ContactEntry =>
  ({ ...newContactEntry(kind, value, `${kind}-${value}`), ...more });
const quick = (html: string) => [...html.matchAll(/<a class="qa"[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]);

describe("a page saved before there was a list", () => {
  it("reads its buttons, contact, footer and payments from the older fields", () => {
    const list = contactEntries(old);
    expect(list.filter((e) => e.buttons).map((e) => e.kind)).toEqual(["mobile", "whatsapp", "location", "google-reviews"]);
    expect(list.filter((e) => e.contact).map((e) => e.kind)).toEqual(["mobile"]);
    expect(list.find((e) => e.kind === "instagram")).toMatchObject({ buttons: false, contact: false, footer: true, handle: "@northside" });
    expect(list.filter((e) => ["vodafone-cash", "instapay"].includes(e.kind)).map((e) => e.value)).toEqual(["01098765432", ""]);
  });

  it("keeps the older fields when the list is first saved unchanged", () => {
    const saved = withContactEntries(old, contactEntries(old));
    expect(saved.contact).toEqual(old.contact);
    expect(saved.actions).toMatchObject({ directions: old.actions.directions, reviews: old.actions.reviews });
    expect(saved.socialLinks.map((link) => link.href)).toEqual(["https://instagram.com/northside"]);
    expect(saved.payments.map((p) => p.alt).sort()).toEqual(["Cash at the door", "InstaPay", "Vodafone Cash"]);
    expect(saved.vodafoneCash).toEqual(old.vodafoneCash);
  });

  it("renders the same buttons, without positions, and no written card", () => {
    const html = renderSiteProfileBody(old);
    expect(quick(html).slice(0, 4)).toEqual(["Call", "WhatsApp", "Directions", "Reviews"]);
    expect(html).toContain('data-vcard-phone="01012345678"');
    expect(html).not.toContain("data-vcard=");
  });
});

describe("the owner's list", () => {
  const page = withContactEntries(old, [
    entry("mobile", "01012345678"), entry("mobile", "01111111111", { name: "Delivery" }), entry("landline", "0223456789"),
    entry("whatsapp", "01012345678"), entry("location", "https://maps.google.com/?q=a", { contact: false }),
    entry("instagram", "https://instagram.com/northside", { handle: "@northside", footer: true }),
    entry("github", "https://github.com/northside", { buttons: false }),
    entry("vodafone-cash", "01098765432"), entry("vodafone-cash", "01022222222", { name: "Branch 2" }), entry("orange-cash", "01233333333"),
    entry("instapay", "https://ipn.eg/S/north"), entry("bank", "EG00 1234"),
  ]);

  it("shows any number of buttons in the owner's order, never a payment", () => {
    expect(quick(renderSiteProfileBody(page))).toEqual(["Call", "Delivery", "Call", "WhatsApp", "Directions", "Instagram", "Wi-Fi"]);
  });

  it("lists a link that is not a button under Social links only", () => {
    const html = renderSiteProfileBody(page);
    const social = [...html.matchAll(/<a class="social"[^>]*href="([^"]*)"/g)].map((m) => m[1]);
    expect(social).toEqual(["https://github.com/northside"]);
  });

  it("writes the saved contact from the chosen entries and notes, each number once", () => {
    const card = vcardText(savedContactOf({ ...page, savedContact: { note: "Ring the bell; side door" } }));
    expect(card.match(/TEL;TYPE=WORK:/g)).toHaveLength(3);
    expect(card).toContain("item1.TEL;TYPE=WORK:01111111111\r\nitem1.X-ABLabel:Delivery");
    expect(card).toContain("URL:https://github.com/northside".replace("URL:", ".URL:"));
    expect(card).toContain("NOTE:Ring the bell\\; side door");
    expect(renderSiteProfileBody(page)).toContain('data-vcard="BEGIN:VCARD&#10;VERSION:3.0&#10;');
  });

  it("gives each wallet its own window and code", () => {
    const html = renderSitePage(page);
    expect([...html.matchAll(/data-ussd="([^"]*)"/g)].map((m) => m[1])).toEqual(["*9*7*01098765432*", "*9*7*01022222222*", "*7115*7*01233333333*"]);
    expect([...html.matchAll(/aria-controls="(vf-sheet[^"]*)"/g)].map((m) => m[1])).toEqual(["vf-sheet", "vf-sheet-2", "vf-sheet-3"]);
    expect(html).toContain('id="vf-amount-3"');
    expect(html).toContain("Vodafone Cash · Branch 2");
    expect(html).toContain('<a class="pay" href="https://ipn.eg/S/north"');
    expect(html).toContain('data-copy="EG00 1234"');
  });

  it("draws no payment that has nothing to pay to", () => {
    const html = renderSiteProfileBody(withContactEntries(old, [entry("instapay", ""), entry("bank", "  "), entry("vodafone-cash", "01098765432")]));
    const tiles = [...html.matchAll(/<(?:a|button|div) class="pay"[^>]*>.*?<span dir="auto">([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(tiles).toEqual(["Vodafone Cash", "Cash at the door"]);
  });

  it("saves the same card from the footer, and draws no footer link when there is nothing to save", () => {
    const footerSave = (model: BusinessProfileViewModel) => /<a href="#" class="footer-action" data-save-contact[ >]/.test(renderSiteProfileBody(model));
    expect(footerSave(page)).toBe(true);
    expect(renderSiteProfileBody(page)).not.toContain(".vcf");
    expect(renderSiteProfileBody({ ...old, contact: { ...old.contact, vcard: "/card.vcf" } })).toContain('href="/card.vcf"');
    const nothing = renderSiteProfileBody(withContactEntries({ ...old, contact: { phone: "" } }, [entry("location", "https://maps.google.com/?q=a", { contact: false })]));
    expect(nothing).not.toContain("Save contact");
    expect(nothing).not.toContain("contacts-btn");
  });

  it("takes in a wallet number another screen wrote to the older field", () => {
    const changed = { ...page, vodafoneCash: { number: "01555555555" } };
    expect(contactEntries(changed).filter((e) => e.kind === "vodafone-cash").map((e) => e.value)).toEqual(["01555555555", "01022222222"]);
  });

  it("keeps the owner's payments when a helper saves", () => {
    const attempt = withContactEntries(page, contactEntries(page).filter((e) => e.kind !== "orange-cash")
      .map((e) => (e.kind === "vodafone-cash" ? { ...e, value: "01000000000" } : e)));
    const kept = withStoredPayments(attempt as unknown as Record<string, unknown>, page as unknown as Record<string, unknown>);
    expect(contactEntries({ ...kept, vodafoneCash: page.vodafoneCash }).filter((e) => e.kind === "orange-cash").map((e) => e.value)).toEqual(["01233333333"]);
    expect(kept.payments).toEqual(page.payments);
  });
});

describe("saving", () => {
  const save = (entries: unknown[]) => () => validateProfileContacts({ contactEntries: entries });
  it("accepts a normal list and rejects a bad wallet number, a long name and a repeated id", () => {
    const good = entry("orange-cash", "01233333333");
    expect(save([good])).not.toThrow();
    expect(save([{ ...good, value: "0123" }])).toThrow("invalid_profile_contacts");
    expect(save([{ ...good, name: "a name that is far too long" }])).toThrow("invalid_profile_contacts");
    expect(save([good, good])).toThrow("invalid_profile_contacts");
  });
});

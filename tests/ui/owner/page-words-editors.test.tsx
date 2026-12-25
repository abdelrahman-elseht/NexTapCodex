// Guards the owner side of editable titles and buttons and the owner-chosen Book now target: the built-in words the boxes
// show match the guest page's own copy, blank boxes store nothing, the Done checks match the server's, the CTA picker shows
// the right boxes per target, and the live example is the same text the page builds at publish.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PAGE_LABELS, type LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { SITE_COPY_AR } from "@/workers/phase1-foundation/src/profile-ui/site/site-copy";
import { serviceCtaLink } from "@/workers/phase1-foundation/src/profile-ui/site/site-cta";
import type { BusinessProfileViewModel } from "@/workers/phase1-foundation/src/profile-ui/profile-view-model";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { editValidation } from "@/apps/owner/screens/live-editor/validation";
import { LABEL_NAMES, labelDefault, labelsProblem, mayLookDifferent, withLabel } from "@/apps/owner/screens/live-editor/editors/page-labels";
import { PageLabelsEditor } from "@/apps/owner/screens/live-editor/editors/page-labels-editor";
import { CtaFields } from "@/apps/owner/screens/live-editor/editors/cta-fields";
import { ctaProblem, exampleMessage, withCtaPart } from "@/apps/owner/screens/live-editor/editors/cta";
import { VisitorMessagesEditor } from "@/apps/owner/screens/live-editor/editors/visitor-messages-editor";
import { CardItemEditor } from "@/apps/owner/screens/live-editor/editors/card-item-editor";
import { translatableFields } from "@/apps/owner/screens/live-editor/translations/translation-fields";
import { sectionTitle } from "@/apps/owner/screens/live-editor/editors/section-editor";
import type { EditorProps } from "@/apps/owner/screens/live-editor/editors/types";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";

const page = (language: "en" | "ar" = "en", extra: Record<string, unknown> = {}): ProfileModel => normalizeProfileModel({
  language, businessName: "Northside", contact: { phone: "01000000001", whatsapp: "https://wa.me/201000000002" },
  services: [{ id: "s1", title: "Catering", description: "", image: { src: "x.webp", alt: "Catering" }, price: "2500.00 EGP" }],
  branches: [{ name: "Zamalek", address: "1 Street", directionsHref: "" }],
  ...extra,
}, language === "ar" ? "rtl" : "ltr");
const props = (model: ProfileModel, index: number | null = null) =>
  ({ ctx: { locale: "en", businessId: "b", pageId: "p" }, model, index, onChange: () => undefined }) as unknown as EditorProps;

describe("button and title text", () => {
  it("shows the guest page's own built-in words in each empty box, in both languages", () => {
    // the footer word's built-in text is a word of the business name, not page copy (footerWordDefault)
    for (const id of (Object.keys(PAGE_LABELS) as LabelId[]).filter((id) => id !== "footerWord")) {
      expect(labelDefault(id, "en")).toBe(PAGE_LABELS[id].key);
      expect(LABEL_NAMES[id].defaultAr).toBe(SITE_COPY_AR[PAGE_LABELS[id].key]);
    }
    const arabic = renderToStaticMarkup(<PageLabelsEditor {...props(page("ar"))} />);
    expect(arabic).toContain('placeholder="احجز الآن"');
    expect(arabic).toContain('dir="rtl"');
  });

  it("stores only what the owner typed, and nothing once every box is empty again", () => {
    const one = withLabel(page(), "bookNow", "Reserve");
    expect(one.labels).toEqual({ bookNow: "Reserve" });
    expect("labels" in withLabel(one, "bookNow", "  ")).toBe(false);
  });

  it("blocks Done on the same text the server refuses", () => {
    expect(labelsProblem(withLabel(page(), "call", "CALL US NOW!"), "en")).toContain("10 characters");
    expect(labelsProblem(withLabel(page(), "confirm", "Go <b>"), "en")).toContain("remove");
    expect(editValidation("page-labels", withLabel(page(), "confirm", "Send order"), null, "en")).toBeNull();
  });

  it("warns, without blocking, about letters an English page's font may not have", () => {
    expect(mayLookDifferent("Café")).toBe(true);
    expect(mayLookDifferent("Cafe")).toBe(false);
    const html = renderToStaticMarkup(<PageLabelsEditor {...props(withLabel(page(), "servicesTitle", "Café menu"))} />);
    expect(html).toContain("may look different");
    expect(editValidation("page-labels", withLabel(page(), "servicesTitle", "Café menu"), null, "en")).toBeNull();
  });

  it("offers only the renamed labels for translation", () => {
    const fields = translatableFields(withLabel(page(), "bookNow", "Reserve"), "page-labels", null);
    expect(fields.map((field) => field.field)).toEqual(["bookNow"]);
    expect(fields[0]!.limit).toBe(18);
  });

  it("is named for the owner", () => {
    expect(sectionTitle("page-labels", "en", false)).toBe("Button and title text");
    expect(sectionTitle("visitor-messages", "ar", false)).toBe("رسائل الأزرار");
  });
});

describe("Book now target picker", () => {
  const render = (model: ProfileModel, kind: "page" | "service", cta?: Record<string, unknown>) => renderToStaticMarkup(
    <CtaFields locale="en" model={model} kind={kind} idPrefix="t" cta={cta} onCta={() => undefined}
      message="" onMessage={() => undefined} messageDefault="Hi {business}, I'd like to book: {service}" sample={model.services[0]} />);

  it("lets a service follow the page, and shows the page's choice", () => {
    const html = render(page("en", { bookNow: { to: "email", address: "book@example.test" } }), "service");
    expect(html).toContain("The same as your other cards.");
    expect(html).toContain('aria-checked="true" class');
    expect(html).not.toContain('id="t-address"');
  });

  it("asks for what each target needs", () => {
    const whatsapp = render(page(), "page");
    expect(whatsapp).toContain("WhatsApp number");
    // the page's number is used to begin with: shown, not typed, and stored nowhere
    expect(whatsapp).toContain('aria-label="Use your page&#x27;s number"');
    expect(whatsapp).toMatch(/<input[^>]*disabled=""[^>]*value="201000000002"/);
    const own = render(page(), "page", { to: "whatsapp", address: "01199999999" });
    expect(own).toMatch(/aria-checked="false" aria-label="Use your page&#x27;s number"/);
    expect(own).toContain('value="01199999999"');
    expect(whatsapp).toContain("+ Price");
    const email = render(page(), "page", { to: "email" });
    expect(email).toContain('id="t-subject"');
    expect(email).toContain("Enter the email address bookings go to.");
    const call = render(page(), "page", { to: "call" });
    expect(call).not.toContain('id="t-message"');
    expect(call).toContain("No message is sent.");
  });

  it("shows the message the guest's phone gets, as the page builds it", () => {
    const model = page();
    const template = "{service} at {branch}, please";
    expect(exampleMessage(model, template, model.services[0])).toBe("Catering, from 2500.00 EGP at Zamalek, please");
    const built = serviceCtaLink({ ...(model as unknown as BusinessProfileViewModel), visitorMessages: { bookNow: template } }, model.services[0] as never);
    expect(decodeURIComponent(built.href.split("?text=")[1] ?? "")).toBe(exampleMessage(model, template, model.services[0]));
  });

  it("stores only the parts the owner set, and blocks a wrong address", () => {
    expect(withCtaPart(undefined, "to", "sms")).toEqual({ to: "sms" });
    expect(withCtaPart({ to: "sms" }, "to", undefined)).toBeUndefined();
    expect(ctaProblem({ to: "link", address: "http://example.test" }, "en")).toContain("https://");
    expect(ctaProblem({ to: "sms", address: "call me" }, "en")).toContain("digits only");
    expect(ctaProblem({ to: "whatsapp" }, "en")).toBeNull();
    const withBad = page("en", { services: [{ ...page().services[0], cta: { to: "email", address: "nope" } }] });
    expect(editValidation("services", withBad, 0, "en")).toContain("email");
    const longLabel = page("en", { services: [{ ...page().services[0], actionLabel: "Book your table today" }] });
    expect(editValidation("services", longLabel, 0, "en")).toContain("18 characters");
  });

  it("puts the page default in Button messages and the card's own choice in the service card", () => {
    expect(renderToStaticMarkup(<VisitorMessagesEditor {...props(page())} />)).toContain("It opens");
    const card = renderToStaticMarkup(<CardItemEditor part="button" {...props(page("en", { services: [{ ...page().services[0], actionLabel: "Reserve" }] }), 0)} section="services" />);
    expect(card).toContain('value="Reserve"');
    expect(card).toContain("The same as your other cards.");
  });

  it("offers a service's own message and email subject for translation", () => {
    const model = page("en", { services: [{ ...page().services[0], cta: { message: "Hi {business}" } }] });
    expect(translatableFields(model, "services", 0).map((field) => field.id)).toContain("services.0.cta.message");
  });
});

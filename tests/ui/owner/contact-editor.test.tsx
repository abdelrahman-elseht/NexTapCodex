// Guards the WhatsApp part of the contact editor (e2e Dec 15: "Same as phone" could not be turned off, so the
// WhatsApp number box never showed and pickup/delivery orders went to the phone's WhatsApp).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ContactEditor, whatsappLinkFor } from "@/apps/owner/screens/live-editor/editors/contact-editor";
import { normalizeProfileModel } from "@/apps/owner/screens/live-editor/profile-normalize";
import { editValidation } from "@/apps/owner/screens/live-editor/validation";
import type { EditorProps } from "@/apps/owner/screens/live-editor/editors/types";

const withContact = (phone: string, whatsapp?: string) => {
  const model = normalizeProfileModel({ language: "en", businessName: "Kiosk" }, "ltr");
  return { ...model, contact: { ...model.contact, phone, whatsapp } };
};
const render = (model: ReturnType<typeof withContact>) =>
  renderToStaticMarkup(<ContactEditor {...({ ctx: { locale: "en" }, model, onChange: () => undefined } as unknown as EditorProps)} section="add-contact" />);

describe("contact editor WhatsApp number", () => {
  it("stores local numbers as wa.me links with the Egypt code", () => {
    expect(whatsappLinkFor("01012345678")).toBe("https://wa.me/201012345678");
  });

  it("hides the WhatsApp box when it is the phone's number", () => {
    const html = render(withContact("01000000001", whatsappLinkFor("01000000001")));
    expect(html).toContain("Same as phone");
    expect(html).not.toContain('id="contact-whatsapp"');
  });

  it("shows the saved separate number in its own box", () => {
    const html = render(withContact("01000000001", whatsappLinkFor("01122223333")));
    expect(html).toContain('id="contact-whatsapp"');
    expect(html).toContain('value="01122223333"');
  });

  it("asks for a number when the separate box is left empty, instead of hiding the button", () => {
    expect(editValidation("add-contact", withContact("01000000001", "https://wa.me/"), null, "en")).toContain("WhatsApp number");
    expect(editValidation("add-contact", withContact("01000000001", whatsappLinkFor("01122223333")), null, "en")).toBeNull();
    expect(editValidation("add-contact", withContact("01000000001"), null, "en")).toBeNull();
  });
});

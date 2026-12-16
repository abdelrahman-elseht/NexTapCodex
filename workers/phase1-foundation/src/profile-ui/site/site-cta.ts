// Builds each service card's Book now link at publish, so the guest's phone runs no script for it: the target the owner
// chose (WhatsApp, call, SMS, email or a web link, domain/profile-cta.ts), its address, and the message with its
// placeholders filled. Unset parts follow the page default; a page with no choice keeps the older rule (WhatsApp when the
// business has a number there, else a phone call). Owns the link, whether it opens a new tab and the tap counter's id.
// Excludes the card markup (site-profile-bands.ts) and validation (domain/profile-cta.ts).
import { ctaPhone, fillCtaTemplate, resolvedCta, whatsappPhone, type CtaTarget } from "../../domain/profile-cta";
import type { BusinessProfileViewModel, ProfileService } from "../profile-view-model";
import { siteMessages } from "./site-messages";

export interface SiteCtaLink {
  /** Empty when the target has no address: the button then shows without a link, as before. */
  href: string;
  newTab: boolean;
  /** The tap counter's action id (domain/profile-tracking.ts). */
  action: "whatsapp" | "phone" | "booking";
}

const waMeNumber = /wa\.me\/\+?(\d+)/;

/** The page's own WhatsApp number in wa.me form (digits only), from a wa.me link or a plain number; "" when none. */
function pageWhatsapp(model: BusinessProfileViewModel): string {
  const value = (model.contact.whatsapp ?? "").trim();
  const fromLink = waMeNumber.exec(value)?.[1];
  if (fromLink) return fromLink;
  return ctaPhone(value)?.replace(/^\+/, "") ?? "";
}

/** The service's message or subject with its placeholders filled (domain/profile-cta.ts fillCtaTemplate). */
export function fillCtaMessage(template: string, model: BusinessProfileViewModel, service: ProfileService): string {
  return fillCtaTemplate(template, model.language === "ar" ? "ar" : "en", {
    business: model.businessName,
    title: service.title,
    price: service.price ?? "",
    branch: model.branches[0]?.name?.trim() || model.location?.trim() || "",
    link: model.pageUrl ?? "",
  });
}

function linkFor(to: CtaTarget, address: string, message: string, subject: string, model: BusinessProfileViewModel): SiteCtaLink {
  const phone = ctaPhone(address);
  const text = encodeURIComponent(message);
  switch (to) {
    case "whatsapp": {
      const number = whatsappPhone(address) || pageWhatsapp(model);
      if (number) return { href: `https://wa.me/${number}${message ? `?text=${text}` : ""}`, newTab: true, action: "whatsapp" };
      // No WhatsApp number anywhere: the phone, as the older renderer did.
      return linkFor("call", "", message, subject, model);
    }
    case "call": {
      // The page's own number as written when it isn't plain digits, as the older renderer did.
      const own = model.contact.phone.trim();
      const number = phone ?? ctaPhone(own) ?? own;
      return { href: number ? `tel:${number}` : "", newTab: false, action: "phone" };
    }
    case "sms": {
      const number = phone ?? ctaPhone(model.contact.phone.trim());
      // "?&body=" opens with the text on both Android and iPhone.
      return { href: number ? `sms:${number}${message ? `?&body=${text}` : ""}` : "", newTab: false, action: "phone" };
    }
    case "email": {
      const query = [subject ? `subject=${encodeURIComponent(subject)}` : "", message ? `body=${text}` : ""].filter(Boolean).join("&");
      return { href: address ? `mailto:${address}${query ? `?${query}` : ""}` : "", newTab: false, action: "booking" };
    }
    case "link":
      return { href: address, newTab: Boolean(address), action: "booking" };
  }
}

/** The Book now link of one service card. */
export function serviceCtaLink(model: BusinessProfileViewModel, service: ProfileService): SiteCtaLink {
  const language = model.language === "ar" ? "ar" : "en";
  const cta = resolvedCta(model.bookNow, service.cta, siteMessages(language, model.visitorMessages).bookNow);
  const message = cta.to === "call" || cta.to === "link" ? "" : fillCtaMessage(cta.message, model, service);
  const subject = cta.to === "email" ? fillCtaMessage(cta.subject, model, service) : "";
  return linkFor(cta.to, cta.address, message, subject, model);
}

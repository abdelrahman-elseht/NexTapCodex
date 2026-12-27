// Editor-only sample content for the owner preview: empty profile sections show the demo profile's content, so every section has something to tap.
// Owns which sections are sampled and the sample catalog offer. Excludes markup (site-editor-marks.ts) and the public page, which never uses samples.
import { northsideDemoProfile } from "../demo-fixtures";
import type { BusinessProfileViewModel } from "../profile-view-model";
import { isPaymentKind } from "../../domain/profile-contacts";

export interface EditorSamples {
  model: BusinessProfileViewModel;
  /** Section ids that show sample content (the owner app's "Example" marker). */
  sections: ReadonlySet<string>;
}

export function withEditorSamples(view: BusinessProfileViewModel): EditorSamples {
  const samples = northsideDemoProfile;
  const sections = new Set<string>();
  const result: BusinessProfileViewModel = { ...view };
  const use = (section: string, empty: boolean, fields: Partial<BusinessProfileViewModel>) => {
    if (!empty) return;
    Object.assign(result, fields);
    sections.add(section);
  };
  const heroHasContent = Boolean(view.logo?.src || view.logo?.mediaAssetId || view.cover?.src || view.cover?.mediaAssetId || view.location || view.openStatus || view.rating);
  if (!heroHasContent) {
    result.logo = samples.logo;
    result.cover = samples.cover;
    result.location = samples.location;
    result.openStatus = samples.openStatus;
    result.rating = samples.rating;
    sections.add("profile-hero");
  }
  // The owner's own list of numbers and links is never mixed with sample numbers.
  const listed = view.contactEntries ?? [];
  const noContact = !listed.length && !view.contact?.phone && !view.contact?.whatsapp && !view.contact?.vcard;
  use("add-contact", noContact, { contact: samples.contact });
  use("contact-actions", noContact, { contact: samples.contact });
  use("update", !view.update?.message, { update: samples.update! });
  use("services", !view.services?.length, { services: samples.services });
  use("reviews", !view.testimonials?.length, { testimonials: samples.testimonials });
  use("about", !view.about?.body, { about: samples.about });
  use("gallery", !view.gallery?.length, { gallery: samples.gallery });
  use("social-links", !view.socialLinks?.length, { socialLinks: samples.socialLinks });
  use("opening-hours", !view.openingHours?.length, { openingHours: samples.openingHours });
  use("branches", !view.branches?.length, { branches: samples.branches });
  use("faq", !view.faqs?.length, { faqs: samples.faqs });
  use("payment-options", !view.payments?.length && !listed.some((entry) => isPaymentKind(entry.kind)), { payments: samples.payments });
  if (!view.wifi && samples.wifi) use("wifi", true, { wifi: samples.wifi });
  return { model: result, sections };
}

// Owns filling a sparse saved profile-view draft with the same defaults the Worker preview uses, so every editor can rely on complete fields.
// Excludes validation (validation.ts) and saving; defaults mirror workers/phase1-foundation/src/profile-ui/profile-draft-defaults.ts.
import type { ProfileImage, ProfileModel } from "./profile-model";

const emptyImage = (): ProfileImage => ({ src: "", alt: "" });
const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** Returns a complete model. Unknown fields survive so saves never drop content the editor does not show. */
export function normalizeProfileModel(raw: unknown, pageDirection: "ltr" | "rtl"): ProfileModel {
  const source = record(raw);
  const language: "en" | "ar" = source.language === "ar" || source.language === "en" ? source.language : pageDirection === "rtl" ? "ar" : "en";
  const logo = { ...emptyImage(), ...record(source.logo) } as ProfileImage;
  const cover = { ...emptyImage(), ...record(source.cover) } as ProfileImage;
  const contact = record(source.contact);
  const actions = record(source.actions);
  const about = record(source.about);
  const businessName = text(source.businessName);
  return {
    ...source,
    language,
    direction: source.direction === "rtl" || source.direction === "ltr" ? source.direction : language === "ar" ? "rtl" : "ltr",
    brandName: text(source.brandName) || businessName,
    businessName,
    logo,
    cover,
    location: text(source.location),
    openStatus: text(source.openStatus),
    rating: text(source.rating),
    contact: { ...contact, phone: text(contact.phone) },
    actions: { ...actions, directions: text(actions.directions), reviews: text(actions.reviews) },
    services: list(source.services),
    topPicks: list(source.topPicks),
    testimonials: list(source.testimonials),
    about: { ...about, heading: text(about.heading), body: text(about.body) },
    gallery: list(source.gallery),
    socialLinks: list(source.socialLinks),
    openingHours: list(source.openingHours),
    branches: list(source.branches),
    faqs: list(source.faqs),
    payments: list(source.payments),
    footerLogo: { ...(record(source.footerLogo) as ProfileImage), ...(source.footerLogo ? {} : logo) },
  } as ProfileModel;
}

// Fills the fields a new or partly edited profile draft has not set yet, so the owner and staff previews can render it.
// Preview-only: publication keeps its own validation and never relies on these defaults. Model shape: profile-view-model.ts.
import type { BusinessProfileViewModel, ProfileImage } from "./profile-view-model";

const emptyImage: ProfileImage = { src: "", alt: "" };

export function withProfileDraftDefaults(draft: Partial<BusinessProfileViewModel>, pageLanguage: string): BusinessProfileViewModel {
  const language = draft.language ?? (pageLanguage === "ar" ? "ar" : "en");
  return {
    ...draft,
    language,
    direction: draft.direction ?? (language === "ar" ? "rtl" : "ltr"),
    brandName: draft.brandName ?? draft.businessName ?? "",
    businessName: draft.businessName ?? "",
    logo: draft.logo ?? emptyImage,
    cover: draft.cover ?? emptyImage,
    location: draft.location ?? "",
    openStatus: draft.openStatus ?? "",
    rating: draft.rating ?? "",
    contact: { phone: "", ...draft.contact },
    actions: { directions: "", ...draft.actions },
    services: draft.services ?? [],
    topPicks: draft.topPicks ?? [],
    testimonials: draft.testimonials ?? [],
    about: draft.about ?? { heading: "", body: "" },
    gallery: draft.gallery ?? [],
    socialLinks: draft.socialLinks ?? [],
    openingHours: draft.openingHours ?? [],
    branches: draft.branches ?? [],
    faqs: draft.faqs ?? [],
    payments: draft.payments ?? [],
    footerLogo: draft.footerLogo ?? draft.logo ?? emptyImage,
  };
}

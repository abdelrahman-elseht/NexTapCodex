// Owns the owner app's local mirror of the profile-view section content and the editor section ids.
// Excludes Worker rendering, validation rules (those live in profile-section-editor.tsx), and API transport.
// Mirrors workers/phase1-foundation/src/profile-ui/profile-view-model.ts BusinessProfileViewModel; keep field names in sync.

export type ProfileImage = {
  src: string;
  alt: string;
  mediaAssetId?: string | undefined;
  mediaAsset2xId?: string | undefined;
  mediaContentType?: "image/avif" | "image/webp" | undefined;
};

export type ProfileLink = { label: string; href: string; icon?: string | undefined; handle?: string | undefined };

export type ProfileService = {
  id: string;
  title: string;
  description: string;
  image: ProfileImage;
  /** Back of the card title (Worker: shown instead of description when set). */
  detail?: string;
  actionLabel?: string;
  /** Site page: the price shown on the card back as "From <price>", e.g. "60.00 EGP". */
  price?: string;
  /** Site page: up to three short lines on the card back. */
  points?: string[];
};

export type ProfileProduct = {
  id: string;
  name: string;
  description: string;
  price: string;
  image: ProfileImage;
  [extra: string]: unknown;
};

export type ProfileBranch = {
  name: string;
  address: string;
  hours?: string;
  directionsHref: string;
  image?: ProfileImage;
};

export type ProfileReview = { quote: string; author: string; rating?: string; /** Second line under the author, max 60 characters. */ note?: string };
export type ProfileFaq = { question: string; answer: string };
export type ProfileHours = { day: string; hours: string };

/** The profile-view section content. Unknown fields are preserved because edits spread the whole object. */
export type ProfileModel = {
  language: "en" | "ar";
  direction: "ltr" | "rtl";
  brandName: string;
  businessName: string;
  logo: ProfileImage;
  cover: ProfileImage;
  location: string;
  openStatus: string;
  rating: string;
  contact: { phone: string; whatsapp?: string | undefined; vcard?: string | undefined };
  actions: { directions: string; reviews?: string; catalogHref?: string };
  update?: { label: string; age: string; message: string } | undefined;
  services: ProfileService[];
  topPicks: ProfileProduct[];
  testimonials: ProfileReview[];
  /** Heading is optional: when empty the page shows "About <business name>". */
  about: { heading?: string; body: string };
  gallery: ProfileImage[];
  socialLinks: ProfileLink[];
  openingHours: ProfileHours[];
  branches: ProfileBranch[];
  faqs: ProfileFaq[];
  payments: ProfileImage[];
  vodafoneCash?: { number: string } | undefined;
  paymentDetailsNote?: string | undefined;
  footerLogo: ProfileImage;
  sectionOrder?: string[];
  hiddenSections?: string[];
  [extra: string]: unknown;
};

export const MOVABLE_SECTION_IDS = [
  "add-contact", "update", "contact-actions", "services", "top-picks", "reviews", "about",
  "gallery", "social-links", "opening-hours", "branches", "faq", "payment-options", "wifi",
] as const;

/** Sections whose cards are list items addressed by index in the model array. */
export const LIST_SECTION_IDS = [
  "services", "top-picks", "reviews", "gallery", "social-links", "branches", "faq",
] as const;

export function isMovableSection(id: string): boolean {
  return (MOVABLE_SECTION_IDS as readonly string[]).includes(id);
}

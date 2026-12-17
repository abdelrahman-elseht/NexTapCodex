// Owns the default guest-page wording of each business type (owner, Dec 17 2026): the titles and buttons a type renames
// (profile-labels.ts ids, within their limits), the catalog search hint and the Book now message. It only fills what the
// owner left unset or blank: the owner's own labels and messages always win. General and restaurant keep the built-in
// café wording, so existing pages (every page made before business types is "general") read as before.
// Excludes the type registry, order types and sections (profile-presentation.ts) and rendering (profile-ui/site).
import type { BusinessTypePresetId } from "./profile-presentation";
import type { LabelId, ProfileLabels } from "./profile-labels";
import type { VisitorMessages } from "./profile-visitor-settings";

type Words = { en: string; ar: string };
export interface BusinessTypeWording {
  labels?: Partial<Record<LabelId, Words>>;
  /** Placeholder of the catalog search box (the built-in one names coffee and pastries). */
  search?: Words;
  /** Book now message on a service card; {business} and {service} are filled as in the built-in message. */
  bookNowMessage?: Words;
}

/** The catalog search box's built-in placeholder (site-body-overlays.ts), replaced by a type's own. */
export const BUILT_IN_SEARCH_PLACEHOLDER = "Search coffee, pastries, and more";

const productsShop = {
  browseMenu: { en: "Browse products", ar: "تصفح المنتجات" },
} as const;

export const BUSINESS_TYPE_WORDING: Readonly<Record<BusinessTypePresetId, BusinessTypeWording>> = {
  general: {},
  restaurant: {},
  clothing: {
    labels: {
      ...productsShop,
      bookNow: { en: "Shop now", ar: "تسوق الآن" },
      menuTitle: { en: "Find your next look.", ar: "اعثر على إطلالتك القادمة." },
      topPicksTitle: { en: "New arrivals", ar: "وصل حديثًا" },
    },
    search: { en: "Search clothes, sizes, and more", ar: "ابحث عن الملابس والمقاسات والمزيد" },
    bookNowMessage: { en: "Hi {business}, I'd like to ask about: {service}", ar: "مرحبًا {business}، أود الاستفسار عن: {service}" },
  },
  pharmacy: {
    labels: {
      ...productsShop,
      servicesTitle: { en: "Pharmacy services", ar: "خدمات الصيدلية" },
      bookNow: { en: "Order now", ar: "اطلب الآن" },
      menuTitle: { en: "Find what you need.", ar: "اعثر على ما تحتاجه." },
      topPicksTitle: { en: "Popular products", ar: "المنتجات الأكثر طلبًا" },
    },
    search: { en: "Search medicines and products", ar: "ابحث عن الأدوية والمنتجات" },
    bookNowMessage: { en: "Hi {business}, I'd like to order: {service}", ar: "مرحبًا {business}، أود طلب: {service}" },
  },
  supermarket: {
    labels: {
      ...productsShop,
      bookNow: { en: "Order now", ar: "اطلب الآن" },
      menuTitle: { en: "Everything for your home.", ar: "كل ما يحتاجه بيتك." },
      topPicksTitle: { en: "Best sellers", ar: "الأكثر مبيعًا" },
      offersTitle: { en: "Deals of the day", ar: "عروض اليوم" },
    },
    search: { en: "Search groceries and more", ar: "ابحث عن البقالة والمزيد" },
    bookNowMessage: { en: "Hi {business}, I'd like to order: {service}", ar: "مرحبًا {business}، أود طلب: {service}" },
  },
  salon: {
    labels: {
      browseMenu: { en: "Browse services", ar: "تصفح الخدمات" },
      menuTitle: { en: "Treat yourself today.", ar: "دلّل نفسك اليوم." },
      topPicksTitle: { en: "Popular services", ar: "الخدمات الأكثر طلبًا" },
      addToCart: { en: "Add to booking", ar: "أضف إلى الحجز" },
      confirmWhatsapp: { en: "Book on WhatsApp", ar: "احجز عبر واتساب" },
    },
    search: { en: "Search services", ar: "ابحث عن الخدمات" },
  },
  clinic: {
    labels: {
      servicesTitle: { en: "Our services", ar: "خدماتنا" },
      bookNow: { en: "Book a visit", ar: "احجز موعدًا" },
    },
    bookNowMessage: { en: "Hi {business}, I'd like to book a visit for: {service}", ar: "مرحبًا {business}، أود حجز موعد لـ: {service}" },
  },
  office: {
    labels: {
      servicesTitle: { en: "Our services", ar: "خدماتنا" },
      bookNow: { en: "Contact us", ar: "تواصل معنا" },
    },
    bookNowMessage: { en: "Hi {business}, I'd like to ask about: {service}", ar: "مرحبًا {business}، أود الاستفسار عن: {service}" },
  },
};

function wordingFor(presetId: string | null | undefined): BusinessTypeWording {
  return presetId && Object.hasOwn(BUSINESS_TYPE_WORDING, presetId) ? BUSINESS_TYPE_WORDING[presetId as BusinessTypePresetId] : {};
}

/** A type's renamed titles and buttons in one language, as profile labels (the built-in text stays for the rest). */
export function businessTypeLabels(presetId: string | null | undefined, language: "en" | "ar"): ProfileLabels {
  const labels = wordingFor(presetId).labels ?? {};
  return Object.fromEntries(Object.entries(labels).map(([id, words]) => [id, words[language]])) as ProfileLabels;
}

/** A type's catalog search placeholder in one language; null keeps the built-in one. */
export function businessTypeSearch(presetId: string | null | undefined, language: "en" | "ar"): string | null {
  return wordingFor(presetId).search?.[language] ?? null;
}

/** A type's default Book now message in one language; null keeps the built-in one (site-messages.ts). */
export function businessTypeBookNowMessage(presetId: string | null | undefined, language: "en" | "ar"): string | null {
  return wordingFor(presetId).bookNowMessage?.[language] ?? null;
}

const blank = (text: unknown) => typeof text !== "string" || !text.trim();

/**
 * The page's labels and visitor messages with the type's wording under the owner's: each type default fills only a label
 * or message the owner left unset or blank. `labels` is in the page's own language, as on the draft.
 */
export function withBusinessTypeWording<T extends { language: string; labels?: ProfileLabels; visitorMessages?: VisitorMessages }>(
  model: T, presetId: string | null | undefined,
): T {
  const language = model.language === "ar" ? "ar" : "en";
  const typeLabels = businessTypeLabels(presetId, language);
  const message = businessTypeBookNowMessage(presetId, language);
  if (!Object.keys(typeLabels).length && !message) return model;
  const own = (model.labels ?? {}) as Record<string, unknown>;
  const labels: ProfileLabels = { ...model.labels };
  for (const [id, text] of Object.entries(typeLabels) as Array<[LabelId, string]>) if (blank(own[id])) labels[id] = text;
  const fillMessage = message && blank(model.visitorMessages?.bookNow);
  return { ...model, labels, ...(fillMessage ? { visitorMessages: { ...model.visitorMessages, bookNow: message } } : {}) } as T;
}

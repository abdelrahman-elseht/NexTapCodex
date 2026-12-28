// Owns per-section validation that gates the Done button in the live editor dialog, in one plain sentence per problem.
// Excludes whole-profile validation on save (profile-section-editor.tsx ownerProfileSectionValidation runs at save time).
import { pick, type Locale } from "./copy";
import { isListSection } from "./model-updates";
import type { ProfileImage, ProfileModel, ProfileService } from "./profile-model";
import { TEXT_LIMITS, firstOverLimit } from "./text-limits";
import { specialRowsFrom, specialRowsProblem } from "./editors/hours-model";
import { labelsProblem } from "./editors/page-labels";
import { actionLabelProblem, ctaProblem, type ProfileCta } from "./editors/cta";

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

// The gallery's limits, the same as the server's (workers/phase1-foundation/src/domain/profile-gallery.ts): each photo
// has at most 14 more photos, and the gallery holds at most 30 different photos, a photo used twice counting once.
export const MAX_GALLERY_EXTRAS = 14;
export const MAX_GALLERY_PHOTOS = 30;
export function galleryPhotoCount(gallery: ReadonlyArray<ProfileImage & { extras?: ProfileImage[] | undefined }>): number {
  const keys = new Set<string>();
  for (const photo of gallery.flatMap((item) => [item, ...(item.extras ?? [])])) {
    const key = photo.mediaAssetId ? `m:${photo.mediaAssetId}` : photo.src ? `s:${photo.src}` : "";
    if (key) keys.add(key);
  }
  return keys.size;
}

export function hasPhoto(image: ProfileImage | undefined): boolean {
  return Boolean(image && (image.mediaAssetId || image.src));
}


/** Returns a message when the item or section cannot be saved yet, or null when Done may save it. */
/** Egyptian mobile: 01 then 0, 1, 2 or 5, then 8 digits; also with +20 or 20 in front. Spaces and dashes are ignored. */
export function isEgyptianMobile(value: string): boolean {
  return /^(?:\+?20|0)?1[0125]\d{8}$/.test(value.replace(/[\s-]/g, ""));
}

function serviceLimitProblem(item: ProfileService, locale: Locale): string | null {
  const points = (item.points ?? []).filter((point) => point.trim());
  return firstOverLimit([
    [TEXT_LIMITS.serviceTitle, item.title],
    [TEXT_LIMITS.serviceDescription, item.description],
    [TEXT_LIMITS.serviceBackTitle, item.detail ?? ""],
    ...points.map((point): [typeof TEXT_LIMITS.serviceBullet, string] => [TEXT_LIMITS.serviceBullet, point]),
  ], locale);
}

export function editValidation(section: string, model: ProfileModel, index: number | null, locale: Locale): string | null {
  const ar = locale === "ar";
  const itemMissing = isListSection(section) && (index === null || index < 0);
  if (itemMissing) return null;
  switch (section) {
    case "profile-hero":
      return model.businessName.trim() ? null : pick(locale, "Enter the business name.", "أدخل اسم النشاط.");
    case "about":
      // The heading is optional (the page falls back to "About <business name>"), so only the body is required.
      return model.about.body.trim() ? null : pick(locale, "Add the about description.", "أضف وصف نبذة عنا.");
    case "add-contact":
    case "contact-actions": {
      const phone = model.contact.phone.trim();
      if (section === "add-contact" && !phone) return pick(locale, "Enter a phone number.", "أدخل رقم الهاتف.");
      if (phone && !isEgyptianMobile(phone)) return pick(locale, "Enter an Egyptian mobile number, such as 01012345678.", "أدخل رقم محمول مصريًا، مثل 01012345678.");
      const whatsapp = (model.contact.whatsapp ?? "").split("https://wa.me/").join("");
      if (model.contact.whatsapp && !isEgyptianMobile(whatsapp)) return pick(locale, "Enter an Egyptian WhatsApp number, such as 01012345678.", "أدخل رقم واتساب مصري، مثل 01012345678.");
      if (section === "contact-actions" && model.actions.directions.trim() && !isHttpUrl(model.actions.directions)) {
        return pick(locale, "The directions link must start with https://.", "يجب أن يبدأ رابط الاتجاهات بـ https://.");
      }
      if (section === "contact-actions" && (model.actions.reviews ?? "").trim() && !isHttpUrl(model.actions.reviews ?? "")) {
        return pick(locale, "The reviews link must start with https://.", "يجب أن يبدأ رابط التقييمات بـ https://.");
      }
      return null;
    }
    case "services": {
      const item: ProfileService | undefined = model.services[index!];
      if (!item) return null;
      if (!item.title.trim()) {
        return pick(locale, "Enter a name for this card.", "أدخل اسماً لهذه البطاقة.");
      }
      const limitProblem = serviceLimitProblem(item, locale);
      if (limitProblem) return limitProblem;
      const buttonProblem = actionLabelProblem(item.actionLabel, locale) ?? ctaProblem(item.cta, locale);
      if (buttonProblem) return buttonProblem;
      return hasPhoto(item.image) ? null : pick(locale, "Choose a photo for this card.", "اختر صورة لهذه البطاقة.");
    }
    case "reviews": {
      const item = model.testimonials[index!];
      if (!item) return null;
      // Names the box that is empty, in that box's own words (editors/review-editor.tsx).
      const quoted = item.quote.trim(), named = item.author.trim();
      if (!quoted && !named) return pick(locale, "Add what the customer said and the customer name.", "أضف ما قاله العميل واسم العميل.");
      if (!quoted) return pick(locale, "Add what the customer said.", "أضف ما قاله العميل.");
      if (!named) return pick(locale, "Add the customer name.", "أضف اسم العميل.");
      return firstOverLimit([[TEXT_LIMITS.reviewNote, item.note ?? ""]], locale);
    }
    case "gallery": {
      const item = model.gallery[index!];
      if (!item) return null;
      if (!hasPhoto(item)) return pick(locale, "Choose a photo for the gallery.", "اختر صورة للمعرض.");
      const extras = item.extras ?? [];
      if (extras.length > MAX_GALLERY_EXTRAS) return pick(locale, `A photo can have up to ${MAX_GALLERY_EXTRAS} more photos.`, `يمكن أن يكون للصورة حتى ${MAX_GALLERY_EXTRAS} صورة إضافية.`);
      if (extras.some((extra) => !hasPhoto(extra))) return pick(locale, "Choose a photo for each added photo, or remove it.", "اختر صورة لكل صورة مضافة، أو أزلها.");
      return galleryPhotoCount(model.gallery) > MAX_GALLERY_PHOTOS
        ? pick(locale, `The gallery holds up to ${MAX_GALLERY_PHOTOS} different photos. A photo used twice counts once.`, `يتسع المعرض لـ ${MAX_GALLERY_PHOTOS} صورة مختلفة كحد أقصى. الصورة المكررة تُحسب مرة واحدة.`)
        : null;
    }
    case "social-links": {
      const item = model.socialLinks[index!];
      if (!item) return null;
      if (!item.label.trim()) return pick(locale, "Choose a platform.", "اختر المنصة.");
      return isHttpUrl(item.href) ? null : pick(locale, "Paste a full link that starts with https://.", "الصق رابطاً كاملاً يبدأ بـ https://.");
    }
    case "faq": {
      const item = model.faqs[index!];
      if (!item) return null;
      return item.question.trim() && item.answer.trim() ? null : pick(locale, "Add both the question and the answer.", "أضف السؤال والجواب معاً.");
    }
    case "branches": {
      const item = model.branches[index!];
      if (!item) return null;
      if (!item.name.trim() || !item.address.trim()) return pick(locale, "Add the branch name and address.", "أضف اسم الفرع وعنوانه.");
      const limitProblem = firstOverLimit([[TEXT_LIMITS.locationName, item.name], [TEXT_LIMITS.locationAddress, item.address]], locale);
      if (limitProblem) return limitProblem;
      if (item.directionsHref.trim() && !isHttpUrl(item.directionsHref)) return pick(locale, "The map link must start with https://.", "يجب أن يبدأ رابط الخريطة بـ https://.");
      if (item.tapTo !== "link") return null;
      const link = item.linkHref?.trim() ?? "";
      return link.startsWith("https://") && isHttpUrl(link) ? null : pick(locale, "Paste the other link, starting with https://.", "الصق الرابط الآخر بحيث يبدأ بـ https://.");
    }
    case "opening-hours":
      // A closing time at or before the opening time closes after midnight (hours-model.ts), so only special dates are checked.
      return specialRowsProblem(specialRowsFrom(model), locale);
    case "payment-options": {
      const cash = model.vodafoneCash?.number ?? "";
      const vodafoneSelected = model.payments.some((payment) => payment.alt.toLowerCase() === "vodafone cash");
      if (vodafoneSelected && !cash) return pick(locale, "Enter your Vodafone Cash number or turn off Vodafone Cash.", "أدخل رقم فودافون كاش أو أوقف فودافون كاش.");
      if (cash && !/^01[0125][0-9]{8}$/.test(cash)) {
        return ar ? "أدخل رقم فودافون كاش مصرياً من 11 رقماً." : "Enter an 11-digit Egyptian Vodafone Cash number.";
      }
      return null;
    }
    case "visitor-messages":
      return ctaProblem(model.bookNow as ProfileCta | undefined, locale);
    case "page-labels":
      return labelsProblem(model, locale);
    default:
      return null;
  }
}

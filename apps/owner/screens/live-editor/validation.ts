// Owns per-section validation that gates the Done button in the live editor dialog, in one plain sentence per problem.
// Excludes whole-profile validation on save (profile-section-editor.tsx ownerProfileSectionValidation runs at save time).
import { pick, type Locale } from "./copy";
import { isListSection } from "./model-updates";
import type { ProfileImage, ProfileModel, ProfileProduct, ProfileService } from "./profile-model";
import { MAX_TOP_PICK_NAME_LINES, TEXT_LIMITS, firstOverLimit } from "./text-limits";

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function hasPhoto(image: ProfileImage | undefined): boolean {
  return Boolean(image && (image.mediaAssetId || image.src));
}

const HOURS_PATTERN = /^(\d{2}):(\d{2})–(\d{2}):(\d{2})$/;

/** Returns a message when the item or section cannot be saved yet, or null when Done may save it. */
/** Egyptian mobile: 01 then 0, 1, 2 or 5, then 8 digits; also with +20 or 20 in front. Spaces and dashes are ignored. */
export function isEgyptianMobile(value: string): boolean {
  return /^(?:\+?20|0)?1[0125]\d{8}$/.test(value.replace(/[\s-]/g, ""));
}

/** Top pick name lines: at most two, each within the card's line limit. The editor joins them with a line break. */
export function topPickNameLines(name: string): string[] {
  return name.split("\n");
}

function topPickLimitProblem(item: ProfileProduct, locale: Locale): string | null {
  const lines = topPickNameLines(item.name);
  if (lines.length > MAX_TOP_PICK_NAME_LINES) {
    return pick(locale, "The top pick name can use two lines at most.", "يمكن أن يستخدم اسم الاختيار المميز سطرين كحد أقصى.");
  }
  return firstOverLimit([
    ...lines.map((line): [typeof TEXT_LIMITS.topPickLine, string] => [TEXT_LIMITS.topPickLine, line]),
    [TEXT_LIMITS.topPickDescription, item.description],
  ], locale);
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
      if (phone && !isEgyptianMobile(phone)) return pick(locale, "Enter an Egyptian mobile number, such as 01012345678.", "أدخل رقم موبايل مصري، مثل 01012345678.");
      const whatsapp = (model.contact.whatsapp ?? "").split("https://wa.me/").join("");
      if (whatsapp && !isEgyptianMobile(whatsapp)) return pick(locale, "Enter an Egyptian WhatsApp number, such as 01012345678.", "أدخل رقم واتساب مصري، مثل 01012345678.");
      if (section === "contact-actions" && model.actions.directions.trim() && !isHttpUrl(model.actions.directions)) {
        return pick(locale, "The directions link must start with https://.", "يجب أن يبدأ رابط الاتجاهات بـ https://.");
      }
      if (section === "contact-actions" && (model.actions.reviews ?? "").trim() && !isHttpUrl(model.actions.reviews ?? "")) {
        return pick(locale, "The reviews link must start with https://.", "يجب أن يبدأ رابط التقييمات بـ https://.");
      }
      return null;
    }
    case "services":
    case "top-picks": {
      const item: ProfileService | ProfileProduct | undefined = section === "services" ? model.services[index!] : model.topPicks[index!];
      if (!item) return null;
      const name = section === "services" ? (item as ProfileService).title : (item as ProfileProduct).name;
      if (!name.trim()) {
        return pick(locale, "Enter a name for this card.", "أدخل اسماً لهذه البطاقة.");
      }
      const limitProblem = section === "services" ? serviceLimitProblem(item as ProfileService, locale) : topPickLimitProblem(item as ProfileProduct, locale);
      if (limitProblem) return limitProblem;
      return hasPhoto(item.image) ? null : pick(locale, "Choose a photo for this card.", "اختر صورة لهذه البطاقة.");
    }
    case "reviews": {
      const item = model.testimonials[index!];
      if (!item) return null;
      if (!item.quote.trim() || !item.author.trim()) return pick(locale, "Add the quote and the author's name.", "أضف الاقتباس واسم صاحبه.");
      return firstOverLimit([[TEXT_LIMITS.reviewNote, item.note ?? ""]], locale);
    }
    case "gallery": {
      const item = model.gallery[index!];
      if (!item) return null;
      return hasPhoto(item) ? null : pick(locale, "Choose a photo for the gallery.", "اختر صورة للمعرض.");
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
      return !item.directionsHref.trim() || isHttpUrl(item.directionsHref) ? null : pick(locale, "The map link must start with https://.", "يجب أن يبدأ رابط الخريطة بـ https://.");
    }
    case "opening-hours": {
      const closes = model.openingHours.find((row) => {
        const match = HOURS_PATTERN.exec(row.hours);
        return match !== null && Number(match[3]) * 60 + Number(match[4]) <= Number(match[1]) * 60 + Number(match[2]);
      });
      return closes ? pick(locale, `Closing time must be after opening time on ${closes.day}.`, `يجب أن يكون وقت الإغلاق بعد وقت الفتح في ${closes.day}.`) : null;
    }
    case "payment-options": {
      const cash = model.vodafoneCash?.number ?? "";
      const vodafoneSelected = model.payments.some((payment) => payment.alt.toLowerCase() === "vodafone cash");
      if (vodafoneSelected && !cash) return pick(locale, "Enter your Vodafone Cash number or turn off Vodafone Cash.", "أدخل رقم فودافون كاش أو أوقف فودافون كاش.");
      if (cash && !/^01[0125][0-9]{8}$/.test(cash)) {
        return ar ? "أدخل رقم فودافون كاش مصرياً من 11 رقماً." : "Enter an 11-digit Egyptian Vodafone Cash number.";
      }
      return null;
    }
    default:
      return null;
  }
}

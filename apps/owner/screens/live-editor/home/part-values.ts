// Owns the short line under each row of the Pages lists: what that part of the page holds now, in the owner's words.
import { pick, type Locale } from "../copy";
import { sectionTitle } from "../editors/section-editor";
import type { ProfileModel } from "../profile-model";

/** "No photos yet", "1 photo", "5 photos"; Arabic counts its own way (1, 2, 3 to 10, 11 and more). */
export function countWords(count: number, locale: Locale, words: { none: [string, string]; one: [string, string]; two: string; few: string; many: [string, string] }): string {
  if (!count) return pick(locale, ...words.none);
  if (locale === "en") return count === 1 ? words.one[0] : `${count} ${words.many[0]}`;
  if (count === 1) return words.one[1];
  if (count === 2) return words.two;
  return `${count} ${count <= 10 ? words.few : words.many[1]}`;
}

export const photoCount = (count: number, locale: Locale) => countWords(count, locale,
  { none: ["No photos yet", "لا توجد صور بعد"], one: ["1 photo", "صورة واحدة"], two: "صورتان", few: "صور", many: ["photos", "صورة"] });

export const cardCount = (count: number, locale: Locale) => countWords(count, locale,
  { none: ["Nothing added yet", "لم تُضف شيئًا بعد"], one: ["1 added", "واحد مضاف"], two: "اثنان مضافان", few: "مضافة", many: ["added", "مضافًا"] });

/** The first words of a longer text, or what to say when there is none. */
export const firstWords = (text: string | undefined, locale: Locale, none: [string, string]): string => text?.trim() || pick(locale, ...none);

export const newsValue = (model: ProfileModel, locale: Locale) => firstWords(model.update?.message, locale, ["No news now", "لا يوجد خبر الآن"]);

export const phoneValue = (model: ProfileModel, locale: Locale) => model.contact.phone?.trim() || model.contact.whatsapp?.trim() || pick(locale, "No number yet", "لا يوجد رقم بعد");

export const isHidden = (model: ProfileModel, section: string) => (model.hiddenSections ?? []).includes(section);

/** "Today's news saved." for the line above Publish. */
export function savedWords(section: string | null, locale: Locale): string {
  const named: Record<string, [string, string]> = {
    "opening-hours": ["Opening hours saved.", "تم حفظ المواعيد."],
    update: ["Today's news saved.", "تم حفظ خبر اليوم."],
    ordering: ["Ordering saved.", "تم حفظ إعدادات الطلب."],
    "contact-actions": ["Phone and links saved.", "تم حفظ الأرقام والروابط."],
    "payment-options": ["Ways to pay saved.", "تم حفظ طرق الدفع."],
    "add-contact": ["Saved contact saved.", "تم حفظ جهة الاتصال."],
    "profile-footer": ["Bottom of your page saved.", "تم حفظ أسفل الصفحة."],
    style: ["Style saved.", "تم حفظ الشكل."],
    language: ["Language saved.", "تم حفظ اللغة."],
    "page-labels": ["Words saved.", "تم حفظ الكلمات."],
    "visitor-messages": ["Messages saved.", "تم حفظ الرسائل."],
    timezone: ["Time zone saved.", "تم حفظ المنطقة الزمنية."],
  };
  if (!section) return "";
  if (named[section]) return pick(locale, ...named[section]);
  return pick(locale, `${sectionTitle(section, locale, false)} saved.`, `تم حفظ «${sectionTitle(section, locale, false)}».`);
}

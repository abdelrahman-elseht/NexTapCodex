// Owns which text in each profile section the owner can write in the page's second language, and reading and writing that
// text in the draft's `i18n` blocks (the shape is set by workers/phase1-foundation/src/domain/profile-translations.ts).
// Excludes the panel (translate-panel.tsx), the word lists (section-dictionaries.ts) and saving (the screen saves on Done).
import type { ProfileModel } from "../profile-model";
import { ORDER_PARTS, BOOK_NOW_PART } from "../editors/visitor-messages";
import { TEXT_LIMITS } from "../text-limits";
import { MAX_VISITOR_MESSAGE_LENGTH } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { MAX_CTA_LABEL_LENGTH, MAX_CTA_SUBJECT_LENGTH } from "@/workers/phase1-foundation/src/domain/profile-cta";
import { PAGE_LABELS, type LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import { LABEL_NAMES } from "../editors/page-labels";

export type PageLanguage = "en" | "ar";
/** Path from the model root to the object that holds the field, e.g. ["services", 2]. */
export type Spot = ReadonlyArray<string | number>;
/** `limit` is the page card's character limit for that field (text-limits.ts), which the other language keeps too. */
/** `list`: the field is a list of short lines (a service's points), edited as one text with a line per entry. */
export type TranslatableField = { id: string; spot: Spot; field: string; label: [en: string, ar: string]; long?: boolean; limit?: number; list?: boolean };

export const otherLanguage = (language: PageLanguage): PageLanguage => (language === "ar" ? "en" : "ar");

type Bag = Record<string, unknown>;
const isRecord = (value: unknown): value is Bag => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === "string" ? value : Array.isArray(value) ? value.filter((line) => typeof line === "string").join("\n") : "");

function at(model: ProfileModel, spot: Spot): Bag | null {
  let value: unknown = model;
  for (const step of spot) {
    if (typeof step === "number") value = Array.isArray(value) ? value[step] : undefined;
    else value = isRecord(value) ? value[step] : undefined;
  }
  return isRecord(value) ? value : null;
}

function withAt(model: ProfileModel, spot: Spot, next: Bag): ProfileModel {
  const put = (value: unknown, depth: number): unknown => {
    if (depth === spot.length) return next;
    const step = spot[depth]!;
    if (typeof step === "number") {
      const list = Array.isArray(value) ? [...value] : [];
      list[step] = put(list[step], depth + 1);
      return list;
    }
    const record = isRecord(value) ? value : {};
    return { ...record, [step]: put(record[step], depth + 1) };
  };
  return put(model, 0) as ProfileModel;
}

type Candidate = { field: string; label: [string, string]; long?: boolean; limit?: number; list?: boolean };

const HERO: Candidate[] = [
  { field: "businessName", label: ["Business name", "اسم النشاط"] },
  { field: "location", label: ["Location", "الموقع"] },
  { field: "openStatus", label: ["Open status", "حالة الفتح"] },
];
const SERVICE: Candidate[] = [
  { field: "title", label: ["Name", "الاسم"], limit: TEXT_LIMITS.serviceTitle.max },
  { field: "description", label: ["Description", "الوصف"], long: true, limit: TEXT_LIMITS.serviceDescription.max },
  { field: "detail", label: ["Back title", "عنوان الخلف"], limit: TEXT_LIMITS.serviceBackTitle.max },
  // one language per page view (owner, Dec 21): a card's points show on the other page only when written in its language
  { field: "points", label: ["Points, one per line", "النقاط، كل نقطة في سطر"], long: true, list: true },
  { field: "actionLabel", label: ["Button text", "نص الزر"], limit: MAX_CTA_LABEL_LENGTH },
];
const REVIEW: Candidate[] = [
  { field: "quote", label: ["Review", "التقييم"], long: true },
  { field: "author", label: ["Name", "الاسم"] },
  { field: "note", label: ["Second line", "السطر الثاني"], limit: TEXT_LIMITS.reviewNote.max },
];
const BRANCH: Candidate[] = [
  { field: "name", label: ["Branch name", "اسم الفرع"], limit: TEXT_LIMITS.locationName.max },
  { field: "address", label: ["Address", "العنوان"], long: true, limit: TEXT_LIMITS.locationAddress.max },
  { field: "hours", label: ["Hours", "المواعيد"] },
];

const CTA: Candidate[] = [
  { field: "subject", label: ["Email subject", "عنوان البريد"], limit: MAX_CTA_SUBJECT_LENGTH },
  { field: "message", label: ["Book now message", "رسالة زر الحجز"], long: true, limit: MAX_VISITOR_MESSAGE_LENGTH },
];
const LABELS: Candidate[] = (Object.keys(PAGE_LABELS) as LabelId[]).map((id) => ({
  field: id, label: [LABEL_NAMES[id].en, LABEL_NAMES[id].ar], limit: PAGE_LABELS[id].max,
}));

/** Where each section keeps its text: the object path and the text fields in it. List sections need the card's index. */
function sectionSpots(section: string, index: number | null): Array<{ spot: Spot; fields: Candidate[] }> {
  const card = (key: string, fields: Candidate[]) => (index === null ? [] : [{ spot: [key, index], fields }]);
  switch (section) {
    case "profile-hero": return [{ spot: [], fields: HERO }];
    case "update": return [{ spot: ["update"], fields: [
      { field: "label", label: ["Label", "العنوان"] }, { field: "message", label: ["Message", "الرسالة"], long: true },
    ] }];
    case "services": return index === null ? [] : [{ spot: ["services", index], fields: SERVICE }, { spot: ["services", index, "cta"], fields: CTA }];
    case "reviews": return card("testimonials", REVIEW);
    case "branches": return card("branches", BRANCH);
    case "faq": return card("faqs", [
      { field: "question", label: ["Question", "السؤال"] }, { field: "answer", label: ["Answer", "الإجابة"], long: true },
    ]);
    case "about": return [{ spot: ["about"], fields: [
      { field: "heading", label: ["Heading", "العنوان"] }, { field: "body", label: ["About text", "النبذة"], long: true },
    ] }];
    case "payment-options": return [{ spot: [], fields: [{ field: "paymentDetailsNote", label: ["Payment details", "تفاصيل الدفع"], long: true }] }];
    case "visitor-messages": {
      // only wording the owner wrote: unset parts already use each language's own default
      const parts = [BOOK_NOW_PART, ...ORDER_PARTS];
      return [{ spot: ["bookNow"], fields: [CTA[0]!] }, { spot: ["visitorMessages"], fields: parts.map((part) => ({ field: part.key, label: [part.en, part.ar] as [string, string], limit: MAX_VISITOR_MESSAGE_LENGTH, ...(part.long ? { long: true } : {}) })) }];
    }
    case "page-labels": return [{ spot: ["labels"], fields: LABELS }];
    default: return [];
  }
}

/** What a list card shows a box for in the second language, whether it has words yet or not. */
const ON_CARD: Record<string, string[]> = {
  services: ["title", "description", "points", "actionLabel"], reviews: ["quote", "author", "note"],
  branches: ["name", "address"], faq: ["question", "answer"],
};

/** The boxes of one list card in the second language: those above, and any other text the card already holds. */
export function cardFields(model: ProfileModel, section: string, index: number): TranslatableField[] {
  const target = otherLanguage(model.language);
  return sectionSpots(section, index).flatMap(({ spot, fields }) => {
    const holder = at(model, spot);
    if (!holder) return [];
    return fields
      .filter((candidate) => (spot.length === 2 && ON_CARD[section]?.includes(candidate.field))
        || text(holder[candidate.field]).trim() || readTranslation(model, spot, candidate.field, target).trim())
      .map((candidate) => ({ id: [...spot, candidate.field].join("."), spot, ...candidate }));
  });
}

/** The section's text that has something to translate: the page's own text, or a translation already written. */
export function translatableFields(model: ProfileModel, section: string, index: number | null): TranslatableField[] {
  const target = otherLanguage(model.language);
  return sectionSpots(section, index).flatMap(({ spot, fields }) => {
    const holder = at(model, spot);
    if (!holder) return [];
    return fields
      .filter((candidate) => text(holder[candidate.field]).trim() || readTranslation(model, spot, candidate.field, target).trim())
      .map((candidate) => ({ id: [...spot, candidate.field].join("."), spot, ...candidate }));
  });
}

export function sourceText(model: ProfileModel, field: TranslatableField): string {
  return text(at(model, field.spot)?.[field.field]);
}

function readTranslation(model: ProfileModel, spot: Spot, field: string, language: PageLanguage): string {
  const i18n = at(model, spot)?.i18n;
  const texts = isRecord(i18n) ? i18n[language] : undefined;
  return isRecord(texts) ? text(texts[field]) : "";
}

export function translatedText(model: ProfileModel, field: TranslatableField, language: PageLanguage): string {
  return readTranslation(model, field.spot, field.field, language);
}

/** Writes one field's text in `language`. Empty text removes it, and empty blocks go with it, so the draft stays small. */
export function withTranslation(model: ProfileModel, field: TranslatableField, language: PageLanguage, value: string): ProfileModel {
  const holder = at(model, field.spot);
  if (!holder) return model;
  const i18n = isRecord(holder.i18n) ? holder.i18n : {};
  const texts: Bag = { ...(isRecord(i18n[language]) ? i18n[language] as Bag : {}) };
  // a list keeps its lines as typed (spaces and empty lines too, so typing reads naturally); the page drops empty points
  if (value.trim()) texts[field.field] = field.list ? value.split("\n") : value;
  else delete texts[field.field];
  const nextI18n: Bag = { ...i18n };
  if (Object.keys(texts).length) nextI18n[language] = texts;
  else delete nextI18n[language];
  const next: Bag = { ...holder };
  if (Object.keys(nextI18n).length) next.i18n = nextI18n;
  else delete next.i18n;
  return withAt(model, field.spot, next);
}

/** How many of the fields still have the page's text but nothing in `language`. */
export function missingCount(model: ProfileModel, fields: TranslatableField[], language: PageLanguage): number {
  return fields.filter((field) => sourceText(model, field).trim() && !translatedText(model, field, language).trim()).length;
}

/** The language guests see (first, with both on): the owner's choice, else the language the page is written in. */
export function guestLanguageOf(model: ProfileModel): PageLanguage {
  return model.guestLanguage === "en" || model.guestLanguage === "ar" ? model.guestLanguage : model.language;
}

/** True when guests can see the language the page is not written in: both are on, or the owner chose that one. */
export function secondTextShown(model: ProfileModel): boolean {
  return model.languageSwitch === true || guestLanguageOf(model) !== model.language;
}

const SINGLE_SECTIONS = ["profile-hero", "update", "about", "payment-options"];
const CARD_SECTIONS: ReadonlyArray<[section: string, key: string]> = [["services", "services"], ["reviews", "testimonials"], ["branches", "branches"], ["faq", "faqs"]];

/** How many texts guests can see on the page with nothing in `language` yet (hidden sections left out). */
export function pageMissingCount(model: ProfileModel, language: PageLanguage): number {
  const hidden = new Set(Array.isArray(model.hiddenSections) ? model.hiddenSections : []);
  const shown = (section: string) => section === "profile-hero" || !hidden.has(section);
  const fields = [
    ...SINGLE_SECTIONS.filter(shown).flatMap((section) => translatableFields(model, section, null)),
    ...CARD_SECTIONS.filter(([section]) => shown(section)).flatMap(([section, key]) => {
      const list = model[key];
      return (Array.isArray(list) ? list : []).flatMap((_, index) => translatableFields(model, section, index));
    }),
  ];
  return missingCount(model, fields, language);
}

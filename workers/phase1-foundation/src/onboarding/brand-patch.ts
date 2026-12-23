// Owns turning the brand assistant's decisions into suggestions shaped exactly like the profile-view fields they target
// (about, bookNow, labels, services, language, with the second language in `i18n`), and keeping only what the page's own
// validators accept, so every suggestion saves as given (owner decision 2026-12-20: same templates, same fields, suggest only).
// Button wording is keyed by the page's label ids (domain/profile-labels.ts PAGE_LABELS). Excludes the questions and the
// decision gates (brand.ts), the writer (bot/openrouter.ts) and saving (the owner app's page editor and order types).
import { DomainError } from "../domain/errors";
import { MAX_CTA_LABEL_LENGTH, validateProfileCtas, type CtaTarget, type ProfileCta } from "../domain/profile-cta";
import { validateProfileLabels, type LabelId, type ProfileLabels } from "../domain/profile-labels";
import { presetOrderModes, validateOrderModes, type BusinessTypePreset, type OrderModeId } from "../domain/profile-presentation";
import { validateProfileTranslations, type PageLanguage } from "../domain/profile-translations";
import type { BrandServiceText, ToneCopy } from "./models";

/** Character limits for the text the writer produces. The service card limits are the owner app's own
 * (apps/owner/screens/live-editor/text-limits.ts, checked equal by a test); the About has no page limit, so these keep it to the section's room. */
export const BRAND_TEXT_LIMITS = { aboutHeading: 40, aboutBody: 500, serviceTitle: 32, serviceDescription: 125, actionLabel: MAX_CTA_LABEL_LENGTH } as const;
/** Services that become a card on the page (the rest are amenities the About mentions). A card needs a photo the owner adds. */
export const CARD_SERVICES = ["events", "booking", "catering"] as const;
export const CTA_IDS = ["order_now", "view_menu", "book_table", "whatsapp", "call", "directions"] as const;
export type CtaId = typeof CTA_IDS[number];

type Pair = Record<PageLanguage, string>;
/** Button wording per page label id, calm or lively, Arabic and English: chosen, never generated, and checked against the label limits. */
export const CTA_WORDING: Record<CtaId, { label: LabelId; calm: Pair; lively: Pair }> = {
  order_now: { label: "browseMenu", calm: { ar: "اطلب الآن", en: "Order now" }, lively: { ar: "اطلب دلوقتي", en: "Order now" } },
  view_menu: { label: "browseMenu", calm: { ar: "المنيو", en: "View menu" }, lively: { ar: "شوف المنيو", en: "See the menu" } },
  book_table: { label: "bookNow", calm: { ar: "احجز طاولة", en: "Book a table" }, lively: { ar: "احجز ترابيزتك", en: "Grab a table" } },
  whatsapp: { label: "bookNow", calm: { ar: "تواصل واتساب", en: "WhatsApp us" }, lively: { ar: "كلمنا واتساب", en: "Text us" } },
  call: { label: "bookNow", calm: { ar: "اتصل بنا", en: "Call us" }, lively: { ar: "كلمنا", en: "Call us" } },
  directions: { label: "directions", calm: { ar: "الاتجاهات", en: "Directions" }, lively: { ar: "تعالى لنا", en: "Find us" } },
};

type Texts<T> = Partial<Record<PageLanguage, T>>;
/** A service card without its photo (the owner adds it, see `needsPhoto`). Appended to the page's services. `image` is the empty image the owner app writes for a card with no photo
 * (src empty, alt the title): the page needs the object and draws nothing for it (site-profile-bands.ts hasImage), so the card publishes as it is. */
export interface ServiceCardPatch {
  id: string; title: string; image: { src: ""; alt: string }; description: string; actionLabel?: string; cta?: ProfileCta; i18n?: Texts<BrandServiceText>;
}
/** Fields of the profile-view draft the owner may accept; each is shaped as the page stores it. */
export interface ProfilePatch {
  language?: PageLanguage; languageSwitch?: boolean;
  about?: { heading?: string; body: string; i18n?: Texts<{ heading?: string; body?: string }> };
  bookNow?: ProfileCta;
  labels?: ProfileLabels & { i18n?: Texts<ProfileLabels> };
  services?: ServiceCardPatch[];
}

export interface PatchInput {
  primary: PageLanguage; second: PageLanguage | null; setLanguage: boolean; lively: boolean;
  cta: CtaId | null; contact: "whatsapp" | "call" | null; copy: ToneCopy | null; cards: readonly string[];
  /** The About as the owner chose it (an option or their own text); the copy's About is used when absent. */
  about?: ProfilePatch["about"];
  /** The main button as the owner chose it (their own wording); the chosen button's wording is used when absent. */
  button?: Pick<ProfilePatch, "labels" | "bookNow">;
  /** Also word the browse-the-menu and directions buttons in the tone (the chosen button's own label stays as chosen). */
  otherLabels?: boolean;
}

export const passes = (check: () => void): boolean => {
  try { check(); return true; } catch (error) { if (error instanceof DomainError) return false; throw error; }
};

/** Text that fits `max`: whitespace tidied; over the limit it is cut at a sentence or word end, or `undefined` when `trim` is false (a title or button label is never cut mid-word). */
export function fitText(value: string | undefined, max: number, trim: boolean): string | undefined {
  const clean = value?.replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  if (clean.length <= max) return clean;
  if (!trim) return undefined;
  const head = clean.slice(0, max);
  const sentence = Math.max(...[".", "!", "?", "؟"].map((mark) => head.lastIndexOf(mark)));
  const space = head.lastIndexOf(" ");
  const cut = sentence >= max * 0.5 ? head.slice(0, sentence + 1) : space >= max * 0.5 ? head.slice(0, space) : head;
  return cut.replace(/[\s,،;:\-–]+$/u, "") || undefined;
}

export function aboutPatch(copy: Pick<ToneCopy, "about"> | null, primary: PageLanguage, second: PageLanguage | null): ProfilePatch["about"] {
  const part = (language: PageLanguage) => {
    const entry = copy?.about?.[language];
    const body = fitText(entry?.body, BRAND_TEXT_LIMITS.aboutBody, true);
    const heading = fitText(entry?.heading, BRAND_TEXT_LIMITS.aboutHeading, false);
    return body ? { body, ...(heading ? { heading } : {}) } : null;
  };
  const own = part(primary);
  if (!own) return undefined; // no primary text: nothing to translate
  const other = second ? part(second) : null;
  return { ...own, ...(other ? { i18n: { [second as PageLanguage]: other } } : {}) };
}

function serviceCards(copy: Pick<ToneCopy, "services"> | null, ids: readonly string[], primary: PageLanguage, second: PageLanguage | null, contact: PatchInput["contact"]): ServiceCardPatch[] {
  const cards: ServiceCardPatch[] = [];
  for (const id of ids) {
    const entry = copy?.services?.find((item) => item.id === id);
    const read = (language: PageLanguage) => {
      const fields = entry?.[language];
      return { title: fitText(fields?.title, BRAND_TEXT_LIMITS.serviceTitle, false), description: fitText(fields?.description, BRAND_TEXT_LIMITS.serviceDescription, true),
        actionLabel: fitText(fields?.actionLabel, BRAND_TEXT_LIMITS.actionLabel, false) };
    };
    const own = read(primary);
    if (!own.title || !own.description) continue; // a card with no title or description in the page's language is left out
    const other = second ? read(second) : null;
    const otherText: BrandServiceText = other ? { ...(other.title ? { title: other.title } : {}), ...(other.description ? { description: other.description } : {}), ...(other.actionLabel ? { actionLabel: other.actionLabel } : {}) } : {};
    // each optional part is checked alone by the page's validator; one that fails is dropped and the card stays
    const labelOk = (label: string | undefined) => !label || passes(() => validateProfileCtas({ services: [{ actionLabel: label }] }));
    const cta: ProfileCta | undefined = id === "booking" && contact ? { to: contact } : undefined;
    const otherKept: BrandServiceText = { ...otherText };
    if (otherKept.actionLabel && !labelOk(otherKept.actionLabel)) delete otherKept.actionLabel;
    const card: ServiceCardPatch = { id: `svc-${id}`, title: own.title, image: { src: "", alt: own.title }, description: own.description,
      ...(own.actionLabel && labelOk(own.actionLabel) ? { actionLabel: own.actionLabel } : {}),
      ...(cta && passes(() => validateProfileCtas({ services: [{ cta }] })) ? { cta } : {}),
      ...(second && Object.keys(otherKept).length ? { i18n: { [second]: otherKept } } : {}) };
    cards.push(card);
  }
  return cards;
}

/** The main button as a ready choice: its label wording in the tone (calm or lively, in each page language) and where it sends the guest. */
export function labelsAndBookNow(input: Pick<PatchInput, "cta" | "lively" | "primary" | "second" | "contact" | "otherLabels">): Pick<ProfilePatch, "labels" | "bookNow"> {
  if (!input.cta) return {};
  const fits = (id: LabelId, value: string, language: PageLanguage | null) => passes(() => validateProfileLabels({ labels: language ? { i18n: { [language]: { [id]: value } } } : { [id]: value } }));
  const wording = (cta: CtaId) => {
    const entry = CTA_WORDING[cta], text = (language: PageLanguage) => entry[input.lively ? "lively" : "calm"][language];
    const own = text(input.primary), other = input.second ? text(input.second) : null;
    // a label's primary text and its other-language text stand or fall together, so the two pages stay in step
    return fits(entry.label, own, null) && (!other || fits(entry.label, other, input.second)) ? { id: entry.label, own, other } : null;
  };
  const own: Record<string, string> = {}, other: Record<string, string> = {};
  for (const cta of [input.cta, ...(input.otherLabels ? (["view_menu", "directions"] as const) : [])]) {
    const word = wording(cta);
    if (!word || word.id in own) continue;
    own[word.id] = word.own;
    if (word.other) other[word.id] = word.other;
  }
  const labels = Object.keys(own).length ? { ...own, ...(input.second && Object.keys(other).length ? { i18n: { [input.second]: other } } : {}) } as NonNullable<ProfilePatch["labels"]> : undefined;
  const to: CtaTarget | null = input.cta === "whatsapp" || input.cta === "call" ? input.cta : input.cta === "book_table" ? input.contact : null;
  const bookNow: ProfileCta | undefined = to ? { to } : undefined;
  return { ...(labels ? { labels } : {}), ...(bookNow && passes(() => validateProfileCtas({ bookNow })) ? { bookNow } : {}) };
}

/** The suggested page fields, each piece checked on its own against the page's validators, then the whole patch once more. */
export function buildProfilePatch(input: PatchInput): { profilePatch: ProfilePatch; needsPhoto: string[] } {
  const about = input.about ?? aboutPatch(input.copy, input.primary, input.second);
  const services = serviceCards(input.copy, input.cards, input.primary, input.second, input.contact);
  const profilePatch: ProfilePatch = {
    ...(input.setLanguage ? { language: input.primary, languageSwitch: input.second !== null } : {}),
    ...(about ? { about } : {}), ...(input.button ?? labelsAndBookNow(input)), ...(services.length ? { services } : {}),
  };
  validateProfileLabels(profilePatch); validateProfileCtas(profilePatch); validateProfileTranslations(profilePatch);
  return { profilePatch, needsPhoto: services.map((service) => service.id) };
}

export interface OrderModeSuggestion { modes: OrderModeId[]; note: "cart_not_entitled" | "outside_preset" | null }

/** dine_in, takeaway and delivery as the page's order types, limited to the page's business type and plan (domain/profile-presentation.ts, entitlements). */
export function suggestOrderModes(detected: readonly OrderModeId[], preset: Pick<BusinessTypePreset, "fulfilmentModes">, cartEntitled: boolean): OrderModeSuggestion {
  if (!detected.length) return { modes: [], note: null };
  if (!cartEntitled) return { modes: [], note: "cart_not_entitled" };
  const allowed = presetOrderModes(preset);
  const kept = detected.filter((mode) => allowed.includes(mode));
  if (!kept.length) return { modes: [], note: "outside_preset" };
  return { modes: validateOrderModes(kept, preset), note: kept.length < detected.length ? "outside_preset" : null };
}

export const ORDER_MODE_OF_SERVICE: Readonly<Record<string, OrderModeId>> = { dine_in: "onsite", takeaway: "pickup", delivery: "delivery" };

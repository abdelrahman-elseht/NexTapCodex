// Owns the services screen's rules and words (piece E of docs/specs/ui-refactor/ONBOARDING.md): the ready ideas with their
// own words in both languages (they state no fact about the café, and cost no call), which rows the list shows and which
// are ticked, and the second language's text of a ready card. The cards are the page's `services`, and a service the
// reader of photos offers is worded as today's setup words it (onboarding/services.ts, use-services.ts). Pure.
import { Briefcase, Cake, CalendarCheck, Coffee, Music, UtensilsCrossed, type LucideIcon } from "lucide-react";
import type { ProfileModel, ProfileService } from "@/apps/owner/screens/live-editor/profile-model";
import { cardFor, finishBody, serviceIdOf } from "../../onboarding/services";
import type { BrandSuggestion, Locale, ServiceOption } from "../../onboarding/types";

type Words = { title: string; description: string; action: string };
export type Idea = { id: string; icon: LucideIcon; en: Words; ar: Words };

export const IDEAS: readonly Idea[] = [
  { id: "booking", icon: CalendarCheck, en: { title: "Book a table", description: "Reserve your table before you come.", action: "Book a table" },
    ar: { title: "احجز طاولة", description: "احجز طاولتك قبل أن تأتي.", action: "احجز طاولة" } },
  { id: "catering", icon: UtensilsCrossed, en: { title: "Catering for events", description: "Ask us about coffee and food for your event.", action: "Ask about catering" },
    ar: { title: "تجهيز المناسبات", description: "اسألنا عن القهوة والمأكولات لمناسبتك.", action: "اسأل عن التجهيز" } },
  { id: "birthdays", icon: Cake, en: { title: "Birthdays at the café", description: "Celebrate your birthday with us.", action: "Plan a birthday" },
    ar: { title: "أعياد الميلاد في المقهى", description: "احتفل بعيد ميلادك معنا.", action: "خطّط لعيد ميلاد" } },
  { id: "offices", icon: Briefcase, en: { title: "Coffee for offices", description: "Coffee for your office or meeting.", action: "Order for office" },
    ar: { title: "قهوة للمكاتب", description: "قهوة لمكتبك أو لاجتماعك.", action: "اطلب لمكتبك" } },
  { id: "events", icon: Music, en: { title: "Events at the café", description: "Ask us about our next evening.", action: "Ask about events" },
    ar: { title: "فعاليات في المقهى", description: "اسألنا عن أمسيتنا القادمة.", action: "اسأل عن الفعاليات" } },
  { id: "beans", icon: Coffee, en: { title: "Beans to take home", description: "Take our coffee home with you.", action: "Ask about beans" },
    ar: { title: "بن تأخذه إلى بيتك", description: "خذ قهوتنا معك إلى البيت.", action: "اسأل عن البن" } },
];
export const ideaOf = (cardId: string): Idea | undefined => IDEAS.find((idea) => serviceIdOf(idea.id) === cardId);

/** A café's ideas make no sense for a clothes shop or a clinic; those only add their own. */
export const hasCafeIdeas = (presetId: string | null | undefined): boolean => !presetId || presetId === "general" || presetId === "restaurant";

export const otherOf = (language: Locale): Locale => (language === "ar" ? "en" : "ar");

export function ideaCard(idea: Idea, language: Locale): ProfileService {
  const own = idea[language], other = idea[otherOf(language)];
  return { id: serviceIdOf(idea.id), title: own.title, description: own.description, actionLabel: own.action, image: { src: "", alt: own.title }, cta: { to: "whatsapp" },
    i18n: { [otherOf(language)]: { title: other.title, description: other.description, actionLabel: other.action } } } as ProfileService;
}

type Translated = ProfileService & { i18n?: Partial<Record<Locale, Record<string, unknown>>> };
export const translationOf = (card: ProfileService, language: Locale): Record<string, unknown> => (card as Translated).i18n?.[language] ?? {};

/** A ready card's words the owner rewrote lose their ready translation, which would now say something else. */
export function withoutStaleReady(card: ProfileService, language: Locale): ProfileService {
  const idea = ideaOf(card.id);
  const i18n = (card as Translated).i18n;
  const other = otherOf(language);
  const texts = i18n?.[other];
  if (!idea || !texts) return card;
  const stale = ([["title", "title"], ["description", "description"], ["actionLabel", "action"]] as const)
    .filter(([field, word]) => texts[field] === idea[other][word] && (card[field] ?? "") !== idea[language][word]);
  if (!stale.length) return card;
  const next = { ...texts };
  for (const [field] of stale) delete next[field];
  return { ...card, i18n: { ...i18n, [other]: next } } as ProfileService;
}

/** A card made from a suggestion holds its name in one language; the suggestion has the other one too, so the card is on
 *  both pages even before (or without) the wording call. A name the owner changed is left alone. */
export function withName(card: ProfileService, option: ServiceOption, language: Locale): ProfileService {
  const other = otherOf(language);
  const texts = translationOf(card, other);
  if (texts.title || card.title !== option[language]) return card;
  return { ...card, i18n: { ...(card as Translated).i18n, [other]: { ...texts, title: option[other] } } } as ProfileService;
}

/** The wording request for up to three of the reader's cards: today's setup's body with all of them, always in Arabic and
 *  English (the card's own words in the page's language, the other beside them), whether or not anything was read. Its About
 *  line is only asked for by the route, which refuses the whole request over a quote or a < > in it, so those are taken out. */
export function wordingBody(model: ProfileModel, suggestion: BrandSuggestion | null, options: readonly ServiceOption[]) {
  const about = (model.about?.body?.trim() || model.businessName).replace(/[<>"`\\\p{Cc}]/gu, " ");
  const language = { primary: model.language, second: otherOf(model.language), set: false };
  return { ...finishBody(model, suggestion, options[0]!.id, about), language, services: { ids: options.map((option) => option.id), custom: [] } };
}

export type ServiceRow = { id: string; card: ProfileService; on: boolean; /** Ticked by itself and not on the page yet: Continue adds it. */ pending: boolean; option: ServiceOption | undefined };

/** The list: what was found in the posts, then the other cards of the page, then what the owner unticked on this visit.
 *  `order` keeps each row where it first appeared. */
export function serviceRows(input: { model: ProfileModel; options: readonly ServiceOption[]; stash: Readonly<Record<string, ProfileService>>; off: ReadonlySet<string>; order: string[] }): ServiceRow[] {
  const { model, options, stash, off, order } = input;
  const found = options.filter((option) => option.source === "detected");
  const rows = new Map<string, ServiceRow>();
  const optionOf = (id: string) => options.find((option) => serviceIdOf(option.id) === id);
  for (const option of found) {
    const id = serviceIdOf(option.id);
    const card = model.services.find((service) => service.id === id);
    const pending = !card && !off.has(id) && !stash[id];
    rows.set(id, { id, card: card ?? stash[id] ?? withName(cardFor(option, model.language), option, model.language), on: Boolean(card) || pending, pending, option });
  }
  for (const card of model.services) if (!rows.has(card.id)) rows.set(card.id, { id: card.id, card, on: true, pending: false, option: optionOf(card.id) });
  for (const card of Object.values(stash)) if (!rows.has(card.id)) rows.set(card.id, { id: card.id, card, on: false, pending: false, option: optionOf(card.id) });
  for (const id of rows.keys()) if (!order.includes(id)) order.push(id);
  return order.flatMap((id) => rows.get(id) ?? []);
}

/** The page's cards with the just added ones where the list shows them; the others keep their order. */
export function inListOrder(cards: readonly ProfileService[], added: ReadonlySet<string>, order: readonly string[]): ProfileService[] {
  const next = cards.filter((card) => !added.has(card.id));
  for (const card of cards.filter((item) => added.has(item.id))) {
    const at = next.findIndex((other) => order.indexOf(other.id) > order.indexOf(card.id));
    next.splice(at < 0 ? next.length : at, 0, card);
  }
  return next;
}

/** The card pictured while none is ticked, so the owner sees what one looks like: the first ready idea, else a bare card. Never saved. */
export function exampleCard(ideas: readonly IdeaRow[], language: Locale): ProfileService {
  const idea = ideas.find((row) => row.idea)?.idea;
  if (idea) return ideaCard(idea, language);
  const title = servicesCopy(language).yourService;
  return { id: "svc-example", title, description: "", image: { src: "", alt: title }, cta: { to: "whatsapp" },
    i18n: { [otherOf(language)]: { title: servicesCopy(otherOf(language)).yourService } } } as ProfileService;
}

export type IdeaRow = { id: string; title: string; icon: LucideIcon; idea: Idea | undefined; option: ServiceOption | undefined };
export const IDEAS_SHOWN = 3;

/** What is offered under "Ideas for you": the reader's suggestions, then the ready ideas, without what is already listed. */
export function ideaRows(rows: readonly ServiceRow[], options: readonly ServiceOption[], presetId: string | null | undefined, locale: Locale): IdeaRow[] {
  const listed = new Set(rows.map((row) => row.id));
  const list: IdeaRow[] = [];
  for (const option of options) {
    const id = serviceIdOf(option.id);
    if (!listed.has(id)) { list.push({ id, title: locale === "ar" ? option.ar : option.en, icon: ideaOf(id)?.icon ?? Coffee, idea: undefined, option }); listed.add(id); }
  }
  if (hasCafeIdeas(presetId)) {
    for (const idea of IDEAS) if (!listed.has(serviceIdOf(idea.id))) list.push({ id: serviceIdOf(idea.id), title: idea[locale].title, icon: idea.icon, idea, option: undefined });
  }
  return list.slice(0, IDEAS_SHOWN);
}

/** The language to picture a card in: the screen's once the card has all its words in it, else the page's own, so
 *  nothing the owner typed is missing from the picture. */
export function pictureLanguage(card: ProfileService, pageLanguage: Locale, locale: Locale): Locale {
  if (locale === pageLanguage) return locale;
  const texts = translationOf(card, locale);
  const written = (["title", "description", "actionLabel"] as const).every((field) => !card[field]?.trim() || String(texts[field] ?? "").trim());
  return written && (!card.points?.length || Array.isArray(texts.points)) ? locale : pageLanguage;
}

/** A card's words as the owner's screen language reads them, when the card holds them. */
export function shownTitle(card: ProfileService, pageLanguage: Locale, locale: Locale): string {
  const other = locale === pageLanguage ? undefined : translationOf(card, locale).title;
  return typeof other === "string" && other.trim() ? other : card.title;
}

const points = (n: number, locale: Locale) => (locale === "en" ? (n === 0 ? "no points on the back" : n === 1 ? "1 point on the back" : `${n} points on the back`)
  : n === 0 ? "بدون نقاط على الظهر" : n === 1 ? "نقطة واحدة على الظهر" : n === 2 ? "نقطتان على الظهر" : `${n} نقاط على الظهر`);

/** "2500 EGP · 3 points on the back". */
export function rowNote(card: ProfileService, currency: string, locale: Locale): string {
  const amount = /^(\d+(?:\.\d+)?) [A-Z]{3}$/.exec(card.price ?? "")?.[1]?.replace(/\.00$/, "");
  const price = amount ? `${amount} ${currency}` : card.price?.trim() || (locale === "ar" ? "بدون سعر" : "No price");
  return `${price} · ${points((card.points ?? []).filter((point) => point.trim()).length, locale)}`;
}

const en = {
  title: "What do you offer?", front: "The card", example: "Example: the card", yourService: "Your service", back: "After a tap: its back", found: "Found in your posts", yours: "Your services", ticked: "Ticked = on your page",
  ideas: "Ideas for you", own: "Add your own service", writing: "Writing the words…", untitled: "No name yet", open: (name: string) => `Change ${name}`, add: (name: string) => `Add ${name}`,
  view: {
    front: "Front: photo, name", back: "Back", photo: "Photo", name: "Name", description: "Short description", price: "Price", shownAs: "Shown as “From …”", points: "Up to 3 points",
    point: (n: number) => `Point ${n}`, button: "Its button", words: "Words on it", opens: "What it opens", message: "The message", editMessage: "Change the message",
    number: "Number", yourNumber: "Your page's number", noNumber: "Your page has no number yet. Type one here.", leaveEmpty: "Left empty, your page's number is used.",
    email: "Email address", link: "Link", fills: "{service} and {business} become their names.", done: "Done", nameNeeded: "Give the service a name.",
    emailNeeded: "Enter the email address.", linkNeeded: "Paste the link, starting with https://.",
    other: (to: Locale): string => (to === "ar" ? "In Arabic" : "In English"), otherNone: "not written",
    otherHelp: (to: Locale): string => (to === "ar" ? "Without an Arabic name, this card is not on the Arabic page." : "Without an English name, this card is not on the English page."), pointsLines: "Points, one per line",
  },
};
export type ServicesCopy = typeof en;
const ar: ServicesCopy = {
  title: "ماذا تقدمون؟", front: "البطاقة", example: "مثال: البطاقة", yourService: "خدمتك", back: "بعد الضغط: ظهرها", found: "وجدناها في منشوراتك", yours: "خدماتك", ticked: "المختارة تظهر في صفحتك",
  ideas: "أفكار لك", own: "أضف خدمة من عندك", writing: "نكتب الكلام…", untitled: "بدون اسم بعد", open: (name) => `تعديل ${name}`, add: (name) => `أضف ${name}`,
  view: {
    front: "الوجه: الصورة والاسم", back: "الظهر", photo: "الصورة", name: "الاسم", description: "وصف قصير", price: "السعر", shownAs: "يظهر هكذا: «من …»", points: "حتى 3 نقاط",
    point: (n) => `النقطة ${n}`, button: "زر البطاقة", words: "الكلام المكتوب عليه", opens: "ماذا يفتح", message: "الرسالة", editMessage: "عدّل الرسالة",
    number: "الرقم", yourNumber: "رقم صفحتك", noNumber: "لا يوجد رقم في صفحتك بعد. اكتبه هنا.", leaveEmpty: "إذا تركته فارغًا يُستخدم رقم صفحتك.",
    email: "البريد الإلكتروني", link: "الرابط", fills: "{service} و{business} يظهر مكانهما الاسمان.", done: "تم", nameNeeded: "اكتب اسم الخدمة.",
    emailNeeded: "اكتب البريد الإلكتروني.", linkNeeded: "الصق الرابط بحيث يبدأ بـ https://.",
    other: (to) => (to === "ar" ? "بالعربية" : "بالإنجليزية"), otherNone: "لم يُكتب",
    otherHelp: (to) => (to === "ar" ? "بدون اسم عربي لا تظهر هذه البطاقة في الصفحة العربية." : "بدون اسم إنجليزي لا تظهر هذه البطاقة في الصفحة الإنجليزية."), pointsLines: "النقاط، كل نقطة في سطر",
  },
};
export const servicesCopy = (locale: Locale): ServicesCopy => (locale === "ar" ? ar : en);

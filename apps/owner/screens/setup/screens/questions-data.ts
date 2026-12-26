// Owns the questions screen's rules and words (piece E of docs/specs/ui-refactor/ONBOARDING.md): the ready questions in
// both languages, which of them already have an answer the café itself gave (its page, or what the reader saw in the
// posts; nothing is made up), and which rows the list shows and ticks. The questions are the page's `faqs`. Pure.
import type { ProfileFaq, ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { contactEntries } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import type { Locale } from "../../onboarding/types";
import { hasCafeIdeas, otherOf } from "./services-data";

export type Faq = ProfileFaq & { i18n?: Partial<Record<Locale, { question?: string; answer?: string }>> };
type Words = { question: string; answer: string };
export type Suggested = { id: string; /** Comes ticked when its answer is known. */ preticked: boolean; faq: Faq };

const known = (entries: ReadonlyArray<{ kind: string; value: string }>, kind: string) => entries.some((entry) => entry.kind === kind && entry.value.trim());

/** The ready questions for this café, written in the page's language with the other one beside it. `seen` is what the
 *  reader of photos is sure the posts show (delivery, wifi, booking, parking). */
export function suggestedQuestions(model: ProfileModel, seen: ReadonlySet<string>, presetId: string | null | undefined): Suggested[] {
  const entries = contactEntries(model);
  const delivers = model.orderModes?.includes("delivery") || seen.has("delivery");
  const wifi = (model.wifi as { ssid?: unknown } | undefined)?.ssid;
  const hasWifi = (typeof wifi === "string" && Boolean(wifi.trim())) || seen.has("wifi");
  const books = seen.has("booking") || model.services.some((service) => service.id === "svc-booking");
  const reach = !books ? "" : model.contact.whatsapp?.trim() ? "whatsapp" : model.contact.phone.trim() ? "call" : "yes";
  const instapay = known(entries, "instapay"), vodafone = known(entries, "vodafone-cash") || Boolean(model.vodafoneCash?.number?.trim());
  const parking = seen.has("parking");
  const list: Array<{ id: string; preticked: boolean; cafe?: boolean; en: Words; ar: Words }> = [
    { id: "deliver", preticked: true, en: { question: "Do you deliver?", answer: delivers ? "Yes, we deliver." : "" },
      ar: { question: "هل لديكم توصيل؟", answer: delivers ? "نعم، لدينا خدمة التوصيل." : "" } },
    { id: "wifi", preticked: true, en: { question: "Is there Wi-Fi?", answer: hasWifi ? "Yes, we have Wi-Fi for our guests." : "" },
      ar: { question: "هل يوجد واي فاي؟", answer: hasWifi ? "نعم، لدينا واي فاي لعملائنا." : "" } },
    { id: "book", preticked: true, cafe: true,
      en: { question: "Can I book a table?", answer: reach === "whatsapp" ? "Yes, send us a WhatsApp message." : reach === "call" ? "Yes, call us." : reach ? "Yes, you can book a table." : "" },
      ar: { question: "هل يمكنني حجز طاولة؟", answer: reach === "whatsapp" ? "نعم، راسلنا على واتساب." : reach === "call" ? "نعم، اتصل بنا." : reach ? "نعم، يمكنك حجز طاولة." : "" } },
    { id: "instapay", preticked: false, en: { question: "Can I pay with InstaPay?", answer: instapay ? (vodafone ? "Yes, InstaPay and Vodafone Cash." : "Yes, we take InstaPay.") : "" },
      ar: { question: "هل يمكنني الدفع بإنستاباي؟", answer: instapay ? (vodafone ? "نعم، بإنستاباي وفودافون كاش." : "نعم، نقبل الدفع بإنستاباي.") : "" } },
    { id: "plant-milk", preticked: false, cafe: true, en: { question: "Do you have plant milk?", answer: "" }, ar: { question: "هل لديكم حليب نباتي؟", answer: "" } },
    { id: "parking", preticked: true, en: { question: "Is there parking?", answer: parking ? "Yes, there is parking." : "" },
      ar: { question: "هل يوجد موقف للسيارات؟", answer: parking ? "نعم، يوجد موقف للسيارات." : "" } },
  ];
  const language = model.language, other = otherOf(language);
  return list.filter((item) => !item.cafe || hasCafeIdeas(presetId)).map((item) => ({ id: item.id, preticked: item.preticked,
    faq: { question: item[language].question, answer: item[language].answer,
      i18n: { [other]: { question: item[other].question, ...(item[other].answer ? { answer: item[other].answer } : {}) } } } }));
}

const plain = (value: string | undefined) => (value ?? "").trim().toLocaleLowerCase();
/** Whether two entries ask the same thing, in either language. */
export function sameQuestion(a: Faq, b: Faq): boolean {
  const asked = (faq: Faq) => [faq.question, faq.i18n?.en?.question, faq.i18n?.ar?.question].map(plain).filter(Boolean);
  const theirs = new Set(asked(b));
  return asked(a).some((question) => theirs.has(question));
}

export const ownKey = (faq: Faq) => `own:${plain(faq.question)}`;
/** A ready question the owner reworded no longer comes back beside their wording. */
export const replacedKey = (id: string) => `replaced:${id}`;

export type QuestionRow = { key: string; faq: Faq; on: boolean; /** Ticked by itself and not on the page yet: the main button adds it. */ pending: boolean; suggestion: Suggested | undefined };

/** The list: the ready questions, then the owner's own, then what they unticked on this visit. `order` keeps each row where it first appeared. */
export function questionRows(input: { faqs: readonly Faq[]; suggested: readonly Suggested[]; stash: Readonly<Record<string, Faq>>; off: ReadonlySet<string>; order: string[] }): QuestionRow[] {
  const { faqs, suggested, stash, off, order } = input;
  const rows = new Map<string, QuestionRow>();
  const claimed = new Set<Faq>();
  for (const suggestion of suggested) {
    if (off.has(replacedKey(suggestion.id))) continue;
    const onPage = faqs.find((faq) => !claimed.has(faq) && sameQuestion(faq, suggestion.faq));
    if (onPage) { claimed.add(onPage); rows.set(suggestion.id, { key: suggestion.id, faq: onPage, on: true, pending: false, suggestion }); continue; }
    const faq = stash[suggestion.id] ?? suggestion.faq;
    const pending = suggestion.preticked && Boolean(faq.answer.trim()) && !off.has(suggestion.id) && !stash[suggestion.id];
    rows.set(suggestion.id, { key: suggestion.id, faq, on: pending, pending, suggestion });
  }
  for (const faq of faqs) if (!claimed.has(faq)) rows.set(ownKey(faq), { key: ownKey(faq), faq, on: true, pending: false, suggestion: undefined });
  for (const [key, faq] of Object.entries(stash)) if (!rows.has(key) && key.startsWith("own:")) rows.set(key, { key, faq, on: false, pending: false, suggestion: undefined });
  for (const key of rows.keys()) if (!order.includes(key)) order.push(key);
  return order.flatMap((key) => rows.get(key) ?? []);
}

/** The other language's words as typed; a ready translation of words the owner rewrote is dropped. */
export function faqWith(faq: Faq, suggestion: Suggested | undefined, language: Locale, other: Words): Faq {
  const to = otherOf(language);
  const ready = suggestion?.faq.i18n?.[to];
  const keep = (field: keyof Words) => (ready && other[field] === ready[field] && faq[field] !== suggestion!.faq[field] ? "" : other[field].trim());
  const texts = { ...(keep("question") ? { question: keep("question") } : {}), ...(keep("answer") ? { answer: keep("answer") } : {}) };
  const i18n = { ...faq.i18n, [to]: texts };
  if (!Object.keys(texts).length) delete i18n[to];
  const next: Faq = { question: faq.question.trim(), answer: faq.answer.trim() };
  if (Object.keys(i18n).length) next.i18n = i18n;
  return next;
}

const en = {
  title: "What do people ask you?", sub: "Ticked ones go on your page.", own: "Add your own question", write: "Write the answer", edit: (question: string) => `Change “${question}”`,
  addThese: (n: number) => (n === 1 ? "Add this question" : `Add these ${n}`), picture: "Your questions as guests see them",
  sheet: {
    new: "Your own question", change: "Change the question", question: "Question", answer: "Answer", add: "Add the question", save: "Save", close: "Close",
    other: (to: Locale): string => (to === "ar" ? "In Arabic" : "In English"), otherNone: "not written",
    otherHelp: (to: Locale): string => (to === "ar" ? "Without Arabic, Arabic readers see it as written above." : "Without English, English readers see it as written above."),
    needQuestion: "Write the question.", needAnswer: "Write the answer.", twice: "This question is already in the list.",
  },
};
export type QuestionsCopy = typeof en;
const COUNTED: Record<number, string> = { 3: "الثلاثة", 4: "الأربعة", 5: "الخمسة", 6: "الستة", 7: "السبعة", 8: "الثمانية", 9: "التسعة", 10: "العشرة" };
const ar: QuestionsCopy = {
  title: "عمَّ يسألك العملاء؟", sub: "المختارة تظهر في صفحتك.", own: "أضف سؤالًا من عندك", write: "اكتب الإجابة", edit: (question) => `تعديل «${question}»`,
  addThese: (n) => (n === 1 ? "أضف هذا السؤال" : n === 2 ? "أضف هذين السؤالين" : COUNTED[n] ? `أضف هذه ${COUNTED[n]}` : `أضف هذه الأسئلة (${n})`), picture: "أسئلتك كما يراها العملاء",
  sheet: {
    new: "سؤال من عندك", change: "تعديل السؤال", question: "السؤال", answer: "الإجابة", add: "أضف السؤال", save: "حفظ", close: "إغلاق",
    other: (to) => (to === "ar" ? "بالعربية" : "بالإنجليزية"), otherNone: "لم يُكتب",
    otherHelp: (to) => (to === "ar" ? "بدون العربية يراه قرّاء العربية كما كتبته بالأعلى." : "بدون الإنجليزية يراه قرّاء الإنجليزية كما كتبته بالأعلى."),
    needQuestion: "اكتب السؤال.", needAnswer: "اكتب الإجابة.", twice: "هذا السؤال موجود في القائمة.",
  },
};
export const questionsCopy = (locale: Locale): QuestionsCopy => (locale === "ar" ? ar : en);

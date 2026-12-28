// Owns the ready lines of each voice of the "voice" screen (piece D of docs/specs/ui-refactor/ONBOARDING.md): the sample
// sentence used while the reader wrote none, the section titles, the bottom line and the first words of the guests'
// WhatsApp messages. They state no fact about the café and cost no call. Excludes which voice is picked (voice-pick.ts)
// and writing them on the page (voice-apply.ts).
import type { LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import type { VisitorMessageKey } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import type { Locale } from "../../onboarding/types";
import { hasCafeIdeas } from "./services-data";

/** The Worker's writing tones (onboarding/brand.ts TONES), the three shown first then the three behind a chip. */
export const VOICES = ["friendly", "premium", "traditional", "playful", "youthful", "formal"] as const;
export type Voice = typeof VOICES[number];
export const FIRST_VOICES: readonly Voice[] = ["friendly", "premium", "traditional"];
export const isVoice = (value: unknown): value is Voice => typeof value === "string" && (VOICES as readonly string[]).includes(value);

export const VOICE_NAMES: Record<Voice, Record<Locale, string>> = {
  friendly: { en: "Friendly", ar: "ودود" }, premium: { en: "Elegant", ar: "راقٍ" }, traditional: { en: "Traditional", ar: "أصيل" },
  playful: { en: "Playful", ar: "مرح" }, youthful: { en: "Young", ar: "شبابي" }, formal: { en: "Formal", ar: "رسمي" },
};

export type Place = { name: string; area: string };
type Sample = (place: Place) => string;
type Samples = Record<Voice, Record<Locale, Sample>>;

const CAFE: Samples = {
  friendly: { en: ({ name }) => `Welcome to ${name}. Your coffee is waiting.`, ar: ({ name }) => `أهلًا بك في ${name}. قهوتك في انتظارك.` },
  premium: { en: ({ name, area }) => `${area ? `${name}, ${area}` : name}. Coffee served with care.`, ar: ({ name, area }) => `${area ? `${name}، ${area}` : name}. قهوة تُقدَّم بعناية.` },
  traditional: { en: ({ name, area }) => `Good coffee and good company ${area ? `in ${area}` : `at ${name}`}.`, ar: ({ name, area }) => `في ${area || name} قهوة طيبة وصحبة طيبة.` },
  playful: { en: ({ name }) => `Come for the coffee, stay for the chat at ${name}.`, ar: ({ name }) => `في ${name} القهوة تجمعنا، تعالى واقعد معانا.` },
  youthful: { en: ({ name }) => `${name} is your spot. Grab a coffee and chill.`, ar: ({ name }) => `${name} مكانك. خد قهوتك وروّق.` },
  formal: { en: ({ name }) => `${name} welcomes you. We are pleased to serve you.`, ar: ({ name }) => `يرحّب بكم ${name}، ويسعدنا خدمتكم.` },
};
const ANY: Samples = {
  friendly: { en: ({ name }) => `Welcome to ${name}. We are happy to see you.`, ar: ({ name }) => `أهلًا بك في ${name}. يسعدنا أن نراك.` },
  premium: { en: ({ name, area }) => `${area ? `${name}, ${area}` : name}. Everything done with care.`, ar: ({ name, area }) => `${area ? `${name}، ${area}` : name}. كل شيء بعناية.` },
  traditional: { en: ({ name, area }) => `Good service and a warm welcome ${area ? `in ${area}` : `at ${name}`}.`, ar: ({ name, area }) => `في ${area || name} خدمة طيبة واستقبال كريم.` },
  playful: { en: ({ name }) => `Come say hello at ${name}!`, ar: ({ name }) => `في ${name} مستنيينك، تعالى سلّم علينا!` },
  youthful: { en: ({ name }) => `${name} is your spot. Drop by.`, ar: ({ name }) => `${name} مكانك. عدّي علينا.` },
  formal: CAFE.formal,
};

export const sampleOf = (voice: Voice, language: Locale, place: Place, presetId: string | null | undefined): string =>
  (hasCafeIdeas(presetId) ? CAFE : ANY)[voice][language](place);

/** What a voice writes besides the About: the titles it renames, the line at the bottom and the message words. A title it
 *  leaves out keeps the page's own. */
export type VoiceWords = {
  labels: Partial<Record<LabelId, string>>;
  footer: (area: string) => string;
  messages: Partial<Record<VisitorMessageKey, string>>;
};

const words = (labels: VoiceWords["labels"], footer: VoiceWords["footer"], bookNow: string, hello: string): VoiceWords => ({ labels, footer, messages: { bookNow, hello } });

export const VOICE_WORDS: Record<Voice, Record<Locale, VoiceWords>> = {
  friendly: {
    en: words({ servicesTitle: "What we offer", reviewsTitle: "Guests say", hoursTitle: "When we're open", locationsTitle: "Find us", faqTitle: "Good to know" },
      (area) => (area ? `See you in ${area}` : "See you soon"), "Hello {business}, I would like to ask about {service}.", "Hello, I would like to order:"),
    ar: words({ servicesTitle: "ماذا نقدّم", reviewsTitle: "قالوا عنّا", hoursTitle: "مواعيدنا", locationsTitle: "أين تجدنا", faqTitle: "أسئلة تهمك" },
      (area) => (area ? `نراكم في ${area}` : "نراكم قريبًا"), "مرحبًا {business}، أريد أن أسأل عن {service}.", "مرحبًا، أريد أن أطلب:"),
  },
  premium: {
    en: words({ servicesTitle: "Our services", reviewsTitle: "Kind words", faqTitle: "Questions" },
      () => "We look forward to welcoming you.", "Good day {business}, I would like to enquire about {service}.", "Good day, I would like to order:"),
    ar: words({ servicesTitle: "خدماتنا", reviewsTitle: "آراء نعتز بها", faqTitle: "استفسارات" },
      () => "يسعدنا استقبالكم.", "تحية طيبة {business}، أود الاستفسار عن {service}.", "تحية طيبة، أود طلب:"),
  },
  traditional: {
    en: words({}, () => "Always welcome.", "Peace be upon you {business}, I would like to ask about {service}.", "Peace be upon you, I would like to order:"),
    ar: words({}, () => "أهلًا بكم دائمًا.", "السلام عليكم {business}، أريد أن أسأل عن {service}.", "السلام عليكم، أريد أن أطلب:"),
  },
  playful: {
    en: words({ servicesTitle: "The good stuff", reviewsTitle: "Happy guests", faqTitle: "Ask away" },
      () => "Come back soon!", "Hi {business}! Tell me about {service}.", "Hi! I would like to order:"),
    ar: words({ servicesTitle: "أحلى ما عندنا", reviewsTitle: "مبسوطين معانا", faqTitle: "اسأل براحتك" },
      () => "ارجع لنا بسرعة!", "أهلًا {business}! كلمني عن {service}.", "أهلًا! أريد أن أطلب:"),
  },
  youthful: {
    en: words({ servicesTitle: "What's good", reviewsTitle: "People say", locationsTitle: "Find us" },
      () => "Catch you later.", "Hey {business}, what about {service}?", "Hey! I would like to order:"),
    ar: words({ servicesTitle: "عندنا إيه", reviewsTitle: "الناس بتقول", locationsTitle: "أين تجدنا" },
      () => "نشوفكم قريب.", "إزيكم {business}، ممكن تفاصيل {service}؟", "إزيكم! عايز أطلب:"),
  },
  formal: {
    en: words({}, () => "Thank you for visiting.", "Dear {business}, I would like to enquire about {service}.", "Dear team, I would like to order:"),
    ar: words({}, () => "شكرًا لزيارتكم.", "السادة {business}، أود الاستفسار عن {service}.", "السادة الكرام، أود طلب:"),
  },
};

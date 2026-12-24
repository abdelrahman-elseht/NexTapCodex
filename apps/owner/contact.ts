// The one place the NexTap WhatsApp number lives (Help's and the side menu's Contact NexTap, and Plan & usage). The prefilled words carry no
// business or guest data.
export const CONTACT_WHATSAPP = "201004060919";

/** The words on the button that opens the chat, in Help and at the bottom of the side menu. */
export const contactName = { en: "Contact NexTap", ar: "كلّم NexTap" };

const messages = {
  help: { en: "Hello NexTap, I need help with the owner app.", ar: "أهلًا NexTap، محتاج مساعدة في تطبيق المالك." },
  plan: { en: "Hello NexTap, I want to change my plan.", ar: "أهلًا NexTap، عايز أغيّر باقتي." },
} as const;

export const contactUrl = (about: keyof typeof messages, locale: "en" | "ar") =>
  `https://wa.me/${CONTACT_WHATSAPP}?text=${encodeURIComponent(messages[about][locale])}`;

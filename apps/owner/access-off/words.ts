// The words a helper reads when their access was turned off, and the ready WhatsApp message to the owner. The message
// opens WhatsApp's own list of chats: the app holds no number for the owner.
export type Locale = "en" | "ar";

export const words = {
  en: {
    title: "You no longer have access",
    body: (name: string) => `The owner turned off your access to ${name}.`,
    notSaved: "Your last change was not saved.",
    laterTitle: "You don't have access any more",
    later: (email: string) => `Ask the owner to turn it on again. Your email is ${email}.`,
    ask: "Ask the owner",
    askHint: "Opens WhatsApp with a ready message. You choose who gets it.",
    check: "Check again",
    checking: "Checking…",
    still: "Your access is still turned off.",
    offline: "No internet connection. Try again.",
    back: "Back to what I typed",
    kept: "What you typed is still here if they give it back.",
    others: "Open another business",
    signOut: "Sign out",
    bar: "The owner turned off your access.",
    message: (name: string | null, email: string) =>
      `Hi, I can't get into NexTap${name ? ` for ${name}` : ""} any more. Can you turn my access on again? My email is ${email}.`,
  },
  ar: {
    title: "لم تعد لديك صلاحية",
    body: (name: string) => `أوقف صاحب النشاط صلاحيتك في \u2068${name}\u2069.`,
    notSaved: "لم يتم حفظ آخر تغيير.",
    laterTitle: "لم تعد لديك صلاحية",
    later: (email: string) => `اطلب من صاحب النشاط تشغيلها مرة أخرى. بريدك \u2068${email}\u2069.`,
    ask: "اطلب من صاحب النشاط",
    askHint: "يفتح واتساب برسالة جاهزة، وأنت تختار من يستلمها.",
    check: "تحقق مرة أخرى",
    checking: "جارٍ التحقق…",
    still: "صلاحيتك ما زالت متوقفة.",
    offline: "لا يوجد اتصال بالإنترنت. حاول مرة أخرى.",
    back: "الرجوع إلى ما كتبته",
    kept: "ما كتبته يبقى هنا إذا أعاد لك الصلاحية.",
    others: "فتح نشاط آخر",
    signOut: "تسجيل الخروج",
    bar: "أوقف صاحب النشاط صلاحيتك.",
    message: (name: string | null, email: string) =>
      `مرحبًا، لم أعد أستطيع الدخول إلى NexTap${name ? ` في \u2068${name}\u2069` : ""}. هل يمكنك تشغيل صلاحيتي مرة أخرى؟ بريدي الإلكتروني \u2068${email}\u2069.`,
  },
} as const;

/** Opens WhatsApp's list of chats with this message ready. */
export const whatsAppUrl = (message: string) => `https://wa.me/?text=${encodeURIComponent(message)}`;
export const askUrl = (locale: Locale, name: string | null, email: string) => whatsAppUrl(words[locale].message(name, email));

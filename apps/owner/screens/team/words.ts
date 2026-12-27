// Owns the Team page's words in English and Arabic (screens/collaborators.tsx and this folder's views).
import { arCount, enCount } from "@/apps/shared/plural";
import type { Locale, Role, Standing } from "./model";

const capabilityNames: Record<string, { en: string; ar: string }> = {
  "page:read": { en: "See this page", ar: "رؤية هذه الصفحة" },
  "page:edit": { en: "Orders, money, edit page", ar: "الطلبات والمبالغ وتعديل الصفحة" },
  "page:publish": { en: "Publish changes", ar: "نشر التغييرات" },
  "catalog:products_edit": { en: "Menu items", ar: "أصناف القائمة" },
  "catalog:taxonomy_edit": { en: "Menu categories", ar: "فئات القائمة" },
  "catalog:offers_edit": { en: "Offers", ar: "العروض" },
  "media:upload": { en: "Photos", ar: "الصور" },
  // the stamp card and fixing a guest's count; cashier PINs, cashier phones and removing a guest's card stay the owner's
  "loyalty:manage": { en: "Loyalty stamps", ar: "أختام الولاء" },
  "tracking:manage": { en: "Stats", ar: "الإحصاءات" },
  "schedule:manage": { en: "Planned changes", ar: "التغييرات المجدولة" },
  "leads:read": { en: "See Wi-Fi sign-ups", ar: "رؤية تسجيلات الواي فاي" },
  "leads:export": { en: "Download Wi-Fi sign-ups", ar: "تنزيل تسجيلات الواي فاي" },
  "leads:delete": { en: "Delete Wi-Fi sign-ups", ar: "حذف تسجيلات الواي فاي" },
};

/** Plain name for a page access code such as "page:read". */
export function capabilityLabel(capability: string, locale: Locale): string {
  return capabilityNames[capability]?.[locale] ?? (locale === "en" ? "Other access" : "صلاحية أخرى");
}

/** What happened to the invitation email when it was not confirmed as sent. */
export function deliveryText(status: string, locale: Locale): string {
  if (status === "pending") return locale === "en" ? "Invitation saved. The email is on its way." : "تم حفظ الدعوة. البريد في الطريق.";
  return locale === "en" ? "We couldn't confirm the email was sent. Try Send again." : "تعذّر تأكيد إرسال البريد. جرّب إعادة الإرسال.";
}

export const teamWords = {
  en: {
    title: "Who helps you?", help: "Help", how: "How to do this", loading: "Loading your team",
    nobody: "Nobody helps you yet. Invite someone, and after they join you choose what they can do.",
    nothingYet: "Cannot do anything yet. Choose", off: "Access is off",
    seesAll: "Sees orders, money and customers' numbers", seesNone: "No orders or money",
    seesSignups: "Sees Wi-Fi sign-ups. No orders or money",
    waiting: "Waiting to join", late: "Did not join in time", sent: "Sent", unsent: "Email not sent", ends: "ends", ended: "Ended on", notJoined: "not joined",
    again: "Send again", renew: "Send a new invite", cancel: "Cancel invite", sending: "Sending…", sentNow: "Sent", cancelled: "Invite cancelled",
    old: "Old invites", accepted: "Joined", revoked: "Cancelled",
    invite: "Invite someone", email: "Their email", send: "Send invitation",
    hint: "They join from the email. They can do nothing until you choose.", close: "Close",
    what: "What can they do?", roles: "Ready-made choices", admin: "Admin", menu: "Menu", look: "Look only",
    orderHint: "Names, numbers, stop orders", loyaltyHint: "Also turns on orders and money",
    wifi: "Wi-Fi sign-ups", wifiHint: "What customers typed, like their number", see: "See", download: "Download", remove: "Delete",
    save: "Save", saving: "Saving…", saved: "Saved", stop: "Stop all access",
    otherPages: "They also have access on another page of yours. Open that page to change it.",
    inactive: "Access is off for this person.",
    ownerOnly: "Only the owner can invite people", ownerOnlyBody: "Ask the owner to invite them, or to change what someone can do.",
    ownerOnlyMessage: (email: string | null) => `Hi, I can't invite people in NexTap. Can you help?${email ? ` My email is ${email}.` : ""}`,
  },
  ar: {
    title: "من يساعدك؟", help: "المساعدة", how: "كيف أفعل هذا", loading: "جارٍ تحميل فريقك",
    nobody: "لا يساعدك أحد بعد. ادعُ شخصًا، وبعد انضمامه تختار ما يمكنه فعله.",
    nothingYet: "لا يمكنه فعل شيء بعد. اختر", off: "الصلاحيات متوقفة",
    seesAll: "يرى الطلبات والمبالغ وأرقام العملاء", seesNone: "لا يرى الطلبات أو المبالغ",
    seesSignups: "يرى تسجيلات الواي فاي. لا يرى الطلبات أو المبالغ",
    waiting: "في انتظار الانضمام", late: "لم ينضم في الوقت", sent: "أُرسلت", unsent: "لم يُرسل البريد", ends: "تنتهي", ended: "انتهت في", notJoined: "ولم ينضم",
    again: "إعادة الإرسال", renew: "إرسال دعوة جديدة", cancel: "إلغاء الدعوة", sending: "جارٍ الإرسال…", sentNow: "أُرسلت", cancelled: "أُلغيت الدعوة",
    old: "دعوات سابقة", accepted: "انضم", revoked: "ملغاة",
    invite: "دعوة شخص", email: "بريده الإلكتروني", send: "إرسال الدعوة",
    hint: "ينضم من الرسالة، ولا يمكنه فعل شيء حتى تختار.", close: "إغلاق",
    what: "ماذا يمكنه أن يفعل؟", roles: "اختيارات جاهزة", admin: "مدير", menu: "القائمة", look: "اطلاع فقط",
    orderHint: "الأسماء والأرقام وإيقاف الطلبات", loyaltyHint: "يشغّل الطلبات والمبالغ أيضًا",
    wifi: "تسجيلات الواي فاي", wifiHint: "ما كتبه العملاء، مثل أرقامهم", see: "عرض", download: "تنزيل", remove: "حذف",
    save: "حفظ", saving: "جارٍ الحفظ…", saved: "تم الحفظ", stop: "إيقاف كل الصلاحيات",
    otherPages: "له صلاحيات على صفحة أخرى عندك. افتح تلك الصفحة لتغييرها.",
    inactive: "صلاحيات هذا الشخص متوقفة.",
    ownerOnly: "صاحب النشاط وحده يدعو الأشخاص", ownerOnlyBody: "اطلب من صاحب النشاط دعوتهم، أو تغيير ما يمكن لأي شخص فعله.",
    ownerOnlyMessage: (email: string | null) => `مرحبًا، لا أستطيع دعوة أشخاص في NexTap. هل يمكنك المساعدة؟${email ? ` بريدي الإلكتروني \u2068${email}\u2069.` : ""}`,
  },
} as const;

const roleWhat: Record<Role, { en: string; ar: string }> = {
  admin: { en: "Admin: everything on this page", ar: "مدير: كل ما في هذه الصفحة" },
  menu: { en: "Menu: items, offers and photos", ar: "القائمة: الأصناف والعروض والصور" },
  look: { en: "Look only: sees the page", ar: "اطلاع فقط: يرى الصفحة" },
};

/** The line that says what a person's grants add up to; `capabilities` names the owner's own mix. */
export function standingText(standing: Standing, capabilities: readonly string[], locale: Locale): string {
  const t = teamWords[locale];
  if (standing.kind === "none") return t.nothingYet;
  if (standing.kind === "custom") {
    const names = capabilities.filter((one) => one !== "page:read").map((one) => capabilityLabel(one, locale));
    return `${locale === "en" ? "Custom" : "مخصص"}: ${names.join(locale === "ar" ? "، " : ", ")}`;
  }
  if (!standing.off) return roleWhat[standing.kind][locale];
  const name = t[standing.kind];
  return locale === "en" ? `${name}, ${standing.off} turned off`
    : `${name}، تم إيقاف ${arCount(standing.off, ["واحدة", "اثنتين", "صلاحيات", "صلاحية"])}`;
}

export function countLine(helpers: number, waiting: number, locale: Locale): string {
  const people = locale === "en" ? enCount(helpers, "helper") : arCount(helpers, ["مساعد واحد", "مساعدان", "مساعدين", "مساعدًا"]);
  if (!waiting) return people;
  return `${people} · ${waiting} ${locale === "en" ? "waiting to join" : "في انتظار الانضمام"}`;
}

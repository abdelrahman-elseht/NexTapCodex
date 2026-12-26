// Owns what the "words" screen of the new setup (piece D) lists: its four tabs, which of the page's renamable words each
// shows and on which plan, and the screen's own words in both languages. Excludes the screen and the windows.
import type { LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";
import type { Locale } from "../../onboarding/types";
import type { SetupPlan } from "../flow";

export type Tab = "buttons" | "titles" | "messages" | "bottom";
export const TABS: readonly Tab[] = ["buttons", "titles", "messages", "bottom"];

type Where = keyof typeof en.where;
export type WordRow = { ids: LabelId[]; where: Where };

export function buttonRows(plan: SetupPlan): WordRow[] {
  const rows: WordRow[] = [
    { ids: ["addContact"], where: "big" }, { ids: ["bookNow"], where: "cards" }, { ids: ["call", "whatsapp"], where: "small" }, { ids: ["directions", "wifi"], where: "small" },
  ];
  if (plan.catalog) rows.push({ ids: plan.offers ? (plan.cart ? ["getOffer", "addToCart"] : ["getOffer"]) : (plan.cart ? ["addToCart"] : []), where: "menu" });
  return rows.filter((row) => row.ids.length);
}

/** The titles as tiles, in the order of the drawing. */
export function titleIds(plan: SetupPlan): LabelId[] {
  return ["servicesTitle", ...(plan.offers ? ["offersTitle" as const] : []), "reviewsTitle", "galleryTitle", "socialTitle", "hoursTitle", "locationsTitle", "faqTitle", "paymentsTitle",
    ...(plan.catalog ? ["menuTitle" as const, "categoriesTitle" as const] : [])];
}

export const cartRows = (plan: SetupPlan): WordRow[] => (plan.cart ? [{ ids: ["confirm", "confirmWhatsapp"], where: "send" }, { ids: ["browseMenu"], where: "empty" }] : []);

const en = {
  title: "Check your words", sub: "All written in your voice. Press any to change.", plainSub: "Press any to change.", right: "These words are right",
  tabsName: "Which words", tabs: { buttons: "Buttons", titles: "Titles", messages: "Messages", bottom: "Bottom" },
  where: { big: "The big button", cards: "On your service cards", small: "The small buttons", menu: "On your offers and menu", send: "Sends the order", empty: "Shown when the cart is empty" },
  cart: "Cart buttons", done: "Done", inLanguage: { ar: "in Arabic", en: "in English" }, change: (name: string) => `Change ${name}`,
  service: "When a guest asks about a service", order: "When a guest sends an order", hint: "Press a dotted line to change its words. The order itself is filled in for you.",
  serviceHint: "Press the message to change its words.", ready: "Back to the ready words", undo: "Undo", saved: "Saved.", messagesIn: "Messages in", languages: { ar: "العربية", en: "English" },
  serviceTitle: "Message about a service", orderTitle: "Order message", fills: "{business} and {service} become their names.", message: { ar: "Message in Arabic", en: "Message in English" },
  bigWord: "The big word", line: "Your line", lineHelp: "Your line, Arabic and English", lineBox: { ar: "Your line in Arabic", en: "Your line in English" },
  links: "Links at the bottom", noLinks: "Add links on “How do people reach you?” first.", goReach: "Go to “How do people reach you?”", none: "None",
  logo: "Small logo at the bottom", ownLogo: "Your logo", noLogo: "No logo yet",
  contact: "Saved to their phone", contactSub: "Numbers, place, hours, a short note", contactHelp: "What a guest's phone saves from “Add to contacts”.",
  hours: "Add opening hours", noHours: "No opening hours yet.", about: "Add description", noAbout: "Nothing written about you yet.",
  note: "Your own note", noteIn: { ar: "Your note in Arabic", en: "Your note in English" }, bottomPicture: "The bottom of your page",
};
export type WordsCopy = typeof en;
const ar: WordsCopy = {
  title: "راجع كلام صفحتك", sub: "كلها مكتوبة بأسلوبك. اضغط أيًّا منها لتغيّره.", plainSub: "اضغط أيًّا منها لتغيّره.", right: "الكلام مناسب",
  tabsName: "أي كلمات", tabs: { buttons: "الأزرار", titles: "العناوين", messages: "الرسائل", bottom: "أسفل الصفحة" },
  where: { big: "الزر الكبير", cards: "على بطاقات الخدمات", small: "الأزرار الصغيرة", menu: "على العروض والقائمة", send: "يرسل الطلب", empty: "يظهر عندما تكون السلة فارغة" },
  cart: "أزرار السلة", done: "تم", inLanguage: { ar: "بالعربية", en: "بالإنجليزية" }, change: (name) => `تغيير ${name}`,
  service: "عندما يسأل عميل عن خدمة", order: "عندما يرسل عميل طلبًا", hint: "اضغط على سطر منقط لتغيير كلامه. تفاصيل الطلب تُكتب تلقائيًا.",
  serviceHint: "اضغط على الرسالة لتغيير كلامها.", ready: "ارجع إلى الكلام الجاهز", undo: "تراجع", saved: "تم الحفظ.", messagesIn: "الرسائل بلغة", languages: { ar: "العربية", en: "English" },
  serviceTitle: "رسالة السؤال عن خدمة", orderTitle: "رسالة الطلب", fills: "{business} و{service} يظهر مكانهما الاسمان.", message: { ar: "الرسالة بالعربية", en: "الرسالة بالإنجليزية" },
  bigWord: "الكلمة الكبيرة", line: "سطرك", lineHelp: "سطرك، بالعربية والإنجليزية", lineBox: { ar: "سطرك بالعربية", en: "سطرك بالإنجليزية" },
  links: "الروابط أسفل الصفحة", noLinks: "أضف الروابط أولًا من «كيف يصل إليك العملاء؟».", goReach: "اذهب إلى «كيف يصل إليك العملاء؟»", none: "لا يوجد",
  logo: "شعار صغير في الأسفل", ownLogo: "شعارك", noLogo: "لا يوجد شعار بعد",
  contact: "ما يُحفظ في هاتف العميل", contactSub: "الأرقام والمكان والمواعيد وملاحظة قصيرة", contactHelp: "ما يحفظه هاتف العميل من «إضافة إلى جهات الاتصال».",
  hours: "أضف ساعات العمل", noHours: "لا توجد ساعات عمل بعد.", about: "أضف الوصف", noAbout: "لم يُكتب وصف بعد.",
  note: "ملاحظتك", noteIn: { ar: "ملاحظتك بالعربية", en: "ملاحظتك بالإنجليزية" }, bottomPicture: "أسفل صفحتك",
};
export const wordsCopy = (locale: Locale): WordsCopy => (locale === "ar" ? ar : en);

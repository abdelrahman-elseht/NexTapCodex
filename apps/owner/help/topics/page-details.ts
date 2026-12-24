// Guest page lessons that change one window of details: name, logo, cover, hours, contact, payments and words.
import type { PageSection } from "../anchors";
import type { Step, Topic, Words } from "../types";
import { goPages, look, openPart, published, publishPage, saveWindow } from "./steps";

/** Pages, the window, what to change in it (then Next), Done, Publish. */
const change = (id: string, title: Words, open: Step, fill: Step): Topic =>
  ({ id, title, steps: [goPages(), open, fill, saveWindow, publishPage()], done: published });

const part = (section: PageSection, name: Words, say: Words) => openPart(section, "editor.fields", name, say);
const hero = part("profile-hero", { en: "Open the top of your page", ar: "افتح أول الصفحة" },
  { en: "Tap your business name on the page.", ar: "دوس على اسم نشاطك في الصفحة." });
const hours = part("opening-hours", { en: "Open your hours", ar: "افتح المواعيد" },
  { en: "Tap your opening hours on the page.", ar: "دوس على مواعيد العمل في الصفحة." });
const contact = part("contact-actions", { en: "Open the contact buttons", ar: "افتح أزرار التواصل" },
  { en: "Tap the contact buttons on your page.", ar: "دوس على أزرار التواصل في صفحتك." });

export const pageName = change("page-name", { en: "Change your business name or area", ar: "تغيير اسم النشاط أو المكان" }, hero,
  look("editor.fields", { en: "Change the words", ar: "غيّر الكلام" },
    { en: "Change the name or the location, then tap Next.", ar: "غيّر اسم النشاط أو الموقع، وبعدين دوس «التالي»." }));

const photo = (slot: "logo" | "cover", title: Words): Step => look(`photo.${slot}`, title,
  { en: "Change the photo here, then tap Next.", ar: "غيّر الصورة من هنا، وبعدين دوس «التالي»." },
  { fine: { en: "Pick one of your photos or upload a new one.", ar: "اختار من صورك أو ارفع صورة جديدة." } });

export const pageLogo = change("page-logo", { en: "Change your logo", ar: "تغيير اللوجو" }, hero,
  photo("logo", { en: "Change the logo", ar: "غيّر الشعار" }));

export const pageCover = change("page-cover", { en: "Change your cover photo", ar: "تغيير صورة الغلاف" }, hero,
  photo("cover", { en: "Change the cover", ar: "غيّر الغلاف" }));

export const pageHours = change("page-hours", { en: "Change your opening hours", ar: "تغيير مواعيد العمل" }, hours,
  look("editor.fields", { en: "Set the times", ar: "حدد المواعيد" },
    { en: "Set when you open and close, then tap Next.", ar: "حدد بتفتح وتقفل إمتى، وبعدين دوس «التالي»." }));

export const pageSpecialDay = change("page-special-day", { en: "Close today or set special hours", ar: "قفل النهارده أو مواعيد خاصة" }, hours,
  look("hours.special", { en: "Set the special day", ar: "حدد اليوم الخاص" },
    { en: "Set the day under Special dates, then tap Next.", ar: "حدد اليوم تحت «أيام خاصة»، وبعدين دوس «التالي»." }));

const egyptian: Words = { en: "The number must be an Egyptian mobile, or Done stays off.", ar: "الرقم لازم يكون موبايل مصري، وإلا «تم» مش هيشتغل." };

export const pageContact = change("page-contact", { en: "Change your phone or WhatsApp number", ar: "تغيير رقم التليفون أو الواتساب" }, contact,
  look("editor.fields", { en: "Change the numbers", ar: "غيّر الأرقام" },
    { en: "Change the phone or WhatsApp number, then tap Next.", ar: "غيّر رقم الهاتف أو الواتساب، وبعدين دوس «التالي»." }, { careful: egyptian }));

export const pageLinks = change("page-links", { en: "Add your directions and reviews links", ar: "ضيف لينك الاتجاهات والتقييمات" }, contact,
  look("editor.fields", { en: "Paste the links", ar: "حط اللينكات" },
    { en: "Paste your directions or reviews link, then tap Next.", ar: "حط لينك الاتجاهات أو التقييمات، وبعدين دوس «التالي»." }, { careful: egyptian }));

export const pagePayments = change("page-payments", { en: "Choose how guests can pay", ar: "اختار طرق الدفع" },
  part("payment-options", { en: "Open payment methods", ar: "افتح طرق الدفع" },
    { en: "Tap the payment methods on your page.", ar: "دوس على طرق الدفع في صفحتك." }),
  look("editor.fields", { en: "Pick the methods", ar: "اختار الطرق" },
    { en: "Tap the ways guests can pay, then tap Next.", ar: "دوس على طرق الدفع اللي عندك، وبعدين دوس «التالي»." }));

const words = look("editor.fields", { en: "Type your words", ar: "اكتب كلامك" },
  { en: "Type your own words, then tap Next.", ar: "اكتب كلامك، وبعدين دوس «التالي»." },
  { line: { en: "Leave a box empty to keep the words shown in it.", ar: "سيب الخانة فاضية عشان الكلام اللي ظاهر فيها يفضل." } });

export const pageButtonTexts = change("page-button-texts", { en: "Change button and title words", ar: "تغيير كلام الأزرار والعناوين" },
  { kind: "see", anchor: "pages.labels", appears: "editor.fields", screen: "pages", title: { en: "Open the words", ar: "افتح النصوص" },
    short: { en: "Open the words", ar: "افتح النصوص" }, say: { en: "Tap Button and title text.", ar: "دوس «نصوص الأزرار والعناوين»." } }, words);

export const pageButtonMessages = change("page-button-messages", { en: "Change the button messages", ar: "تغيير رسائل الأزرار" },
  { kind: "see", anchor: "pages.messages", appears: "editor.fields", screen: "pages", title: { en: "Open the messages", ar: "افتح الرسائل" },
    short: { en: "Open the messages", ar: "افتح الرسائل" }, say: { en: "Tap Button messages.", ar: "دوس «رسائل الأزرار»." } },
  { ...words, careful: { en: "The messages are written in your page's language. Guests see them before they press send.", ar: "الرسايل بتتكتب بلغة صفحتك. العميل بيشوفها قبل ما يبعت." } });

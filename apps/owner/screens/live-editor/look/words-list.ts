// Owns the 29 renamable words as the "Words on your page" screen lists them: the four tabs, where each word sits, and how
// its box is headed. Excludes their names and NexTap's words (editors/page-labels.ts) and the picture (word-places.ts).
import type { LabelId } from "@/workers/phase1-foundation/src/domain/profile-labels";

export type WordTab = "buttons" | "titles" | "menu" | "cart";

export const WORD_TABS: Array<{ value: WordTab; en: string; ar: string }> = [
  { value: "buttons", en: "Buttons", ar: "الأزرار" },
  { value: "titles", en: "Titles", ar: "العناوين" },
  { value: "menu", en: "Menu", ar: "المنيو" },
  { value: "cart", en: "Cart", ar: "السلة" },
];

export type Word = { id: LabelId; tab: WordTab; kind: "button" | "title" | "footer"; where: [en: string, ar: string] };

const word = (tab: WordTab, id: LabelId, en: string, ar: string, kind: Word["kind"] = tab === "titles" ? "title" : "button"): Word => ({ id, tab, kind, where: [en, ar] });

export const WORDS: Word[] = [
  word("buttons", "addContact", "The big button", "الزر الكبير"),
  word("buttons", "bookNow", "On your service cards", "على بطاقات خدماتك"),
  word("buttons", "call", "Quick button", "زر سريع"),
  word("buttons", "whatsapp", "Quick button", "زر سريع"),
  word("buttons", "directions", "Quick button", "زر سريع"),
  word("buttons", "reviews", "Quick button", "زر سريع"),
  word("buttons", "wifi", "Quick button", "زر سريع"),
  word("buttons", "getWifi", "In the Wi-Fi window", "في نافذة الواي فاي"),
  word("titles", "servicesTitle", "Over your services", "فوق خدماتك"),
  word("titles", "topPicksTitle", "Over your top picks", "فوق الاختيارات المميزة"),
  word("titles", "reviewsTitle", "Over your reviews", "فوق التقييمات"),
  word("titles", "galleryTitle", "Over your photos", "فوق صورك"),
  word("titles", "socialTitle", "Over your links", "فوق روابطك"),
  word("titles", "hoursTitle", "Over your opening hours", "فوق ساعات العمل"),
  word("titles", "locationsTitle", "Over your branches", "فوق فروعك"),
  word("titles", "faqTitle", "Over the questions", "فوق الأسئلة"),
  word("titles", "paymentsTitle", "Over the ways to pay", "فوق طرق الدفع"),
  word("titles", "footerWord", "Big word at the bottom", "الكلمة الكبيرة في الأسفل", "footer"),
  word("menu", "menuTitle", "Top of the menu page", "أعلى صفحة المنيو", "title"),
  word("menu", "offersTitle", "Over the offers", "فوق العروض", "title"),
  word("menu", "categoriesTitle", "Over the categories", "فوق الفئات", "title"),
  word("menu", "getOffer", "Button on an offer", "زر على العرض"),
  word("menu", "addToCart", "In an item's window", "في نافذة الصنف"),
  word("menu", "seeMore", "Under a long list", "أسفل القائمة الطويلة"),
  word("menu", "seeLess", "Under an opened list", "أسفل القائمة المفتوحة"),
  word("cart", "browseMenu", "When the cart is empty", "عندما تكون السلة فارغة"),
  word("cart", "confirm", "To send an order from a table", "لإرسال طلب من الطاولة"),
  word("cart", "confirmWhatsapp", "To send a delivery or pickup order", "لإرسال طلب توصيل أو استلام"),
  word("cart", "orderTogether", "To order with friends", "للطلب مع الأصدقاء"),
];

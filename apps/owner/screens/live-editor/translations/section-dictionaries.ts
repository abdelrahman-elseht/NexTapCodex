// Owns the English/Arabic word lists behind each section's Translate panel: the words that section's text usually uses,
// the keywords shown for it (words found in the owner's own text first), and suggesting a whole field's text.
// Loaded only with the panel (translate-panel.tsx imports it lazily), so the guest page and the owner app's first load
// never carry it. Suggestions are free: these lists, the catalog glossary, then the phone's own on-device translator.
// Excludes the panel UI and which fields a section has (translation-fields.ts).
import { CATALOG_GLOSSARY, suggestCatalogTranslation } from "../editors/catalog-translation";
import type { PageLanguage } from "./translation-fields";

const COMMON = `Welcome|أهلاً بكم;Today|اليوم;Tomorrow|غدًا;Daily|يوميًا;Every day|كل يوم;Weekend|عطلة نهاية الأسبوع;Free|مجانًا;New|جديد;Open|مفتوح;Closed|مغلق;Call us|اتصل بنا;Order now|اطلب الآن;Book now|احجز الآن;Learn more|اعرف المزيد;Thank you|شكرًا لكم`;

/** Words each section's text tends to use. Keys are the editor's section ids. */
const SECTION_WORDS: Record<string, string> = {
  "profile-hero": `Café|كافيه;Coffee shop|كوفي شوب;Restaurant|مطعم;Bakery|مخبز;Roastery|محمصة;Kitchen|مطبخ;Bistro|بيسترو;Juice bar|محل عصائر;Dessert|حلويات;Street|شارع;Road|طريق;Square|ميدان;Mall|مول;Branch|فرع;Downtown|وسط البلد;Cairo|القاهرة;New Cairo|القاهرة الجديدة;Giza|الجيزة;Alexandria|الإسكندرية;Maadi|المعادي;Zamalek|الزمالك;Heliopolis|مصر الجديدة;Nasr City|مدينة نصر;Sheikh Zayed|الشيخ زايد;6th of October|السادس من أكتوبر;Mohandessin|المهندسين;Dokki|الدقي;Open today|مفتوح اليوم;Open now|مفتوح الآن;Closed today|مغلق اليوم`,
  update: `Now open|مفتوح الآن;Opening soon|نفتتح قريبًا;New menu|منيو جديد;New branch|فرع جديد;Special offer|عرض خاص;Limited time|لفترة محدودة;This week|هذا الأسبوع;Holiday hours|مواعيد العطلة;Ramadan hours|مواعيد رمضان;Eid|العيد;Closed for maintenance|مغلق للصيانة;Back in stock|متوفر من جديد;Free delivery|توصيل مجاني;Discount|خصم;Off|خصم;Until|حتى;From|من;Announcement|إعلان;Update|تحديث`,
  services: `Delivery|توصيل;Pickup|استلام;Dine in|تناول في المكان;Takeaway|سفري;Catering|تجهيز حفلات;Private events|مناسبات خاصة;Birthday|عيد ميلاد;Meeting room|غرفة اجتماعات;Breakfast|فطار;Lunch|غداء;Dinner|عشاء;Brunch|برانش;Reservation|حجز;Per person|للفرد;Minimum order|الحد الأدنى للطلب;Available daily|متاح يوميًا;Book|احجز;Order|اطلب;Details|التفاصيل;Menu|المنيو;Coffee beans|حبوب القهوة;Ground coffee|قهوة مطحونة;Gift card|كارت هدية;Workshop|ورشة;Tasting|تذوق;Subscription|اشتراك;Family|عائلي;Kids|أطفال`,
  reviews: `Amazing|رائع;Delicious|لذيذ;Great coffee|قهوة ممتازة;Friendly staff|فريق ودود;Cozy place|مكان مريح;Fast service|خدمة سريعة;Highly recommend|أنصح به بشدة;Best in town|الأفضل في المدينة;Clean|نظيف;Quiet|هادئ;Great value|سعر مناسب;Will come back|سأعود مرة أخرى;Regular customer|عميل دائم;Local guide|مرشد محلي;Visited|زار;Coffee lover|عاشق القهوة`,
  about: `Since|منذ;Our story|قصتنا;Our team|فريقنا;Family-owned|مشروع عائلي;Specialty coffee|قهوة مختصة;Freshly roasted|محمصة طازجة;Homemade|صنع منزلي;Fresh ingredients|مكونات طازجة;Quality|جودة;Passion|شغف;Community|مجتمع;Neighborhood|الحي;Every cup|كل كوب;Made with love|مصنوع بحب;Local|محلي;Sustainable|مستدام;Craft|حرفة;About|عن;About us|من نحن`,
  branches: `Main branch|الفرع الرئيسي;Branch|فرع;Street|شارع;Road|طريق;Square|ميدان;Building|مبنى;Floor|الدور;Ground floor|الدور الأرضي;Next to|بجوار;Opposite|أمام;Near|بالقرب من;Behind|خلف;Mall|مول;Daily|يوميًا;Saturday|السبت;Sunday|الأحد;Monday|الاثنين;Tuesday|الثلاثاء;Wednesday|الأربعاء;Thursday|الخميس;Friday|الجمعة;AM|ص;PM|م;24 hours|٢٤ ساعة;Closed|مغلق`,
  faq: `Do you deliver?|هل يوجد توصيل؟;Is there parking?|هل يوجد مكان لركن السيارات؟;Do you have Wi-Fi?|هل يوجد واي فاي؟;Can I book a table?|هل يمكنني حجز طاولة؟;Delivery area|منطقة التوصيل;Parking|ركن السيارات;Wi-Fi|واي فاي;Reservations|الحجوزات;Payment|الدفع;Cash|كاش;Card|بطاقة;Kids|أطفال;Pets allowed|مسموح بالحيوانات الأليفة;Outdoor seating|جلسات خارجية;Vegan options|خيارات نباتية;Gluten-free|خالٍ من الغلوتين;Opening hours|مواعيد العمل;Yes|نعم;No|لا;Of course|بالطبع;Sorry|للأسف`,
  "payment-options": `Cash|كاش;Card|بطاقة;Visa|فيزا;Mastercard|ماستركارد;InstaPay|إنستاباي;Vodafone Cash|فودافون كاش;Bank transfer|تحويل بنكي;Wallet|محفظة;Pay on delivery|الدفع عند الاستلام;Send a screenshot|أرسل صورة التحويل;Account name|اسم الحساب;Receipt|إيصال;After payment|بعد الدفع;Please|من فضلك`,
  "page-labels": `Services|الخدمات;Our services|خدماتنا;Top picks|اختيارات مميزة;Reviews|التقييمات;Gallery|معرض الصور;Photos|الصور;Social links|روابط التواصل;Follow us|تابعونا;Opening hours|ساعات العمل;Branches|الفروع;Locations|الفروع;FAQs|الأسئلة الشائعة;Payment options|طرق الدفع;Add to contacts|إضافة إلى جهات الاتصال;Book now|احجز الآن;Reserve|احجز;Order now|اطلب الآن;Call|اتصل;Call us|اتصل بنا;WhatsApp|واتساب;Directions|الاتجاهات;Wi-Fi|واي فاي;Menu|المنيو;Offers|العروض;Categories|الفئات;Get offer|احصل على العرض;Add to cart|أضف إلى السلة;See more|عرض المزيد;See less|عرض أقل;Browse the menu|تصفح القائمة;Confirm|تأكيد;Confirm order|تأكيد الطلب;Order together|اطلبوا معًا;Get Wi-Fi|احصل على الواي فاي`,
  "visitor-messages": `Hello|مرحبًا;Order|طلب;Order number|رقم الطلب;Details|التفاصيل;Total|الإجمالي;Service|الخدمة;Taxes|الضرائب;Delivery fee|رسوم التوصيل;Table|طاولة;Pickup|استلام;Delivery|توصيل;Dine in|في المكان;Pickup time|وقت الاستلام;We will confirm|سنؤكد;Thank you|شكرًا;I would like to book|أود حجز;Please confirm|برجاء التأكيد`,
};

export type Keyword = { term: string; translation: string; found: boolean };

const parse = (pairs: string): Array<[en: string, ar: string]> =>
  pairs.split(";").flatMap((pair) => {
    const [en, ar] = pair.split("|");
    return en && ar ? [[en, ar] as [string, string]] : [];
  });

const norm = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase();

/** The section's own words, then the everyday words every section shares, without repeats. */
export function sectionPairs(section: string): Array<[en: string, ar: string]> {
  const seen = new Set<string>();
  return [...parse(SECTION_WORDS[section] ?? ""), ...parse(COMMON)].filter(([en]) => {
    const key = norm(en);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True when `term` stands in `text` as its own word(s), not inside another word. */
function contains(text: string, term: string): boolean {
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escape(norm(term))}($|[^\\p{L}\\p{N}])`, "u");
  return pattern.test(norm(text));
}

/**
 * Keywords for the section's panel, from the page's language to the other. Words the owner's text already uses come
 * first (from this section's list and the catalog glossary, so a service named Latte offers لاتيه), then the rest of the
 * section's list, up to `limit`.
 */
export function sectionKeywords(section: string, from: PageLanguage, sourceTexts: string[], limit = 24): Keyword[] {
  const text = sourceTexts.join(" \n ");
  const pairs = sectionPairs(section).map(([en, ar]) => (from === "en" ? { term: en, translation: ar } : { term: ar, translation: en }));
  const found: Keyword[] = [];
  const seen = new Set<string>();
  const add = (list: Keyword[], term: string, translation: string, isFound: boolean) => {
    const key = norm(term);
    if (seen.has(key)) return;
    seen.add(key);
    list.push({ term, translation, found: isFound });
  };
  for (const pair of pairs) if (contains(text, pair.term)) add(found, pair.term, pair.translation, true);
  for (const [key, translation] of CATALOG_GLOSSARY) {
    const isEnglish = /[a-z]/.test(key);
    if ((from === "en") !== isEnglish) continue;
    if (contains(text, key)) add(found, from === "en" ? key.replace(/^\p{L}/u, (c) => c.toLocaleUpperCase()) : key, translation, true);
  }
  // longer phrases first among the found words, so "Free delivery" shows before "Free"
  found.sort((a, b) => b.term.length - a.term.length);
  const rest: Keyword[] = [];
  for (const pair of pairs) add(rest, pair.term, pair.translation, false);
  return [...found, ...rest].slice(0, limit);
}

/** A whole field's text when a list holds it exactly (case and spaces ignored); null otherwise. */
export function dictionaryTranslation(section: string, value: string, from: PageLanguage): string | null {
  const wanted = norm(value);
  if (!wanted) return null;
  for (const [en, ar] of sectionPairs(section)) {
    if (from === "en" && norm(en) === wanted) return ar;
    if (from === "ar" && norm(ar) === wanted) return en;
  }
  return null;
}

/**
 * A suggestion for one field: an exact match in the section's list, then the catalog glossary, then the phone's own
 * translator when the browser has it (Chrome's on-device Translator: free and offline, never a paid service). Null when
 * none of them knows the text; the owner then writes it, helped by the keywords.
 */
export async function suggestTranslation(section: string, value: string, from: PageLanguage): Promise<string | null> {
  if (!value.trim()) return null;
  return dictionaryTranslation(section, value, from) ?? await suggestCatalogTranslation(value, from);
}

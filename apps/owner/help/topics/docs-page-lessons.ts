// Guest page documents that have a live lesson: the steps are the lesson's own. Only the search words are written here.
import type { HelpDoc, Need, Topic, Words } from "../types";
import { lessonDoc, tipped } from "./from-lesson";
import { CART } from "./needs";
import * as details from "./page-details";
import * as lists from "./page-lists";
import * as whole from "./page-look";
import * as orders from "./page-orders";

const doc = (lesson: Topic, job: Words, words: Words, need?: Need): HelpDoc => lessonDoc(lesson, "pages", words, need, { job });

const messages = doc(details.pageButtonMessages, { en: "change the WhatsApp messages", ar: "أغيّر رسائل واتساب" },
  { en: "whatsapp message text order button book now booking reserve call link", ar: "واتساب واتس رسالة الطلب زر زرار احجز حجز اتصال لينك كلام" }, CART);

const orderTypes = doc(orders.orderTypes, { en: "offer delivery or pickup", ar: "أشغّل التوصيل أو الاستلام" },
  { en: "delivery pickup takeaway on site dine in table order type", ar: "توصيل دليفري استلام تيك اواي في المكان صالة طاولة نوع الطلب" }, CART);

const orderCharges = tipped(doc(orders.orderCharges, { en: "set delivery fee, tax or currency", ar: "أحدد التوصيل أو الضريبة أو العملة" },
  { en: "currency tax vat service charge delivery fee money offers checkout free delivery discount", ar: "عملة العملة جنيه ضريبة قيمة مضافة خدمة رسوم التوصيل دليفري فلوس عروض خصم" }, CART), [
  { en: "Each money screen shows the bill of a 100 order, so you can check it before you publish.", ar: "كل شاشة أسعار تعرض فاتورة طلب بقيمة 100، لتراجعها قبل النشر." },
  { en: "On Ordering, Offers at checkout adds offers such as free delivery or a percent off above a minimum order.", ar: "في «الطلب»، تضيف «العروض عند الطلب» عروضًا مثل التوصيل المجاني أو خصم فوق حد أدنى للطلب." },
  { en: "Delivery price shows only when Delivery is on.", ar: "يظهر «سعر التوصيل» فقط عند تشغيل «التوصيل».", need: { setting: "delivery" } },
]);

const checkoutOffer = tipped(doc(orders.checkoutOffer, { en: "give money off big orders", ar: "أعمل خصمًا على الطلبات" },
  { en: "offer discount checkout order money off free delivery percent minimum coupon", ar: "عرض عروض خصم تخفيض الطلب عند الدفع توصيل مجاني نسبة حد ادني" }, CART), [
  { en: "New offer also gives Free delivery, Free or cheaper items, or Make your own.", ar: "ومن «عرض جديد» أيضًا: «توصيل مجاني»، أو «منتجات مجانية أو أرخص»، أو «اصنع عرضك»." },
]);

export const pageLessonDocs: HelpDoc[] = [
  orderTypes,
  orderCharges,
  checkoutOffer,
  doc(details.pageNews, { en: "write today's news", ar: "أكتب خبر اليوم" },
    { en: "today news announcement notice update message banner", ar: "خبر اليوم اخبار أخبار اعلان إعلان تنبيه رسالة" }),
  doc(details.pageAbout, { en: "write about my business", ar: "أكتب نبذة عن نشاطي" },
    { en: "about us story description bio who we are", ar: "نبذة عنا من نحن وصف قصة المكان" }),
  doc(details.pageName, { en: "change my business name or area", ar: "أغيّر اسم النشاط أو المكان" },
    { en: "page name title location area address shop cafe rename", ar: "اسم الاسم المحل الكافيه المكان المنطقة العنوان اسم الصفحة" }),
  doc(details.pageLogo, { en: "change my logo", ar: "أغيّر اللوجو" }, { en: "logo brand picture photo image", ar: "لوجو اللوجو شعار صورة" }),
  doc(details.pageCover, { en: "change the cover photo", ar: "أغيّر صورة الغلاف" },
    { en: "cover header background banner photo picture image", ar: "غلاف الغلاف كفر خلفية صورة كبيرة" }),
  doc(details.pageHours, { en: "change my opening hours", ar: "أغيّر مواعيد العمل" },
    { en: "opening hours times open close schedule week friday", ar: "مواعيد المواعيد ساعات العمل بنفتح بنقفل الجمعة" }),
  doc(details.pageSpecialDay, { en: "close today or set special hours", ar: "أغلق اليوم أو أضع مواعيد خاصة" },
    { en: "closed today holiday eid ramadan special date day off hours", ar: "مغلق مقفول قافلين اجازة أجازة عيد رمضان النهارده يوم خاص" }),
  doc(details.pageContact, { en: "change my phone or WhatsApp number", ar: "أغيّر رقم الهاتف أو واتساب" },
    { en: "phone number whatsapp whats app call contact buttons mobile", ar: "تليفون تلفون موبايل رقم الرقم واتساب واتس اتصال تواصل" }),
  doc(details.pageLinks, { en: "add a map, reviews or social link", ar: "أضيف رابط الخريطة أو التقييمات أو التواصل" },
    { en: "directions map location google maps reviews rating stars link instagram facebook tiktok social", ar: "اتجاهات خريطة اللوكيشن لوكيشن جوجل تقييم التقييمات ريفيو لينك رابط انستجرام انستا فيسبوك تيك توك سوشيال" }),
  doc(lists.pageGallery, { en: "add gallery photos", ar: "أضيف صور للمعرض" },
    { en: "gallery photo picture image upload add", ar: "معرض المعرض صور صورة ارفع أضيف ضيف" }),
  doc(lists.pageService, { en: "add a service", ar: "أضيف خدمة" }, { en: "service services card cards add", ar: "خدمة الخدمات خدمات كارت كروت أضيف ضيف" }),
  doc(lists.pageReview, { en: "add a customer review", ar: "أضيف تقييم عميل" },
    { en: "review testimonial rating stars customer said add", ar: "تقييم التقييمات رأي اراء آراء العملاء نجوم ريفيو أضيف ضيف" }),
  doc(lists.pageQuestion, { en: "add a common question", ar: "أضيف سؤال شائع" },
    { en: "faq common questions answer add", ar: "سؤال أسئلة اسئلة شائعة جواب اجابة" }),
  doc(details.pagePayments, { en: "add a way to pay", ar: "أضيف طريقة دفع" },
    { en: "payment methods pay cash visa card instapay vodafone cash", ar: "دفع الدفع كاش فيزا انستاباي فودافون كاش طرق" }),
  doc(lists.pageBranch, { en: "add a location", ar: "أضيف فرع" }, { en: "branch branches location locations second shop address", ar: "فرع الفرع فروع عنوان محل تاني" }),
  doc(details.pageButtonTexts, { en: "change the words on buttons and titles", ar: "أغيّر كلمات الأزرار والعناوين" },
    { en: "button text title heading words labels rename", ar: "كلام نص نصوص زرار أزرار عنوان عناوين" }),
  { ...messages, steps: messages.steps.map((step, index) => (index === 2 ? { ...step, tips: [
    { en: "Under Book now on services, choose where the Book now button sends guests: WhatsApp, a call, SMS, email or a booking link. Each service can change this in its own card.", ar: "تحت «زر الحجز في الخدمات»، اختر إلى أين يذهب العميل: واتساب أو مكالمة أو رسالة أو بريد أو رابط حجز. ويمكن تغيير ذلك لكل خدمة من بطاقتها." },
    { en: "In the Book now message, tap a word under the box to add your business name or the service the guest picked.", ar: "في رسالة الحجز، اضغط على كلمة تحت الخانة لإضافة اسم نشاطك أو الخدمة التي اختارها العميل." },
  ] } : step)), id: "whatsapp-messages" },
  doc(whole.pageMoveSection, { en: "move or hide a part of my page", ar: "أنقل أو أخفي جزءًا من صفحتي" },
    { en: "hide show reorder order move up down section remove part", ar: "اخفاء إخفاء اخفي اظهار ترتيب رتب حرك فوق تحت شيل قسم جزء" }),
  doc(whole.pageStyle, { en: "choose how my page looks", ar: "أختار شكل صفحتي" },
    { en: "style template design theme look colors", ar: "شكل الشكل قالب تصميم ستايل ألوان" }, { owner: true }),
  doc(whole.pageGuestView, { en: "see my page as a guest", ar: "أرى صفحتي كما يراها العميل" },
    { en: "preview view guest customer see check", ar: "معاينة عرض العميل أشوف شوف أرى الصفحة" }),
  doc(whole.pagePublish, { en: "publish my page", ar: "أنشر صفحتي" },
    { en: "publish online live guests see changes not showing", ar: "نشر انشر التعديلات مش ظاهرة العملاء مش شايفين" }),
  doc(whole.pageDeletePhoto, { en: "delete a photo", ar: "أحذف صورة" },
    { en: "delete remove photo picture image media library unused", ar: "مسح امسح حذف شيل صورة صور الوسائط المكتبة" }),
];

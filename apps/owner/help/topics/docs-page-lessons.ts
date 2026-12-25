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
  { en: "The window shows the total of a 100 order for each order type, so you can check it before you publish.", ar: "الشباك بيعرض إجمالي طلب بـ ١٠٠ لكل نوع طلب، عشان تراجعه قبل النشر." },
  { en: "Under the charges, Offers at checkout adds offers such as free delivery or a percent off above a minimum order.", ar: "تحت الرسوم، «عروض الطلب» بتضيف عروض زي التوصيل المجاني أو خصم فوق حد أدنى للطلب." },
  { en: "The delivery fee box shows only when Delivery is on.", ar: "خانة رسوم التوصيل بتظهر بس لما «توصيل» يكون شغال.", need: { setting: "delivery" } },
]);

export const pageLessonDocs: HelpDoc[] = [
  orderTypes,
  orderCharges,
  doc(details.pageName, { en: "change my business name or area", ar: "أغيّر اسم النشاط أو المكان" },
    { en: "page name title location area address shop cafe rename", ar: "اسم الاسم المحل الكافيه المكان المنطقة العنوان اسم الصفحة" }),
  doc(details.pageLogo, { en: "change my logo", ar: "أغيّر اللوجو" }, { en: "logo brand picture photo image", ar: "لوجو اللوجو شعار صورة" }),
  doc(details.pageCover, { en: "change the cover photo", ar: "أغيّر صورة الغلاف" },
    { en: "cover header background banner photo picture image", ar: "غلاف الغلاف كفر خلفية صورة كبيرة" }),
  doc(details.pageHours, { en: "change my opening hours", ar: "أغيّر مواعيد العمل" },
    { en: "opening hours times open close schedule week friday", ar: "مواعيد المواعيد ساعات العمل بنفتح بنقفل الجمعة" }),
  doc(details.pageSpecialDay, { en: "close today or set special hours", ar: "أقفل النهارده أو أحط مواعيد خاصة" },
    { en: "closed today holiday eid ramadan special date day off hours", ar: "مغلق مقفول قافلين اجازة أجازة عيد رمضان النهارده يوم خاص" }),
  doc(details.pageContact, { en: "change my phone or WhatsApp number", ar: "أغيّر رقم التليفون أو الواتساب" },
    { en: "phone number whatsapp whats app call contact buttons mobile", ar: "تليفون تلفون موبايل رقم الرقم واتساب واتس اتصال تواصل" }),
  doc(details.pageLinks, { en: "add my directions or reviews link", ar: "أضيف لينك الاتجاهات أو التقييمات" },
    { en: "directions map location google maps reviews rating stars link", ar: "اتجاهات خريطة اللوكيشن لوكيشن جوجل تقييم التقييمات ريفيو لينك رابط" }),
  doc(lists.pageGallery, { en: "add gallery photos", ar: "أضيف صور للمعرض" },
    { en: "gallery photo picture image upload add", ar: "معرض المعرض صور صورة ارفع أضيف ضيف" }),
  doc(lists.pageService, { en: "add a service", ar: "أضيف خدمة" }, { en: "service services card cards add", ar: "خدمة الخدمات خدمات كارت كروت أضيف ضيف" }),
  doc(lists.pageQuestion, { en: "add a common question", ar: "أضيف سؤال شائع" },
    { en: "faq common questions answer add", ar: "سؤال أسئلة اسئلة شائعة جواب اجابة" }),
  doc(details.pagePayments, { en: "choose how guests can pay", ar: "أحدد طرق الدفع" },
    { en: "payment methods pay cash visa card instapay vodafone cash", ar: "دفع الدفع كاش فيزا انستاباي فودافون كاش طرق" }),
  doc(lists.pageBranch, { en: "add a location", ar: "أضيف فرع" }, { en: "branch branches location locations second shop address", ar: "فرع الفرع فروع عنوان محل تاني" }),
  doc(details.pageButtonTexts, { en: "change the words on buttons and titles", ar: "أغيّر الكلام اللي على الأزرار والعناوين" },
    { en: "button text title heading words labels rename", ar: "كلام نص نصوص زرار أزرار عنوان عناوين" }),
  { ...messages, steps: messages.steps.map((step, index) => (index === 2 ? { ...step, tips: [
    { en: "Under Book now on services, choose where the Book now button sends guests: WhatsApp, a call, SMS, email or a booking link. Each service can change this in its own card.", ar: "تحت «زر الحجز في الخدمات»، اختار زرار الحجز يودي العميل فين: واتساب أو مكالمة أو رسالة أو إيميل أو لينك حجز. وكل خدمة تقدر تغيره من الكارت بتاعها." },
    { en: "In the Book now message, tap a word under the box to add your business name or the service the guest picked.", ar: "في رسالة الحجز، دوس على كلمة تحت الخانة عشان تضيف اسم نشاطك أو الخدمة اللي العميل اختارها." },
  ] } : step)), id: "whatsapp-messages" },
  doc(whole.pageMoveSection, { en: "move or hide a part of my page", ar: "أحرّك أو أخفي جزء من صفحتي" },
    { en: "hide show reorder order move up down section remove part", ar: "اخفاء إخفاء اخفي اظهار ترتيب رتب حرك فوق تحت شيل قسم جزء" }),
  doc(whole.pageStyle, { en: "choose how my page looks", ar: "أختار شكل صفحتي" },
    { en: "style template design theme look colors", ar: "شكل الشكل قالب تصميم ستايل ألوان" }, { owner: true }),
  doc(whole.pageGuestView, { en: "see my page as a guest", ar: "أشوف صفحتي زي العميل" },
    { en: "preview view guest customer see check", ar: "معاينة عرض العميل أشوف شوف الصفحة" }),
  doc(whole.pagePublish, { en: "publish my page", ar: "أنشر صفحتي" },
    { en: "publish online live guests see changes not showing", ar: "نشر انشر التعديلات مش ظاهرة العملاء مش شايفين" }),
  doc(whole.pageDeletePhoto, { en: "delete a photo", ar: "أمسح صورة" },
    { en: "delete remove photo picture image media library unused", ar: "مسح امسح حذف شيل صورة صور الوسائط المكتبة" }),
];

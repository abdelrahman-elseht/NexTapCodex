// Common questions: a short answer each.
import type { HelpDoc } from "../types";
import { ORDERS, STAMPS } from "./needs";

export const questionDocs: HelpDoc[] = [
  {
    id: "old-price", screen: "catalog", need: { feature: "catalog" }, steps: [],
    title: { en: "Why do guests still see the old price?", ar: "ليه العملاء لسه شايفين السعر القديم؟" },
    words: { en: "old price not changed publish update", ar: "سعر قديم متغيرش نشر تحديث زباين ضيوف" },
    answer: [
      { en: "A saved change is for you only until you publish it.", ar: "التعديل المحفوظ ليك انت بس لحد ما تنشره." },
      { en: "For products, tap Publish changes at the bottom of Products.", ar: "للمنتجات، دوس «نشر التغييرات» تحت في «المنتجات».", need: { feature: "catalog" } },
      { en: "For your page, tap Publish in Pages.", ar: "لصفحتك، دوس «نشر» في «الصفحات»." },
    ],
  },
  {
    id: "old-page", screen: "pages", steps: [],
    title: { en: "Why do guests still see the old page?", ar: "ليه العملاء لسه شايفين الصفحة القديمة؟" },
    words: { en: "old page not changed publish update", ar: "صفحة قديمة متغيرتش نشر تحديث زباين ضيوف" },
    answer: [
      { en: "A saved change is for you only until you publish it.", ar: "التعديل المحفوظ ليك انت بس لحد ما تنشره." },
      { en: "For your page, tap Publish in Pages.", ar: "لصفحتك، دوس «نشر» في «الصفحات»." },
    ],
  },
  {
    id: "cashier-prices", screen: "orders", need: ORDERS, steps: [],
    title: { en: "Can a cashier change prices?", ar: "الكاشير يقدر يغيّر الأسعار؟" },
    words: { en: "cashier price permission menu offers", ar: "كاشير سعر صلاحية المنيو العروض" },
    answer: [
      { en: "No. In cashier mode the menu, offers and publishing stay hidden until a manager's PIN is entered.", ar: "لأ. في وضع الكاشير المنيو والعروض والنشر مخفيين لحد ما يتكتب رقم المدير." },
      { en: "Only orders and stamps show there.", ar: "هناك بيظهر الطلبات والأختام بس.", need: STAMPS },
    ],
  },
  {
    id: "no-ring", screen: "orders", need: ORDERS, steps: [],
    title: { en: "Why did the phone not ring?", ar: "ليه الموبايل مرنّش؟" },
    words: { en: "no ring sound notification missed order silent", ar: "مرنش مفيش صوت اشعار مجاش طلب فات ساكت" },
    answer: [
      { en: "Keep the app open on screen with counter mode on. Closed or locked, the phone gets one normal notification.", ar: "سيب التطبيق مفتوح و«وضع الكاونتر» شغال. لو مقفول، بيوصلك إشعار عادي مرة واحدة." },
      { en: "Turn the volume up, and tap the screen once after opening the app.", ar: "علّي الصوت، ودوس على الشاشة مرة بعد ما تفتح التطبيق." },
      { en: "No notification at all? In Pager devices, check this phone is connected and tap Send test ring.", ar: "مفيش إشعار خالص؟ من «أجهزة الاستدعاء» اتأكد إن الموبايل متوصل ودوس «إرسال جرس تجريبي»." },
    ],
  },
  {
    id: "order-waiting", screen: "orders", need: ORDERS, steps: [], counter: {}, related: "no-ring",
    title: { en: "What if an order rings no phone?", ar: "لو الطلب مرنّش على أي موبايل؟" },
    words: { en: "orders are waiting window no phone rang missed alert unanswered", ar: "طلبات في الانتظار نافذة شاشة مرنش مجاش تنبيه طلب فات محدش رد" },
    answer: [
      { en: "The app shows a window: how many orders are waiting and why nothing rang. Tap See the orders.", ar: "التطبيق بيظهر نافذة: كام طلب في الانتظار وليه مفيش موبايل رن. دوس «عرض الطلبات»." },
      { en: "The cashier phone shows it first. The owner sees it after 3 minutes with no answer, or at once with no cashier phone.", ar: "بتظهر على موبايل الكاشير الأول. المالك بيشوفها بعد ٣ دقايق من غير رد، أو على طول لو مفيش موبايل كاشير." },
      { en: "It shows only while the app is open on screen, so keep it open at the counter.", ar: "مش بتظهر غير والتطبيق مفتوح على الشاشة، فسيبه مفتوح على الكاونتر." },
      { en: "Then turn on alerts, or connect a phone, so the next order rings.", ar: "وبعدين شغّل التنبيهات أو وصّل موبايل، عشان الطلب الجاي يرن." },
    ],
  },
  {
    id: "no-stamp", screen: "loyalty", need: STAMPS, steps: [],
    title: { en: "Why did the guest get no stamp?", ar: "ليه العميل مخدش ختم؟" },
    words: { en: "no stamp missing loyalty card minimum wait", ar: "مفيش ختم مخدش ولاء كارت حد ادني انتظار زبون ضيف" },
    answer: [
      { en: "A stamp needs the guest's WhatsApp number, and one order gets one stamp.", ar: "الختم محتاج رقم واتساب العميل، وكل طلب ليه ختم واحد." },
      { en: "The order may be under your minimum, or too soon after the last stamp on that card. The screen says why.", ar: "ممكن الطلب أقل من الحد الأدنى، أو قريب من آخر ختم على نفس الكارت. الشاشة بتقولك السبب." },
    ],
  },
  {
    id: "missing-item", screen: "catalog", need: { feature: "catalog" }, steps: [],
    title: { en: "Why is an item missing from the menu?", ar: "ليه صنف مش ظاهر في المنيو؟" },
    words: { en: "item product missing hidden not showing category", ar: "صنف منتج مش ظاهر مخفي اختفي فئة قسم" },
    answer: [
      { en: "Check it is in a category and Hidden from customers is not ticked.", ar: "اتأكد إنه جوه فئة ومش متعلّم عليه إنه مخفي عن العملاء." },
      { en: "Then tap Publish changes.", ar: "وبعدين دوس «نشر التغييرات»." },
    ],
  },
  {
    id: "old-orders", screen: "orders", need: ORDERS, steps: [],
    title: { en: "Where did my old orders go?", ar: "الطلبات القديمة راحت فين؟" },
    words: { en: "old orders missing lost history", ar: "طلبات قديمة اختفت ضاعت السجل" },
    answer: [{ en: "Orders are kept only on the phone that received them, for 60 days. NexTap keeps no copy, so download the CSV regularly.", ar: "الطلبات محفوظة على الموبايل اللي استقبلها بس، لمدة ٦٠ يوم. NexTap مش بيحتفظ بنسخة، فنزّل ملف CSV باستمرار." }],
  },
  {
    id: "missing-button", screen: "overview", steps: [],
    title: { en: "Why is a button not there?", ar: "ليه فيه زرار مش موجود؟" },
    words: { en: "button missing locked not allowed permission plan screen", ar: "زرار مش موجود مقفول مش مسموح صلاحية باقة خطة شاشة" },
    answer: [
      { en: "Some things come with a higher plan. Plan & usage shows what yours includes.", ar: "فيه حاجات في باقة أعلى. «الخطة والاستخدام» بتعرض باقتك فيها إيه." },
      { en: "A team member sees only what the owner allowed in People & access.", ar: "عضو الفريق بيشوف اللي المالك سمح بيه بس من «الأشخاص والصلاحيات»." },
    ],
  },
];

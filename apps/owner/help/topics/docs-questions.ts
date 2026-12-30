// Common questions: a short answer each.
import type { HelpDoc } from "../types";
import { ORDERS, STAMPS } from "./needs";

export const questionDocs: HelpDoc[] = [
  {
    id: "old-price", screen: "catalog", need: { feature: "catalog" }, steps: [],
    title: { en: "Why do customers still see the old price?", ar: "لماذا لا يزال العملاء يرون السعر القديم؟" },
    words: { en: "old price not changed publish update", ar: "سعر قديم متغيرش نشر تحديث زباين ضيوف" },
    answer: [
      { en: "A saved change is for you only until you publish it.", ar: "التعديل المحفوظ يظهر لك فقط حتى تنشره." },
      { en: "For products, tap Publish changes at the bottom of Products.", ar: "للمنتجات، اضغط «نشر التغييرات» بأسفل «المنتجات».", need: { feature: "catalog" } },
      { en: "For your page, tap Publish in Your page.", ar: "لصفحتك، اضغط «نشر» في «صفحتك»." },
    ],
  },
  {
    id: "old-page", screen: "pages", steps: [],
    title: { en: "Why do customers still see the old page?", ar: "لماذا لا يزال العملاء يرون الصفحة القديمة؟" },
    words: { en: "old page not changed publish update", ar: "صفحة قديمة متغيرتش نشر تحديث زباين ضيوف" },
    answer: [
      { en: "A saved change is for you only until you publish it.", ar: "التعديل المحفوظ يظهر لك فقط حتى تنشره." },
      { en: "For your page, tap Publish in Your page.", ar: "لصفحتك، اضغط «نشر» في «صفحتك»." },
    ],
  },
  {
    id: "cashier-prices", screen: "orders", need: ORDERS, steps: [],
    title: { en: "Can a cashier change prices?", ar: "هل يستطيع الكاشير تغيير الأسعار؟" },
    words: { en: "cashier price permission menu offers", ar: "كاشير سعر صلاحية المنيو العروض" },
    answer: [
      { en: "No. The menu, prices, offers and publishing stay hidden until a manager's PIN is typed.", ar: "لا. تبقى المنيو والأسعار والعروض والنشر مخفية حتى يُدخل المدير رقمه السري." },
      { en: "The cashier sees orders, and can mark an item sold out for today.", ar: "يرى الكاشير الطلبات، ويمكنه تعليم صنف بأنه نفد اليوم." },
      { en: "They can also give stamps.", ar: "ويمكنه أيضًا إضافة الأختام.", need: STAMPS },
    ],
  },
  {
    id: "no-ring", screen: "orders", need: ORDERS, steps: [],
    title: { en: "Why did the phone not ring?", ar: "لماذا لم يرن الهاتف؟" },
    words: { en: "no ring sound notification missed order silent", ar: "مرنش مفيش صوت اشعار مجاش طلب فات ساكت" },
    answer: [
      { en: "Keep the app open on screen with counter mode on. Closed or locked, the phone gets one normal notification.", ar: "اترك التطبيق مفتوحًا على الشاشة مع تشغيل «وضع الكاونتر». وإذا كان مغلقًا أو الهاتف مقفلًا، يصلك إشعار عادي مرة واحدة." },
      { en: "Turn the volume up, and tap the screen once after opening the app.", ar: "ارفع الصوت، واضغط على الشاشة مرة بعد فتح التطبيق." },
      { en: "No notification at all? In Pager devices, check this phone is connected and tap Send a test ring.", ar: "لا يصلك أي إشعار؟ في «أجهزة الاستدعاء» تأكد أن الهاتف مربوط، واضغط «إرسال جرس تجريبي»." },
    ],
  },
  {
    id: "order-waiting", screen: "orders", need: ORDERS, steps: [], counter: {}, related: "no-ring",
    title: { en: "What if an order rings no phone?", ar: "ماذا لو لم يرن أي هاتف للطلب؟" },
    words: { en: "orders are waiting window no phone rang missed alert unanswered", ar: "طلبات في الانتظار نافذة شاشة مرنش مجاش تنبيه طلب فات محدش رد" },
    answer: [
      { en: "The app shows a window: how many orders are waiting and why nothing rang. Tap See the orders.", ar: "يعرض التطبيق نافذة: كم طلبًا ينتظر، ولماذا لم يرن أي هاتف. اضغط «عرض الطلبات»." },
      { en: "The cashier phone shows it first. The owner sees it after 3 minutes with no answer, or at once with no cashier phone.", ar: "تظهر على هاتف الكاشير أولًا. ويراها المالك بعد 3 دقائق دون رد، أو فورًا إذا لم يوجد هاتف كاشير." },
      { en: "It shows only while the app is open on screen, so keep it open at the counter.", ar: "لا تظهر إلا والتطبيق مفتوح على الشاشة، فاتركه مفتوحًا على الكاونتر." },
      { en: "So the next order rings: tap Turn on alerts on the cashier phone, or Connect this phone on the owner’s phone.", ar: "ليرن الطلب القادم: اضغط «تشغيل التنبيهات» على هاتف الكاشير، أو «ربط هذا الهاتف» على هاتف المالك." },
    ],
  },
  {
    id: "no-stamp", screen: "loyalty", need: STAMPS, steps: [],
    title: { en: "Why did the customer get no stamp?", ar: "لماذا لم يحصل العميل على ختم؟" },
    words: { en: "no stamp missing loyalty card minimum wait", ar: "مفيش ختم مخدش ولاء كارت حد ادني انتظار زبون ضيف" },
    answer: [
      { en: "A stamp needs the customer's phone number, and one order gets one stamp.", ar: "يحتاج الختم إلى رقم هاتف العميل، ولكل طلب ختم واحد." },
      { en: "The order may be under your minimum, or too soon after the last stamp on that card. The screen says why.", ar: "ربما الطلب أقل من الحد الأدنى، أو قريب جدًا من آخر ختم على البطاقة نفسها. الشاشة توضح السبب." },
    ],
  },
  {
    id: "missing-item", screen: "catalog", need: { feature: "catalog" }, steps: [],
    title: { en: "Why is an item missing from the menu?", ar: "لماذا لا يظهر صنف في المنيو؟" },
    words: { en: "item product missing hidden not showing category", ar: "صنف منتج مش ظاهر مخفي اختفي فئة قسم" },
    answer: [
      { en: "Check it is in a category and Hidden from customers is off.", ar: "تأكد أنه داخل فئة، وأن «مخفي عن العملاء» غير مشغّل." },
      { en: "Then tap Publish changes.", ar: "ثم اضغط «نشر التغييرات»." },
    ],
  },
  {
    id: "old-orders", screen: "orders", need: ORDERS, steps: [],
    title: { en: "Where did my old orders go?", ar: "أين ذهبت الطلبات القديمة؟" },
    words: { en: "old orders missing lost history", ar: "طلبات قديمة اختفت ضاعت السجل" },
    answer: [
      { en: "With Pro, open Orders and tap 45 days: the list keeps the last 45 days only. Without Pro it shows the last 7 days.", ar: "مع Pro، افتح «الطلبات» واضغط «45 يومًا»: تحتفظ القائمة بآخر 45 يومًا فقط. وبدون Pro تعرض آخر 7 أيام." },
      { en: "For the money of older days, with Pro, tap Sales, then All.", ar: "لمبالغ الأيام الأقدم، مع Pro، اضغط «المبيعات»، ثم «كل المدة»." },
    ],
  },
  {
    id: "missing-button", screen: "overview", steps: [],
    title: { en: "Why is a button not there?", ar: "لماذا لا يظهر زر؟" },
    words: { en: "button missing locked not allowed permission plan screen", ar: "زرار مش موجود مقفول مش مسموح صلاحية باقة خطة شاشة" },
    answer: [
      { en: "Some things come with a higher plan or with Pro. Plan & usage shows what yours includes.", ar: "بعض الأشياء في باقة أعلى أو مع Pro. تعرض «الخطة والاستخدام» ما في باقتك." },
      { en: "A team member sees only what the owner allowed in People & access.", ar: "يرى عضو الفريق ما سمح به المالك فقط من «الأشخاص والصلاحيات»." },
    ],
  },
];

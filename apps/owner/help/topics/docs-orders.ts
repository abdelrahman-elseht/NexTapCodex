// Orders, the cashier phone and loyalty stamps. Facts follow screens/pager-devices.tsx, order-page.tsx, order-made.tsx,
// screens/counter/, loyalty.tsx, counter-ring/copy.ts and order-history/.
import type { HelpDoc } from "../types";
import { cashierDocs, cashiersDoc, pagerDoc, ringDoc, tableDoc, waiterLinkDoc } from "./docs-cashiers";
import { cancelOrderDoc, counterPhoneDocs, counterSoldOutDoc, counterStampDocs, fakeOrderDoc } from "./docs-counter";
import { loyaltyDocs, loyaltySetupDoc } from "./docs-loyalty";
import { ORDERS, STAMPS } from "./needs";

export const orderDocs: HelpDoc[] = [
  {
    id: "pin", screen: "orders", need: ORDERS, counter: {},
    title: { en: "Cashier mode and your PIN", ar: "وضع الكاشير ورقمك السري" },
    words: { en: "pin password sign in login locked wrong cashier mode forgot", ar: "رقم سري باسورد دخول مقفول غلط وضع الكاشير نسيت" },
    steps: [
      { title: { en: "On the counter phone, tap your name", ar: "على موبايل الكاشير، دوس على اسمك" } },
      {
        title: { en: "Type your 4 to 6 digit PIN", ar: "اكتب رقمك السري من ٤ لـ ٦ أرقام" },
        careful: [
          { en: "Never tell anyone your PIN.", ar: "متقولش رقمك السري لحد." },
          { en: "Stamps are counted under your name.", ar: "الأختام بتتحسب باسمك.", need: STAMPS },
          { en: "After many wrong PINs the name locks for a while. Ask the owner for a new PIN.", ar: "بعد محاولات غلط كتير الاسم بيتقفل شوية. اطلب من المالك رقم جديد." },
        ],
      },
      {
        title: { en: "The menu and offers are hidden", ar: "المنيو والعروض مخفيين" },
        tips: [{ en: "Only orders and stamps show.", ar: "بيظهر الطلبات والأختام بس.", need: STAMPS }],
      },
    ],
  },
  {
    id: "new-order", screen: "orders", need: ORDERS, counter: {},
    title: { en: "A new order arrives", ar: "طلب جديد وصل" },
    words: { en: "order new confirm ignore fake cashier guest table delivery", ar: "طلب اوردر جديد تأكيد تجاهل وهمي كاشير عميل زبون ضيف طاولة ترابيزة توصيل" },
    steps: [
      { title: { en: "The phone rings or shows a notification", ar: "الموبايل بيرن أو بيظهر إشعار" }, line: { en: "A waiter's alerts follow their tables.", ar: "تنبيهات الويتر على حسب طاولاته." } },
      {
        title: { en: "Tap it", ar: "دوس عليه" },
        line: { en: "The order opens with each item on its own line.", ar: "الطلب بيتفتح وكل صنف في سطر." },
        tips: [{ en: "Delivery orders show the address and the guest's number, with WhatsApp and Call buttons.", ar: "طلبات التوصيل بتعرض العنوان ورقم العميل، وأزرار «واتساب» و«اتصال».", need: { setting: "delivery" } }],
      },
      {
        title: { en: "Tap Confirm order", ar: "دوس «تأكيد الطلب»" },
        line: { en: "On your phone the order stays open, with the bar at Making.", ar: "على موبايلك الطلب بيفضل مفتوح والشريط على «قيد التحضير»." },
        careful: [{ en: "Tap Ignore only for a fake order: the guest's page then says it was not accepted, and it is not counted in your sales.", ar: "«تجاهل» للطلب الوهمي بس: صفحة العميل هتقول إن الطلب متقبلش، ومش هيتحسب في المبيعات." },
          { en: "On the cashier phone, Undo at the bottom works for 5 seconds after Confirm or Ignore.", ar: "على موبايل الكاشير، «تراجع» تحت متاح لمدة ٥ ثواني بعد التأكيد أو التجاهل." }],
      },
      { title: { en: "Prepare the order", ar: "جهّز الطلب" } },
    ],
  },
  fakeOrderDoc,
  ringDoc,
  {
    id: "ready", screen: "orders", need: ORDERS, counter: {},
    title: { en: "Tell the guest the order is ready", ar: "قول للعميل إن طلبه جاهز" },
    words: { en: "ready done notify guest cancel order whatsapp collect", ar: "جاهز خلص نبلغ العميل الزبون الضيف الغاء الطلب كانسل واتساب استلام" },
    steps: [
      {
        title: { en: "Find the order under Being made, or open it", ar: "هات الطلب من «قيد التحضير»، أو افتحه" },
        line: { en: "On the cashier phone it is in the Making tab.", ar: "على موبايل الكاشير هتلاقيه في تبويب «قيد التحضير»." },
      },
      {
        title: { en: "Tap Ready, tell the guest", ar: "دوس «جاهز، نبّه العميل»" },
        line: { en: "Their phone rings if the page is open. On the cashier phone the button reads Ready, tell the customer. On your phone, Close then takes you back to your orders.", ar: "موبايل العميل بيرن لو صفحته مفتوحة. على موبايل الكاشير الزرار «جاهز، أخبر العميل». على موبايلك «إغلاق» بيرجعك للطلبات." },
        careful: [
          { en: "To cancel an order you confirmed, open it and tap Cancel order. Orders can be cancelled for 24 hours.", ar: "عشان تلغي طلب أكدته، افتحه ودوس «إلغاء الطلب». الإلغاء متاح لمدة ٢٤ ساعة." },
          { en: "Cancelling also takes back the order's stamp.", ar: "الإلغاء بيسحب ختم الطلب كمان.", need: STAMPS },
        ],
        tips: [
          { en: "The guest sees the minutes left. If no item in the order has a Ready in time, your one time is used (15 minutes unless you change it).", ar: "العميل بيشوف الدقايق الباقية. ولو مفيش صنف في الطلب له «جاهز خلال» بيتحسب وقتك الثابت (١٥ دقيقة لو مغيرتوش)." },
          { en: "To set an item's time, open it in Products and type the minutes in Ready in.", ar: "عشان تحدد وقت صنف، افتحه من المنتجات واكتب الدقايق في «جاهز خلال»." },
        ],
      },
      {
        title: { en: "If the page is closed, the screen says so", ar: "لو الصفحة مقفولة، الشاشة هتقولك" },
        line: { en: "Tap Send \"your order is ready\" on WhatsApp, or call their name.", ar: "دوس «إرسال \"طلبك جاهز\" على واتساب»، أو نادي على اسمه." },
      },
    ],
  },
  cancelOrderDoc,
  {
    id: "stop-orders", screen: "orders", need: ORDERS, counter: {},
    title: { en: "Stop orders for a while", ar: "وقف الطلبات شوية" },
    words: { en: "stop orders pause busy kitchen break turn on again delivery pickup", ar: "وقف الطلبات ايقاف مؤقت زحمة مطبخ راحة شغل تاني توصيل استلام" },
    steps: [
      { title: { en: "Open Home, or Pager devices then Order settings and Stop orders", ar: "افتح «الرئيسية»، أو «أجهزة الاستدعاء» ثم «إعدادات الطلبات» و«إيقاف الطلبات»" }, line: { en: "On the cashier phone, sign in with your PIN, then tap More and Stop orders.", ar: "على موبايل الكاشير، ادخل برقمك السري، وبعدين دوس «المزيد» و«إيقاف الطلبات»." } },
      { title: { en: "Under Taking orders, tap the type to stop", ar: "تحت «استقبال الطلبات»، دوس على النوع اللي هيقف" }, line: { en: "Choose until when. On Pager devices and the cashier phone, tap Stop orders.", ar: "اختار لحد إمتى. في «أجهزة الاستدعاء» وموبايل الكاشير دوس «إيقاف الطلبات»." } },
      { title: { en: "To take orders again, tap that type", ar: "عشان تستقبل الطلبات تاني، دوس على نفس النوع" }, line: { en: "On Pager devices and the cashier phone, tap Turn on beside it.", ar: "في «أجهزة الاستدعاء» وموبايل الكاشير دوس «شغّل» جنبه." } },
    ],
  },
  {
    id: "stamp", screen: "loyalty", need: STAMPS, related: "no-stamp", counter: { stamps: true },
    title: { en: "Give a loyalty stamp", ar: "إدّي ختم ولاء" },
    words: { en: "stamp loyalty card free reward points guest number undo", ar: "ختم اختام ولاء بطاقة كارت هدية مجاني نقط رقم العميل الزبون الضيف الغاء" },
    steps: [
      { title: { en: "Open the order", ar: "افتح الطلب" } },
      {
        title: { en: "Check the WhatsApp number matches the guest's chat", ar: "اتأكد إن رقم واتساب هو نفس رقم شات العميل" },
        line: { en: "No number on a table order? Ask the guest and type it. On your phone, tap Loyalty stamp first.", ar: "طلب طاولة من غير رقم؟ اسأل العميل واكتبه. على موبايلك دوس «ختم الولاء» الأول." },
        tips: [{ en: "On the stamp card only the last 3 digits of the number are shown, to keep it private.", ar: "على كارت الأختام بيظهر آخر ٣ أرقام بس، حفاظًا على خصوصيته." }],
      },
      {
        title: { en: "Tap Confirm order", ar: "دوس «تأكيد الطلب»" },
        line: { en: "It adds the stamp too, and the screen shows how many stamps the guest has.", ar: "بيضيف الختم كمان، والشاشة بتعرض العميل معاه كام ختم." },
        careful: [
          { en: "One order gets one stamp. There is a wait between two stamps on the same card.", ar: "كل طلب ليه ختم واحد. وفيه وقت انتظار بين ختمين على نفس الكارت." },
          { en: "Wrong card? Tap Undo stamp. The order stays confirmed.", ar: "كارت غلط؟ دوس «إلغاء الختم». الطلب بيفضل متأكد." },
          { en: "If no stamp can be given, the order is still confirmed and the screen says why.", ar: "لو الختم مينفعش، الطلب بيتأكد برضه والشاشة بتقولك ليه." },
        ],
      },
    ],
  },
  ...counterStampDocs,
  ...counterPhoneDocs,
  counterSoldOutDoc,
  pagerDoc,
  waiterLinkDoc,
  tableDoc,
  {
    id: "history", screen: "orders", need: ORDERS, related: "old-orders",
    title: { en: "Order history and the CSV file", ar: "سجل الطلبات وملف CSV" },
    words: { en: "history old orders csv excel sheet download report sales", ar: "سجل الطلبات القديمة اكسل شيت تنزيل تحميل تقرير مبيعات" },
    steps: [
      {
        shot: { screen: "overview", ring: "nav.order-history" },
        title: { en: "Open Orders", ar: "افتح «الطلبات»" },
        line: { en: "Pick Today, 7 days, 30 days or All. Tap an order to see everything in it.", ar: "اختار «اليوم» أو «7 أيام» أو «30 يومًا» أو «الكل». دوس على أي طلب تشوف كل تفاصيله." },
        tips: [{ en: "The money counts confirmed orders, delivery fees included. Cancelled and ignored orders are not in it.", ar: "الفلوس بتتحسب من الطلبات المتأكدة، ومعاها رسوم التوصيل. الملغي والمتجاهل مش محسوبين." }],
      },
      {
        title: { en: "Tap Download orders to get them as a file", ar: "دوس «تنزيل الطلبات» تاخدهم في ملف" },
        tips: [{ en: "The list shows the last 45 days. For older orders, keep the files you download.", ar: "القايمة بتعرض آخر 45 يوم. للطلبات الأقدم، احتفظ بالملفات اللي نزّلتها." }],
      },
      { title: { en: "Open the file in Excel or Google Sheets", ar: "افتح الملف في إكسل أو جوجل شيتس" } },
    ],
  },
  {
    id: "sales", screen: "orders", need: ORDERS,
    title: { en: "See what sells and when", ar: "شوف إيه بيتباع وإمتى" },
    words: { en: "sales best sellers busy times items offers lost cancelled regular customers report", ar: "المبيعات الأكثر مبيعا أوقات الزحام الأصناف العروض الملغي العملاء الدائمين تقرير" },
    steps: [
      {
        shot: { screen: "overview", ring: "nav.order-history" },
        title: { en: "Open Order history, then tap Sales", ar: "افتح «سجل الطلبات» ودوس «المبيعات»" },
        line: { en: "Pick the days, then All or one week day.", ar: "اختار الأيام، وبعدين «الكل» أو يوم واحد من الأسبوع." },
        tips: [{ en: "The money counts confirmed orders, delivery fees included.", ar: "الفلوس بتتحسب من الطلبات المتأكدة، ومعاها رسوم التوصيل." }],
      },
      {
        title: { en: "Tap a square in Busy times", ar: "دوس على مربع في «أوقات الزحام»" },
        line: { en: "It shows the orders, the money and what sold then.", ar: "هتشوف الطلبات والفلوس وإيه اتباع وقتها." },
      },
      {
        title: { en: "Tap a row at the bottom for more", ar: "دوس على سطر من اللي تحت للتفاصيل" },
        line: { en: "Items, Offers, Lost orders, How people order, Regular customers and Page presses.", ar: "«الأصناف» و«العروض» و«الطلبات الضائعة» و«طريقة الطلب» و«العملاء الدائمون» و«الضغط على صفحتك»." },
        tips: [{ en: "Regular customers counts orders that came with a phone number.", ar: "«العملاء الدائمون» بيحسب الطلبات اللي جت برقم تليفون." }],
      },
      {
        title: { en: "Tap What to do now at the top", ar: "دوس على «ماذا تفعل الآن» فوق" },
        line: { en: "It shows what could bring more money, the biggest first. A part appears when there are enough orders.", ar: "بيوريك إيه ممكن يزود فلوسك، الأكبر الأول. كل جزء بيظهر لما الطلبات تكفي." },
        tips: [{ en: "Message them opens WhatsApp one person at a time. You press send.", ar: "«أرسل لهم رسالة» بيفتح واتساب لشخص واحد كل مرة. إنت اللي بتدوس إرسال." }],
      },
    ],
  },
  cashiersDoc,
  ...cashierDocs,
  loyaltySetupDoc,
  ...loyaltyDocs,
];

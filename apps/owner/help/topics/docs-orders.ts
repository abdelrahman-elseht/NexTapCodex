// Orders, the cashier phone and loyalty stamps. Facts follow screens/pager-devices.tsx, order-page.tsx, order-made.tsx,
// screens/counter/, loyalty.tsx, counter-ring/copy.ts and order-history/.
import type { HelpDoc } from "../types";
import { cashierDocs, cashiersDoc, pagerDoc, ringDoc, tableDoc, waiterLinkDoc } from "./docs-cashiers";
import { cancelOrderDoc, counterPhoneDocs, counterSoldOutDoc, counterStampDocs, fakeOrderDoc, firstDayDoc, redScreenDoc } from "./docs-counter";
import { loyaltyDocs, loyaltySetupDoc } from "./docs-loyalty";
import { ORDERS, STAMPS } from "./needs";

export const orderDocs: HelpDoc[] = [
  firstDayDoc,
  {
    id: "pin", screen: "orders", need: ORDERS, counter: {},
    title: { en: "Cashier mode and your PIN", ar: "وضع الكاشير ورقمك السري" },
    words: { en: "pin password sign in login locked wrong cashier mode forgot", ar: "رقم سري باسورد دخول مقفول غلط وضع الكاشير نسيت" },
    steps: [
      { title: { en: "On the cashier phone, tap your name", ar: "على هاتف الكاشير، اضغط على اسمك" } },
      {
        title: { en: "Type your 4 to 6 digit PIN", ar: "اكتب رقمك السري من ٤ إلى ٦ أرقام" },
        careful: [
          { en: "Never tell anyone your PIN.", ar: "لا تخبر أحدًا برقمك السري." },
          { en: "Stamps are counted under your name.", ar: "تُحسب الأختام باسمك.", need: STAMPS },
          { en: "After many wrong PINs the name locks for a while. Ask the owner for a new PIN.", ar: "بعد عدة محاولات خاطئة يُقفل الاسم لمدة. اطلب من المالك رقمًا جديدًا." },
        ],
      },
      {
        title: { en: "The menu and offers are hidden", ar: "القائمة والعروض مخفية" },
        tips: [{ en: "Only orders and stamps show.", ar: "تظهر الطلبات والأختام فقط.", need: STAMPS }],
      },
    ],
  },
  {
    id: "new-order", screen: "orders", need: ORDERS, counter: {},
    title: { en: "A new order arrives", ar: "وصول طلب جديد" },
    words: { en: "order new confirm ignore fake cashier guest table delivery", ar: "طلب اوردر جديد تأكيد تجاهل وهمي كاشير عميل زبون ضيف طاولة ترابيزة توصيل" },
    steps: [
      { title: { en: "The phone rings or shows a notification", ar: "يرن الهاتف أو يظهر إشعار" }, line: { en: "A waiter's alerts follow their tables.", ar: "تنبيهات النادل حسب طاولاته." } },
      {
        title: { en: "Open the order", ar: "افتح الطلب" },
        line: { en: "On the cashier phone, the red screen already shows it.", ar: "على هاتف الكاشير، تعرضه الشاشة الحمراء مباشرة." },
        tips: [{ en: "Delivery orders show the address and the customer's number, with WhatsApp and Call buttons.", ar: "طلبات التوصيل تعرض العنوان ورقم العميل، مع زرَّي «واتساب» و«اتصال».", need: { setting: "delivery" } }],
      },
      {
        title: { en: "Tap Confirm order", ar: "اضغط «تأكيد الطلب»" },
        line: { en: "On the red screen it reads Confirm with the table. On your phone the order stays open at Making.", ar: "في الشاشة الحمراء يظهر «تأكيد» مع الطاولة. على هاتفك يبقى الطلب مفتوحًا عند «قيد التحضير»." },
        careful: [{ en: "Tap Ignore only for a fake order: the customer's page then says it was not accepted, and it is not counted in your sales.", ar: "«تجاهل» للطلب الوهمي فقط: ستقول صفحة العميل إن الطلب لم يُقبل، ولن يُحسب في المبيعات." },
          { en: "On the cashier phone, Undo at the bottom works for 5 seconds after Confirm or Ignore.", ar: "على هاتف الكاشير، «تراجع» متاح ٥ ثوانٍ بعد التأكيد أو التجاهل." }],
      },
      { title: { en: "Prepare the order", ar: "جهّز الطلب" } },
    ],
  },
  redScreenDoc,
  fakeOrderDoc,
  ringDoc,
  {
    id: "ready", screen: "orders", need: ORDERS, counter: {},
    title: { en: "Tell the customer the order is ready", ar: "إبلاغ العميل بأن طلبه جاهز" },
    words: { en: "ready done notify guest cancel order whatsapp collect picked up", ar: "جاهز خلص نبلغ العميل الزبون الضيف الغاء الطلب كانسل واتساب استلام" },
    steps: [
      {
        title: { en: "Find the order under Being made, or open it", ar: "ابحث عن الطلب في «قيد التحضير»، أو افتحه" },
        line: { en: "On the cashier phone it is in the Making tab.", ar: "على هاتف الكاشير تجده في تبويب «قيد التحضير»." },
      },
      {
        title: { en: "Tap Ready, tell the guest", ar: "اضغط «جاهز، نبّه العميل»" },
        line: { en: "Their phone rings if the page is open. The cashier's button reads Ready, tell the customer. On your phone, Close takes you back to your orders.", ar: "يرن هاتف العميل إذا كانت صفحته مفتوحة. زر الكاشير «جاهز، أخبر العميل». على هاتفك «إغلاق» يعيدك إلى الطلبات." },
        careful: [
          { en: "To cancel an order you confirmed, open it and tap Cancel order. Orders can be cancelled for 24 hours.", ar: "لإلغاء طلب أكدته، افتحه واضغط «إلغاء الطلب». الإلغاء متاح لمدة ٢٤ ساعة." },
          { en: "Cancelling also takes back the order's stamp.", ar: "الإلغاء يسحب ختم الطلب أيضًا.", need: STAMPS },
        ],
        tips: [
          { en: "The customer sees the minutes left. If no item has a Ready in time, your one time is used (15 minutes unless you change it).", ar: "يرى العميل الدقائق المتبقية. إذا لم يكن لأي صنف «جاهز خلال» يُستخدم وقتك الثابت (١٥ دقيقة ما لم تغيّره)." },
          { en: "To set an item's time, open it in Products and type the minutes in Ready in.", ar: "لتحديد وقت صنف، افتحه من «المنتجات» واكتب الدقائق في «جاهز خلال»." },
        ],
      },
      {
        title: { en: "If the page is closed, the screen says so", ar: "إذا كانت الصفحة مغلقة، تخبرك الشاشة" },
        line: { en: "Tap Send \"your order is ready\" on WhatsApp, or call their name.", ar: "اضغط «إرسال \"طلبك جاهز\" على واتساب»، أو نادِ على اسمه." },
      },
      {
        title: { en: "On the cashier phone, tap Picked up", ar: "على هاتف الكاشير، اضغط «تم الاستلام»" },
        line: { en: "When the customer takes it. The order is in Ready.", ar: "عندما يأخذ العميل طلبه. تجد الطلب في «جاهز»." },
      },
    ],
  },
  cancelOrderDoc,
  {
    id: "stop-orders", screen: "orders", need: ORDERS, counter: {},
    title: { en: "Stop orders for a while", ar: "إيقاف الطلبات مؤقتًا" },
    words: { en: "stop orders pause busy kitchen break turn on again delivery pickup", ar: "وقف الطلبات ايقاف مؤقت زحمة مطبخ راحة شغل تاني توصيل استلام" },
    steps: [
      { title: { en: "Open Home, or Pager devices then Order settings and Stop orders", ar: "افتح «الرئيسية»، أو «أجهزة الاستدعاء» ثم «إعدادات الطلبات» و«إيقاف الطلبات»" }, line: { en: "On the cashier phone, sign in with your PIN, then tap More and Stop orders.", ar: "على هاتف الكاشير، سجّل الدخول برقمك السري، ثم اضغط «المزيد» و«إيقاف الطلبات»." } },
      { title: { en: "Under Taking orders, tap the type to stop", ar: "تحت «استقبال الطلبات»، اضغط على النوع الذي تريد إيقافه" }, line: { en: "Choose until when. On Pager devices and the cashier phone, tap Stop orders.", ar: "اختر حتى متى. في «أجهزة الاستدعاء» وهاتف الكاشير اضغط «إيقاف الطلبات»." } },
      { title: { en: "To take orders again, tap that type", ar: "لاستقبال الطلبات من جديد، اضغط على النوع نفسه" }, line: { en: "On Pager devices and the cashier phone, tap Turn on beside it.", ar: "في «أجهزة الاستدعاء» وهاتف الكاشير اضغط «تشغيل» بجانبه." } },
    ],
  },
  {
    id: "stamp", screen: "loyalty", need: STAMPS, related: "no-stamp", counter: { stamps: true },
    title: { en: "Give a loyalty stamp", ar: "إعطاء ختم ولاء" },
    words: { en: "stamp loyalty card free reward points guest number undo", ar: "ختم اختام ولاء بطاقة كارت هدية مجاني نقط رقم العميل الزبون الضيف الغاء" },
    steps: [
      { title: { en: "Open the order", ar: "افتح الطلب" } },
      {
        title: { en: "Check the WhatsApp number matches the customer's chat", ar: "تأكد أن رقم واتساب هو رقم محادثة العميل" },
        line: { en: "No number on a table order? On your phone, tap Loyalty stamp and type it. On the cashier phone, tap Add a loyalty stamp in Making, after Confirm.", ar: "طلب طاولة بلا رقم؟ على هاتفك اضغط «ختم الولاء» واكتبه. على هاتف الكاشير، اضغط «إضافة ختم ولاء» في «قيد التحضير» بعد التأكيد." },
        tips: [{ en: "On the stamp card only the last 3 digits of the number are shown, to keep it private.", ar: "على بطاقة الأختام تظهر آخر ٣ أرقام فقط، حفاظًا على الخصوصية." }],
      },
      {
        title: { en: "Tap Confirm order", ar: "اضغط «تأكيد الطلب»" },
        line: { en: "With a number on the order, it adds the stamp too.", ar: "إذا كان في الطلب رقم، يضيف الختم أيضًا." },
        careful: [
          { en: "One order gets one stamp. There is a wait between two stamps on the same card.", ar: "لكل طلب ختم واحد، وهناك مدة انتظار بين ختمين للبطاقة نفسها." },
          { en: "Wrong card? Tap Undo stamp. The order stays confirmed.", ar: "بطاقة خاطئة؟ اضغط «إلغاء الختم». يبقى الطلب مؤكدًا." },
          { en: "If no stamp can be given, the order is still confirmed and the screen says why.", ar: "إذا تعذر الختم، يتأكد الطلب ويذكر التطبيق السبب." },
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
        title: { en: "Open Order history", ar: "افتح «سجل الطلبات»" },
        line: { en: "Pick Today or 7 days, or with Pro 30 days or 45 days. Tap an order to see everything in it.", ar: "اختر «اليوم» أو «7 أيام»، ومع Pro أيضًا «30 يومًا» أو «45 يومًا». اضغط على أي طلب لرؤية تفاصيله." },
        tips: [{ en: "The money counts confirmed orders, delivery fees included. Cancelled and ignored orders are not in it.", ar: "تُحسب المبالغ من الطلبات المؤكدة، مع رسوم التوصيل. ولا تشمل الملغاة والمتجاهلة." }],
      },
      {
        title: { en: "With Pro, tap Download orders to get them as a file", ar: "مع Pro، اضغط «تنزيل الطلبات» للحصول عليها في ملف" },
        tips: [{ en: "The list shows the last 45 days with Pro, and the last 7 days without it. For older orders, keep the files you download.", ar: "تعرض القائمة آخر 45 يومًا مع Pro، وآخر 7 أيام بدونه. للطلبات الأقدم احتفظ بالملفات التي نزّلتها." }],
      },
      { title: { en: "Open the file in Excel or Google Sheets", ar: "افتح الملف في إكسل أو جوجل شيتس" } },
    ],
  },
  {
    id: "sales", screen: "orders", need: ORDERS,
    title: { en: "See what sells and when", ar: "معرفة ما يُباع ومتى" },
    words: { en: "sales best sellers busy times items offers lost cancelled regular customers report", ar: "المبيعات الأكثر مبيعا أوقات الزحام الأصناف العروض الملغي العملاء الدائمين تقرير" },
    steps: [
      {
        shot: { screen: "overview", ring: "nav.order-history" },
        title: { en: "Open Order history, then tap Sales", ar: "افتح «سجل الطلبات» واضغط «المبيعات»" },
        line: { en: "It shows the last 7 days. With Pro, pick the days, then All or one week day.", ar: "تعرض آخر 7 أيام. ومع Pro اختر الأيام، ثم «كل الأيام» أو يومًا واحدًا من الأسبوع." },
        tips: [{ en: "The money counts confirmed orders, delivery fees included.", ar: "تُحسب المبالغ من الطلبات المؤكدة، مع رسوم التوصيل." }],
      },
      {
        title: { en: "With Pro, tap a square in Busy times", ar: "مع Pro، اضغط على مربع في «أوقات الزحام»" },
        line: { en: "It shows the orders, the money and what sold then.", ar: "ترى الطلبات والمبالغ وما بيع وقتها." },
      },
      {
        title: { en: "Tap a row at the bottom for more", ar: "اضغط على سطر بالأسفل للتفاصيل" },
        line: { en: "Regular customers comes with tier 3. Items, Offers, Lost orders, How people order and Page presses come with Pro.", ar: "«العملاء الدائمون» متوفر في الباقة 3. و«الأصناف» و«العروض» و«الطلبات الضائعة» و«طريقة الطلب» و«الضغط على صفحتك» متوفرة مع Pro." },
        tips: [{ en: "Regular customers counts people who ordered 3 times or more with the same number.", ar: "«العملاء الدائمون» هم من طلبوا 3 مرات أو أكثر بالرقم نفسه." }],
      },
      {
        title: { en: "With Pro, tap What to do now at the top", ar: "مع Pro، اضغط «ماذا تفعل الآن» بالأعلى" },
        line: { en: "It shows what could bring more money, the biggest first. A part appears when there are enough orders.", ar: "يعرض خطوات قد تزيد مبيعاتك، الأكبر أولًا. يظهر كل جزء عندما تكفي الطلبات." },
        tips: [{ en: "The lists of past customers come with tier 3 and Pro. Message them opens WhatsApp one person at a time. You press send.", ar: "قوائم العملاء السابقين متوفرة في الباقة 3 مع Pro. «أرسل لهم رسالة» يفتح واتساب لشخص واحد كل مرة، وأنت تضغط الإرسال." }],
      },
    ],
  },
  cashiersDoc,
  ...cashierDocs,
  loyaltySetupDoc,
  ...loyaltyDocs,
];

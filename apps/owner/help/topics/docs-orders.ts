// Orders, the cashier phone and loyalty stamps. Facts follow screens/pager-devices.tsx, pager-order.tsx, order-made.tsx,
// screens/counter/, loyalty.tsx, counter-ring/copy.ts and order-history/.
import type { HelpDoc } from "../types";
import { ORDERS, STAMPS } from "./needs";

export const orderDocs: HelpDoc[] = [
  {
    id: "new-order", screen: "orders", need: ORDERS,
    title: { en: "A new order arrives", ar: "طلب جديد وصل" },
    words: { en: "order new confirm ignore fake cashier guest table delivery", ar: "طلب اوردر جديد تأكيد تجاهل وهمي كاشير عميل زبون ضيف طاولة ترابيزة توصيل" },
    steps: [
      { title: { en: "The phone rings or shows a notification", ar: "الموبايل بيرن أو بيظهر إشعار" } },
      {
        title: { en: "Tap it", ar: "دوس عليه" },
        line: { en: "The order opens with each item on its own line.", ar: "الطلب بيتفتح وكل صنف في سطر." },
        tips: [{ en: "Delivery orders show the address and the guest's number, with WhatsApp and Call buttons.", ar: "طلبات التوصيل بتعرض العنوان ورقم العميل، وأزرار «واتساب» و«اتصال».", need: { setting: "delivery" } }],
      },
      {
        title: { en: "Tap Confirm order", ar: "دوس «تأكيد الطلب»" },
        careful: [{ en: "Tap Ignore (fake order) only for a fake one: the guest's page then says it was not accepted.", ar: "«تجاهل (طلب وهمي)» للطلب الوهمي بس: صفحة العميل هتقول إن الطلب متقبلش." }],
      },
      { title: { en: "Prepare the order", ar: "جهّز الطلب" } },
    ],
  },
  {
    id: "ring", screen: "orders", need: ORDERS, related: "no-ring",
    title: { en: "Keep the ring on", ar: "الجرس يفضل شغال" },
    words: { en: "ring sound bell loud notification counter mode volume silent", ar: "جرس رنة صوت اشعار عالي وضع الكاونتر مش بيرن ساكت" },
    steps: [
      { shot: { screen: "pager-devices", ring: "pager.counter" }, title: { en: "The owner turns on counter mode once, in Pager devices", ar: "المالك يشغّل «وضع الكاونتر» مرة واحدة من «أجهزة الاستدعاء»" } },
      {
        title: { en: "Keep the app open on the screen at the counter", ar: "سيب التطبيق مفتوح على الشاشة عند الكاشير" },
        careful: [{ en: "If the app is closed or the phone is locked, you get a normal notification that sounds once.", ar: "لو التطبيق مقفول أو الموبايل مقفول، بيوصلك إشعار عادي بيرن مرة واحدة." }],
        tips: [{ en: "Keep the phone on its charger: the screen stays on while the app is open.", ar: "سيب الموبايل على الشاحن: الشاشة بتفضل منورة والتطبيق مفتوح." }],
      },
      {
        title: { en: "If you see Turn on ring, tap it once", ar: "لو ظهر «تشغيل الرنين»، دوس عليه مرة" },
        careful: [{ en: "After the app is closed and opened again, the phone needs one tap before it can play sound.", ar: "بعد ما التطبيق يتقفل ويتفتح تاني، الموبايل محتاج لمسة واحدة قبل ما يطلع صوت." }],
      },
      {
        title: { en: "A new order rings again and again until you tap it", ar: "الطلب الجديد بيفضل يرن لحد ما تدوس عليه" },
        careful: [{ en: "Turn the volume up. On iPhone the ring uses the media volume: press volume up while it rings.", ar: "علّي الصوت. في الآيفون الرنة على صوت الميديا: دوس رفع الصوت وهو بيرن." }],
      },
    ],
  },
  {
    id: "ready", screen: "orders", need: ORDERS,
    title: { en: "Tell the guest the order is ready", ar: "قول للعميل إن طلبه جاهز" },
    words: { en: "ready done notify guest cancel order whatsapp collect", ar: "جاهز خلص نبلغ العميل الزبون الضيف الغاء الطلب كانسل واتساب استلام" },
    steps: [
      { title: { en: "Find the order under Being made, or open it", ar: "هات الطلب من «قيد التحضير»، أو افتحه" } },
      {
        title: { en: "Tap Ready, tell the guest", ar: "دوس «جاهز، نبّه العميل»" },
        line: { en: "Their phone rings if the page is open.", ar: "موبايل العميل بيرن لو صفحته مفتوحة." },
        careful: [
          { en: "To cancel an order you confirmed, open it and tap Cancel order. Orders can be cancelled for 24 hours.", ar: "عشان تلغي طلب أكدته، افتحه ودوس «إلغاء الطلب». الإلغاء متاح لمدة ٢٤ ساعة." },
          { en: "Cancelling also takes back the order's stamp.", ar: "الإلغاء بيسحب ختم الطلب كمان.", need: STAMPS },
        ],
        tips: [{ en: "The guest sees the minutes left when your items have a Ready in time.", ar: "العميل بيشوف الدقايق الباقية لو أصنافك ليها «جاهز خلال»." }],
      },
      {
        title: { en: "If the page is closed, the screen says so", ar: "لو الصفحة مقفولة، الشاشة هتقولك" },
        line: { en: "Tap Send \"your order is ready\" on WhatsApp, or call their name.", ar: "دوس «إرسال \"طلبك جاهز\" على واتساب»، أو نادي على اسمه." },
      },
    ],
  },
  {
    id: "pager", screen: "orders", need: ORDERS, related: "no-ring",
    title: { en: "Connect a phone for orders", ar: "وصّل موبايل يستقبل الطلبات" },
    words: { en: "connect phone device pager notification allow block test ring waiter", ar: "ربط موبايل تليفون جهاز استدعاء اشعارات سماح حظر جرس تجريبي ويتر" },
    steps: [
      { shot: { screen: "overview", ring: "nav.pager-devices" }, title: { en: "Open the menu, then Pager devices", ar: "افتح القايمة، وبعدين «أجهزة الاستدعاء»" } },
      {
        shot: { screen: "pager-devices", ring: "pager.connect" },
        title: { en: "Tap Connect this device", ar: "دوس «ربط هذا الجهاز»" },
        platforms: [
          { device: "iphone", how: { en: "Works only in the app opened from the Home Screen icon, on iOS 16.4 or newer.", ar: "بيشتغل بس في التطبيق المفتوح من أيقونة الشاشة الرئيسية، على iOS 16.4 أو أحدث." } },
          { device: "android", how: { en: "Works in Chrome and in the Home Screen app.", ar: "بيشتغل في كروم وفي تطبيق الشاشة الرئيسية." } },
          { device: "samsung", how: { en: "Works the same as Chrome.", ar: "بيشتغل زي كروم." } },
          { device: "computer", how: { en: "Click Allow in the box near the address bar. Rings come only while the browser is running.", ar: "دوس سماح في المربع اللي جنب شريط العنوان. الرنة بتوصل بس والمتصفح شغال." } },
          { device: "mac", how: { en: "Click Allow. Rings come only while Safari or the Dock app is running.", ar: "دوس سماح. الرنة بتوصل بس وسفاري أو تطبيق Dock شغال." } },
        ],
        tips: [
          { en: "Connect every phone that should get orders. Each phone is connected on its own.", ar: "وصّل كل موبايل المفروض يستقبل الطلبات. كل موبايل لوحده.", need: { feature: "staffExtras" } },
        ],
      },
      {
        title: { en: "When the phone asks about notifications, tap Allow", ar: "لما الموبايل يسأل عن الإشعارات، دوس سماح" },
        careful: [{ en: "If you tapped Block by mistake, the button cannot ask again. Turn notifications back on in the phone's settings, as in Turn things off or undo them, but choose Allow.", ar: "لو دوست حظر بالغلط، الزرار مش هيقدر يسأل تاني. شغّل الإشعارات من إعدادات الموبايل، زي «إيقاف الحاجات أو الرجوع فيها»، بس اختار سماح." }],
      },
      { shot: { screen: "pager-devices", ring: "pager.test" }, title: { en: "Tap Send test ring to check it works", ar: "دوس «إرسال جرس تجريبي» تتأكد إنه شغال" } },
    ],
  },
  {
    id: "history", screen: "orders", need: ORDERS, related: "old-orders",
    title: { en: "Order history and the CSV file", ar: "سجل الطلبات وملف CSV" },
    words: { en: "history old orders csv excel sheet download report sales", ar: "سجل الطلبات القديمة اكسل شيت تنزيل تحميل تقرير مبيعات" },
    steps: [
      {
        shot: { screen: "overview", ring: "nav.order-history" },
        title: { en: "Open Order history", ar: "افتح «سجل الطلبات»" },
        careful: [{ en: "Orders are kept only on this phone, for 60 days. NexTap does not keep a copy.", ar: "الطلبات محفوظة على الموبايل ده بس لمدة ٦٠ يوم. NexTap مش بيحتفظ بنسخة." }],
      },
      {
        title: { en: "Tap Download CSV or Share CSV to keep a copy", ar: "دوس «تنزيل CSV» أو «مشاركة CSV» تحتفظ بنسخة" },
        careful: [{ en: "They are lost if you delete the app, clear the browser's website data, or lose or reset the phone.", ar: "بتضيع لو مسحت التطبيق، أو مسحت بيانات المواقع من المتصفح، أو الموبايل ضاع أو اتعمله فورمات." }],
        tips: [{ en: "Download the CSV once a week and keep it somewhere safe.", ar: "نزّل ملف CSV مرة في الأسبوع واحفظه في مكان أمان." }],
      },
      { title: { en: "Open the file in Excel or Google Sheets", ar: "افتح الملف في إكسل أو جوجل شيتس" } },
    ],
  },
  {
    id: "cashiers", screen: "loyalty", need: { ...ORDERS, owner: true }, related: "cashier-prices",
    title: { en: "Add cashiers and turn on cashier mode", ar: "ضيف كاشير وشغّل وضع الكاشير" },
    job: { en: "add a cashier", ar: "أضيف كاشير" },
    words: { en: "cashier manager waiter staff employee worker pin password add mode counter phone", ar: "كاشير مدير ويتر جرسون موظف عامل رقم سري باسورد اضافة وضع موبايل الكاونتر" },
    steps: [
      { shot: { screen: "overview", ring: "nav.loyalty" }, title: { en: "Open Loyalty stamps", ar: "افتح «أختام الولاء»" }, line: { en: "If your plan has no stamps, this screen shows only the cashier phone.", ar: "لو باقتك من غير أختام، الشاشة دي بتعرض «هاتف الكاشير» بس." } },
      {
        shot: { screen: "loyalty", ring: "loyalty.add-cashier" },
        title: { en: "Add each cashier with a name and a PIN", ar: "ضيف كل كاشير باسم ورقم سري" },
        line: { en: "Add at least one manager.", ar: "لازم مدير واحد على الأقل." },
        careful: [{ en: "Below the top plan there is one cashier, one manager and one cashier phone.", ar: "تحت أعلى باقة، فيه كاشير واحد ومدير واحد وهاتف كاشير واحد." }],
      },
      {
        shot: { screen: "loyalty", ring: "loyalty.counter-mode" },
        title: { en: "On the counter phone, tap Turn on cashier mode on this phone", ar: "على موبايل الكاشير، دوس «شغّل وضع الكاشير على هذا الهاتف»" },
        line: { en: "Or open /owner/staff once on a staff phone.", ar: "أو افتح ‎/owner/staff‎ مرة واحدة على موبايل الموظف." },
        careful: [{ en: "Only a manager's PIN can take a phone out of cashier mode.", ar: "رقم المدير السري بس هو اللي يطلّع الموبايل من وضع الكاشير." }],
      },
    ],
  },
  {
    id: "pin", screen: "orders", need: ORDERS,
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
    id: "stamp", screen: "loyalty", need: STAMPS, related: "no-stamp",
    title: { en: "Give a loyalty stamp", ar: "إدّي ختم ولاء" },
    words: { en: "stamp loyalty card free reward points guest number undo", ar: "ختم اختام ولاء بطاقة كارت هدية مجاني نقط رقم العميل الزبون الضيف الغاء" },
    steps: [
      { title: { en: "Open the order", ar: "افتح الطلب" } },
      {
        title: { en: "Check the WhatsApp number matches the guest's chat", ar: "اتأكد إن رقم واتساب هو نفس رقم شات العميل" },
        line: { en: "No number on a table order? Ask the guest and type it.", ar: "طلب طاولة من غير رقم؟ اسأل العميل واكتبه." },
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
  {
    id: "loyalty-setup", screen: "loyalty", need: { feature: "loyalty", store: true }, related: "no-stamp",
    title: { en: "Set up loyalty stamps", ar: "إعداد أختام الولاء" },
    words: { en: "loyalty stamps program free item reward setup minimum order turn on off", ar: "ولاء اختام برنامج هدية مجانية اعداد حد ادني تشغيل ايقاف" },
    steps: [
      { shot: { screen: "overview", ring: "nav.loyalty" }, title: { en: "Open Loyalty stamps", ar: "افتح «أختام الولاء»" } },
      {
        shot: { screen: "loyalty", ring: "loyalty.on" },
        title: { en: "Tick Stamps are on", ar: "علّم على «الأختام مفعّلة»" },
        careful: [{ en: "When stamps are on, your page asks guests for their WhatsApp number at checkout. Turning stamps off hides that box.", ar: "لما الأختام تشتغل، صفحتك بتطلب رقم واتساب العميل وقت الطلب. وقفها بيخفي المربع." }],
      },
      { shot: { screen: "loyalty", ring: "loyalty.stamps" }, title: { en: "Type how many stamps give one free item, from 2 to 20", ar: "اكتب كام ختم يدّي هدية، من ٢ لـ ٢٠" } },
      { shot: { screen: "loyalty", ring: "loyalty.reward" }, title: { en: "Write the free item in English and in Arabic", ar: "اكتب الهدية بالإنجليزي وبالعربي" } },
      {
        shot: { screen: "loyalty", ring: "loyalty.minimum" },
        title: { en: "To stamp only bigger orders, type a Minimum order for a stamp", ar: "عشان تختم الطلبات الكبيرة بس، اكتب «الحد الأدنى للطلب لإعطاء ختم»" },
        line: { en: "Leave it empty or 0 for every order.", ar: "سيبه فاضي أو ٠ لكل الطلبات." },
        careful: [
          { en: "An order from your page is checked against the minimum on its total without delivery.", ar: "طلب صفحتك بيتقارن بالحد الأدنى على إجماليه من غير التوصيل." },
          { en: "Wait between stamps on one card stops one visit getting two stamps. 0 means no wait.", ar: "«المدة بين ختمين لنفس البطاقة» بتمنع ختمين في زيارة واحدة. ٠ يعني من غير انتظار." },
        ],
        tips: [{ en: "Most stamps one cashier can give a day limits mistakes and misuse.", ar: "«أقصى أختام لكاشير في اليوم» بيقلل الغلط وسوء الاستخدام." }],
      },
      { shot: { screen: "loyalty", ring: "loyalty.save" }, title: { en: "Tap Save program", ar: "دوس «حفظ البرنامج»" }, line: { en: "Stamps start only after you save.", ar: "الأختام مش بتبدأ غير بعد الحفظ." } },
      {
        shot: { screen: "loyalty", ring: "loyalty.add-cashier" },
        title: { en: "Then add your cashiers", ar: "وبعدين ضيف الكاشير" },
        need: { owner: true },
        tips: [
          { en: "To fix a guest's stamps, or to delete a guest's card when they ask, use Fix a guest's stamps and Remove a guest on this screen.", ar: "عشان تصلّح أختام عميل أو تمسح كارته لو طلب، استخدم «تصحيح أختام عميل» و«حذف عميل» في نفس الشاشة." },
          { en: "A team member can change the program and fix a guest's count if you give them that in People & access. Cashier PINs and removing a guest stay yours.", ar: "حد من فريقك يقدر يعدّل البرنامج ويصلّح الأختام لو إديته ده من «الأشخاص والصلاحيات». الأرقام السرية وحذف العميل ليك انت بس." },
        ],
      },
    ],
  },
];

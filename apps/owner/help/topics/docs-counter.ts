// The cashier phone's own documents. Each one, with the few in docs-orders.ts that carry `counter`, is what Help in
// cashier mode shows (help/counter.ts) and what the owner finds under Orders and cashiers. Facts follow
// screens/counter/ and order-made.tsx (the cashier phone), order-page.tsx and order-history/made-orders.tsx (the owner's phone).
import type { HelpDoc } from "../types";
import { counterName, counterRing, counterSoldOut, counterStamp } from "./counter";
import { fromLesson } from "./from-lesson";
import { ORDERS, STAMPS } from "./needs";
import { w } from "./steps";

/** A new cashier's first day (X-14), first in the cashier's Help. A document, never a lesson: an order always wins. */
export const firstDayDoc: HelpDoc = {
  id: "first-day", screen: "orders", need: ORDERS, counter: {},
  title: w("Your first shift on the cashier phone", "أول وردية على هاتف الكاشير"),
  words: w("first day start new cashier how to begin shift guide", "اول يوم ابدأ ازاي كاشير جديد وردية شيفت دليل"),
  steps: [
    { title: w("Tap your name and type your PIN", "اضغط على اسمك واكتب رقمك السري") },
    { title: w("Turn on alerts and the ring", "شغّل التنبيهات والرنين"), line: w("In Orders, tap Turn on, then Turn on ring, if you see them. If you see How to allow or How, tap it and follow the steps.", "في «الطلبات»، اضغط «تشغيل»، ثم «تشغيل الرنين»، إذا ظهرا. وإذا ظهر «طريقة السماح» أو «الطريقة»، فاضغط عليه واتبع الخطوات.") },
    { title: w("A new order: tap Confirm on the red screen", "طلب جديد: اضغط زر التأكيد في الشاشة الحمراء") },
    { title: w("When it is ready, tap Ready, tell the customer", "عندما يجهز، اضغط «جاهز، أخبر العميل»"), line: w("It is in the Making tab, then moves to Ready. When they take it, tap Picked up there.", "تجده في «قيد التحضير»، ثم ينتقل إلى «جاهز». وعندما يستلمه العميل اضغط هناك «تم الاستلام».") },
    { title: w("For a stamp: Stamps, their number, then Add stamp", "للختم: «الأختام»، ثم رقمه، ثم «أضف ختمًا»"), need: STAMPS },
    { title: w("Something ran out: More, then Sold out today", "انتهى صنف: «المزيد»، ثم «نفد اليوم»") },
    { title: w("End of your shift: More, then Change cashier", "نهاية الوردية: «المزيد»، ثم «تغيير الكاشير»") },
  ],
};

/** The red ring screen (counter-ring/cashier-ring.tsx; CASHIER.md "Ring"). */
export const redScreenDoc: HelpDoc = {
  id: "red-screen", screen: "orders", need: ORDERS, counter: {},
  title: w("The red ring screen", "شاشة الرنين الحمراء"),
  words: w("red screen ring confirm several orders later cancelled price stamps free item", "الشاشة الحمراء رنين تأكيد كذا طلب لاحقًا ملغي سعر اختام هدية"),
  steps: [
    {
      title: w("A new order turns the screen red", "عند وصول طلب تصبح الشاشة حمراء"),
      line: w("The oldest order is open, with its table, note and items.", "يظهر أقدم طلب مفتوحًا: الطاولة والملاحظة والأصناف."),
      tips: [
        w("Priced items show their price. Offers are in green. Offer price marks a discounted item.", "تظهر أسعار الأصناف المسعّرة. العروض باللون الأخضر، و«سعر العرض» يميز الصنف المخفّض."),
        { ...w("With a number on the order, free items taken and stamps show under the name.", "إذا كان في الطلب رقم، تظهر تحت الاسم الهدايا المأخوذة والأختام."), need: STAMPS },
      ],
    },
    {
      title: w("Tap the Confirm button", "اضغط زر التأكيد"),
      line: w("It says Confirm with the table, delivery or pickup, and the total.", "يظهر عليه «تأكيد» مع الطاولة أو التوصيل أو الاستلام، والإجمالي."),
      careful: [
        w("The next order opens by itself. Undo is at the top for 5 seconds.", "يفتح الطلب التالي تلقائيًا. «تراجع» بالأعلى لمدة ٥ ثوانٍ."),
        { ...w("Confirm also adds the stamp when the order has a number. A free item shows after Confirm.", "التأكيد يضيف الختم أيضًا إذا كان في الطلب رقم. وتظهر الهدية المستحقة بعد التأكيد."), need: STAMPS },
      ],
    },
    { title: w("Other orders wait as lines below", "الطلبات الأخرى سطور بالأسفل"), line: w("Tap a line to open that order first.", "اضغط على سطر لفتح طلبه أولًا.") },
    {
      title: w("Some orders say Open order instead", "بعض الطلبات يظهر عليها «فتح الطلب»"),
      line: w("Open it and check it, such as a repeated or group order.", "افتحه وراجعه، مثل الطلب المكرر أو الجماعي."),
    },
    { title: w("The customer cancelled: tap Next order or Close", "إذا ألغى العميل: اضغط «الطلب التالي» أو «إغلاق»") },
    {
      title: w("Not now? Tap Later", "ليس الآن؟ اضغط «لاحقًا»"),
      line: w("The orders stay in New.", "تبقى الطلبات في تبويب «جديد»."),
      tips: [w("The sound stops at your first tap. It rings again after 20 quiet seconds if orders wait.", "يتوقف الصوت مع أول لمسة، ويعود بعد ٢٠ ثانية من الهدوء إذا بقيت طلبات.")],
    },
  ],
};

export const fakeOrderDoc: HelpDoc = {
  id: "fake-order", screen: "orders", need: ORDERS, counter: {},
  title: w("Ignore a fake order", "تجاهل طلب وهمي"),
  words: w("fake order ignore reject refuse prank wrong spam", "طلب وهمي تجاهل رفض مقلب غلط كاذب اوردر"),
  steps: [
    { title: w("Open the order", "افتح الطلب"), line: w("Cashier phone, red ring screen: tap Later, then find the order in New.", "هاتف الكاشير وشاشة الرنين الحمراء: اضغط «لاحقًا»، ثم ابحث عن الطلب في تبويب «جديد».") },
    { title: w("Make sure it is fake", "تأكد أنه طلب وهمي"), line: w("Look at the table, or call the number if it has one.", "انظر إلى الطاولة، أو اتصل بالرقم إن وُجد.") },
    {
      title: w("Tap Ignore", "اضغط «تجاهل»"),
      line: w("It is the small text under Confirm order. On the cashier phone, Undo at the bottom works for 5 seconds.", "هو النص الصغير تحت «تأكيد الطلب». على هاتف الكاشير، «تراجع» بالأسفل متاح لمدة ٥ ثوانٍ."),
      careful: [w("The customer's page says the order was not accepted. It is not counted in your sales. Once sent, you cannot take this back.", "ستقول صفحة العميل إن الطلب لم يُقبل، ولن يُحسب في المبيعات. وبعد إرساله لا يمكن التراجع.")],
      tips: [w("For a day, new orders from that phone carry a warning to check them.", "لمدة يوم، تأتي طلبات الهاتف نفسه مع تنبيه لمراجعتها.")],
    },
  ],
};

export const cancelOrderDoc: HelpDoc = {
  id: "cancel-order", screen: "orders", need: ORDERS, counter: {},
  title: w("Cancel a confirmed order", "إلغاء طلب تم تأكيده"),
  words: w("cancel order confirmed undo mistake refund stop", "الغاء طلب كانسل متأكد غلط رجوع وقف اوردر"),
  steps: [
    {
      title: w("Open the order", "افتح الطلب"),
      line: w("Cashier phone: it is in the Making or Ready tab. Your phone: under Being made, tap Open.", "هاتف الكاشير: في تبويب «قيد التحضير» أو «جاهز». هاتفك: في «قيد التحضير» اضغط «فتح»."),
    },
    { title: w("Tap Cancel order", "اضغط «إلغاء الطلب»"), line: w("The app asks once more.", "يسألك التطبيق مرة أخرى.") },
    {
      title: w("Tap Yes, cancel order", "اضغط «نعم، إلغاء الطلب»"),
      careful: [
        w("The customer sees it was cancelled. Not sure? Tap Keep order.", "سيرى العميل أن الطلب أُلغي. لست متأكدًا؟ اضغط «إبقاء الطلب»."),
        { ...w("Its loyalty stamp is taken back.", "يُسحب ختم هذا الطلب."), need: STAMPS },
        w("Orders can be cancelled for 24 hours.", "الإلغاء متاح لمدة ٢٤ ساعة."),
      ],
    },
  ],
};

export const counterStampDocs: HelpDoc[] = [
  {
    id: "counter-stamp", screen: "orders", need: STAMPS, counter: { stamps: true }, lesson: counterStamp.id,
    title: counterStamp.title,
    words: w("stamp number phone guest loyalty card add point", "ختم رقم موبايل هاتف عميل ولاء بطاقة كارت ضيف نقطة"),
    steps: fromLesson(counterStamp, {
      2: { careful: [w("One card waits between two stamps. The button then shows the time of the next one.", "هناك مدة انتظار بين ختمين للبطاقة نفسها، ويعرض الزر وقت الختم التالي.")] },
    }),
  },
  {
    id: "free-code", screen: "orders", need: STAMPS, counter: { stamps: true, camera: true },
    title: w("Scan a customer's free-item code", "مسح كود هدية العميل"),
    words: w("scan code qr free item gift reward camera redeem", "امسح كود كيو ار هدية مجاني مكافأة كاميرا استلام"),
    steps: [
      { title: w("Tap Stamps, then Scan free-item code", "اضغط «الأختام»، ثم «امسح كود الهدية»") },
      { title: w("Point the camera at the customer's code", "وجّه الكاميرا إلى كود العميل"), line: w("It is the code on the customer's own phone. If the phone asks for the camera, tap Allow.", "هو الكود الظاهر على هاتف العميل نفسه. إذا طلب الهاتف الكاميرا، اضغط «سماح».") },
      {
        title: w("Tap Give with the item's name, then Give it", "اضغط «سلّم» مع اسم الهدية، ثم «سلّم»"),
        careful: [w("Do it when you hand the item over. It cannot be taken back.", "افعلها عند تسليم الهدية، ولا يمكن التراجع عنها.")],
      },
    ],
  },
  {
    id: "order-gift", screen: "orders", need: STAMPS, counter: { stamps: true },
    title: w("Use a customer's gift on an order", "استخدام هدية العميل في طلب"),
    words: w("gift free item order total off discount approve ask scan pin manager", "هدية طلب خصم الاجمالي موافقة اطلب امسح الرقم السري المدير مجاني"),
    steps: [
      { title: w("Open the order and tap Use beside \"Has a gift\"", "افتح الطلب واضغط «استخدم» بجانب «لديه هدية»"), line: w("You see the gift and both totals. Nothing is used yet.", "تظهر الهدية والإجماليان، ولا يُستخدم شيء بعد.") },
      {
        title: w("Tap Ask the customer, or Scan their code", "اضغط «اطلب موافقة العميل» أو «امسح كود العميل»"),
        line: w("If you ask, they approve on their own phone. You can tap Take back while you wait.", "عند الطلب يوافق العميل من هاتفه، ويمكنك الضغط على «سحب الطلب» أثناء الانتظار."),
        tips: [w("A signed-in manager taps Use the gift, then Use it.", "المدير المسجّل دخوله يضغط «استخدم الهدية» ثم «استخدمها».")],
      },
      { title: w("Charge the new total on the order", "حصّل الإجمالي الجديد الظاهر على الطلب"), careful: [w("Cancelling the order gives the gift back to the customer.", "إلغاء الطلب يعيد الهدية إلى العميل.")] },
    ],
  },
  {
    id: "undo-stamp", screen: "orders", need: STAMPS, counter: { stamps: true },
    title: w("Undo a stamp", "إلغاء ختم"),
    words: w("undo stamp wrong mistake remove cancel", "الغاء ختم غلط رجوع مسح امسح"),
    steps: [
      { title: w("Tap Stamps, type their number and tap Find card", "اضغط «الأختام»، واكتب رقمه، ثم «ابحث عن البطاقة»") },
      {
        title: w("Tap Undo last stamp", "اضغط «إلغاء آخر ختم»"),
        line: w("Only the last stamp comes off. The card stays.", "يُزال آخر ختم فقط، وتبقى البطاقة."),
        careful: [w("It works for a short time only. How stamps work, at the bottom of Stamps, says how long.", "متاح لوقت قصير فقط. «كيف تعمل الأختام» أسفل «الأختام» توضح المدة.")],
        tips: [w("Stamped from an order? Tap Undo stamp on the order (cashier phone: in Making).", "إذا كان الختم من طلب، اضغط «إلغاء الختم» على الطلب (هاتف الكاشير: في «قيد التحضير»).")],
      },
    ],
  },
  {
    id: "new-guest", screen: "orders", need: STAMPS, counter: { stamps: true },
    title: w("Stamp a new customer", "ختم لعميل جديد"),
    words: w("new guest first time card name register", "عميل جديد اول مرة بطاقة كارت اسم تسجيل ضيف"),
    steps: [
      {
        title: w("Tap Stamps, type their number and tap Add stamp", "اضغط «الأختام»، واكتب رقمه، ثم «أضف ختمًا»"),
        line: w("That makes their card and gives the first stamp.", "بذلك تُنشأ البطاقة ويُضاف أول ختم."),
        tips: [w("Or tap Find card first: New customer then shows, with First name and Add first stamp.", "أو اضغط «ابحث عن البطاقة» أولًا: يظهر «عميل جديد» مع الاسم الأول و«أضف أول ختم».")],
      },
      { title: w("To add a name, tap Add name", "لإضافة اسمه، اضغط «إضافة اسم»") },
    ],
  },
  {
    id: "counter-name", screen: "orders", need: STAMPS, counter: { stamps: true }, lesson: counterName.id,
    title: counterName.title,
    words: w("guest name change wrong spelling card first", "اسم العميل تغيير تعديل غلط بطاقة كارت الاسم الأول"),
    steps: fromLesson(counterName),
  },
];

export const counterPhoneDocs: HelpDoc[] = [
  {
    id: "counter-ring", screen: "orders", need: ORDERS, counter: {}, lesson: counterRing.id, related: "no-ring",
    title: counterRing.title,
    words: w("ring sound bell on keep counter mode cashier alerts notification silent", "جرس رنة صوت رنين شغال وضع الكاونتر الكاشير تنبيهات اشعارات صامت"),
    steps: fromLesson(counterRing),
  },
  {
    id: "counter-sign-out", screen: "orders", need: ORDERS, counter: {},
    title: w("Sign out on the cashier phone", "تسجيل الخروج من هاتف الكاشير"),
    words: w("sign out log out end shift switch cashier another name", "تسجيل الخروج اخرج خلصت ورديتي شيفت كاشير تاني"),
    steps: [{
      title: w("Tap More, then Change cashier", "اضغط «المزيد»، ثم «تغيير الكاشير»"),
      line: w("The phone asks who is at the counter. It stays in cashier mode.", "يسأل الهاتف من على الكاشير، ويبقى في وضع الكاشير."),
    }],
  },
  {
    id: "counter-leave", screen: "orders", need: ORDERS, counter: { manager: true },
    title: w("Leave cashier mode", "الخروج من وضع الكاشير"),
    words: w("leave exit cashier mode manager owner app unlock", "خروج من وضع الكاشير مدير تطبيق المالك فتح"),
    steps: [
      { title: w("Tap More, then Leave cashier mode", "اضغط «المزيد»، ثم «الخروج من وضع الكاشير»") },
      {
        title: w("Type a manager's PIN", "اكتب الرقم السري للمدير"),
        line: w("The phone opens the owner app again.", "يعود الهاتف إلى تطبيق المالك."),
        careful: [w("Only a manager's PIN can do this.", "لا يمكن ذلك إلا بالرقم السري للمدير.")],
      },
    ],
  },
];

export const counterSoldOutDoc: HelpDoc = {
  id: "sold-out-counter", screen: "orders", need: ORDERS, counter: {}, lesson: counterSoldOut.id,
  title: counterSoldOut.title,
  job: w("mark an item sold out on the cashier phone", "تحديد صنف انتهى من هاتف الكاشير"),
  words: w("sold out finished not available stock gone today cashier more", "خلص نفد خلصان مش موجود مفيش مخزون النهارده كاشير المزيد صنف"),
  steps: fromLesson(counterSoldOut),
};

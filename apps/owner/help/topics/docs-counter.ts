// The cashier phone's own documents. Each one, with the few in docs-orders.ts that carry `counter`, is what Help in
// cashier mode shows (help/counter.ts) and what the owner finds under Orders and cashiers. Facts follow
// screens/counter/ and order-made.tsx (the cashier phone), order-page.tsx and order-history/made-orders.tsx (the owner's phone).
import type { HelpDoc } from "../types";
import { counterName, counterRing, counterSoldOut, counterStamp } from "./counter";
import { fromLesson } from "./from-lesson";
import { ORDERS, STAMPS } from "./needs";
import { w } from "./steps";

export const fakeOrderDoc: HelpDoc = {
  id: "fake-order", screen: "orders", need: ORDERS, counter: {},
  title: w("Ignore a fake order", "تجاهل طلب وهمي"),
  words: w("fake order ignore reject refuse prank wrong spam", "طلب وهمي تجاهل رفض مقلب غلط كاذب اوردر"),
  steps: [
    { title: w("Open the order", "افتح الطلب") },
    { title: w("Make sure it is fake", "اتأكد إنه فعلًا وهمي"), line: w("Look at the table, or call the number if it has one.", "بص على الطاولة، أو اتصل بالرقم لو موجود.") },
    {
      title: w("Tap Ignore", "دوس «تجاهل»"),
      line: w("It is the small text under Confirm order. On the cashier phone, Undo at the bottom works for 5 seconds.", "هتلاقيه كلمة صغيرة تحت «تأكيد الطلب». على موبايل الكاشير، «تراجع» تحت متاح لمدة ٥ ثواني."),
      careful: [w("The guest's page says the order was not accepted. It is not counted in your sales. Once sent, you cannot take this back.", "صفحة العميل هتقول إن الطلب متقبلش، ومش هيتحسب في المبيعات. وبعد ما يتبعت مينفعش ترجع فيها.")],
      tips: [w("For a day, new orders from that phone carry a warning to check them.", "لمدة يوم، طلبات نفس الموبايل بتيجي ومعاها تنبيه تراجعها.")],
    },
  ],
};

export const cancelOrderDoc: HelpDoc = {
  id: "cancel-order", screen: "orders", need: ORDERS, counter: {},
  title: w("Cancel a confirmed order", "إلغاء طلب متأكد"),
  words: w("cancel order confirmed undo mistake refund stop", "الغاء طلب كانسل متأكد غلط رجوع وقف اوردر"),
  steps: [
    {
      title: w("Open the order", "افتح الطلب"),
      line: w("Cashier phone: it is in the Making or Ready tab. Your phone: under Being made, tap Open.", "موبايل الكاشير: في تبويب «قيد التحضير» أو «جاهز». موبايلك: في «قيد التحضير» دوس «فتح»."),
    },
    { title: w("Tap Cancel order", "دوس «إلغاء الطلب»"), line: w("The app asks once more.", "التطبيق بيسألك تاني.") },
    {
      title: w("Tap Yes, cancel order", "دوس «نعم، إلغاء الطلب»"),
      careful: [
        w("The guest sees it was cancelled. Not sure? Tap Keep order.", "العميل هيشوف إن الطلب اتلغى. مش متأكد؟ دوس «إبقاء الطلب»."),
        { ...w("Its loyalty stamp is taken back.", "ختم الطلب بيتسحب."), need: STAMPS },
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
      2: { careful: [w("One card waits between two stamps. The button then shows the time of the next one.", "فيه وقت انتظار بين ختمين لنفس البطاقة، والزرار بيعرض ميعاد الختم الجاي.")] },
    }),
  },
  {
    id: "free-code", screen: "orders", need: STAMPS, counter: { stamps: true, camera: true },
    title: w("Scan a customer's free-item code", "امسح كود هدية العميل"),
    words: w("scan code qr free item gift reward camera redeem", "امسح كود كيو ار هدية مجاني مكافأة كاميرا استلام"),
    steps: [
      { title: w("Tap Stamps, then Scan free-item code", "دوس «الأختام»، وبعدين «امسح كود الهدية»") },
      { title: w("Point the camera at the customer's code", "وجّه الكاميرا على كود العميل"), line: w("If the phone asks for the camera, tap Allow.", "لو الموبايل سأل عن الكاميرا، دوس سماح.") },
      {
        title: w("Tap Give with the item's name, then Give it", "دوس «سلّم» واسم الهدية، وبعدين «سلّم»"),
        careful: [w("Do it when you hand the item over. It cannot be taken back.", "اعملها وانت بتسلّم الهدية، ومينفعش ترجع فيها.")],
      },
    ],
  },
  {
    id: "undo-stamp", screen: "orders", need: STAMPS, counter: { stamps: true },
    title: w("Undo a stamp", "إلغاء ختم"),
    words: w("undo stamp wrong mistake remove cancel", "الغاء ختم غلط رجوع مسح امسح"),
    steps: [
      { title: w("Tap Stamps, type their number and tap Find card", "دوس «الأختام»، اكتب رقمه ودوس «ابحث عن البطاقة»") },
      {
        title: w("Tap Undo last stamp", "دوس «إلغاء آخر ختم»"),
        line: w("Only the last stamp comes off. The card stays.", "آخر ختم بس اللي بيتشال، والبطاقة بتفضل."),
        careful: [w("It works for a short time only. How stamps work, at the bottom of Stamps, says how long.", "متاح لوقت قصير بس. «كيف تعمل الأختام» تحت في «الأختام» بتقولك قد إيه.")],
        tips: [w("Stamped from an order? Tap Undo stamp on the order (cashier phone: in Making).", "لو الختم من طلب، دوس «إلغاء الختم» على الطلب (موبايل الكاشير: في «قيد التحضير»).")],
      },
    ],
  },
  {
    id: "new-guest", screen: "orders", need: STAMPS, counter: { stamps: true },
    title: w("Stamp a new customer", "ختم لعميل جديد"),
    words: w("new guest first time card name register", "عميل جديد اول مرة بطاقة كارت اسم تسجيل ضيف"),
    steps: [
      {
        title: w("Tap Stamps, type their number and tap Add stamp", "دوس «الأختام»، اكتب رقمه ودوس «أضف ختمًا»"),
        line: w("That makes their card and gives the first stamp.", "كده البطاقة بتتعمل وفيها أول ختم."),
        tips: [w("Or tap Find card first: New customer then shows, with First name and Add first stamp.", "أو دوس «ابحث عن البطاقة» الأول: هيظهر «عميل جديد» وفيه الاسم الأول و«أضف أول ختم».")],
      },
      { title: w("To add a name, tap Add name", "عشان تضيف اسمه، دوس «إضافة اسم»") },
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
    title: w("Sign out on the cashier phone", "تسجيل الخروج من موبايل الكاشير"),
    words: w("sign out log out end shift switch cashier another name", "تسجيل الخروج اخرج خلصت ورديتي شيفت كاشير تاني"),
    steps: [{
      title: w("Tap More, then Change cashier", "دوس «المزيد»، وبعدين «تغيير الكاشير»"),
      line: w("The phone asks who is at the counter. It stays in cashier mode.", "الموبايل بيسأل مين على الكاشير، وبيفضل في وضع الكاشير."),
    }],
  },
  {
    id: "counter-leave", screen: "orders", need: ORDERS, counter: { manager: true },
    title: w("Leave cashier mode", "الخروج من وضع الكاشير"),
    words: w("leave exit cashier mode manager owner app unlock", "خروج من وضع الكاشير مدير تطبيق المالك فتح"),
    steps: [
      { title: w("Tap More, then Leave cashier mode", "دوس «المزيد»، وبعدين «الخروج من وضع الكاشير»") },
      {
        title: w("Type a manager's PIN", "اكتب رقم المدير السري"),
        line: w("The phone opens the owner app again.", "الموبايل بيفتح تطبيق المالك تاني."),
        careful: [w("Only a manager's PIN can do this.", "رقم المدير بس اللي بيعمل كده.")],
      },
    ],
  },
];

export const counterSoldOutDoc: HelpDoc = {
  id: "sold-out-counter", screen: "orders", need: ORDERS, counter: {}, lesson: counterSoldOut.id,
  title: counterSoldOut.title,
  job: w("mark an item sold out on the cashier phone", "أقول إن صنف خلص من موبايل الكاشير"),
  words: w("sold out finished not available stock gone today cashier more", "خلص نفد خلصان مش موجود مفيش مخزون النهارده كاشير المزيد صنف"),
  steps: fromLesson(counterSoldOut),
};

// Documents for planned changes, sharing, guest Wi-Fi and its sign-ups (each shows its lesson's own steps), and the
// short ones for the jobs that are one tap or leave the app, which have no lesson.
import type { DocStep, HelpDoc, HelpScreen, Need, Topic, Words } from "../types";
import { lessonDoc, tipped } from "./from-lesson";
import * as planned from "./planned";
import * as sharing from "./sharing";
import * as wifi from "./wifi";

/** Search words come as `words: {…}`, the form the Arabic customer word test lets hold old words. */
type Search = { words: Words };

const doc = (screen: HelpScreen, lesson: Topic, job: Words, { words }: Search): HelpDoc => lessonDoc(lesson, screen, words, undefined, { job });

const short = (id: string, title: Words, job: Words, { words }: Search, steps: DocStep[], need?: Need): HelpDoc =>
  ({ id, screen: "overview", title, job, words, steps, ...(need ? { need } : {}) });

export const ownerDocs: HelpDoc[] = [
  tipped(doc("schedules", planned.plannedNew, { en: "plan a change ahead of time", ar: "أجهّز تغييرًا قبل موعده" },
    { words: { en: "schedule plan later date time holiday closed closing announcement ramadan hours", ar: "جدولة ميعاد بعدين تاريخ وقت اجازة أجازة مقفول قافلين اعلان إعلان رمضان مواعيد العيد" } }),
  [{ en: "Save draft keeps it without publishing. Cancel schedule takes it off the live page.", ar: "«حفظ المسودة» يحفظه دون نشر. «إلغاء الجدول» يزيله من الصفحة المنشورة." }]),
  doc("schedules", planned.plannedEdit, { en: "change a planned change", ar: "أعدّل تغييرًا مجدولًا" },
    { words: { en: "edit change planned schedule date time announcement", ar: "تعديل تغيير مجدول جدولة ميعاد تاريخ اعلان" } }),
  doc("schedules", planned.plannedCancel, { en: "cancel a planned change", ar: "ألغي تغييرًا مجدولًا" },
    { words: { en: "cancel stop remove delete planned schedule announcement", ar: "الغاء إلغاء وقف مسح حذف مجدول جدولة اعلان" } }),
  doc("share", sharing.shareLink, { en: "share my link", ar: "أشارك رابط صفحتي" },
    { words: { en: "share send copy link url address page whatsapp branch", ar: "مشاركة شارك ابعت ارسال نسخ لينك رابط عنوان الصفحة واتساب فرع" } }),
  tipped(doc("share", sharing.shareQr, { en: "print my QR code", ar: "أطبع رمز QR" },
    { words: { en: "share link qr code print printer table download save picture png svg branch", ar: "مشاركة كيو ار كيوار كود باركود طباعة اطبع طاولة تنزيل نزل حفظ صورة فرع" } }),
  [{ en: "Each branch has its own link and QR code. Print the right one for each branch.", ar: "لكل فرع رابط ورمز خاص. اطبع الرمز الصحيح لكل فرع." }]),
  doc("requests", sharing.pageLink, { en: "change my page link", ar: "أغيّر رابط صفحتي" },
    { words: { en: "link url address slug new request qr", ar: "لينك رابط عنوان اسم جديد طلب تغيير" } }),
  doc("wifi", wifi.wifiNetwork, { en: "set up guest Wi-Fi", ar: "أعدّ واي فاي العملاء" },
    { words: { en: "wifi wi-fi internet network password open", ar: "واي فاي وايفاي انترنت نت شبكة أظبط ظبط باسورد كلمة السر العملاء الزباين الضيوف" } }),
  tipped(doc("wifi", wifi.wifiDetails, { en: "ask guests for their details", ar: "أطلب بيانات من العملاء" },
    { words: { en: "visitor form details name phone email field collect wifi", ar: "بيانات الزوار العملاء فورم نموذج اسم رقم تليفون ايميل حقل واي فاي" } }),
  [{ en: "People who fill in the form appear in Wi-Fi sign-ups.", ar: "من يملأ البيانات يظهر في «تسجيلات الواي فاي»." }]),
  doc("wifi", wifi.signups, { en: "see my Wi-Fi sign-ups", ar: "أرى تسجيلات الواي فاي" },
    { words: { en: "sign ups signups leads visitors list download export csv excel emails phones", ar: "تسجيلات التسجيلات أشوف شوف العملاء اللي سجلوا قايمة تنزيل تصدير اكسل ايميلات ارقام" } }),
  doc("wifi", wifi.signupDelete, { en: "delete a sign-up", ar: "أحذف تسجيلًا" },
    { words: { en: "delete remove erase sign up signup lead visitor data privacy", ar: "مسح امسح حذف تسجيل بيانات عميل خصوصية" } }),
  short("stats", { en: "See what people press on your page", ar: "معرفة ما يضغط عليه العملاء في صفحتك" }, { en: "see how my page is doing", ar: "أعرف أداء صفحتي" },
    { words: { en: "page presses stats statistics analytics visits taps views buttons items opened numbers report", ar: "الضغط على صفحتك ضغطات احصائيات الإحصائيات إحصاءات زيارات مشاهدات ارقام تقرير الأزرار الأصناف أشوف صفحتي عاملة ايه" } }, [
      {
        title: { en: "Open Orders, tap Sales, then Page presses at the bottom", ar: "افتح «الطلبات» واضغط «المبيعات»، ثم «الضغط على صفحتك» بالأسفل" },
        tips: [{ en: "If your page takes no orders, open Page presses in the menu.", ar: "إذا كانت صفحتك لا تستقبل طلبات، افتح «الضغط على صفحتك» من القائمة." }],
      },
      {
        title: { en: "Read the buttons pressed and the items opened", ar: "اقرأ الأزرار التي ضُغط عليها والأصناف التي فُتحت" },
        line: { en: "An opened item is not a sale. Tap Show all to see the rest.", ar: "فتح الصنف لا يعني أنه بيع. اضغط «عرض الكل» لترى الباقي." },
        tips: [{ en: "The numbers are counted once a night, so today is not in them yet.", ar: "تُحسب الأرقام مرة كل ليلة، فلا تشمل اليوم بعد." }],
      },
    ], { feature: "analyticsPack" }),
  short("my-plan", { en: "See your plan and ask to change it", ar: "معرفة باقتك وطلب تغييرها" }, { en: "see or change my plan", ar: "أرى باقتي أو أغيّرها" },
    { words: { en: "plan package subscription upgrade price tier usage whatsapp email contact", ar: "باقة الباقة خطة اشتراك ترقية سعر الاستخدام تواصل واتساب ايميل أشوف" } }, [
      { title: { en: "Open Plan & usage in the menu", ar: "افتح «الخطة والاستخدام» من القائمة" } },
      {
        title: { en: "Tap Contact NexTap to change your plan, then WhatsApp or Email", ar: "اضغط «تواصل مع NexTap لتغيير خطتك»، ثم «واتساب» أو «البريد الإلكتروني»" },
        line: { en: "This leaves the app. Your plan changes only when NexTap changes it.", ar: "يخرجك هذا من التطبيق. لا تتغير باقتك إلا عندما تغيّرها NexTap." },
      },
    ]),
  short("switch-page", { en: "Switch business or page", ar: "تبديل النشاط أو الصفحة" }, { en: "open another business or page", ar: "أفتح نشاطًا أو صفحة أخرى" },
    { words: { en: "switch change business page branch another account", ar: "تبديل غير النشاط المحل الصفحة الفرع تانية" } }, [
      { title: { en: "Tap your business name at the top of the screen", ar: "اضغط على اسم نشاطك في أعلى الشاشة" } },
      { title: { en: "Tap the business or the page you want", ar: "اضغط على النشاط أو الصفحة التي تريدها" }, line: { en: "It opens at once.", ar: "يفتح فورًا." } },
    ]),
  short("language", { en: "Change the app's language", ar: "تغيير لغة التطبيق" }, { en: "change the language", ar: "أغيّر اللغة" },
    { words: { en: "language arabic english عربي", ar: "لغة اللغة عربي انجليزي إنجليزي english" } }, [
      { title: { en: "Tap العربية at the top of the screen", ar: "اضغط «English» في أعلى الشاشة" }, line: { en: "It changes at once. This is the app only, not your page.", ar: "تتغير فورًا. هذه لغة التطبيق فقط، لا لغة صفحتك." } },
    ]),
  short("sign-out", { en: "Sign out", ar: "تسجيل الخروج" }, { en: "sign out", ar: "أسجّل الخروج" },
    { words: { en: "sign out log out logout exit leave account", ar: "خروج تسجيل الخروج اخرج اطلع الحساب" } }, [
      { title: { en: "Tap your business name at the top of the screen", ar: "اضغط على اسم نشاطك في أعلى الشاشة" } },
      {
        title: { en: "Tap Sign out", ar: "اضغط «تسجيل الخروج»" },
        line: { en: "It signs you out at once. If some orders are saved only on this phone, it first asks you to download them.",
          ar: "يخرجك فورًا. وإذا كانت طلبات محفوظة على هذا الهاتف فقط، يطلب منك أولًا تنزيلها." },
      },
    ]),
  short("app-update", { en: "Update the app", ar: "تحديث التطبيق" }, { en: "update the app", ar: "أحدّث التطبيق" },
    { words: { en: "update new version refresh reload app", ar: "تحديث حدث نسخة جديدة التطبيق" } }, [
      {
        title: { en: "When you see A new version of NexTap is ready, tap Update", ar: "عندما ترى «نسخة جديدة من NexTap جاهزة»، اضغط «تحديث»" },
        line: { en: "The app reloads. Save what you are doing first, or tap Later.", ar: "يُعاد فتح التطبيق. احفظ عملك أولًا، أو اضغط «لاحقًا»." },
      },
    ]),
];

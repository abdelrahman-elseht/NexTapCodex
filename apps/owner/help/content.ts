// Owns the words of the owner app's "How to use" guide (screens/help.tsx), in English and Arabic, in one place so each
// new feature adds its topic here. Plain words for people who never used a computer: short steps, one action each.
// Facts must match the features they describe (order history: order-history/INDEX.md; counter mode: counter-ring/INDEX.md;
// sold out: workers/.../domain/catalog-sold-out.ts). Update the topic in the same change as the feature.
// Videos: put an unlisted YouTube id in a topic's `video`; the guide shows a Watch video button and loads YouTube only on tap.

export type HelpTopic = {
  id: string;
  title: string;
  steps: string[];
  /** Things that can go wrong or be lost; shown with a warning mark. */
  careful?: string[] | undefined;
  tips?: string[] | undefined;
  /** Optional unlisted YouTube video id (the 11 characters after "v="); add it here, no code change needed. */
  video?: string | undefined;
};

export type HelpPart = { id: "owner" | "cashier"; title: string; intro: string; topics: HelpTopic[] };

type Pair = [en: string, ar: string];
type TopicPairs = { id: string; title: Pair; steps: Pair[]; careful?: Pair[]; tips?: Pair[]; video?: string };
type PartPairs = { id: HelpPart["id"]; title: Pair; intro: Pair; topics: TopicPairs[] };

const parts: PartPairs[] = [
  {
    id: "cashier",
    title: ["For the cashier", "للكاشير"],
    intro: ["Your daily work: take orders, ring, stamp. Nothing here can break the page.", "عملك اليومي: استقبال الطلبات، الجرس، الختم. لا شيء هنا يمكن أن يُفسد الصفحة."],
    topics: [
      {
        id: "new-order",
        title: ["A new order arrives", "وصول طلب جديد"],
        steps: [
          ["The phone rings or shows a notification.", "يرن الهاتف أو يظهر إشعار."],
          ["Tap it. The order opens with each item on its own line.", "اضغط عليه. يفتح الطلب وكل صنف في سطر."],
          ["Prepare the order.", "جهّز الطلب."],
          ["Tap Done when it is handed over. Tap Ignore only for a fake order.", "اضغط تم عند التسليم. اضغط تجاهل فقط لطلب وهمي."],
        ],
        tips: [["Delivery orders show the address and WhatsApp number. Tap the number to open the chat.", "طلبات التوصيل تعرض العنوان ورقم واتساب. اضغط الرقم لفتح المحادثة."]],
      },
      {
        id: "ring",
        title: ["Keep the ring on", "إبقاء الجرس يعمل"],
        steps: [
          ["The owner turns on Counter mode once, in Pager devices.", "يشغّل المالك وضع الكاونتر مرة واحدة من أجهزة الاستدعاء."],
          ["Keep the app open on the screen at the counter.", "اترك التطبيق مفتوحًا على الشاشة عند الكاشير."],
          ["If you see Turn ring on, tap it once.", "إذا ظهر زر تشغيل الرنة، اضغطه مرة واحدة."],
          ["A new order rings again and again until you tap it.", "الطلب الجديد يرن باستمرار حتى تضغط عليه."],
        ],
        careful: [
          ["If the app is closed or the phone is locked, you get a normal notification that sounds once.", "إذا كان التطبيق مغلقًا أو الهاتف مقفولًا، يصلك إشعار عادي يرن مرة واحدة."],
          ["Turn the volume up. On iPhone the ring uses the media volume: press volume up while it rings.", "ارفع الصوت. في الآيفون يستخدم الجرس صوت الوسائط: اضغط زر رفع الصوت أثناء الرنين."],
          ["After the app is closed and opened again, the phone asks you to tap once to turn the ring back on. Phones need one tap before they may play sound.", "بعد إغلاق التطبيق وفتحه، يطلب منك الهاتف ضغطة واحدة لإعادة تشغيل الجرس. الهواتف تحتاج ضغطة قبل تشغيل الصوت."],
        ],
        tips: [["Keep the phone on its charger: the screen stays on while the app is open.", "اترك الهاتف على الشاحن: الشاشة تبقى مضاءة والتطبيق مفتوح."]],
      },
      {
        id: "stamp",
        title: ["Give a loyalty stamp", "إعطاء ختم ولاء"],
        steps: [
          ["Open the order.", "افتح الطلب."],
          ["Check the WhatsApp number matches the guest's chat.", "تأكد أن رقم واتساب هو نفس رقم محادثة الضيف."],
          ["Tap Stamp loyalty card. The screen shows how many stamps the guest has.", "اضغط ختم بطاقة الولاء. تظهر الشاشة عدد أختام الضيف."],
        ],
        careful: [["One order gets one stamp. There is a wait between two stamps on the same card.", "كل طلب له ختم واحد. يوجد وقت انتظار بين ختمين على نفس البطاقة."]],
        tips: [["Only the last 3 digits of the guest's number are shown to you, to keep it private.", "يظهر لك آخر ٣ أرقام فقط من رقم الضيف للحفاظ على خصوصيته."]],
      },
      {
        id: "pin",
        title: ["Cashier mode and your PIN", "وضع الكاشير ورقمك السري"],
        steps: [
          ["On the counter phone, tap your name.", "على هاتف الكاشير، اضغط اسمك."],
          ["Type your 4 to 6 digit PIN.", "اكتب رقمك السري من ٤ إلى ٦ أرقام."],
          ["Only orders and stamps show. The menu and offers are hidden.", "تظهر الطلبات والأختام فقط. القائمة والعروض مخفية."],
        ],
        careful: [
          ["Never tell anyone your PIN. Stamps are counted under your name.", "لا تخبر أحدًا برقمك السري. الأختام تُحسب باسمك."],
          ["After many wrong PINs the name locks for a while. Ask the owner for a new PIN.", "بعد محاولات خاطئة كثيرة يُقفل الاسم لفترة. اطلب من المالك رقمًا جديدًا."],
        ],
      },
    ],
  },
  {
    id: "owner",
    title: ["For the owner", "للمالك"],
    intro: ["Set things up once, then check in when you need to.", "اضبط الأشياء مرة واحدة، ثم راجعها عند الحاجة."],
    topics: [
      {
        id: "install",
        title: ["Put the app on the Home Screen", "ضع التطبيق على الشاشة الرئيسية"],
        steps: [
          ["iPhone: open the app in Safari, tap Share, then Add to Home Screen.", "آيفون: افتح التطبيق في سفاري، اضغط مشاركة، ثم إضافة إلى الشاشة الرئيسية."],
          ["Android: open it in Chrome, tap the menu, then Add to Home screen or Install app.", "أندرويد: افتحه في كروم، اضغط القائمة، ثم إضافة إلى الشاشة الرئيسية أو تثبيت التطبيق."],
          ["Always open the app from that icon.", "افتح التطبيق دائمًا من هذه الأيقونة."],
        ],
        careful: [["iPhone sends order notifications only to the app opened from the Home Screen, not to a Safari tab.", "الآيفون يرسل إشعارات الطلبات فقط للتطبيق المفتوح من الشاشة الرئيسية، وليس من تبويب سفاري."]],
      },
      {
        id: "pager",
        title: ["Connect a phone for orders", "ربط هاتف لاستقبال الطلبات"],
        steps: [
          ["Open the menu, then Pager devices.", "افتح القائمة، ثم أجهزة الاستدعاء."],
          ["Tap Connect this device and allow notifications.", "اضغط ربط هذا الجهاز واسمح بالإشعارات."],
          ["Tap Send test ring to check it works.", "اضغط إرسال جرس تجريبي للتأكد أنه يعمل."],
        ],
        tips: [["Connect every phone that should get orders. Each phone is connected on its own.", "اربط كل هاتف يجب أن يستقبل الطلبات. كل هاتف يُربط وحده."]],
      },
      {
        id: "cashiers",
        title: ["Add cashiers and turn on cashier mode", "إضافة الكاشير وتشغيل وضع الكاشير"],
        steps: [
          ["Open Loyalty stamps.", "افتح أختام الولاء."],
          ["Add each cashier with a name and a PIN. Add at least one manager.", "أضف كل كاشير باسم ورقم سري. أضف مديرًا واحدًا على الأقل."],
          ["On the counter phone, connect it in Pager devices first.", "على هاتف الكاشير، اربطه أولًا من أجهزة الاستدعاء."],
          ["Then tap Turn on cashier mode on this phone.", "ثم اضغط شغّل وضع الكاشير على هذا الهاتف."],
        ],
        careful: [["Only a manager's PIN can take a phone out of cashier mode.", "رقم المدير السري فقط يُخرج الهاتف من وضع الكاشير."]],
      },
      {
        id: "history",
        title: ["Order history and the CSV file", "سجل الطلبات وملف CSV"],
        steps: [
          ["Open Order history.", "افتح سجل الطلبات."],
          ["Tap Download CSV or Share CSV to keep a copy.", "اضغط تنزيل CSV أو مشاركة CSV لحفظ نسخة."],
          ["Open the file in Excel or Google Sheets.", "افتح الملف في إكسل أو جوجل شيتس."],
        ],
        careful: [
          ["Orders are kept only on this phone, for 60 days. NexTap does not keep a copy.", "الطلبات محفوظة على هذا الهاتف فقط لمدة ٦٠ يومًا. نكست تاب لا يحتفظ بنسخة."],
          ["They are lost if you delete the app, clear the browser's website data, or lose or reset the phone.", "تضيع إذا حذفت التطبيق، أو مسحت بيانات المواقع من المتصفح، أو فقدت الهاتف أو أعدت ضبطه."],
        ],
        tips: [["Download the CSV once a week and keep it somewhere safe.", "نزّل ملف CSV مرة في الأسبوع واحفظه في مكان آمن."]],
      },
      {
        id: "sold-out",
        title: ["An item runs out", "نفاد صنف"],
        steps: [
          ["Open Catalog, or the item on your page.", "افتح الكتالوج، أو الصنف في صفحتك."],
          ["Turn on Sold out today. Guests see it right away.", "شغّل نفد اليوم. يراه الضيوف فورًا."],
        ],
        tips: [["It turns itself off at 4 in the morning the next day, so you don't have to remember.", "يتوقف وحده الساعة ٤ صباح اليوم التالي، فلا داعي لتذكّره."]],
      },
      {
        id: "edit",
        title: ["Change your menu, prices and offers", "تغيير القائمة والأسعار والعروض"],
        steps: [
          ["Open Pages to edit your page as guests see it.", "افتح الصفحات لتعديل صفحتك كما يراها الضيوف."],
          ["Tap the thing you want to change.", "اضغط على ما تريد تغييره."],
          ["Tap Publish. Guests see the change after publishing.", "اضغط نشر. يرى الضيوف التغيير بعد النشر."],
        ],
        tips: [["An offer can have a start and an end date, so it switches on and off by itself.", "يمكن للعرض أن يكون له تاريخ بداية ونهاية، فيبدأ وينتهي وحده."]],
      },
      {
        id: "share",
        title: ["Share your page and QR code", "مشاركة صفحتك ورمز QR"],
        steps: [
          ["Open Share & QR code.", "افتح المشاركة ورمز QR."],
          ["Tap Share to send it, or Print QR to put it on the tables.", "اضغط مشاركة لإرسالها، أو طباعة QR لوضعه على الطاولات."],
        ],
        tips: [["Each branch has its own link and QR code. Print the right one for each branch.", "لكل فرع رابطه ورمزه. اطبع الرمز الصحيح لكل فرع."]],
      },
    ],
  },
];

export function helpParts(locale: "en" | "ar"): HelpPart[] {
  const i = locale === "en" ? 0 : 1;
  return parts.map((part) => ({
    id: part.id,
    title: part.title[i],
    intro: part.intro[i],
    topics: part.topics.map((topic) => ({
      id: topic.id,
      title: topic.title[i],
      steps: topic.steps.map((step) => step[i]),
      careful: topic.careful?.map((line) => line[i]),
      tips: topic.tips?.map((line) => line[i]),
      video: topic.video && /^[\w-]{11}$/.test(topic.video) ? topic.video : undefined,
    })),
  }));
}

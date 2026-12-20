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
  /** How to do it on each kind of phone or computer, when that differs: iPhone, Android (Chrome, Samsung Internet), computer. */
  platforms?: Array<{ name: string; how: string }> | undefined;
  /** Optional unlisted YouTube video id (the 11 characters after "v="); add it here, no code change needed. */
  video?: string | undefined;
};

/** Features a topic or a line can depend on. orders: guests order and the pager rings (page runs in store, plan has the cart);
 * loyalty: stamps and cashier mode are on; catalog: the plan has products; delivery: the page takes delivery orders. */
export type HelpFeature = "orders" | "loyalty" | "catalog" | "delivery";

export type HelpPart = { id: "owner" | "cashier"; title: string; intro: string; topics: HelpTopic[] };

type Pair = [en: string, ar: string];
/** A line shown only when the business has every listed feature. */
type Line = Pair | [en: string, ar: string, needs: HelpFeature[]];
type TopicPairs = { id: string; title: Pair; needs?: HelpFeature[]; steps: Line[]; platforms?: Array<[name: Pair, how: Pair]>; careful?: Line[]; tips?: Line[]; video?: string };

// Platform names, shared so every topic names them the same way.
const IPHONE: Pair = ["iPhone or iPad", "آيفون أو آيباد"];
const ANDROID: Pair = ["Android (Chrome)", "أندرويد (كروم)"];
const SAMSUNG: Pair = ["Samsung Internet", "متصفح سامسونج"];
const COMPUTER: Pair = ["Computer (Chrome or Edge)", "كمبيوتر (كروم أو إيدج)"];
const MAC: Pair = ["Mac (Safari)", "ماك (سفاري)"];
type PartPairs = { id: HelpPart["id"]; title: Pair; intro: Pair; topics: TopicPairs[] };

const parts: PartPairs[] = [
  {
    id: "cashier",
    title: ["For the cashier", "للكاشير"],
    intro: ["Your daily work: take orders, ring, stamp. Nothing here can break the page.", "عملك اليومي: استقبال الطلبات، الجرس، الختم. لا شيء هنا يمكن أن يُفسد الصفحة."],
    topics: [
      {
        id: "new-order",
        needs: ["orders"],
        title: ["A new order arrives", "وصول طلب جديد"],
        steps: [
          ["The phone rings or shows a notification.", "يرن الهاتف أو يظهر إشعار."],
          ["Tap it. The order opens with each item on its own line.", "اضغط عليه. يفتح الطلب وكل صنف في سطر."],
          ["Tap Confirm order. The guest's phone then shows that the order is confirmed.", "اضغط تأكيد الطلب. يظهر على هاتف الضيف أن الطلب تم تأكيده."],
          ["Prepare the order.", "جهّز الطلب."],
          ["Tap Ignore (fake order) only for an order that is not real. The guest's page then says it was not accepted.", "اضغط تجاهل (طلب وهمي) فقط لطلب غير حقيقي. وستظهر للضيف رسالة أن الطلب لم يُقبل."],
        ],
        careful: [
          ["Until you confirm, the order waits on the guest's phone. After 5 minutes the guest's phone says it is not confirmed yet and offers to message or call you, so confirm it quickly.", "حتى تؤكد، يبقى الطلب في الانتظار على هاتف الضيف. بعد ٥ دقائق يظهر للضيف أن الطلب لم يُؤكد بعد ويمكنه مراسلتك أو الاتصال بك، فأكّده بسرعة."],
          ["The guest can cancel a waiting order in its first 10 minutes. If the order says the guest cancelled it, don't make it.", "يستطيع الضيف إلغاء الطلب المنتظر خلال أول ١٠ دقائق. إذا ظهر أن الضيف ألغى الطلب، لا تحضّره."],
          ["Delivery and pickup orders also wait on the guest's phone until you confirm them, even after the guest sends them on WhatsApp.", "طلبات التوصيل والاستلام أيضًا تنتظر على هاتف الضيف حتى تؤكدها، حتى بعد أن يرسلها الضيف على واتساب.", ["delivery"]],
          ["If a confirmed order was never received, open it and tap Cancel order (not received) the same day. In the owner app it is in Order history, Today. On the cashier phone, tap Today's confirmed orders. Its loyalty stamp is taken back too, and the order still counts in your busiest hours.", "إذا لم يُستلم طلب مؤكد، افتحه واضغط إلغاء الطلب (لم يُستلم) في نفس اليوم. في تطبيق المالك تجده في سجل الطلبات، اليوم. على هاتف الكاشير اضغط طلبات اليوم المؤكدة. يُسحب ختم الولاء الخاص به أيضًا، ويبقى الطلب محسوبًا في أكثر ساعات الطلبات."],
        ],
        tips: [
          ["Delivery orders show the address and WhatsApp number. Tap the number to open the chat.", "طلبات التوصيل تعرض العنوان ورقم واتساب. اضغط الرقم لفتح المحادثة.", ["delivery"]],
          ["Every connected phone gets the order. The first phone to confirm it counts, and the others see who confirmed it.", "كل هاتف مربوط يستقبل الطلب. أول هاتف يؤكده هو المعتمد، والباقي يرون من أكّده."],
        ],
      },
      {
        id: "ring",
        needs: ["orders"],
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
        needs: ["loyalty"],
        title: ["Give a loyalty stamp", "إعطاء ختم ولاء"],
        steps: [
          ["Open the order.", "افتح الطلب."],
          ["Check the WhatsApp number matches the guest's chat.", "تأكد أن رقم واتساب هو نفس رقم محادثة الضيف."],
          ["Tap Confirm order. An order with the guest's number gets its stamp at the same time, and the screen shows how many stamps the guest has.", "اضغط تأكيد الطلب. الطلب الذي فيه رقم الضيف يأخذ ختمه في نفس الوقت، وتظهر الشاشة عدد أختام الضيف."],
          ["Tap WhatsApp to send the guest their count.", "اضغط واتساب لإرسال عدد الأختام للضيف."],
        ],
        careful: [
          ["One order gets one stamp. There is a wait between two stamps on the same card.", "كل طلب له ختم واحد. يوجد وقت انتظار بين ختمين على نفس البطاقة."],
          ["If the owner set a minimum order for a stamp, smaller orders get no stamp. When the order has no total, check the bill, then tap The bill reached the minimum, stamp. In cashier mode, tick The bill is ... or more before you stamp.", "إذا حدد المالك حدًا أدنى للطلب لإعطاء ختم، لا تأخذ الطلبات الأصغر ختمًا. إذا لم يكن للطلب إجمالي، راجع الفاتورة ثم اضغط الفاتورة وصلت للحد الأدنى، اختم. في وضع الكاشير، ضع علامة على الفاتورة ... أو أكثر قبل الختم."],
          ["When the order gets no stamp, a short line under it says why, for example the guest got a stamp a short while ago. The order is still confirmed.", "إذا لم يأخذ الطلب ختمًا، يظهر تحته سطر قصير بالسبب، مثل أن الضيف أخذ ختمًا منذ قليل. ويبقى الطلب مؤكدًا."],
          ["On the cashier phone, sign in with your name first, or the order is confirmed without a stamp and you tap Stamp loyalty card after signing in.", "على هاتف الكاشير، سجّل الدخول باسمك أولًا، وإلا يُؤكد الطلب بدون ختم وتضغط ختم بطاقة الولاء بعد تسجيل الدخول."],
        ],
        tips: [
          ["Only the last 3 digits of the guest's number are shown to you, to keep it private.", "يظهر لك آخر ٣ أرقام فقط من رقم الضيف للحفاظ على خصوصيته."],
          ["A table order with no number: type the guest's WhatsApp number and tap Stamp loyalty card. A group order: count the guests at the table, then tap Stamp loyalty card. Both also confirm the order.", "طلب طاولة بدون رقم: اكتب رقم واتساب الضيف واضغط ختم بطاقة الولاء. طلب جماعي: عدّ الضيوف على الطاولة ثم اضغط ختم بطاقة الولاء. الاثنان يؤكدان الطلب أيضًا."],
        ],
      },
      {
        id: "pin",
        needs: ["loyalty"],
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
          ["Open the app link once in the phone's browser.", "افتح رابط التطبيق مرة في متصفح الهاتف."],
          ["Add it to the Home Screen the way your phone does it, below.", "أضفه إلى الشاشة الرئيسية بطريقة هاتفك، كما بالأسفل."],
          ["From now on, always open the app from that icon.", "من الآن، افتح التطبيق دائمًا من هذه الأيقونة."],
        ],
        platforms: [
          [IPHONE, ["In Safari, tap Share, then Add to Home Screen, then Add.", "في سفاري، اضغط مشاركة، ثم إضافة إلى الشاشة الرئيسية، ثم إضافة."]],
          [ANDROID, ["Tap the ⋮ menu, then Add to Home screen or Install app.", "اضغط قائمة ⋮، ثم إضافة إلى الشاشة الرئيسية أو تثبيت التطبيق."]],
          [SAMSUNG, ["Tap the ≡ menu, then Add page to, then Home screen.", "اضغط قائمة ≡، ثم إضافة الصفحة إلى، ثم الشاشة الرئيسية."]],
          [COMPUTER, ["Click the install icon at the right end of the address bar, or open the menu and choose Install.", "اضغط أيقونة التثبيت في نهاية شريط العنوان، أو افتح القائمة واختر تثبيت."]],
          [MAC, ["Choose File, then Add to Dock.", "اختر ملف، ثم إضافة إلى Dock."]],
        ],
        careful: [["iPhone sends order notifications only to the app opened from the Home Screen, not to a Safari tab.", "الآيفون يرسل إشعارات الطلبات فقط للتطبيق المفتوح من الشاشة الرئيسية، وليس من تبويب سفاري.", ["orders"]]],
        tips: [["To remove it later, see Turn things off or undo them.", "لإزالته لاحقًا، راجع إيقاف الأشياء أو التراجع عنها."]],
      },
      {
        id: "pager",
        needs: ["orders"],
        title: ["Connect a phone for orders", "ربط هاتف لاستقبال الطلبات"],
        steps: [
          ["Open the menu, then Pager devices.", "افتح القائمة، ثم أجهزة الاستدعاء."],
          ["Tap Connect this device.", "اضغط ربط هذا الجهاز."],
          ["When the phone asks about notifications, tap Allow.", "عندما يسألك الهاتف عن الإشعارات، اضغط سماح."],
          ["Tap Send test ring to check it works.", "اضغط إرسال جرس تجريبي للتأكد أنه يعمل."],
        ],
        platforms: [
          [IPHONE, ["Works only in the app opened from the Home Screen icon, on iOS 16.4 or newer.", "يعمل فقط في التطبيق المفتوح من أيقونة الشاشة الرئيسية، على iOS 16.4 أو أحدث."]],
          [ANDROID, ["Works in Chrome and in the Home Screen app.", "يعمل في كروم وفي تطبيق الشاشة الرئيسية."]],
          [SAMSUNG, ["Works the same as Chrome.", "يعمل مثل كروم."]],
          [COMPUTER, ["Click Allow in the box near the address bar. Rings come only while the browser is running.", "اضغط سماح في المربع قرب شريط العنوان. تصل الرنات فقط والمتصفح يعمل."]],
          [MAC, ["Click Allow. Rings come only while Safari or the Dock app is running.", "اضغط سماح. تصل الرنات فقط وسفاري أو تطبيق Dock يعمل."]],
        ],
        careful: [["If you tapped Block by mistake, the button cannot ask again. Turn notifications back on in the phone's settings, the same way as in Turn things off or undo them, but choose Allow.", "إذا ضغطت حظر بالخطأ، لا يستطيع الزر السؤال مرة أخرى. أعد تشغيل الإشعارات من إعدادات الهاتف، بنفس طريقة إيقاف الأشياء أو التراجع عنها، لكن اختر سماح."]],
        tips: [["Connect every phone that should get orders. Each phone is connected on its own.", "اربط كل هاتف يجب أن يستقبل الطلبات. كل هاتف يُربط وحده."]],
      },
      {
        id: "loyalty-setup",
        needs: ["orders"],
        title: ["Set up loyalty stamps", "إعداد أختام الولاء"],
        steps: [
          ["Open Loyalty stamps.", "افتح أختام الولاء."],
          ["Tick Stamps are on.", "ضع علامة على الأختام مفعّلة."],
          ["Type how many stamps give one free item, from 2 to 20.", "اكتب عدد الأختام لكل هدية، من ٢ إلى ٢٠."],
          ["Write the free item in English and in Arabic.", "اكتب الهدية بالإنجليزية وبالعربية."],
          ["To stamp only bigger orders, type a Minimum order for a stamp. Leave it empty or 0 for every order.", "لختم الطلبات الأكبر فقط، اكتب الحد الأدنى للطلب لإعطاء ختم. اتركه فارغًا أو ٠ لكل الطلبات."],
          ["Tap Save program. Stamps start only after you save.", "اضغط حفظ البرنامج. لا تبدأ الأختام إلا بعد الحفظ."],
          ["Then add your cashiers, as in Add cashiers and turn on cashier mode.", "ثم أضف الكاشير، كما في إضافة الكاشير وتشغيل وضع الكاشير."],
        ],
        careful: [
          ["When stamps are on, your page asks guests for their WhatsApp number at checkout. Turning stamps off hides that box.", "عند تفعيل الأختام، تطلب صفحتك رقم واتساب الضيف عند الطلب. إيقاف الأختام يخفي هذا المربع."],
          ["Wait between stamps on one card stops one visit getting two stamps. Set it in minutes, hours or days. 0 means no wait.", "المدة بين ختمين لنفس البطاقة تمنع ختم الزيارة مرتين. اضبطها بالدقائق أو الساعات أو الأيام. ٠ تعني بلا انتظار."],
          ["An order from your page is checked against the minimum on its total without delivery.", "الطلب من صفحتك يُقارن بالحد الأدنى على إجماليه بدون التوصيل."],
          ["Loyalty stamps come with tier 4. On tier 3 this screen shows only the cashier phone.", "أختام الولاء متوفرة في الباقة ٤. في الباقة ٣ تعرض هذه الشاشة هاتف الكاشير فقط."],
        ],
        tips: [
          ["Most stamps one cashier can give a day limits mistakes and misuse.", "أقصى أختام لكاشير في اليوم يحدّ من الأخطاء وسوء الاستخدام."],
          ["To fix a guest's stamps, or to delete a guest's card when they ask, use Fix a guest's stamps and Remove a guest at the bottom of Loyalty stamps.", "لتصحيح أختام ضيف، أو حذف بطاقته عند طلبه، استخدم تصحيح أختام ضيف وحذف ضيف أسفل أختام الولاء."],
          ["A team member can change the program and fix a guest's count if you give them that in People & access. Cashier PINs and removing a guest stay yours.", "يستطيع أحد فريقك تعديل البرنامج وتصحيح أختام ضيف إذا منحته ذلك من الأشخاص والصلاحيات. الأرقام السرية للكاشير وحذف الضيف تبقى لك."],
        ],
      },
      {
        id: "cashiers",
        // cashier mode starts at tier 3 (one cashier and one manager there), stamps or not (owner, Dec 16)
        needs: ["orders"],
        title: ["Add cashiers and turn on cashier mode", "إضافة الكاشير وتشغيل وضع الكاشير"],
        steps: [
          ["Open Loyalty stamps. On tier 3 it shows only the cashier phone: one cashier and one manager.", "افتح أختام الولاء. في الباقة ٣ تعرض هاتف الكاشير فقط: كاشير واحد ومدير واحد."],
          ["Add each cashier with a name and a PIN. Add at least one manager.", "أضف كل كاشير باسم ورقم سري. أضف مديرًا واحدًا على الأقل."],
          ["On the counter phone, connect it in Pager devices first.", "على هاتف الكاشير، اربطه أولًا من أجهزة الاستدعاء."],
          ["Then tap Turn on cashier mode on this phone.", "ثم اضغط شغّل وضع الكاشير على هذا الهاتف."],
        ],
        careful: [["Only a manager's PIN can take a phone out of cashier mode.", "رقم المدير السري فقط يُخرج الهاتف من وضع الكاشير."]],
      },
      {
        id: "history",
        needs: ["orders"],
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
        needs: ["catalog"],
        title: ["An item runs out", "نفاد صنف"],
        steps: [
          ["Open Products, or the item on your page.", "افتح المنتجات، أو الصنف في صفحتك."],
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
        tips: [["An offer can have a start and an end date, so it switches on and off by itself.", "يمكن للعرض أن يكون له تاريخ بداية ونهاية، فيبدأ وينتهي وحده.", ["catalog"]]],
      },
      {
        id: "order-types",
        needs: ["catalog"],
        title: ["Choose how guests get their order", "اختيار طريقة استلام الضيف لطلبه"],
        steps: [
          ["Open Pages.", "افتح الصفحات."],
          ["Tap the cart icon at the bottom of your page.", "اضغط أيقونة السلة أسفل صفحتك."],
          ["Tap the box where guests choose how to get their order.", "اضغط المربع الذي يختار فيه الضيف طريقة استلام طلبه."],
          ["Tick On-site, Delivery or Pickup. Keep at least one on.", "اختر في المكان أو توصيل أو استلام. أبقِ نوعًا واحدًا على الأقل."],
          ["Tap Done, then Publish.", "اضغط تم، ثم نشر."],
        ],
        tips: [["Some business types offer only some order types.", "بعض أنواع النشاط تقدم بعض أنواع الطلب فقط."]],
      },
      {
        id: "order-charges",
        needs: ["catalog"],
        title: ["Currency, tax, service and delivery fee", "العملة والضريبة والخدمة ورسوم التوصيل"],
        steps: [
          ["Open Pages.", "افتح الصفحات."],
          ["Tap the cart icon at the bottom of your page, then tap the totals box.", "اضغط أيقونة السلة أسفل صفحتك، ثم اضغط مربع الإجمالي."],
          ["Pick your currency. It is used for every price on your page.", "اختر عملتك. تُستخدم لكل الأسعار في صفحتك."],
          ["Type the tax and pick the order types it applies to.", "اكتب الضريبة واختر أنواع الطلب التي تُطبَّق عليها."],
          ["Type the on-site service as a percent or as an amount.", "اكتب خدمة المكان كنسبة أو كمبلغ."],
          ["Type the delivery fee.", "اكتب رسوم التوصيل.", ["delivery"]],
          ["Tap Done, then Publish.", "اضغط تم، ثم نشر."],
        ],
        careful: [["Changing the currency does not change your numbers: 100 stays 100. Check your prices after you change it.", "تغيير العملة لا يغيّر أرقامك: ١٠٠ تبقى ١٠٠. راجع أسعارك بعد تغييرها."]],
        tips: [
          ["Leave a box empty if you don't charge it.", "اترك الخانة فارغة إذا لم تكن تحصّلها."],
          ["The window shows the total of a 100 order for each order type, so you can check it before you publish.", "تعرض النافذة إجمالي طلب بقيمة ١٠٠ لكل نوع طلب، لتراجعه قبل النشر."],
          ["Under the charges, Offers at checkout adds offers such as free delivery or a percent off above a minimum order. Tap Add an offer.", "تحت الرسوم، تضيف عروض الطلب عروضًا مثل التوصيل المجاني أو خصم نسبة فوق حد أدنى للطلب. اضغط أضف عرضًا."],
        ],
      },
      {
        id: "whatsapp-messages",
        needs: ["catalog"],
        title: ["Change the button messages", "تغيير رسائل الأزرار"],
        steps: [
          ["Open Pages.", "افتح الصفحات."],
          ["Tap Customer view and add any item to the cart.", "اضغط عرض العميل وأضف أي صنف إلى السلة."],
          ["Tap Edit, tap the cart icon, then tap the button that sends the order.", "اضغط تعديل، ثم أيقونة السلة، ثم الزر الذي يرسل الطلب."],
          ["The Button messages window opens. Type your own words in any box. Leave a box empty to keep the words shown in it.", "تفتح نافذة رسائل الأزرار. اكتب كلماتك في أي خانة. اترك الخانة فارغة للإبقاء على النص الظاهر فيها."],
          ["Check the examples under the boxes, then tap Done and Publish.", "راجع الأمثلة تحت الخانات، ثم اضغط تم ونشر."],
        ],
        careful: [["The messages are written in your page's language. Guests see them before they press send.", "الرسائل تُكتب بلغة صفحتك. يراها الضيف قبل أن يضغط إرسال."]],
        tips: [
          ["Under Book now on services, choose where the Book now button sends guests: WhatsApp, a call, SMS, email or a booking link. Each service can change this in its own card.", "تحت زر الحجز في الخدمات، اختر أين يرسل زر الحجز الضيف: واتساب أو مكالمة أو رسالة نصية أو بريد أو رابط حجز. يمكن لكل خدمة تغيير ذلك من بطاقتها."],
          ["In the Book now message, tap a word under the box to add your business name or the service the guest picked.", "في رسالة الحجز، اضغط كلمة تحت الخانة لإضافة اسم نشاطك أو الخدمة التي اختارها الضيف."],
        ],
      },
      {
        id: "wifi",
        title: ["Share your guest Wi-Fi", "مشاركة واي فاي الضيوف"],
        steps: [
          ["Open Wi-Fi setup.", "افتح إعداد Wi-Fi."],
          ["Type the network name and the password, or tick Open network (no password).", "اكتب اسم الشبكة وكلمة المرور، أو اختر شبكة مفتوحة (بلا كلمة مرور)."],
          ["To ask visitors for details first, turn on Ask visitors for details and tap Add field for each box they fill in.", "لطلب بيانات الزوار أولًا، فعّل طلب بيانات الزوار واضغط إضافة حقل لكل خانة يملؤونها."],
          ["Tap Done, then publish the page.", "اضغط تم، ثم انشر الصفحة."],
        ],
        careful: [["Visitor details are deleted after the days you choose in Keep visitor data, from 1 to 7.", "تُحذف بيانات الزوار بعد الأيام التي تختارها في الاحتفاظ ببيانات الزوار، من ١ إلى ٧."]],
        tips: [["People who fill in the form appear in Wi-Fi sign-ups.", "من يملأ النموذج يظهر في تسجيلات الواي فاي."]],
      },
      {
        id: "planned-changes",
        title: ["Plan a change ahead of time", "جدولة تغيير مسبقًا"],
        steps: [
          ["Open Planned changes.", "افتح تغييرات مجدولة."],
          ["Tap New schedule and choose what changes.", "اضغط جدول جديد واختر ما سيتغير."],
          ["Pick when it starts and when it ends.", "اختر وقت البداية ووقت النهاية."],
          ["Tap Publish schedule. It goes live on its own at that time.", "اضغط نشر الجدول. يظهر وحده في وقته."],
        ],
        tips: [["Save draft keeps it without publishing. Cancel schedule takes it off the live page.", "حفظ المسودة يحتفظ به دون نشر. إلغاء الجدول يزيله من الصفحة المنشورة."]],
      },
      {
        id: "people",
        title: ["Invite someone to help", "دعوة شخص للمساعدة"],
        steps: [
          ["Open People & access.", "افتح الأشخاص والصلاحيات."],
          ["Type their email address and tap Send invitation.", "اكتب بريده الإلكتروني واضغط إرسال الدعوة."],
          ["After they accept, tick what they can do on each page, then tap Save page access. Always tick See this page.", "بعد قبوله الدعوة، اختر ما يمكنه فعله في كل صفحة، ثم اضغط حفظ صلاحيات الصفحة. اختر دائمًا رؤية هذه الصفحة."],
        ],
        tips: [
          ["If the email did not arrive, tap Resend. Tap Revoke to cancel an invitation.", "إذا لم يصل البريد، اضغط إعادة الإرسال. اضغط إلغاء لإلغاء الدعوة."],
          ["Change loyalty stamps and fix a guest's count also needs Edit the page.", "تعديل أختام الولاء وتصحيح أختام ضيف يحتاج أيضًا تعديل الصفحة.", ["orders"]],
        ],
      },
      {
        id: "page-link",
        title: ["Change your page link", "تغيير رابط صفحتك"],
        steps: [
          ["Open Change page link.", "افتح تغيير رابط الصفحة."],
          ["Type the new link name and the reason, then tap Send request.", "اكتب اسم الرابط الجديد والسبب، ثم اضغط إرسال الطلب."],
        ],
        careful: [["Your current link keeps working until NexTap approves the new one. Print new QR codes after it changes.", "يبقى رابطك الحالي يعمل حتى توافق NexTap على الجديد. اطبع رموز QR جديدة بعد تغييره."]],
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
      {
        id: "undo",
        title: ["Turn things off or undo them", "إيقاف الأشياء أو التراجع عنها"],
        steps: [
          ["Stop orders ringing on a phone: open Pager devices, tap Remove next to that phone, then Remove device.", "لإيقاف رنين الطلبات على هاتف: افتح أجهزة الاستدعاء، اضغط إزالة بجانب الهاتف، ثم إزالة الجهاز.", ["orders"]],
          ["Stop the counter ring: open Pager devices, then tap Turn off under Counter mode. The screen then sleeps as usual.", "لإيقاف رنين الكاونتر: افتح أجهزة الاستدعاء، ثم اضغط إيقاف تحت وضع الكاونتر. بعدها تنطفئ الشاشة كالمعتاد.", ["orders"]],
          ["Take a phone out of cashier mode: on that phone tap Leave cashier mode and type a manager PIN, or open Loyalty stamps and tap Turn off next to the phone.", "لإخراج هاتف من وضع الكاشير: اضغط على الهاتف الخروج من وضع الكاشير واكتب رقم مدير، أو افتح أختام الولاء واضغط إيقاف بجانب الهاتف.", ["loyalty"]],
          ["Block notifications in the phone's settings, below. Do this only if you no longer want orders on that phone.", "احظر الإشعارات من إعدادات الهاتف، كما بالأسفل. افعل هذا فقط إذا لم تعد تريد الطلبات على هذا الهاتف."],
        ],
        platforms: [
          [IPHONE, ["Settings, then Notifications, then the app's name, then turn off Allow Notifications. To remove the app, press and hold its icon, then Remove App or Delete.", "الإعدادات، ثم الإشعارات، ثم اسم التطبيق، ثم أوقف السماح بالإشعارات. لحذف التطبيق، اضغط مطولًا على أيقونته، ثم إزالة التطبيق أو حذف."]],
          [ANDROID, ["Chrome ⋮ menu, then Settings, Site settings, Notifications, pick the site, then Block. To remove the app, press and hold its icon, then Uninstall or Remove.", "قائمة كروم ⋮، ثم الإعدادات، إعدادات المواقع، الإشعارات، اختر الموقع، ثم حظر. لحذف التطبيق، اضغط مطولًا على أيقونته، ثم إلغاء التثبيت أو إزالة."]],
          [SAMSUNG, ["≡ menu, then Settings, Sites and downloads, Notifications, then turn the site off. Remove the app by pressing and holding its icon.", "قائمة ≡، ثم الإعدادات، المواقع والتنزيلات، الإشعارات، ثم أوقف الموقع. احذف التطبيق بالضغط مطولًا على أيقونته."]],
          [COMPUTER, ["Click the icon at the left end of the address bar, then set Notifications to Block. To remove the installed app, open it, open its menu, then Uninstall.", "اضغط الأيقونة في بداية شريط العنوان، ثم اجعل الإشعارات حظر. لحذف التطبيق المثبت، افتحه، افتح قائمته، ثم إلغاء التثبيت."]],
          [MAC, ["Safari, then Settings, Websites, Notifications, then Deny for the site. A Dock app is turned off in System Settings, then Notifications.", "سفاري، ثم الإعدادات، المواقع، الإشعارات، ثم رفض للموقع. تطبيق Dock يُوقف من إعدادات النظام، ثم الإشعارات."]],
        ],
        careful: [["Download the order CSV before you remove the app. Removing it can delete the order history kept on that phone.", "نزّل ملف CSV للطلبات قبل حذف التطبيق. حذفه قد يمسح سجل الطلبات المحفوظ على هذا الهاتف.", ["orders"]]],
        tips: [
          ["The app also asks the browser to keep the order history when the phone runs low on space. You see nothing change. To undo it, clear this site's data in the browser's settings, which also deletes the order history on that phone.", "يطلب التطبيق أيضًا من المتصفح الاحتفاظ بسجل الطلبات عندما تقل مساحة الهاتف. لن ترى أي تغيير. للتراجع، امسح بيانات هذا الموقع من إعدادات المتصفح، وهذا يمسح أيضًا سجل الطلبات على هذا الهاتف.", ["orders"]],
          ["The app asks the phone for nothing else. Photos you add are picked by you each time and are not a lasting permission.", "التطبيق لا يطلب من الهاتف أي شيء آخر. الصور التي تضيفها تختارها أنت كل مرة وليست إذنًا دائمًا."],
        ],
      },
    ],
  },
];

/** The guide for this business: one shared text, with topics and lines for features it lacks left out.
 * `has` defaults to every feature, so a missing answer shows more, never less. Parts left with no topics are dropped. */
export function helpParts(locale: "en" | "ar", has: (feature: HelpFeature) => boolean = () => true): HelpPart[] {
  const i = locale === "en" ? 0 : 1;
  const shown = (needs: HelpFeature[] | undefined) => (needs ?? []).every(has);
  const lines = (list: Line[] | undefined) => list?.filter((line) => shown(line[2])).map((line) => line[i]);
  return parts.map((part) => ({
    id: part.id,
    title: part.title[i],
    intro: part.intro[i],
    topics: part.topics.filter((topic) => shown(topic.needs)).map((topic) => ({
      id: topic.id,
      title: topic.title[i],
      steps: lines(topic.steps) ?? [],
      careful: lines(topic.careful),
      tips: lines(topic.tips),
      platforms: topic.platforms?.map(([name, how]) => ({ name: name[i], how: how[i] })),
      video: topic.video && /^[\w-]{11}$/.test(topic.video) ? topic.video : undefined,
    })),
  })).filter((part) => part.topics.length > 0);
}

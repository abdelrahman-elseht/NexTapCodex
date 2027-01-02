// The page tours, one for every screen in the menu: what each part is for, in the order the parts stand on the
// screen. A part whose marker is not on screen (plan, permission, empty list, setting off) is left out (tour/engine.ts).
// Look only: nothing on the page can be tapped. Kept apart from the lessons so the offer can load them alone.
import type { Anchor } from "../anchors";
import type { Step, Topic, Words } from "../types";
import { step, w } from "./steps";
import { pagerName } from "../../pager-name";

const part = (anchor: Anchor, name: Words, say: Words): Step => step("read", anchor, name, say);
const tour = (screen: string, title: Words, parts: Step[]): Topic =>
  ({ id: `tour-${screen}`, tour: true, title, steps: parts.map((one) => ({ ...one, screen })) });

const HELP_LINK = part("tour.how", w("How to do this", "كيف أفعل هذا"),
  w("Short steps with pictures for the jobs on this screen.", "خطوات قصيرة بالصور لمهام هذه الشاشة."));
const STYLE = part("template.choices", w("Page template", "قالب الصفحة"),
  w("Your page's look. You pick it once. Then NexTap can change it.", "شكل صفحتك. تختاره مرة واحدة، وبعدها تغيّره NexTap."));

export const tours: readonly Topic[] = [
  tour("overview", w("Home", "الرئيسية"), [
    part("tour.home.status", w("What needs you", "المطلوب منك"), w("If something needs you, it shows here with its button.", "إذا احتاج شيء إليك، يظهر هنا مع زره.")),
    part("tour.home.today", w("Today", "اليوم"), w("Today's money and orders. Tap to see them.", "مبالغ وطلبات اليوم. اضغط لرؤيتها.")),
    part("tour.home.orders", w("Taking orders", "استقبال الطلبات"), w("Dark means open. Tap one to stop or turn it on.", "الغامق يعني مفتوح. اضغط عليه لإيقافه أو تشغيله.")),
    part("tour.home.jobs", w("Your jobs", "مهامك"), w("Tap a job here to open its screen.", "اضغط على أي مهمة لفتح شاشتها.")),
    part("nav.menu", w("More", "المزيد"), w("Every other screen is here.", "باقي الشاشات هنا.")),
    part("tour.home.copy", w("Editing link", "رابط التعديل"), w("Copies your page editor's link. It is not for customers.", "ينسخ رابط تعديل صفحتك. ليس للعملاء.")),
    part("tour.quick", w("Quick actions", "إجراءات سريعة"), w("Shortcuts for the screen you are on.", "اختصارات للشاشة التي أنت فيها.")),
  ]),
  tour("order-history", w("Order history", "سجل الطلبات"), [
    HELP_LINK,
    part("tour.orders.view", w("Orders or Sales", "الطلبات أو المبيعات"), w("Sales shows what sells and when.", "«المبيعات» تعرض ما يُباع ومتى.")),
    part("tour.orders.range", w("Choose days", "اختر الأيام"), w("Pick which days of orders you want to see.", "اختر أيام الطلبات التي تريد رؤيتها.")),
    part("tour.orders.list", w("Orders", "الطلبات"), w("Your orders. Tap one to see everything in it.", "طلباتك. اضغط على أي طلب لرؤية تفاصيله.")),
    part("tour.orders.save", w("Download orders", "تنزيل الطلبات"), w("Saves these orders as a file.", "يحفظ هذه الطلبات في ملف.")),
    part("tour.orders.clear", w("Clear this phone's copy", "مسح نسخة هذا الهاتف"), w("Removes the orders saved on this phone. There is no undo.", "يمسح الطلبات المحفوظة على هذا الهاتف، ولا يمكن التراجع.")),
    part("tour.sales.presses", w("Page presses", "الضغط على صفحتك"), w("What customers press on your page, counted overnight.", "ما يضغط عليه العملاء في صفحتك. يُحسب ليلًا.")),
  ]),
  tour("loyalty", w("Loyalty stamps", "أختام الولاء"), [
    HELP_LINK,
    part("loyalty.tab-card", w("Three tabs", "ثلاثة أقسام"), w("Customers, the stamp card and staff each have one.", "لكلٍّ من العملاء والبطاقة والموظفين قسم.")),
    part("loyalty.on", w("Stamps on", "تشغيل الأختام"), w("Turns stamp collecting for your customers on or off.", "يشغّل جمع الأختام للعملاء أو يوقفه.")),
    part("loyalty.cashiers", w("Staff", "الموظفين"), w("Add your staff here. Each signs in with a PIN.", "أضف موظفيك هنا، ويدخل كل منهم برقم سري.")),
    part("loyalty.counter-mode", w("Cashier phone", "هاتف الكاشير"), w("Makes this phone show only orders and stamps.", "يجعل هذا الهاتف يعرض الطلبات والأختام فقط.")),
    part("tour.loyalty.summary", w("Last 14 days", "آخر 14 يومًا"), w("Stamps and free items given in the last two weeks.", "الأختام والهدايا التي مُنحت خلال آخر أسبوعين.")),
    part("tour.loyalty.fix", w("Find a card", "البحث عن بطاقة"), w("Correct a customer's stamps using their phone number.", "صحّح أختام العميل برقم هاتفه.")),
  ]),
  tour("pager-devices", w(pagerName.en, pagerName.ar), [
    HELP_LINK,
    part("pager.tab-settings", w("Order settings", "إعدادات الطلبات"), w("Stop orders, counter mode, tables and times are here.", "هنا إيقاف الطلبات ووضع الكاونتر والطاولات والأوقات.")),
    part("tour.pager.devices", w("Connected phones", "الهواتف المرتبطة"), w("Your phones. Tap one for its name and tables.", "هواتفك. اضغط على هاتف لرؤية اسمه وطاولاته.")),
    part("pager.test", w("Test ring", "جرس تجريبي"), w("Sends a test ring to check that phones ring.", "يرسل رنة تجريبية للتأكد من أن الهواتف ترن.")),
    part("pager.connect", w("Connect", "ربط"), w("Tap once on each waiter's phone, so it rings.", "اضغط مرة على هاتف كل نادل ليرن.")),
  ]),
  tour("share", w("Share & QR code", "المشاركة ورمز QR"), [
    HELP_LINK,
    part("tour.share.branches", w("Branches", "الفروع"), w("Each branch has its own link and code.", "لكل فرع رابط ورمز خاص به.")),
    part("share.qr", w("QR code", "رمز QR"), w("Customers scan this with their camera to open your page.", "يمسحه العميل بالكاميرا فتفتح صفحتك.")),
    part("tour.share.link", w("Page link", "رابط الصفحة"), w("This is your page's address on the internet.", "هذا عنوان صفحتك على الإنترنت.")),
    part("share.share", w("Share", "مشاركة"), w("Sends your page's link to someone.", "يرسل رابط صفحتك لمن تريد.")),
    part("share.print", w("Print QR", "طباعة QR"), w("Prints the code, ready for tables or the door.", "يطبع الرمز للطاولات أو الباب.")),
    part("share.png", w("PNG", "صورة PNG"), w("Downloads the code as a picture for your designer.", "ينزّل الرمز صورةً للمصمم.")),
  ]),
  tour("help", w("How to use", "طريقة الاستخدام"), [
    part("tour.help.search", w("Search", "بحث"), w("Type a word, like price, to find the steps.", "اكتب كلمة مثل «سعر» للوصول إلى الخطوات.")),
    part("tour.help.screens", w("Screens", "الشاشات"), w("Tap a screen's picture to see its jobs.", "اضغط على صورة الشاشة لترى مهامها.")),
    part("tour.help.jobs", w("I want to...", "أريد أن..."), w("Everyday jobs, each with steps and pictures.", "مهامك اليومية، لكل منها خطوات وصور.")),
    part("tour.help.questions", w("Common questions", "أسئلة شائعة"), w("Answers for when something does not look right.", "إجابات عندما يبدو شيء غير صحيح.")),
    part("tour.help.contact", w("Contact NexTap", "تواصل مع NexTap"), w("Still stuck? Message NexTap on WhatsApp.", "ما زلت محتارًا؟ راسل NexTap على واتساب.")),
  ]),
  tour("pages", w("Your page", "صفحتك"), [
    part("part.update", w("Today's news", "خبر اليوم"), w("A short line customers see on your page.", "سطر قصير يراه العملاء في صفحتك.")),
    part("part.opening-hours", w("Opening hours", "ساعات العمل"), w("Set several days at once.", "حدد عدة أيام مرة واحدة.")),
    part("part.photos", w("Photos", "الصور"), w("Your gallery and cover photo.", "صور معرضك وصورة الغلاف.")),
    part("part.contact", w("Phone and links", "الأرقام والروابط"), w("Your numbers, directions, reviews and social links.", "أرقامك والاتجاهات والتقييمات وروابط التواصل.")),
    part("part.more", w("Everything else", "كل الباقي"), w("Every other part of your page.", "باقي أجزاء صفحتك.")),
    part("part.see", w("See my page", "عرض صفحتي"), w("See it as customers will, before you publish.", "شاهدها كما يراها العميل قبل النشر.")),
    part("pages.publish", w("Publish", "نشر"), w("Customers see your changes only after this.", "لا يرى العملاء تعديلاتك إلا بعد النشر.")),
  ]),
  tour("catalog", w("Products", "المنتجات"), [
    part("catalog.list", w("Your products", "منتجاتك"), w("Type a new price here. Tap a name for the rest.", "اكتب السعر الجديد هنا. واضغط على الاسم لباقي التفاصيل.")),
    part("catalog.product.offer", w("Offers", "العروض"), w("Put an item on offer, with a start and an end.", "ضع عرضًا على صنف، ببداية ونهاية.")),
    part("catalog.product.sold-out", w("Sold out", "نفد"), w("Ran out? Switch it on. Customers see it at once.", "نفد؟ شغّله. يراه العملاء فورًا.")),
    part("catalog.add", w("Add a product", "إضافة منتج"), w("Add something new: name, price, category.", "أضف منتجًا جديدًا: الاسم والسعر والفئة.")),
    part("catalog.publish", w("Publish", "النشر"), w("Customers see your changes only after this.", "لا يرى العملاء تعديلاتك إلا بعد النشر.")),
    part("catalog.categories", w("Categories", "الفئات"), w("Customers only see products that are in a category.", "لا يرى العملاء إلا المنتجات التي داخل فئة.")),
  ]),
  tour("schedules", w("Planned changes", "تغييرات مجدولة"), [
    part("tour.schedules.about", w("Planned changes", "تغييرات مجدولة"), w("A later change starts by itself, even with your phone off.", "التغيير المجدول يبدأ وحده، حتى لو كان هاتفك مغلقًا.")),
    part("schedules.new", w("New schedule", "جدول جديد"), w("Plan new hours, a closed day, an announcement or an offer.", "جهّز ساعات جديدة، أو يوم إغلاق، أو إعلانًا، أو عرضًا.")),
    part("tour.schedules.list", w("Your plans", "خططك"), w("Your plans wait here. Edit or cancel them.", "تظهر خططك هنا، ويمكنك تعديلها أو إلغاؤها.")),
  ]),
  tour("media", w("Media", "الوسائط"), [
    part("tour.media.about", w("Photos", "الصور"), w("Add photos where they go, like on a product.", "أضف الصورة من مكانها، مثل صفحة المنتج.")),
    part("tour.media.library", w("Your photos", "صورك"), w("Your photos, and whether your page uses each one.", "صورك، ومكتوب هل تستخدمها صفحتك.")),
    part("tour.media.delete", w("Delete", "حذف"), w("Only photos your page does not use can be deleted.", "تُحذف فقط الصور التي لا تستخدمها صفحتك.")),
  ]),
  tour("analytics", w("Page presses", "الضغط على صفحتك"), [
    part("tour.stats.locked", w("Tap counts", "عدّ الضغطات"), w("Your plan does not count taps. NexTap can change it.", "خطتك لا تعدّ الضغطات. يمكن لـ NexTap تغييرها.")),
    part("tour.stats.about", w("Page presses", "الضغط على صفحتك"), w("Counted overnight, so today's presses show tomorrow.", "يُحسب ليلًا، فتظهر ضغطات اليوم غدًا.")),
    part("tour.stats.taps", w("Last 30 days", "آخر 30 يومًا"), w("How often customers pressed buttons and opened items.", "كم مرة ضغط العملاء على الأزرار وفتحوا الأصناف.")),
  ]),
  tour("leads", w("Wi-Fi sign-ups", "تسجيلات الواي فاي"), [
    part("leads.export", w("Export CSV", "تصدير CSV"), w("Downloads these sign-ups as a file to keep.", "ينزّل هذه التسجيلات في ملف تحتفظ به.")),
    part("tour.leads.filters", w("Find", "البحث"), w("Search a sign-up by a word or by dates.", "ابحث عن تسجيل بكلمة أو بتاريخ.")),
    part("tour.leads.list", w("Sign-ups", "التسجيلات"), w("What customers filled in to get your Wi-Fi password.", "البيانات التي كتبها العملاء ليحصلوا على كلمة مرور الواي فاي.")),
  ]),
  tour("wifi", w("Wi-Fi setup", "إعداد الواي فاي"), [
    part("wifi.section", w("Network", "الشبكة"), w("Your Wi-Fi name and password, which customers get.", "اسم الشبكة وكلمة المرور التي يحصل عليها العملاء.")),
    part("wifi.ask", w("Visitor details", "بيانات العميل"), w("Ask customers for details first. Their answers delete themselves within 7 days.", "اطلب بيانات العميل أولًا. تُحذف الإجابات خلال 7 أيام على الأكثر.")),
    part("editor.done", w("Done", "تم"), w("Saves it. Customers see it after you publish.", "يحفظ التعديل، ويراه العملاء بعد النشر.")),
  ]),
  tour("requests", w("Change page link", "تغيير رابط الصفحة"), [
    part("tour.requests.name", w("New link", "رابط جديد"), w("Write the new web address you want here.", "اكتب هنا العنوان الجديد الذي تريده.")),
    part("requests.send", w("Send request", "إرسال الطلب"), w("NexTap must approve it. Your old link keeps working.", "يجب أن توافق NexTap، ويظل رابطك القديم يعمل.")),
    part("tour.requests.status", w("Request status", "حالة الطلب"), w("See here whether NexTap approved your request.", "هنا تعرف هل وافقت NexTap على طلبك.")),
  ]),
  tour("collaborators", w("People & access", "الأشخاص والصلاحيات"), [
    part("tour.how", w("Help", "المساعدة"), w("Tap the question mark for the steps of each job.", "اضغط علامة الاستفهام لترى خطوات كل مهمة.")),
    part("collaborators.open", w("Invite someone", "دعوة شخص"), w("They can do nothing until you choose what.", "لا يمكنه فعل شيء حتى تختار صلاحياته.")),
    part("tour.team.people", w("Your team", "فريقك"), w("Tap a person to choose what they can do.", "اضغط على شخص لتحدد ما يمكنه فعله.")),
    part("tour.team.invites", w("Invitations", "الدعوات"), w("Who you invited. Send again or cancel here.", "من دعوتهم. يمكنك إعادة الإرسال أو الإلغاء هنا.")),
  ]),
  tour("telegram", w("Telegram bot", "بوت تيليجرام"), [
    part("tour.telegram.page", w("Page", "الصفحة"), w("The bot works on the page you choose here.", "يعمل البوت على الصفحة التي تختارها هنا.")),
    part("tour.telegram.who", w("Who uses it", "من يستخدمه"), w("You, or one helper who can see this page.", "أنت، أو مساعد واحد يمكنه رؤية هذه الصفحة.")),
    part("tour.telegram.connect", w("Connect Telegram", "ربط تيليجرام"), w("Makes a link that works once. Open it and press Start.", "ينشئ رابطًا يعمل مرة واحدة. افتحه واضغط Start.")),
    part("tour.telegram.link", w("Your link", "الرابط"), w("Whoever opens it and presses Start is connected.", "من يفتحه ويضغط Start يتم ربطه.")),
    part("tour.telegram.connected", w("Who is connected", "من المتصل"), w("The bot answers this person only.", "يرد البوت على هذا الشخص فقط.")),
  ]),
  tour("usage", w("Plan & usage", "الخطة والاستخدام"), [
    part("tour.usage.contact", w("Change plan", "تغيير الخطة"), w("Only NexTap changes your plan. Message them here.", "NexTap وحدها تغيّر خطتك. راسلها من هنا.")),
    part("tour.usage.plan", w("Your plan", "خطتك"), w("Your tier, Pro on or off, and the photos and items used.", "باقتك، وهل Pro مفعّل، وعدد الصور والأصناف المستخدمة.")),
    part("tour.usage.features", w("Features", "الميزات"), w("What you have, and which tier or Pro adds the rest.", "ما لديك، وما تضيفه كل باقة أو Pro.")),
    STYLE,
  ]),
];

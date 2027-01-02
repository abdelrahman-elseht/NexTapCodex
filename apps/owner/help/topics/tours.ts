// The page tours, one for every screen in the menu: what each part is for, in the order the parts stand on the
// screen. A part whose marker is not on screen (plan, permission, empty list, setting off) is left out (tour/engine.ts).
// Look only: nothing on the page can be tapped. Kept apart from the lessons so the offer can load them alone.
import type { Anchor } from "../anchors";
import type { HelpScreen, Step, Topic, Words } from "../types";
import { step, w } from "./steps";
import { pagerName } from "../../pager-name";

export const part = (anchor: Anchor, name: Words, say: Words): Step => step("read", anchor, name, say);
/** `help`: the Help screen with this page's written steps, second to the tour (first and last bubble). */
const tour = (screen: string, help: HelpScreen | null, title: Words, parts: Step[]): Topic =>
  ({ id: `tour-${screen}`, tour: true, ...(help ? { help } : {}), title, steps: parts.map((one) => ({ ...one, screen })) });

const STYLE = part("template.choices", w("Page template", "قالب الصفحة"),
  w("Your page's look. You pick it once. Then NexTap can change it.", "شكل صفحتك. تختاره مرة واحدة، وبعدها تغيّره NexTap."));

export const tours: readonly Topic[] = [
  tour("overview", "overview", w("Home", "الرئيسية"), [
    part("tour.home.status", w("What needs you", "المطلوب منك"), w("If something needs you, it shows here with its button.", "إذا احتاج شيء إليك، يظهر هنا مع زره.")),
    part("tour.home.today", w("Today", "اليوم"), w("Today's money and orders. Tap to see them.", "مبالغ وطلبات اليوم. اضغط لرؤيتها.")),
    part("tour.home.orders", w("Taking orders", "استقبال الطلبات"), w("Dark means open. Tap one to stop or turn it on.", "الغامق يعني مفتوح. اضغط عليه لإيقافه أو تشغيله.")),
    part("tour.home.jobs", w("Your jobs", "مهامك"), w("Tap a job here to open its screen.", "اضغط على أي مهمة لفتح شاشتها.")),
    // A phone ends here: the next two are on wide screens only, where the side menu is open instead.
    part("tour.home.more", w("More", "المزيد"), w("Every other screen is here. Contact NexTap is here too.", "باقي الشاشات هنا، ومعها «تواصل مع NexTap».")),
    part("tour.home.copy", w("Editing link", "رابط التعديل"), w("Copies your page editor's link. It is not for customers.", "ينسخ رابط تعديل صفحتك. ليس للعملاء.")),
    part("tour.quick", w("Quick actions", "إجراءات سريعة"), w("Shortcuts for the screen you are on.", "اختصارات للشاشة التي أنت فيها.")),
  ]),
  tour("order-history", "orders", w("Order history", "سجل الطلبات"), [
    part("tour.orders.view", w("Orders or Sales", "الطلبات أو المبيعات"), w("Sales shows what sells and when.", "«المبيعات» تعرض ما يُباع ومتى.")),
    part("tour.orders.range", w("Choose days", "اختر الأيام"), w("Pick which days you want to see.", "اختر الأيام التي تريد رؤيتها.")),
    part("tour.orders.list", w("Orders", "الطلبات"), w("Your orders. Tap one to see everything in it.", "طلباتك. اضغط على أي طلب لرؤية تفاصيله.")),
    part("tour.orders.save", w("Download orders", "تنزيل الطلبات"), w("Saves these orders as a file.", "يحفظ هذه الطلبات في ملف.")),
    part("tour.orders.clear", w("Clear this phone's copy", "مسح نسخة هذا الهاتف"), w("Removes the orders saved on this phone. There is no undo.", "يمسح الطلبات المحفوظة على هذا الهاتف، ولا يمكن التراجع.")),
    part("tour.sales.presses", w("Page presses", "الضغط على صفحتك"), w("What customers press on your page, counted overnight.", "ما يضغط عليه العملاء في صفحتك. يُحسب ليلًا.")),
  ]),
  tour("loyalty", "loyalty", w("Loyalty stamps", "أختام الولاء"), [
    part("tour.loyalty.tabs", w("Three tabs", "ثلاثة أقسام"), w("Customers, the stamp card and staff each have one.", "لكلٍّ من العملاء والبطاقة والموظفين قسم.")),
    // Customers; the last two only while stamps are off
    part("tour.loyalty.fix", w("Find a card", "البحث عن بطاقة"), w("Type a customer's phone number to see or correct their stamps.", "اكتب رقم هاتف العميل لترى أختامه أو تصححها.")),
    part("tour.loyalty.summary", w("Last 14 days", "آخر 14 يومًا"), w("Stamps and free items given in the last two weeks.", "الأختام والهدايا التي مُنحت خلال آخر أسبوعين.")),
    part("loyalty.customers-off", w("Stamps are off", "الأختام متوقفة"), w("Nobody collects stamps now. Stamps already given are kept.", "لا يجمع أحد الأختام الآن. والأختام السابقة محفوظة.")),
    part("tour.loyalty.turn-on", w("Turn stamps on", "تشغيل الأختام"), w("Press this when you want customers to collect stamps.", "اضغطه عندما تريد أن يجمع العملاء الأختام.")),
    // Stamp card
    part("loyalty.on", w("Stamps on or off", "تشغيل الأختام أو إيقافها"), w("Turns stamp collecting for your customers on or off.", "يشغّل جمع الأختام للعملاء أو يوقفه.")),
    part("loyalty.change", w("Change", "تغيير"), w("Choose how many stamps, and what the customer gets free.", "حدد عدد الأختام وما يحصل عليه العميل مجانًا.")),
    part("loyalty.rule-wait", w("Rules", "القواعد"), w("Rules like this one stop extra stamps. Tap one to change it.", "قواعد مثل هذه تمنع الأختام الزائدة. اضغط على أي قاعدة لتغييرها.")),
    // Staff
    part("loyalty.staff", w("Your staff", "موظفوك"), w("Tap a name to give a new PIN or turn them off.", "اضغط على اسم لتعطيه رقمًا سريًا جديدًا أو توقفه.")),
    part("loyalty.add-open", w("Add a cashier", "إضافة كاشير"), w("Add each person here. They sign in with their own PIN.", "أضف كل موظف هنا. يدخل كل منهم برقم سري خاص.")),
    part("loyalty.counter-mode", w("Cashier phone", "هاتف الكاشير"), w("Makes this phone show only orders and stamps.", "يجعل هذا الهاتف يعرض الطلبات والأختام فقط.")),
  ]),
  tour("pager-devices", "orders", w(pagerName.en, pagerName.ar), [
    part("pager.tabs", w("Two tabs", "قسمان"), w("One for the phones that ring, one for how orders work.", "قسم للهواتف التي ترن، وقسم لإعدادات الطلبات.")),
    // Phones
    part("tour.pager.devices", w("Connected phones", "الهواتف المرتبطة"), w("Your phones. Tap one for its name and tables.", "هواتفك. اضغط على هاتف لرؤية اسمه وطاولاته.")),
    part("pager.test", w("Test ring", "جرس تجريبي"), w("Sends a test ring to check that phones ring.", "يرسل رنة تجريبية للتأكد من أن الهواتف ترن.")),
    part("pager.connect", w("Connect", "ربط"), w("Tap once on each waiter's phone, so it rings.", "اضغط مرة على هاتف كل نادل ليرن.")),
    // Order settings
    part("tour.pager.stops", w("Stop orders", "إيقاف الطلبات"), w("Too busy or closed? Stop orders here, then open them again.", "زحام أو إغلاق؟ أوقف الطلبات هنا، ثم افتحها من جديد.")),
    part("pager.line-counter", w("Counter mode", "وضع الكاونتر"), w("Makes this phone ring until someone taps the new order.", "يجعل هذا الهاتف يرن حتى يضغط أحد على الطلب الجديد.")),
    part("pager.line-tables", w("Tables", "الطاولات"), w("Write how many tables you have, so wrong numbers are refused.", "اكتب عدد طاولاتك، فلا يُقبل رقم طاولة غير موجود.")),
    part("tour.pager.limits", w("Order limits", "حدود الطلبات"), w("Too many orders from one table or phone? Limit them here.", "طلبات كثيرة من طاولة أو هاتف واحد؟ ضع لها حدًا هنا.")),
  ]),
  tour("share", "share", w("Share & QR code", "المشاركة ورمز QR"), [
    part("tour.share.branches", w("Branches", "الفروع"), w("Each branch has its own link and code.", "لكل فرع رابط ورمز خاص به.")),
    part("share.qr", w("QR code", "رمز QR"), w("Customers scan this with their camera to open your page.", "يمسحه العميل بالكاميرا فتفتح صفحتك.")),
    part("tour.share.link", w("Page link", "رابط الصفحة"), w("This is your page's address on the internet.", "هذا عنوان صفحتك على الإنترنت.")),
    part("share.share", w("Share", "مشاركة"), w("Sends your page's link to someone.", "يرسل رابط صفحتك لمن تريد.")),
    part("share.print", w("Print QR", "طباعة QR"), w("Prints the code, ready for tables or the door.", "يطبع الرمز للطاولات أو الباب.")),
    part("share.png", w("PNG", "صورة PNG"), w("Downloads the code as a picture for your designer.", "ينزّل الرمز صورةً للمصمم.")),
  ]),
  tour("help", null, w("How to use", "طريقة الاستخدام"), [
    part("tour.help.search", w("Search", "بحث"), w("Type a word, like price, to find the steps.", "اكتب كلمة مثل «سعر» للوصول إلى الخطوات.")),
    part("tour.help.screens", w("Screens", "الشاشات"), w("Tap a screen's picture to see its jobs.", "اضغط على صورة الشاشة لترى مهامها.")),
    part("tour.help.jobs", w("I want to...", "أريد أن..."), w("Everyday jobs, each with steps and pictures.", "مهامك اليومية، لكل منها خطوات وصور.")),
    part("tour.help.questions", w("Common questions", "أسئلة شائعة"), w("Answers for when something does not look right.", "إجابات عندما يبدو شيء غير صحيح.")),
    part("tour.help.contact", w("Contact NexTap", "تواصل مع NexTap"), w("Still stuck? Message NexTap on WhatsApp.", "ما زلت محتارًا؟ راسل NexTap على واتساب.")),
  ]),
  tour("pages", "pages", w("Your page", "صفحتك"), [
    part("part.update", w("Today's news", "خبر اليوم"), w("A short line customers see on your page.", "سطر قصير يراه العملاء في صفحتك.")),
    part("part.opening-hours", w("Opening hours", "ساعات العمل"), w("Set several days at once.", "حدد عدة أيام مرة واحدة.")),
    part("part.photos", w("Photos", "الصور"), w("Your gallery and cover photo.", "صور معرضك وصورة الغلاف.")),
    part("part.contact", w("Phone and links", "الأرقام والروابط"), w("Your numbers, directions, reviews and social links.", "أرقامك والاتجاهات والتقييمات وروابط التواصل.")),
    part("part.more", w("Everything else", "كل الباقي"), w("Every other part of your page.", "باقي أجزاء صفحتك.")),
    part("part.see", w("See my page", "عرض صفحتي"), w("See it as customers will, before you publish.", "شاهدها كما يراها العميل قبل النشر.")),
    part("pages.publish", w("Publish", "نشر"), w("Customers see your changes only after this.", "لا يرى العملاء تعديلاتك إلا بعد النشر.")),
  ]),
  tour("catalog", "catalog", w("Products", "المنتجات"), [
    part("catalog.add", w("Add", "إضافة"), w("Add something new: name, price, category.", "أضف منتجًا جديدًا: الاسم والسعر والفئة.")),
    part("catalog.search", w("Search", "بحث"), w("A long menu? Type part of a name to find it.", "قائمتك طويلة؟ اكتب جزءًا من الاسم للوصول إليه.")),
    part("catalog.sold-out-today", w("Sold out today", "نفد اليوم"), w("Everything sold out now. Open it to sell an item again.", "كل ما نفد الآن. افتحه لإعادة بيع أي صنف.")),
    part("catalog.menu-times", w("Menu times", "أوقات القائمة"), w("Show part of your menu only at set hours, like breakfast.", "اعرض جزءًا من قائمتك في ساعات محددة فقط، مثل الفطور.")),
    part("catalog.category.heading", w("A category", "فئة"), w("Customers only see items in a category. Add or edit here.", "لا يرى العملاء إلا ما داخل فئة. أضف أو عدّل هنا.")),
    part("catalog.product", w("One product", "منتج واحد"), w("Change price, offer or sold out here. Tap the name for more.", "غيّر السعر أو العرض أو «نفد» هنا. واضغط الاسم للمزيد.")),
    part("catalog.publish", w("Publish", "النشر"), w("Customers see your changes only after this.", "لا يرى العملاء تعديلاتك إلا بعد النشر.")),
  ]),
  tour("schedules", "schedules", w("Planned changes", "تغييرات مجدولة"), [
    part("tour.schedules.about", w("Planned changes", "تغييرات مجدولة"), w("A later change starts by itself, even with your phone off.", "التغيير المجدول يبدأ وحده، حتى لو كان هاتفك مغلقًا.")),
    part("schedules.new", w("New schedule", "جدول جديد"), w("Plan new hours, a closed day, an announcement or an offer.", "جهّز ساعات جديدة، أو يوم إغلاق، أو إعلانًا، أو عرضًا.")),
    part("tour.schedules.list", w("Your plans", "خططك"), w("Your plans wait here. Edit or cancel them.", "تظهر خططك هنا، ويمكنك تعديلها أو إلغاؤها.")),
  ]),
  tour("media", "pages", w("Media", "الوسائط"), [
    part("tour.media.about", w("Photos", "الصور"), w("Add photos where they go, like on a product.", "أضف الصورة من مكانها، مثل صفحة المنتج.")),
    part("tour.media.library", w("Your photos", "صورك"), w("Your photos, and whether your page uses each one.", "صورك، ومكتوب هل تستخدمها صفحتك.")),
    part("tour.media.delete", w("Delete", "حذف"), w("Only photos your page does not use can be deleted.", "تُحذف فقط الصور التي لا تستخدمها صفحتك.")),
  ]),
  tour("analytics", "overview", w("Page presses", "الضغط على صفحتك"), [
    part("tour.stats.locked", w("Tap counts", "عدّ الضغطات"), w("Your plan does not count taps. NexTap can change it.", "خطتك لا تعدّ الضغطات. يمكن لـ NexTap تغييرها.")),
    part("tour.stats.about", w("Page presses", "الضغط على صفحتك"), w("Counted overnight, so today's presses show tomorrow.", "يُحسب ليلًا، فتظهر ضغطات اليوم غدًا.")),
    part("tour.stats.taps", w("Last 30 days", "آخر 30 يومًا"), w("How often customers pressed buttons and opened items.", "كم مرة ضغط العملاء على الأزرار وفتحوا الأصناف.")),
  ]),
  tour("leads", "wifi", w("Wi-Fi sign-ups", "تسجيلات الواي فاي"), [
    part("leads.export", w("Export CSV", "تصدير CSV"), w("Downloads these sign-ups as a file to keep.", "ينزّل هذه التسجيلات في ملف تحتفظ به.")),
    part("tour.leads.filters", w("Find", "البحث"), w("Search a sign-up by a word or by dates.", "ابحث عن تسجيل بكلمة أو بتاريخ.")),
    part("tour.leads.list", w("Sign-ups", "التسجيلات"), w("What customers filled in to get your Wi-Fi password.", "البيانات التي كتبها العملاء ليحصلوا على كلمة مرور الواي فاي.")),
  ]),
  tour("wifi", "wifi", w("Wi-Fi setup", "إعداد الواي فاي"), [
    part("wifi.section", w("Network", "الشبكة"), w("Your Wi-Fi name and password, which customers get.", "اسم الشبكة وكلمة المرور التي يحصل عليها العملاء.")),
    part("wifi.form-switch", w("Visitor details", "بيانات العميل"), w("Ask customers for details first. Their answers delete themselves within 7 days.", "اطلب بيانات العميل أولًا. تُحذف الإجابات خلال 7 أيام على الأكثر.")),
    part("editor.done", w("Done", "تم"), w("Saves it. Customers see it after you publish.", "يحفظ التعديل، ويراه العملاء بعد النشر.")),
  ]),
  tour("requests", "requests", w("Change page link", "تغيير رابط الصفحة"), [
    part("tour.requests.name", w("New link", "رابط جديد"), w("Write the new web address you want here.", "اكتب هنا العنوان الجديد الذي تريده.")),
    part("requests.send", w("Send request", "إرسال الطلب"), w("NexTap must approve it. Your old link keeps working.", "يجب أن توافق NexTap، ويظل رابطك القديم يعمل.")),
    part("tour.requests.status", w("Request status", "حالة الطلب"), w("See here whether NexTap approved your request.", "هنا تعرف هل وافقت NexTap على طلبك.")),
  ]),
  tour("collaborators", "collaborators", w("People & access", "الأشخاص والصلاحيات"), [
    part("tour.team.people", w("Your team", "فريقك"), w("Tap a person to choose what they can do.", "اضغط على شخص لتحدد ما يمكنه فعله.")),
    part("tour.team.invites", w("Invitations", "الدعوات"), w("Who you invited. Send again or cancel here.", "من دعوتهم. يمكنك إعادة الإرسال أو الإلغاء هنا.")),
    part("collaborators.open", w("Invite someone", "دعوة شخص"), w("They can do nothing until you choose what.", "لا يمكنه فعل شيء حتى تختار صلاحياته.")),
  ]),
  tour("telegram", null, w("Telegram bot", "بوت تيليجرام"), [
    part("tour.telegram.page", w("Page", "الصفحة"), w("The bot works on the page you choose here.", "يعمل البوت على الصفحة التي تختارها هنا.")),
    part("tour.telegram.who", w("Who uses it", "من يستخدمه"), w("You, or one helper who can see this page.", "أنت، أو مساعد واحد يمكنه رؤية هذه الصفحة.")),
    part("tour.telegram.connect", w("Connect Telegram", "ربط تيليجرام"), w("Makes a link that works once. Open it and press Start.", "ينشئ رابطًا يعمل مرة واحدة. افتحه واضغط Start.")),
    part("tour.telegram.link", w("Your link", "الرابط"), w("Whoever opens it and presses Start is connected.", "من يفتحه ويضغط Start يتم ربطه.")),
    part("tour.telegram.connected", w("Who is connected", "من المتصل"), w("The bot answers this person only.", "يرد البوت على هذا الشخص فقط.")),
  ]),
  tour("usage", "overview", w("Plan & usage", "الخطة والاستخدام"), [
    part("tour.usage.contact", w("Change plan", "تغيير الخطة"), w("Only NexTap changes your plan. Message them here.", "NexTap وحدها تغيّر خطتك. راسلها من هنا.")),
    part("tour.usage.plan", w("Your plan", "خطتك"), w("Your tier, Pro on or off, and the photos and items used.", "باقتك، وهل Pro مفعّل، وعدد الصور والأصناف المستخدمة.")),
    part("tour.usage.features", w("Features", "الميزات"), w("What you have, and which tier or Pro adds the rest.", "ما لديك، وما تضيفه كل باقة أو Pro.")),
    STYLE,
  ]),
];

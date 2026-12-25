// The page tours, one for every screen in the menu: what each part is for, in the order the parts stand on the
// screen. A part whose marker is not on screen (plan, permission, empty list, setting off) is left out (tour/engine.ts).
// Look only: nothing on the page can be tapped. Kept apart from the lessons so the offer can load them alone.
import type { Anchor } from "../anchors";
import type { Step, Topic, Words } from "../types";
import { step, w } from "./steps";

const part = (anchor: Anchor, name: Words, say: Words): Step => step("read", anchor, name, say);
const tour = (screen: string, title: Words, parts: Step[]): Topic =>
  ({ id: `tour-${screen}`, tour: true, title, steps: parts.map((one) => ({ ...one, screen })) });

const HELP_LINK = part("tour.how", w("How to do this", "كيف أفعل هذا"),
  w("Short steps with pictures for the jobs on this screen.", "خطوات قصيرة بالصور للحاجات اللي بتتعمل هنا."));
const STYLE = part("template.choices", w("Page style", "شكل الصفحة"),
  w("Pick your page's style. You can choose only once.", "اختار شكل صفحتك. الاختيار مرة واحدة بس."));

export const tours: readonly Topic[] = [
  tour("overview", w("Home", "الرئيسية"), [
    part("tour.home.status", w("What needs you", "المطلوب منك"), w("The most urgent thing to fix, with its button.", "أهم حاجة محتاجة تتظبط، ومعاها زرارها.")),
    part("tour.home.today", w("Today", "النهارده"), w("Today's money and orders. Tap to see them.", "فلوس وطلبات النهارده. دوس تشوفهم.")),
    part("tour.home.orders", w("Taking orders", "استقبال الطلبات"), w("Dark means open. Tap one to stop or turn it on.", "الغامق يعني مفتوح. دوس عليه توقّفه أو تشغّله.")),
    part("tour.home.jobs", w("Your jobs", "شغلك"), w("Tap a job here to open its screen.", "دوس على أي حاجة هنا تفتح شاشتها.")),
    part("nav.menu", w("Menu", "القايمة"), w("Every other screen is here.", "كل الشاشات التانية هنا.")),
    part("tour.home.copy", w("Editing link", "رابط التعديل"), w("Copies your page editor's link. It is not for guests.", "بينسخ لينك تعديل صفحتك. ده مش لينك العملاء.")),
    part("tour.quick", w("Shortcuts", "اختصارات"), w("Shortcuts for the screen you are on.", "اختصارات للشاشة اللي انت فيها.")),
  ]),
  tour("order-history", w("Order history", "سجل الطلبات"), [
    HELP_LINK,
    part("tour.orders.view", w("Orders or Sales", "الطلبات أو المبيعات"), w("Sales shows what sells and when.", "«المبيعات» بتعرض إيه اللي بيتباع وإمتى.")),
    part("tour.orders.range", w("Choose days", "اختار الأيام"), w("Pick which days of orders you want to see.", "اختار طلبات أنهي أيام عايز تشوفها.")),
    part("tour.orders.list", w("Orders", "الطلبات"), w("Your orders. Tap one to see everything in it.", "طلباتك. دوس على أي واحد تشوف كل تفاصيله.")),
    part("tour.orders.save", w("Download orders", "تنزيل الطلبات"), w("Saves these orders as a file.", "بينزّل الطلبات دي في ملف.")),
    part("tour.orders.clear", w("Clear this phone's copy", "مسح نسخة هذا الهاتف"), w("Removes the orders saved on this phone. There is no undo.", "بيمسح الطلبات المحفوظة على الموبايل ده، ومفيش رجوع.")),
  ]),
  tour("loyalty", w("Loyalty stamps", "أختام الولاء"), [
    HELP_LINK,
    part("loyalty.on", w("Stamps on", "الأختام مفعّلة"), w("Turns stamp collecting for your guests on or off.", "بيشغّل أو يقفل جمع الأختام للعملاء.")),
    part("loyalty.save", w("Save program", "حفظ البرنامج"), w("Changes to stamps start only after you save.", "تعديلات الأختام مش بتشتغل غير بعد «حفظ البرنامج».")),
    part("loyalty.cashiers", w("Cashiers", "الكاشير"), w("Add your staff here. Each signs in with a PIN.", "ضيف موظفينك هنا، وكل واحد بيدخل برقم سري.")),
    part("loyalty.counter-mode", w("Cashier mode", "وضع الكاشير"), w("Makes this phone show only orders and stamps.", "بيخلّي الموبايل ده يعرض الطلبات والأختام بس.")),
    part("tour.loyalty.summary", w("Last 14 days", "آخر ١٤ يومًا"), w("Stamps and free items given in the last two weeks.", "الأختام والهدايا اللي اتدّت في آخر ١٤ يوم.")),
    part("tour.loyalty.fix", w("Fix stamps", "تصحيح الأختام"), w("Correct a guest's stamps using their phone number.", "صحّح أختام أي عميل برقم تليفونه.")),
  ]),
  tour("pager-devices", w("Pager devices", "أجهزة الاستدعاء"), [
    HELP_LINK,
    part("pager.connect", w("Connect", "ربط"), w("Tap once on each waiter's phone, so it rings.", "دوس مرة على موبايل كل ويتر عشان يرن.")),
    part("tour.pager.counter", w("Counter mode", "وضع الكاونتر"), w("The counter phone keeps ringing until someone taps.", "موبايل الكاونتر بيفضل يرن لحد ما حد يدوس.")),
    part("pager.limits", w("Order limits", "حدود الطلبات"), w("Stops one table or phone flooding you with orders.", "بيمنع طاولة أو موبايل واحد يغرقكم طلبات.")),
    part("tour.pager.tables", w("Tables", "الطاولات"), w("Say how many tables you have, for table orders.", "اكتب عدد الطاولات عندك عشان طلبات الطاولة.")),
    part("pager.test", w("Test ring", "جرس تجريبي"), w("Sends a test ring to check that phones ring.", "بيبعت رنة تجربة تتأكد إن الموبايلات بترن.")),
    part("tour.pager.devices", w("Connected phones", "الموبايلات المربوطة"), w("Connected phones are listed here; remove old ones.", "الموبايلات المربوطة هنا، وتقدر تشيل القديم.")),
  ]),
  tour("share", w("Share & QR code", "المشاركة ورمز QR"), [
    HELP_LINK,
    part("tour.share.branches", w("Branches", "الفروع"), w("Each branch has its own link and code.", "كل فرع ليه لينك وكود لوحده.")),
    part("share.qr", w("QR code", "رمز QR"), w("Guests scan this with their camera to open your page.", "العميل يصوّر الكود ده بالكاميرا فتفتح صفحتك.")),
    part("tour.share.link", w("Page link", "رابط الصفحة"), w("This is your page's address on the internet.", "ده عنوان صفحتك على الإنترنت.")),
    part("share.share", w("Share", "مشاركة"), w("Sends your page's link to someone.", "بيبعت لينك صفحتك لأي حد.")),
    part("share.print", w("Print QR", "طباعة QR"), w("Prints the code, ready for tables or the door.", "بيطبع الكود تحطه على الطاولات أو الباب.")),
    part("share.png", w("PNG", "صورة PNG"), w("Downloads the code as a picture for your designer.", "بينزّل الكود صورة تديها للمصمم.")),
  ]),
  tour("help", w("How to use", "طريقة الاستخدام"), [
    part("tour.help.search", w("Search", "بحث"), w("Type a word, like price, to find the steps.", "اكتب كلمة، زي «سعر»، توصل للخطوات.")),
    part("tour.help.screens", w("Screens", "الشاشات"), w("Tap a screen's picture to see its jobs.", "دوس على صورة الشاشة تشوف اللي تقدر تعمله فيها.")),
    part("tour.help.jobs", w("I want to...", "عايز..."), w("Everyday jobs, each with steps and pictures.", "الحاجات اللي بتعملها كل يوم، بخطوات وصور.")),
    part("tour.help.questions", w("Common questions", "أسئلة شائعة"), w("Answers for when something does not look right.", "إجابات لما حاجة تبان مش مظبوطة.")),
    part("tour.help.contact", w("Contact NexTap", "كلّم NexTap"), w("Still stuck? Message NexTap on WhatsApp.", "لسه محتار؟ ابعت لـ NexTap على واتساب.")),
  ]),
  tour("pages", w("Your page", "صفحتك"), [
    part("pages.view", w("Edit or look", "تعديل أو عرض"), w("Customer view lets you check your changes first.", "«عرض العميل» بيوريك تعديلاتك قبل ما العملاء يشوفوها.")),
    part("pages.publish", w("Publish", "نشر"), w("Guests see your changes only after this.", "العملاء مش بيشوفوا تعديلاتك غير بعد ما تنشر.")),
    STYLE,
    part("pages.labels", w("Button text", "نصوص الأزرار"), w("Change the words on your page's buttons and titles.", "غيّر الكلام المكتوب على أزرار وعناوين صفحتك.")),
    part("pages.messages", w("Button messages", "رسائل الأزرار"), w("Change what guests' WhatsApp order message says.", "غيّر كلام رسالة الطلب اللي العميل بيبعتها على واتساب.")),
    part("pages.preview", w("Your page", "صفحتك"), w("Tap any part of your page to change it.", "دوس على أي حتة في صفحتك عشان تغيّرها.")),
  ]),
  tour("catalog", w("Products", "المنتجات"), [
    part("catalog.list", w("Your products", "منتجاتك"), w("Type a new price here. Tap a name for the rest.", "اكتب سعر جديد هنا. ودوس على الاسم للباقي.")),
    part("catalog.product.offer", w("Offers", "العروض"), w("Put an item on offer, with a start and an end.", "اعمل عرض على صنف، ببداية ونهاية.")),
    part("catalog.product.sold-out", w("Sold out", "نفد"), w("Ran out? Switch it on. Guests see it at once.", "خلص؟ شغّله. العملاء بيشوفوه على طول.")),
    part("catalog.add", w("Add a product", "إضافة منتج"), w("Add something new: name, price, category.", "ضيف حاجة جديدة: اسم وسعر وفئة.")),
    part("catalog.publish", w("Publish", "النشر"), w("Guests see your changes only after this.", "العملاء مش بيشوفوا تعديلاتك غير بعد ما تنشر.")),
    part("catalog.categories", w("Categories", "الفئات"), w("Guests only see products that are in a category.", "العملاء بيشوفوا بس المنتجات اللي جوه فئة.")),
  ]),
  tour("schedules", w("Planned changes", "تغييرات مجدولة"), [
    part("tour.schedules.about", w("Planned changes", "تغييرات مجدولة"), w("A later change starts by itself, even with your phone off.", "التغيير اللي ميعاده بعدين بيبدأ لوحده حتى لو موبايلك مقفول.")),
    part("schedules.new", w("New schedule", "جدول جديد"), w("Plan new hours, a closed day, news or an offer.", "جهّز مواعيد جديدة أو يوم إجازة أو إعلان أو عرض.")),
    part("tour.schedules.list", w("Your plans", "خططك"), w("Your plans wait here. Edit or cancel them.", "خططك بتظهر هنا، وتقدر تعدلها أو تلغيها.")),
  ]),
  tour("media", w("Media", "الوسائط"), [
    part("tour.media.about", w("Photos", "الصور"), w("Add photos where they go, like on a product.", "ضيف الصورة من مكانها، زي من المنتج نفسه.")),
    part("tour.media.library", w("Your photos", "صورك"), w("Your photos, and whether your page uses each one.", "كل صورك، ومكتوب كل واحدة مستخدمة ولا لأ.")),
    part("tour.media.delete", w("Delete", "حذف"), w("Only photos your page does not use can be deleted.", "تقدر تمسح بس الصور اللي الصفحة مش بتستخدمها.")),
  ]),
  tour("analytics", w("Stats", "الإحصائيات"), [
    part("tour.stats.locked", w("Tap counts", "عدّ الضغطات"), w("Your plan does not count taps. NexTap can change it.", "خطتك مش بتعدّ الضغطات. NexTap تقدر تغيّرها.")),
    part("tour.stats.about", w("Stats", "الإحصائيات"), w("Counted overnight, so today's taps show tomorrow.", "العدّ بيتم بالليل، فضغطات النهارده تظهر بكرة.")),
    part("tour.stats.taps", w("Last 30 days", "آخر 30 يوماً"), w("How often guests tapped each button and item.", "كل زرار وصنف العملاء داسوا عليه كام مرة.")),
    part("tour.stats.hours", w("Busy hours", "ساعات الزحمة"), w("When most orders come, so you can plan staff.", "أكتر ساعات بييجي فيها طلبات، عشان تظبط الشغل.")),
  ]),
  tour("leads", w("Wi-Fi sign-ups", "تسجيلات الواي فاي"), [
    part("leads.export", w("Export CSV", "تصدير CSV"), w("Downloads these sign-ups as a file to keep.", "بينزّل التسجيلات دي في ملف تحتفظ بيه.")),
    part("tour.leads.filters", w("Find", "دوّر"), w("Search a sign-up by a word or by dates.", "دوّر على تسجيل بكلمة أو بتاريخ.")),
    part("tour.leads.list", w("Sign-ups", "التسجيلات"), w("What guests filled in to get your Wi-Fi password.", "البيانات اللي العملاء كتبوها عشان ياخدوا باسورد الواي فاي.")),
  ]),
  tour("wifi", w("Wi-Fi setup", "إعداد الواي فاي"), [
    part("wifi.section", w("Network", "الشبكة"), w("Your Wi-Fi name and password, which guests get.", "اسم وباسورد الواي فاي اللي العملاء هياخدوهم.")),
    part("wifi.ask", w("Visitor form", "نموذج الزوار"), w("Ask guests for details before they see the password.", "اطلب بيانات من العميل قبل ما يشوف الباسورد.")),
    part("tour.wifi.keep", w("Keep data", "حفظ البيانات"), w("Guests' details delete themselves after this many days.", "بيانات العملاء بتتمسح لوحدها بعد الأيام دي.")),
    part("editor.done", w("Done", "تم"), w("Saves it. Guests see it after you publish.", "بيحفظ، والعملاء يشوفوه بعد ما تنشر الصفحة.")),
  ]),
  tour("requests", w("Change page link", "تغيير رابط الصفحة"), [
    part("tour.requests.name", w("New link", "رابط جديد"), w("Write the new web address you want here.", "اكتب هنا العنوان الجديد اللي عايزه.")),
    part("requests.send", w("Send request", "إرسال الطلب"), w("NexTap must approve it. Your old link keeps working.", "لازم NexTap توافق، ولينكك الحالي يفضل شغال.")),
    part("tour.requests.status", w("Request status", "حالة الطلب"), w("See here whether NexTap approved your request.", "هنا تعرف NexTap وافقت على طلبك ولا لسه.")),
  ]),
  tour("collaborators", w("People & access", "الأشخاص والصلاحيات"), [
    part("collaborators.email", w("Email", "البريد"), w("Type the email of someone who helps you.", "اكتب إيميل اللي بيساعدك في الشغل.")),
    part("collaborators.invite", w("Send invitation", "إرسال الدعوة"), w("They can do nothing until you choose what.", "مش هيقدر يعمل حاجة غير لما تختارله صلاحياته.")),
    part("tour.team.people", w("Your team", "فريقك"), w("Here you choose what each person can do.", "من هنا تحدد كل واحد يقدر يعمل إيه.")),
    part("tour.team.invites", w("Invitations", "الدعوات"), w("Who you invited. Send again or cancel here.", "مين دعوته، وتقدر تبعت تاني أو تلغي.")),
  ]),
  tour("usage", w("Plan & usage", "الخطة والاستخدام"), [
    part("tour.usage.contact", w("Change plan", "تغيير الخطة"), w("Only NexTap changes your plan. Message them here.", "NexTap بس هي اللي بتغيّر خطتك، كلّمهم من هنا.")),
    part("tour.usage.plan", w("Your plan", "خطتك"), w("Your tier and how many photos you use.", "فئة خطتك وعدد الصور اللي مستخدمها.")),
    part("tour.usage.features", w("Features", "الميزات"), w("What you have, and which tier adds the rest.", "إيه اللي عندك، والباقي في أنهي فئة.")),
    STYLE,
  ]),
];

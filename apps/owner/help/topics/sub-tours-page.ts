// The tours of Your page's own screens and windows (screens/live-editor/), joined into `pages` in sub-tours.ts, which says
// how they work. Parts stand in the order they have on the screen; only the ones shown are told.
import type { Topic } from "../types";
import { w } from "./steps";
import { part } from "./tours";

const DONE = w("Done", "تم");
const NAME = w("Name", "الاسم");
const SEE = w("See my page", "عرض صفحتي");
const MOVE = w("Move up", "نقل لأعلى");
const REMOVE = w("Remove", "حذف");
/** The Publish button at the bottom, there only while something waits. */
const publish = part("pages.publish", w("Publish", "نشر"), w("Customers see your changes only after this.", "لا يرى العملاء تعديلاتك إلا بعد النشر."));
const saved = w("Saves what you changed. Customers see it once you publish.", "يحفظ تعديلك، ويراه العملاء بعد النشر.");
const see = part("tour.look.see", SEE, w("Want to check? It opens your page as customers see it.", "تريد التأكد؟ يفتح صفحتك كما يراها العملاء."));

/** Where a button on the page leads, and its ready message (editors/cta-fields.tsx). */
const button = [
  part("tour.cta.to", w("It opens", "يفتح"), w("Choose where a press takes the customer, such as WhatsApp.", "اختر إلى أين ينتقل العميل عند الضغط، مثل واتساب.")),
  part("tour.cta.number", w("The address", "العنوان"), w("The number, email or link it opens. Check it is yours.", "الرقم أو البريد أو الرابط الذي يفتحه. تأكد أنه لك.")),
  part("tour.cta.message", w("Message", "الرسالة"), w("It comes ready written, so the customer only presses send.", "تظهر مكتوبة جاهزة، فلا يبقى للعميل إلا الإرسال.")),
  part("tour.cta.insert", w("Add to the message", "أضف إلى الرسالة"), w("Puts the card's name or price in, so you know which.", "يضيف اسم البطاقة أو سعرها لتعرف المقصود.")),
];

/** "What do you ask": the same screen from Your page and from the Wi-Fi page. */
const ask = { title: w("What you ask before the password", "ما تطلبه قبل كلمة المرور"), parts: [
  part("tour.ask.question", w("A question", "سؤال"), w("Tap a question to change its words, move it or remove it.", "اضغط على السؤال لتغيير كلامه أو نقله أو حذفه.")),
  part("tour.ask.type", w("Type", "النوع"), w("Pick what fits the answer, such as a phone number.", "اختر ما يناسب الإجابة، مثل رقم الهاتف.")),
  part("tour.ask.must", w("They must fill it", "يجب ملؤه"), w("Turn on only what you need. Fewer questions suit customers better.", "شغّله لما تحتاجه فقط. الأسئلة القليلة أسهل على العميل.")),
  part("tour.ask.add", w("Add a question", "إضافة سؤال"), w("Need to know something else? Add it here, like a birthday.", "تريد معرفة شيء آخر؟ أضفه من هنا، مثل تاريخ الميلاد.")),
  part("tour.ask.days", w("Answers are deleted", "حذف الإجابات"), w("Answers go by themselves after these days. Tap to change it.", "تُحذف الإجابات وحدها بعد هذه المدة. اضغط لتغييرها.")),
  part("tour.ask.answers", w("See the answers", "عرض الإجابات"), w("Read what customers wrote before those days end.", "اقرأ ما كتبه العملاء قبل انتهاء هذه المدة.")),
  part("editor.done", DONE, w("Finished with the questions? It saves them and goes back.", "انتهيت من الأسئلة؟ يحفظها ويعود بك.")),
] };

const tours = {
  "page-hours": { title: w("Opening hours", "ساعات العمل"), parts: [
    part("hours.days", w("Days", "الأيام"), w("Press every day that has the same hours. Dark ones are chosen.", "اضغط كل الأيام التي لها المواعيد نفسها. الغامق هو المختار.")),
    part("hours.same", w("All days", "كل الأيام"), w("Same hours all week? This picks every day at once.", "المواعيد واحدة طوال الأسبوع؟ يختار كل الأيام مرة واحدة.")),
    part("tour.hours.times", w("The times", "المواعيد"), w("When you open and close on the days you picked.", "متى تفتح ومتى تغلق في الأيام التي اخترتها.")),
    part("tour.hours.closed", w("Closed these days", "مغلق في هذه الأيام"), w("For your weekly day off. Customers then see “Closed”.", "ليوم إجازتك الأسبوعي. يرى العملاء عندها «مغلق».")),
    part("tour.hours.week", w("Your week", "أسبوعك"), w("The hours customers will see. Check them before you save.", "المواعيد التي سيراها العملاء. راجعها قبل الحفظ.")),
    part("tour.hours.special", w("Holiday or special day", "إجازة أو يوم خاص"), w("A holiday or shorter day? It replaces usual hours that day only.", "إجازة أو يوم أقصر؟ يحل محل المواعيد المعتادة في يومه فقط.")),
    part("tour.hours.add-day", w("Add a special day", "أضف يومًا خاصًا"), w("Closed or different hours today? Press one, then check its date.", "مغلق أو بمواعيد مختلفة اليوم؟ اضغط أحدهما ثم راجع التاريخ.")),
    part("tour.hours.save", w("Save", "حفظ"), w("Press it when finished. Customers see new hours after publishing.", "اضغطه عند الانتهاء. يرى العملاء المواعيد الجديدة بعد النشر.")),
  ] },
  "page-contact": { title: w("Phone and links", "الأرقام والروابط"), parts: [
    part("tour.contact.empty", w("Nothing yet", "لا شيء بعد"), w("Press “Add” to put your first one on your page.", "اضغط «إضافة» لتضع أول رقم أو رابط في صفحتك.")),
    part("list.row", w("A number or link", "رقم أو رابط"), w("Tap it to change it, hide it, move it or remove it.", "اضغطه لتغييره أو إخفائه أو نقله أو حذفه.")),
    part("tour.contact.payments", w("How customers pay", "كيف يدفع العملاء"), w("Your wallets, InstaPay and bank account, so customers can pay you.", "محافظك وإنستاباي وحسابك البنكي، ليعرف العميل كيف يدفع لك.")),
    part("part.social-links", w("Add", "إضافة"), w("A new number, WhatsApp or link? Add it once from here.", "رقم أو واتساب أو رابط جديد؟ أضفه مرة واحدة من هنا.")),
    publish,
  ] },
  "page-payments": { title: w("How customers pay", "كيف يدفع العملاء"), parts: [
    part("tour.contact.empty", w("Nothing yet", "لا شيء بعد"), w("Customers see no way to pay until you add one.", "لا يرى العملاء أي طريقة دفع حتى تضيف واحدة.")),
    part("list.row", w("A way to pay", "طريقة دفع"), w("Tap it to change it, move it or remove it.", "اضغطها لتغييرها أو نقلها أو حذفها.")),
    part("editor.add", w("Add", "إضافة"), w("Add Vodafone Cash, InstaPay or a bank account here.", "أضف فودافون كاش أو إنستاباي أو حسابًا بنكيًا من هنا.")),
    publish,
    part("part.back", w("Back", "رجوع"), w("Each change is saved already. Go back when you finish.", "كل تغيير محفوظ بالفعل. ارجع عندما تنتهي.")),
  ] },
  "page-contact-add": { title: w("Add a number or link", "إضافة رقم أو رابط"), parts: [
    part("tour.add.box", w("The number or link", "الرقم أو الرابط"), w("Type it here. We recognise what it is by ourselves.", "اكتبه هنا، ونتعرف نحن على نوعه.")),
    part("tour.add.paste", w("Paste", "لصق"), w("Copied a link from another app? Press this to put it in.", "نسخت رابطًا من تطبيق آخر؟ اضغط هنا لوضعه.")),
    part("tour.add.uses", w("Use it for", "استخدمه في"), w("Tick all that fit, like calls and WhatsApp on one number.", "علّم على كل ما يناسب، مثل الاتصال وواتساب على رقم واحد.")),
    part("tour.add.found", w("What we found", "ما وجدناه"), w("Check this is the right account before you add it.", "تأكد أن هذا هو الحساب الصحيح قبل إضافته.")),
    part("tour.add.name", NAME, w("Useful when you have two, such as “Delivery” and “Branch 2”.", "مفيد إذا كان لديك رقمان، مثل «التوصيل» و«فرع ٢».")),
    part("tour.add.change", w("Change where it shows", "غيّر أين يظهر"), w("Opens its name and places, if you don't want it everywhere.", "يفتح اسمه وأماكن ظهوره، إن لم ترده في كل مكان.")),
    part("tour.add.places", w("Where it shows", "أين يظهر"), w("Turn off any place where customers should not see it.", "أوقف أي مكان لا تريد أن يراه العملاء فيه.")),
    part("tour.add.icons", w("The icons", "الأيقونات"), w("Not sure what to type? Pick the kind here first.", "لا تعرف ماذا تكتب؟ اختر النوع من هنا أولًا.")),
    part("editor.done", w("Add", "إضافة"), w("Adds it to your page. Customers see it once you publish.", "يضيفه إلى صفحتك، ويراه العملاء بعد النشر.")),
  ] },
  "page-contact-entry": { title: w("One number or link", "رقم أو رابط"), parts: [
    part("tour.entry.value", w("The number or link", "الرقم أو الرابط"), w("Changed it? Type the new one here and keep the rest.", "تغيّر؟ اكتب الجديد هنا ويبقى الباقي كما هو.")),
    part("tour.entry.name", NAME, w("Useful when you have two, such as “Delivery” and “Branch 2”.", "مفيد إذا كان لديك رقمان، مثل «التوصيل» و«فرع ٢».")),
    part("tour.entry.handle", w("Account name on the card", "اسم الحساب على البطاقة"), w("The account name customers read, if you want one shown.", "اسم الحساب الذي يقرؤه العميل، إن أردت إظهاره.")),
    part("tour.entry.places", w("Where it shows", "أين يظهر"), w("Turn off any place where customers should not see it.", "أوقف أي مكان لا تريد أن يراه العملاء فيه.")),
    part("tour.entry.move", MOVE, w("Brings it earlier in the list. Put the most used first.", "يقدّمه في القائمة. ضع الأكثر استخدامًا أولًا.")),
    part("tour.entry.remove", REMOVE, w("No longer yours? It takes it off everywhere on your page.", "لم يعد لك؟ يحذفه من كل مكان في صفحتك.")),
    part("editor.done", w("Save", "حفظ"), saved),
    publish,
  ] },
  "page-saved-contact": { title: w("Saved contact", "جهة الاتصال المحفوظة"), parts: [
    part("tour.saved.card", w("The card", "البطاقة"), w("What a customer's phone keeps after they save your contact.", "ما يبقى في هاتف العميل بعد حفظ جهة اتصالك.")),
    part("tour.saved.links", w("Choose numbers and links", "اختر الأرقام والروابط"), w("A number missing or extra here? Choose which ones are saved.", "رقم ناقص أو زائد هنا؟ اختر ما يُحفظ منها.")),
    part("tour.saved.hours", w("Add opening hours", "أضف ساعات العمل"), w("Turn on so customers find your hours in their contacts.", "شغّله ليجد العميل مواعيدك في جهات اتصاله.")),
    part("tour.saved.about", w("Add description", "أضف الوصف"), w("Adds your About words, to remind them who you are.", "يضيف كلام «من نحن» ليتذكر العميل مكانك.")),
    part("tour.saved.note", w("Your own note", "ملاحظتك"), w("Anything else to remember, such as “Parking behind the shop”.", "أي شيء آخر يفيد، مثل «الموقف خلف المحل».")),
    part("editor.done", w("Save", "حفظ"), saved),
    publish,
  ] },
  "page-bottom": { title: w("Bottom of your page", "أسفل صفحتك"), parts: [
    part("list.picture", w("The picture", "الصورة"), w("The end of your page. It changes as you type.", "نهاية صفحتك. تتغير وأنت تكتب.")),
    part("tour.bottom.word", w("Big word", "الكلمة الكبيرة"), w("The large word at the end, usually your short name.", "الكلمة الكبيرة في النهاية، وغالبًا اسمك المختصر.")),
    part("tour.bottom.text", w("Your text", "كلامك"), w("A last line for customers, such as “See you soon”.", "سطر أخير للعميل، مثل «نراك قريبًا».")),
    part("tour.bottom.links", w("Links shown here", "الروابط الظاهرة هنا"), w("Too many at the bottom? Open it and turn some off.", "الروابط كثيرة في الأسفل؟ افتحها وأوقف بعضها.")),
    part("tour.bottom.logo", w("Footer logo", "شعار التذييل"), w("For a different logo at the bottom, like a white one.", "لشعار مختلف في الأسفل، مثل نسخة بيضاء.")),
    part("editor.done", w("Save", "حفظ"), saved),
    publish,
  ] },
  "page-identity": { title: w("Name, logo and cover", "الاسم والشعار والغلاف"), parts: [
    part("identity.picture", w("The picture", "الصورة"), w("The top of your page. Press anything on it to change it.", "أعلى صفحتك. اضغط على أي شيء فيها لتغييره.")),
    part("tour.identity.box", w("The box", "الخانة"), w("Type here and watch the picture above change.", "اكتب هنا وشاهد الصورة بالأعلى تتغير.")),
    part("tour.identity.hint", w("To save", "للحفظ"), w("Press “Done” on your keyboard. Customers see it once you publish.", "اضغط «تم» في لوحة المفاتيح. يراه العملاء بعد النشر.")),
    part("identity.cover", w("Cover", "الغلاف"), w("The wide photo at the top. Use your place or best dish.", "الصورة العريضة بالأعلى. استخدم صورة مكانك أو أفضل طبق.")),
    part("identity.logo", w("Logo", "الشعار"), w("The round picture customers know you by.", "الصورة الدائرية التي يعرفك بها العملاء.")),
    part("identity.name", NAME, w("Your business name, in each language of your page.", "اسم نشاطك، بكل لغة في صفحتك.")),
    part("identity.location", w("Location", "المكان"), w("A short line, such as the area. It helps customers choose.", "سطر قصير مثل اسم الحي، يساعد العميل على الاختيار.")),
    part("identity.rating", w("Rating", "التقييم"), w("Have a good Google rating? Show it here, or leave empty.", "تقييمك على جوجل جيد؟ اعرضه هنا، أو اتركه فارغًا.")),
    part("identity.status", w("Status", "الحالة"), w("What it says without opening hours, such as “Open now”.", "ما يظهر عندما لا توجد مواعيد عمل، مثل «مفتوح الآن».")),
  ] },
  "page-look": { title: w("Page style and words", "شكل الصفحة والكلام"), parts: [
    part("list.picture", w("The picture", "الصورة"), w("Your page as customers see it. It follows every change here.", "صفحتك كما يراها العملاء. تتبع كل تغيير هنا.")),
    part("part.style", w("Page style", "شكل الصفحة"), w("The colours and shape of your page. You choose it once.", "ألوان صفحتك وشكلها. تختاره مرة واحدة.")),
    part("look.language", w("Language", "اللغة"), w("Customers read English too? Show your page in two languages.", "عملاؤك يقرؤون الإنجليزية أيضًا؟ اعرض صفحتك بلغتين.")),
    part("pages.labels", w("Words on your page", "الكلمات على صفحتك"), w("Change what a button or title says, such as “Menu”.", "غيّر كلام زر أو عنوان، مثل «المنيو».")),
    part("pages.messages", w("WhatsApp messages", "رسائل واتساب"), w("The messages customers send you from your page, ready written.", "الرسائل الجاهزة التي يرسلها العملاء إليك من صفحتك.")),
    part("part.timezone", w("Time zone", "المنطقة الزمنية"), w("Your city's clock. Change it only if the time is wrong.", "ساعة مدينتك. غيّرها فقط إذا كان الوقت خطأ.")),
    publish,
  ] },
  "page-words": { title: w("Words on your page", "الكلمات على صفحتك"), parts: [
    part("list.picture", w("The picture", "الصورة"), w("Shows where the words below stand on your page.", "تعرض مكان الكلمات التالية في صفحتك.")),
    part("look.tabs", w("Which words", "أي كلمات"), w("Words are grouped by page. Pick where you saw the word.", "الكلمات مقسمة حسب الصفحة. اختر حيث رأيت الكلمة.")),
    part("tour.words.row", w("One word", "كلمة"), w("Don't like a word? Tap it to write your own.", "لا تعجبك كلمة؟ اضغطها لتكتب كلمتك.")),
    see, publish,
  ] },
  "page-word": { title: w("One word on your page", "كلمة على صفحتك"), parts: [
    part("list.picture", w("The picture", "الصورة"), w("Shows where these words stand on your page.", "تعرض مكان هذه الكلمات في صفحتك.")),
    part("tour.line.box", w("Your words", "كلامك"), w("Type here to say it your own way.", "اكتب هنا لتقولها بطريقتك.")),
    part("tour.line.second", w("The other language", "اللغة الأخرى"), w("Your page has two languages. Write it for those customers too.", "صفحتك بلغتين. اكتبها أيضًا لمن يقرأ باللغة الأخرى.")),
    part("tour.line.reset", w("Use the first words again", "استخدم الكلمات الأولى"), w("Changed your mind? It brings back the words we started with.", "غيّرت رأيك؟ يعيد الكلمات التي بدأت بها الصفحة.")),
    part("editor.done", DONE, saved),
  ] },
  "page-messages": { title: w("WhatsApp messages", "رسائل واتساب"), parts: [
    part("look.card-message", w("Card button message", "رسالة زر البطاقة"), w("What customers send when they press a card's button.", "ما يرسله العميل عند الضغط على زر البطاقة.")),
    part("tour.messages.line", w("Order message", "رسالة الطلب"), w("The order as it reaches you. Tap a line to change it.", "الطلب كما يصلك. اضغط على أي سطر لتغيير كلامه.")),
    part("look.other-lines", w("Lines for other orders", "أسطر الطلبات الأخرى"), w("Lines only some orders have, like delivery. Open to change them.", "أسطر تظهر في بعض الطلبات فقط، مثل التوصيل. افتحها لتغييرها.")),
    see, publish,
  ] },
  "page-card-message": { title: w("Card button message", "رسالة زر البطاقة"), parts: [
    ...button,
    part("editor.done", DONE, saved),
  ] },
  "page-language": { title: w("Language", "اللغة"), parts: [
    part("list.picture", w("The picture", "الصورة"), w("Your page in the language customers see first.", "صفحتك باللغة التي يراها العملاء أولًا.")),
    part("editor.fields", w("The language", "اللغة"), w("Choose one language or two, and which one opens first.", "اختر لغة واحدة أو لغتين، وأيهما تظهر أولًا.")),
    part("tour.language.missing", w("Not written yet", "لم يُكتب بعد"), w("This part has no words in the other language. Tap to write.", "هذا الجزء بلا كلام باللغة الأخرى. اضغط لتكتبه.")),
    part("tour.language.menu", w("Menu names", "أسماء المنيو"), w("Product names in the other language are written in Products.", "أسماء المنتجات باللغة الأخرى تُكتب من «المنتجات».")),
    see, publish,
  ] },
  "page-zone": { title: w("Time zone", "المنطقة الزمنية"), parts: [
    part("tour.zone.search", w("Type a city", "اكتب اسم مدينة"), w("In another country? Type the biggest city near you.", "في بلد آخر؟ اكتب اسم أكبر مدينة قريبة منك.")),
    part("tour.zone.city", w("A city", "مدينة"), w("Pick the one whose time matches your watch now.", "اختر المدينة التي يطابق وقتها ساعتك الآن.")),
    see, publish,
  ] },
  "page-style": { title: w("Page style", "شكل الصفحة"), parts: [
    part("tour.style.search", w("Search", "بحث"), w("Looking for a colour or feeling? Type it here, like “calm”.", "تبحث عن لون أو طابع معين؟ اكتبه هنا، مثل «هادئ».")),
    part("tour.style.chosen", w("Your style", "شكل صفحتك"), w("The style your page has now. It was chosen once.", "الشكل الحالي لصفحتك. اختير مرة واحدة.")),
    part("tour.style.name", w("This style", "هذا الشكل"), w("The style shown above. Swipe the pages to see others.", "اسم الشكل المعروض بالأعلى. اسحب الصفحات لترى غيره.")),
    part("tour.style.full", w("See the full page", "اعرض الصفحة كاملة"), w("Opens the whole page, so you can look at every part.", "يفتح الصفحة كاملة لترى كل جزء فيها.")),
    part("template.set", w("To change it", "لتغييره"), w("Need another style? Write to us and we change it.", "تريد شكلًا آخر؟ راسلنا ونغيّره لك.")),
    part("tour.style.colours", w("Colours", "الألوان"), w("Pick your brand's colour to see only styles that have it.", "اختر لون علامتك لترى الأشكال التي تستخدمه فقط.")),
    part("tour.style.use", w("Use this style", "استخدم هذا الشكل"), w("Sure of it? You choose once, and we ask before it's set.", "متأكد؟ تختار مرة واحدة، ونسألك قبل اعتماده.")),
  ] },
  "page-photos": { title: w("Photos", "الصور"), parts: [
    part("photos.picture", w("Your gallery", "معرض صورك"), w("How your photos look to customers now.", "كيف تظهر صورك للعملاء الآن.")),
    part("tour.photos.empty", w("No photos yet", "لا توجد صور بعد"), w("Customers see no gallery until you add the first photo.", "لا يرى العملاء معرضًا حتى تضيف أول صورة.")),
    part("photos.cover", w("Cover photo", "صورة الغلاف"), w("The wide photo at the top of your page is changed here.", "الصورة العريضة أعلى صفحتك تتغير من هنا.")),
    part("photos.photo", w("A photo", "صورة"), w("Tap a photo to move, change, fit or remove it.", "اضغط على الصورة لنقلها أو تغييرها أو ضبطها أو حذفها.")),
    part("tour.photos.under", w("Photos under it", "صور تحتها"), w("More of the same thing? Customers see these after pressing it.", "صور أخرى للشيء نفسه؟ يراها العميل عند الضغط عليها.")),
    part("photos.before", w("A photo from before", "صورة من قبل"), w("Already added it somewhere? Use it again without uploading.", "أضفتها من قبل؟ استخدمها مرة أخرى دون رفعها.")),
    part("photos.add", w("Add photos", "إضافة صور"), w("Pick one or several from your phone.", "اختر صورة أو أكثر من هاتفك.")),
    publish,
  ] },
  "page-photo": { title: w("One photo", "صورة واحدة"), parts: [
    part("tour.photo.move", w("Move", "النقل"), w("Changes its place in the gallery. Put your best photo first.", "يغيّر مكانها في المعرض. ضع أفضل صورة أولًا.")),
    part("tour.photo.change", w("Change", "تغيير"), w("Puts another photo in the same place.", "يضع صورة أخرى في المكان نفسه.")),
    part("tour.photo.fit", w("Fit", "ضبط"), w("Something cut off? Move or zoom the photo in its frame.", "جزء منها مقطوع؟ حرّك الصورة أو قرّبها داخل الإطار.")),
    part("tour.photo.remove", REMOVE, w("Takes it off. Right after, “Undo” brings it back.", "يحذفها من المعرض. ويعيدها «تراجع» بعد الحذف مباشرة.")),
    part("tour.photo.extra", w("A photo under it", "صورة تحتها"), w("Customers see it after pressing the photo. Tap to change it.", "يراها العميل بعد الضغط على الصورة. اضغطها لتغييرها.")),
    part("tour.photo.add", w("Add under it", "أضف تحتها"), w("Add more of the same thing here, such as another angle.", "أضف صورًا أخرى للشيء نفسه، مثل زاوية ثانية.")),
    part("tour.photo.done", DONE, w("Back to all photos. Your changes are saved already.", "يعود إلى كل الصور. تعديلاتك محفوظة بالفعل.")),
  ] },
  "page-news": { title: w("Today's news", "خبر اليوم"), parts: [
    part("tour.news.stop", w("Stop it now", "إيقافه الآن"), w("News over early? This takes it off your page right away.", "انتهى الخبر مبكرًا؟ يزيله من صفحتك فورًا.")),
    part("tour.news.box", w("Your news", "خبرك"), w("One short line for today, such as a new dish.", "سطر قصير لليوم، مثل طبق جديد.")),
    part("tour.news.second", w("The other language", "اللغة الأخرى"), w("Write it again here for customers reading the other language.", "اكتبه هنا أيضًا لمن يقرأ باللغة الأخرى.")),
    part("tour.news.remove", w("Remove the news", "حذف الخبر"), w("Nothing new any more? Empties the line from your page.", "لم يعد هناك جديد؟ يحذف السطر من صفحتك.")),
    part("tour.news.how-long", w("How long", "إلى متى"), w("Pick an end, and the news goes away by itself.", "اختر نهاية للخبر فيختفي وحده.")),
    part("news.hours", w("Change opening hours", "تغيير مواعيد العمل"), w("Closed or open late today? Change the hours, not the news.", "مغلق أو متأخر اليوم؟ غيّر المواعيد، لا الخبر.")),
    part("editor.done", w("The button", "الزر"), w("It says what happens next, such as saving or publishing.", "يقول لك ما سيحدث بعده، مثل الحفظ أو النشر.")),
  ] },
  "page-about": { title: w("About", "من نحن"), parts: [
    part("about.picture", w("The picture", "الصورة"), w("How this part looks on your page. It follows your typing.", "كيف يظهر هذا الجزء في صفحتك. يتغير وأنت تكتب.")),
    part("tour.about.switch", w("The two languages", "اللغتان"), w("Write in one language, then press the other and write there.", "اكتب بلغة، ثم اضغط الأخرى واكتب بها.")),
    part("field.about-heading", w("Title", "العنوان"), w("A few words above your story, such as “Our story”.", "كلمات قليلة فوق كلامك، مثل «قصتنا».")),
    part("field.about-body", w("Your words", "كلامك"), w("Two or three lines: what you make and why people come.", "سطران أو ثلاثة: ماذا تقدم ولماذا يأتي الناس إليك.")),
    part("tour.about.language", w("Page language", "لغة الصفحة"), w("Want it in a second language? Turn that on here.", "تريده بلغة ثانية؟ شغّلها من هنا.")),
    part("editor.done", DONE, w("Saves your words and goes back. Customers see them after publishing.", "يحفظ كلامك ويعود بك. يراه العملاء بعد النشر.")),
  ] },
  "page-offers": { title: w("Offers at checkout", "العروض عند الطلب"), parts: [
    part("tour.deals.empty", w("No offers yet", "لا توجد عروض بعد"), w("An offer here changes the total by itself while customers order.", "العرض هنا يغيّر الإجمالي وحده أثناء الطلب.")),
    part("offers.row", w("An offer", "عرض"), w("Tap it to change what it gives, its days or its name.", "اضغطه لتغيير ما يقدمه أو أيامه أو اسمه.")),
    part("tour.deals.switch", w("On or off", "تشغيل أو إيقاف"), w("Pause an offer without deleting it, then turn it on later.", "أوقف العرض دون حذفه، وشغّله لاحقًا.")),
    part("offers.new", w("New offer", "عرض جديد"), w("Makes another offer, step by step.", "ينشئ عرضًا آخر خطوة بخطوة.")),
    part("tour.deals.both", w("Two offers together", "عرضان معًا"), w("Two offers fit one order? Choose both, or only the bigger.", "عرضان على طلب واحد؟ اختر الاثنين أو الأكبر فقط.")),
    publish,
  ] },
  "page-offer-kinds": { title: w("A new offer", "عرض جديد"), parts: [
    part("offers.money", w("Money off the order", "خصم على الطلب"), w("For larger orders, such as 10% off from 300.", "لتشجيع الطلبات الأكبر، مثل خصم 10% من 300.")),
    part("tour.deals.delivery", w("Free delivery", "توصيل مجاني"), w("Good when customers stop at the delivery price.", "مناسب عندما يتردد العملاء بسبب سعر التوصيل.")),
    part("tour.deals.items", w("Free or cheaper items", "منتجات مجانية أو أرخص"), w("To sell more of one item, such as buy 2, get 1.", "لبيع المزيد من منتج، مثل اشترِ 2 واحصل على 1.")),
    part("tour.deals.own", w("Make your own", "اصنع عرضك"), w("None of these fits? Two questions build the offer with you.", "لا يناسبك أي منها؟ سؤالان نبني بهما عرضك.")),
  ] },
  "page-offer-which": { title: w("Free or cheaper items", "منتجات مجانية أو أرخص"), parts: [
    part("tour.which.buy-get", w("Buy 2, get 1 free", "اشترِ 2 واحصل على 1 مجانًا"), w("Customers take more of the same item, like a third coffee.", "يأخذ العميل أكثر من المنتج نفسه، مثل قهوة ثالثة.")),
    part("tour.which.other", w("Buy one, get another item free", "اشترِ واحصل على منتج آخر مجانًا"), w("Lets customers try something new with what they already buy.", "يجعل العميل يجرب شيئًا جديدًا مع ما يشتريه.")),
    part("tour.which.second", w("Second one at half price", "الثاني بنصف السعر"), w("A smaller gift than a free one, for two people ordering.", "أقل تكلفة من المجاني، ويناسب طلب شخصين.")),
    part("tour.which.percent", w("Percent off some items", "خصم على منتجات معينة"), w("To sell items that move slowly, or a whole category.", "لبيع منتجات حركتها بطيئة، أو فئة كاملة.")),
    part("tour.which.gift", w("Free gift from an order size", "هدية مجانية عند مبلغ معين"), w("A gift once the order reaches the amount you set.", "هدية عندما يصل الطلب إلى المبلغ الذي تحدده.")),
  ] },
  "page-offer-card": { title: w("One offer", "عرض واحد"), parts: [
    part("tour.deal.bill", w("An example bill", "مثال لفاتورة"), w("What a customer pays with this offer. Check it before you save.", "ما يدفعه العميل مع هذا العرض. راجعه قبل الحفظ.")),
    part("tour.deal.off", w("The discount", "الخصم"), w("Type how much comes off, as a percent or an amount.", "اكتب قيمة الخصم، نسبة أو مبلغًا.")),
    part("tour.deal.buys", w("How many", "العدد"), w("How many they buy, and how many they get for it.", "كم يشتري العميل، وكم يحصل عليه مقابل ذلك.")),
    part("tour.deal.percent", w("Percent off", "نسبة الخصم"), w("Type 50 for half price. The example follows it.", "اكتب 50 لنصف السعر، ويتغير المثال معه.")),
    part("tour.deal.items", w("The items", "المنتجات"), w("Tap to choose which items on your menu are in it.", "اضغط لاختيار المنتجات الداخلة في العرض.")),
    part("tour.deal.given", w("What they get", "ما يحصل عليه"), w("Tap to choose the items they get with it.", "اضغط لاختيار المنتجات التي يحصل عليها.")),
    part("tour.deal.min", w("On orders from", "على الطلبات من"), w("The smallest order that gets it. Set it above your usual.", "أقل طلب يحصل على العرض. اجعله أعلى من المعتاد.")),
    part("tour.deal.when", w("When", "متى"), w("Only for quiet hours or some days? Set them here.", "لساعات الهدوء أو لأيام معينة فقط؟ حددها هنا.")),
    part("offers.save", w("Save offer", "حفظ العرض"), w("Keeps the offer. Customers get it once you publish.", "يحفظ العرض. يحصل عليه العملاء بعد النشر.")),
    part("tour.deal.delete", w("Delete this offer", "حذف هذا العرض"), w("Will you use it again? Turn it off in the list instead.", "ستستخدمه مرة أخرى؟ أوقفه من القائمة بدلًا من حذفه.")),
  ] },
  "page-offer-when": { title: w("When the offer is on", "متى يعمل العرض"), parts: [
    part("tour.when.always", w("All the time", "طوال الوقت"), w("Every day until you turn it off.", "كل يوم حتى توقفه بنفسك.")),
    part("tour.when.some", w("Only some days or hours", "أيام أو ساعات معينة"), w("To fill quiet times, such as weekday afternoons.", "لملء أوقات الهدوء، مثل عصر أيام الأسبوع.")),
    part("tour.when.days", w("Days", "الأيام"), w("Tap the days it works on. Dark ones are chosen.", "اضغط الأيام التي يعمل فيها. الغامق هو المختار.")),
    part("tour.when.hours", w("From", "من"), w("Set its first hour here and its last hour beside it.", "حدد هنا ساعة البداية، وبجانبها ساعة النهاية.")),
    part("tour.when.dates", w("First day", "أول يوم"), w("For a season, set the first day here and last beside it.", "لموسم معين، حدد أول يوم هنا وآخر يوم بجانبه.")),
    part("tour.when.done", DONE, w("Goes back to the offer. Save the offer there.", "يعود إلى العرض. احفظ العرض من هناك.")),
  ] },
  "page-offer-items": { title: w("On which items", "على أي منتجات"), parts: [
    part("tour.items.tabs", w("How to choose", "طريقة الاختيار"), w("The whole menu, full categories, or items one by one.", "القائمة كلها، أو فئات كاملة، أو منتجات تختارها واحدًا واحدًا.")),
    part("tour.items.all", w("The whole menu", "القائمة كلها"), w("Every item is in it, also ones you add later.", "كل المنتجات داخلة، وما تضيفه لاحقًا أيضًا.")),
    part("tour.items.category", w("A category", "فئة"), w("Tick a category to take everything in it.", "علّم على الفئة ليدخل كل ما فيها.")),
    part("tour.items.search", w("Search", "بحث"), w("A long menu? Type part of a name to find it.", "قائمتك طويلة؟ اكتب جزءًا من الاسم للوصول إليه.")),
    part("tour.items.item", w("An item", "منتج"), w("Tick each item you want in the offer.", "علّم على كل منتج تريده في العرض.")),
    part("tour.items.done", w("Use them", "استخدمها"), w("Takes what you ticked back to the offer.", "ينقل ما اخترته إلى العرض.")),
  ] },
  "page-offer-both": { title: w("Two offers on one order", "عرضان على طلب واحد"), parts: [
    part("tour.both.both", w("They get both", "يحصل على الاثنين"), w("The customer gets the two together. Check you can afford it.", "يحصل العميل على الاثنين معًا. تأكد أن ذلك يناسبك.")),
    part("tour.both.bigger", w("Only the bigger one", "الأكبر فقط"), w("Safer for you: one discount per order, the better one.", "أكثر أمانًا لك: خصم واحد لكل طلب، وهو الأفضل للعميل.")),
    part("tour.both.done", DONE, w("Keeps your choice and goes back.", "يحفظ اختيارك ويعود بك.")),
    part("offers.save", w("Save offer", "حفظ العرض"), w("Saves the offer with this choice. Customers get it after publishing.", "يحفظ العرض بهذا الاختيار. يصل إلى العملاء بعد النشر.")),
  ] },
  "page-offer-own": { title: w("Make your own offer", "اصنع عرضك"), parts: [
    part("tour.own.nothing", w("Nothing", "لا شيء"), w("Every order gets it. Good for an opening week.", "يحصل عليه كل طلب. مناسب لأسبوع الافتتاح.")),
    part("tour.own.spend", w("Spend an amount", "يطلب بمبلغ معين"), w("To make orders larger: they reach your amount first.", "لزيادة قيمة الطلب: يصل العميل إلى مبلغك أولًا.")),
    part("tour.own.buy", w("Buy some items", "يشتري منتجات معينة"), w("To sell certain items: choose which, and how many.", "لبيع منتجات محددة: اختر أيها، وكم منها.")),
    part("tour.own.sentence", w("Your offer so far", "عرضك حتى الآن"), w("Your offer in one sentence. Read it as a customer would.", "عرضك في جملة واحدة. اقرأها كما يقرؤها العميل.")),
    part("tour.own.next-free", w("The next one free", "الواحد التالي مجانًا"), w("One more of the same item, such as a third coffee.", "واحد إضافي من المنتج نفسه، مثل قهوة ثالثة.")),
    part("tour.own.other-free", w("A different item free", "منتج آخر مجانًا"), w("A gift they did not order, such as a cookie.", "هدية لم يطلبها العميل، مثل قطعة كوكيز.")),
    part("tour.own.next-cheaper", w("The next one cheaper", "الواحد التالي أرخص"), w("Costs you less than a free one, such as half price.", "يكلفك أقل من المجاني، مثل نصف السعر.")),
    part("tour.own.money", w("Money off the order", "خصم على الطلب"), w("Takes a percent or an amount off the whole order.", "يخصم نسبة أو مبلغًا من الطلب كله.")),
    part("tour.own.delivery", w("Free delivery", "توصيل مجاني"), w("They pay for the food only, and nothing for delivery.", "يدفع العميل ثمن الطعام فقط، والتوصيل مجاني.")),
    part("tour.own.item", w("An item", "منتج"), w("A lower price on items you choose.", "سعر أقل على منتجات تختارها أنت.")),
    part("tour.deal.bill", w("An example bill", "مثال لفاتورة"), w("What a customer pays with this offer. Check it before you save.", "ما يدفعه العميل مع هذا العرض. راجعه قبل الحفظ.")),
    part("tour.deal.when", w("When", "متى"), w("Only for quiet hours or some days? Set them here.", "لساعات الهدوء أو لأيام معينة فقط؟ حددها هنا.")),
    part("tour.deals.both", w("With other offers", "مع العروض الأخرى"), w("Choose what happens when another offer fits the same order.", "اختر ما يحدث إذا انطبق عرض آخر على الطلب نفسه.")),
    part("tour.own.next", w("Next", "التالي"), w("Opens once you answer. Nothing is saved until the last step.", "يعمل بعد أن تجيب. لا يُحفظ شيء حتى آخر خطوة.")),
    part("offers.save", w("Save offer", "حفظ العرض"), w("Keeps the offer. Customers get it once you publish.", "يحفظ العرض. يحصل عليه العملاء بعد النشر.")),
  ] },
  "page-ordering": { title: w("How people order", "كيف يطلب العملاء"), parts: [
    part("order.types", w("Ways to order", "طرق الطلب"), w("Tap each way you offer. Customers can pick only these.", "اضغط كل طريقة تقدمها. لا يختار العميل غيرها.")),
    part("ordering.delivery", w("Delivery price", "سعر التوصيل"), w("What customers pay for delivery. Update it when your driver's price changes.", "ما يدفعه العميل للتوصيل. حدّثه إذا تغيّر سعر السائق.")),
    part("ordering.tax", w("Tax", "الضريبة"), w("Adds tax to the bill, only if you are registered for it.", "تضيف الضريبة إلى الفاتورة، إذا كنت مسجلًا لها فقط.")),
    part("ordering.service", w("Table service", "خدمة الطاولة"), w("Charge service at the table? Set the percent or amount here.", "تضيف خدمة على الطاولة؟ حدد النسبة أو المبلغ هنا.")),
    part("tour.ordering.remote", w("Delivery and pickup orders", "طلبات التوصيل والاستلام"), w("Where these orders reach you: the cashier app or WhatsApp.", "أين تصلك هذه الطلبات: في تطبيق الكاشير أو على واتساب.")),
    part("ordering.times", w("Order times", "مواعيد الطلب"), w("Stop orders before you close? Set when customers can order.", "تريد وقف الطلبات قبل الإغلاق؟ حدد متى يمكن الطلب.")),
    part("ordering.offers", w("Offers at checkout", "العروض عند الطلب"), w("Discounts that count by themselves while customers order.", "خصومات تُحسب وحدها أثناء طلب العميل.")),
  ] },
  "page-ordering-price": { title: w("Prices on the bill", "الأسعار في الفاتورة"), parts: [
    part("tour.price.bill", w("An example bill", "مثال لفاتورة"), w("How your number shows on a customer's bill.", "كيف يظهر الرقم في فاتورة العميل.")),
    part("tour.price.box", w("Delivery price", "سعر التوصيل"), w("Type one price for every delivery. The bill follows it.", "اكتب سعرًا واحدًا لكل توصيل، وتتغير الفاتورة معه.")),
    part("tour.price.free", w("Free delivery", "التوصيل مجاني"), w("Press it if you never charge for delivery.", "اضغطه إذا كنت لا تأخذ مقابلًا للتوصيل.")),
    part("tour.price.no", w("No", "لا"), w("Nothing is added. Right for most small places.", "لا يُضاف شيء. مناسب لمعظم الأماكن الصغيرة.")),
    part("tour.price.yes", w("Yes", "نعم"), w("Adds it to every such order. You can change the number.", "يُضاف إلى كل طلب من هذا النوع، ويمكنك تغيير الرقم.")),
    part("ordering.tax-on", w("Tax on", "الضريبة على"), w("Tax on some orders only? Choose which ones here.", "الضريبة على بعض الطلبات فقط؟ اخترها من هنا.")),
    part("field.page-currency", w("Currency", "العملة"), w("The money all your prices are in. Numbers stay the same.", "عملة كل أسعارك. الأرقام تبقى كما هي.")),
    part("editor.done", DONE, w("Saves the number and goes back. Customers see it after publishing.", "يحفظ الرقم ويعود بك. يراه العملاء بعد النشر.")),
  ] },
  "page-ordering-times": { title: w("Order times", "مواعيد الطلب"), parts: [
    part("tour.order-times.which", w("Which orders", "أي طلبات"), w("Different times for delivery? Pick it here first.", "مواعيد مختلفة للتوصيل؟ اختره من هنا أولًا.")),
    part("tour.order-times.open", w("While we are open", "أثناء ساعات العمل"), w("Best for most: orders follow your opening hours.", "الأنسب لمعظم الأماكن: الطلب يتبع ساعات عملك.")),
    part("tour.order-times.always", w("Day and night", "ليلًا ونهارًا"), w("Only if someone answers orders at any hour.", "فقط إذا كان هناك من يرد على الطلبات في أي ساعة.")),
    part("tour.order-times.own", w("Chosen times", "مواعيد محددة"), w("Orders at other hours than your doors? Set each day.", "الطلب في غير ساعات العمل؟ حدد كل يوم وحده.")),
    part("tour.order-times.day", w("One day", "يوم"), w("Set this day's hours, or turn it off.", "حدد ساعات هذا اليوم أو أوقفه.")),
    part("tour.order-times.result", w("Today", "اليوم"), w("What your choice means today. Read it before you leave.", "معنى اختيارك اليوم. اقرأه قبل أن تخرج.")),
    part("tour.order-times.margin", w("A bit earlier or later", "قبل أو بعد بقليل"), w("Kitchen closes first? Stop orders some minutes before closing.", "المطبخ يغلق أولًا؟ أوقف الطلبات قبل الإغلاق بدقائق.")),
    part("editor.done", DONE, w("Saves the times and goes back.", "يحفظ المواعيد ويعود بك.")),
  ] },
  "page-ordering-remote": { title: w("Delivery and pickup orders", "طلبات التوصيل والاستلام"), parts: [
    part("tour.remote.app", w("The cashier app", "تطبيق الكاشير"), w("Orders ring on your cashier phone, and customers follow them.", "يرن الطلب على هاتف الكاشير، ويتابعه العميل.")),
    part("tour.remote.whatsapp", w("WhatsApp", "واتساب"), w("Each order comes as a message. Best if you reply yourself.", "يصلك كل طلب كرسالة. الأنسب إذا كنت ترد بنفسك.")),
    part("tour.remote.days", w("How far ahead", "قبل كم يوم"), w("Lets customers order ahead. Choose how many days you can plan.", "يتيح للعميل الطلب مقدمًا. اختر عدد الأيام المناسب لك.")),
    part("tour.remote.trip", w("The trip", "مدة التوصيل"), w("Minutes to reach the customer, so the promised time is right.", "الدقائق حتى تصل إلى العميل، ليكون الموعد صحيحًا.")),
    part("editor.done", DONE, w("Saves your choice and goes back.", "يحفظ اختيارك ويعود بك.")),
  ] },
  "page-list": { title: w("The list on your page", "القائمة على صفحتك"), parts: [
    part("list.picture", w("The picture", "الصورة"), w("How this part looks on your page now.", "كيف يظهر هذا الجزء في صفحتك الآن.")),
    part("tour.list.examples", w("Examples", "أمثلة"), w("These are examples only. Add your own and they go away.", "هذه أمثلة فقط. أضف ما يخصك فتختفي.")),
    part("list.row", w("One of them", "واحد منها"), w("Tap it to change it, move it or remove it.", "اضغطه لتغييره أو نقله أو حذفه.")),
    part("editor.add", w("Add", "إضافة"), w("Have another? Add it here. Customers see it once you publish.", "لديك واحد آخر؟ أضفه من هنا. يراه العملاء بعد النشر.")),
    publish,
  ] },
  "page-list-card": { title: w("One of the list", "واحد من القائمة"), parts: [
    part("tour.photo.tile", w("Photo", "الصورة"), w("Add a clear photo. People notice it before the words.", "أضف صورة واضحة. يلاحظها الناس قبل الكلام.")),
    part("field.card-price", w("Price", "السعر"), w("What it costs. Leave it empty to show no price.", "تكلفته. اتركه فارغًا إذا لم ترد إظهار السعر.")),
    part("card.back", w("Back of the card", "خلف البطاقة"), w("Short points customers read after turning the card.", "نقاط قصيرة يقرؤها العميل عند قلب البطاقة.")),
    part("card.button", w("Button on the card", "زر البطاقة"), w("What the button says, and where a press leads.", "كلام الزر، وإلى أين يأخذ العميل.")),
    part("tour.review.stars", w("Stars", "النجوم"), w("Press the number of stars the customer gave.", "اضغط عدد النجوم التي أعطاها العميل.")),
    part("field.review-quote", w("What the customer said", "ما قاله العميل"), w("Copy a real customer's words, kept short.", "انقل كلام عميل حقيقي باختصار.")),
    part("field.review-author", w("Customer name", "اسم العميل"), w("A first name is enough. Ask them before you show it.", "الاسم الأول يكفي. استأذن العميل قبل إظهاره.")),
    part("field.review-note", w("Note under the name", "ملاحظة تحت الاسم"), w("Where it came from, such as Google. It builds trust.", "مصدر التقييم، مثل جوجل. يزيد الثقة.")),
    part("field.branch-address", w("Address", "العنوان"), w("Write it as you would tell a taxi driver.", "اكتبه كما تصفه لسائق التاكسي.")),
    part("field.branch-map", w("Map link", "رابط الخريطة"), w("Paste it from Google Maps, so customers get directions.", "الصقه من خرائط جوجل ليصل العميل بسهولة.")),
    part("tour.branch.opens", w("A press opens", "الضغط يفتح"), w("The map for most places, or a link of your own.", "الخريطة لمعظم الأماكن، أو رابط تختاره أنت.")),
    part("field.faq-question", w("Question", "السؤال"), w("Something customers ask you often, in their own words.", "سؤال يتكرر من عملائك، بكلماتهم.")),
    part("field.faq-answer", w("Answer", "الجواب"), w("A short answer, so they don't need to call.", "جواب قصير يغني العميل عن الاتصال.")),
    part("field.card-service-button", w("Words on the button", "الكلام على الزر"), w("Say what happens, such as “Book now”.", "قل ما سيحدث، مثل «احجز الآن».")),
    ...button,
    part("tour.list.move", MOVE, w("Shows it earlier. Put the most important one first.", "يظهره مبكرًا. ضع الأهم أولًا.")),
    part("tour.list.remove", REMOVE, w("No longer true or offered? It leaves your page after publishing.", "لم يعد صحيحًا أو متاحًا؟ يختفي من صفحتك بعد النشر.")),
    part("editor.done", DONE, saved),
  ] },
  "page-translate": { title: w("The other language", "اللغة الأخرى"), parts: [
    part("tour.translate.words", w("Ready words", "كلمات جاهزة"), w("Stuck on a word? Tap one to add it where you were.", "توقفت عند كلمة؟ اضغط واحدة لتُضاف حيث كنت تكتب.")),
    part("tour.translate.box", w("A box", "خانة"), w("Your text is above it. Write the same in this language.", "نصك فوقها. اكتب المعنى نفسه بهذه اللغة.")),
    part("tour.translate.suggest", w("Suggest", "اقتراح"), w("Offers words for this box. Check them before you keep them.", "يقترح كلامًا لهذه الخانة. راجعه قبل أن تعتمده.")),
    part("tour.translate.fill", w("Fill empty boxes", "املأ الخانات الفارغة"), w("Many left? It fills what it can, and keeps yours.", "بقي الكثير؟ يملأ ما يستطيع ولا يغيّر كلامك.")),
    part("tour.translate.done", DONE, w("Finished? It keeps what you wrote and closes.", "انتهيت؟ يحفظ ما كتبته ويغلق النافذة.")),
  ] },
  "page-wifi": { help: "wifi", title: w("Visitor Wi-Fi", "واي فاي للزوار"), parts: [
    part("wifi.network", w("Network name", "اسم الشبكة"), w("Exactly as it shows on a phone, capital letters too.", "كما يظهر على الهاتف تمامًا، بالحروف الكبيرة والصغيرة.")),
    part("tour.wifi.password", w("Password", "كلمة المرور"), w("Customers join with it. Changed your router's? Change it here too.", "يتصل بها العملاء. غيّرتها في الراوتر؟ غيّرها هنا أيضًا.")),
    part("tour.wifi.open", w("It has no password", "الشبكة بلا كلمة مرور"), w("Press this if anyone can join your network freely.", "اضغطه إذا كانت شبكتك مفتوحة للجميع.")),
    part("wifi.form-switch", w("Ask guests for their details first", "اطلب بيانات العميل أولًا"), w("Customers answer first, then get it. Good for collecting numbers.", "يجيب العميل أولًا ثم يحصل عليها. مناسب لجمع الأرقام.")),
    part("wifi.asked", w("You ask", "تطلب"), w("Tap to choose the questions customers answer.", "اضغط لاختيار الأسئلة التي يجيب عنها العميل.")),
    part("editor.done", DONE, w("Saves the network and goes back.", "يحفظ الشبكة ويعود بك.")),
  ] },
  "page-wifi-ask": { help: "wifi", ...ask },
  "page-arrange": { title: w("Move or hide parts", "نقل الأجزاء وإخفاؤها"), parts: [
    part("tour.arrange.line", w("Press a part", "اضغط على جزء"), w("Press any part of the page below, and its buttons open.", "اضغط على أي جزء من الصفحة بالأسفل فتظهر أزراره.")),
    part("page.toolbar", w("Its buttons", "أزرار الجزء"), w("For the part you pressed: move it, hide it or change it.", "للجزء الذي ضغطته: انقله أو أخفِه أو غيّره.")),
    part("page.tab.catalog", w("Menu", "المنيو"), w("Press it to reach your products and change one there.", "اضغطه لتصل إلى منتجاتك وتغيّر واحدًا منها.")),
    part("tour.arrange.done", DONE, w("Back to the list. Your changes are saved already.", "يعود إلى القائمة. تعديلاتك محفوظة بالفعل.")),
  ] },
} satisfies Record<string, Pick<Topic, "title"> & { help?: "wifi"; parts: Topic["steps"] }>;

type PageTour = Pick<Topic, "title" | "help"> & { within: string; parts: Topic["steps"] };

/** All of them are inside Your page, and lead to its written steps unless they say otherwise. */
const inPage = Object.fromEntries(Object.entries(tours).map(([key, tour]) =>
  [key, { within: "pages", help: "pages", ...tour }])) as unknown as Record<keyof typeof tours, PageTour>;

export const pageTours = {
  ...inPage,
  /** The same questions, opened from the Wi-Fi page of the side menu. */
  "wifi-ask": { within: "wifi", help: "wifi", ...ask } as PageTour,
};

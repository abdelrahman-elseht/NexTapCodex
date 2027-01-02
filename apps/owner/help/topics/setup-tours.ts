// The page tours of the new café setup (screens/setup), one for each of its screens, opened only by the "?" in the
// setup's header (screens/setup/frame.tsx). A tour lists the parts of every state its screen can be in, in the order they
// stand, and the engine walks the ones on view. No `help`: setup has no written steps, and nothing here leads out of it.
// Excludes the windows that open over a screen, which cover the "?" and say what they ask. Look only, like tours.ts.
import type { SetupScreen } from "../../screens/setup/flow";
import type { Step, Topic, Words } from "../types";
import { w } from "./steps";
import { part } from "./tours";

// The main button under the screen, by its own words there. Where those change with the state it is the big button.
const big = w("The big button", "الزر الكبير");
const small = w("The small button", "الزر الصغير");
const next = (say: Words, name: Words = big) => part("tour.setup.next", name, say);
const skip = (say: Words, name: Words = w("Skip for now", "تخطَّ الآن")) => part("tour.setup.skip", name, say);
const later = (say: Words) => skip(say, w("Do it later", "لاحقًا"));
const steps = part("tour.setup.steps", w("All steps", "كل الخطوات"), w("Press here to see every step, or to go back to one.", "اضغط هنا لترى كل الخطوات، أو لتعود إلى خطوة."));
const publish = next(w("Happy with it? This puts it online for your guests.", "كل شيء مناسب؟ هذا الزر ينشرها ليراها العملاء."), w("Publish now", "انشر الآن"));
const fix = part("tour.setup.ready.fix", w("Check this first", "راجع هذا أولًا"), w("You cannot publish before this. Press it to go there.", "لا يمكنك النشر قبل هذا. اضغط للانتقال إليه."));
const keepGoing = part("tour.setup.keep-going", w("Keep going", "تابع"), w("Not publishing yet? Go on to the next part with this.", "لا تريد النشر الآن؟ انتقل بهذا إلى الجزء التالي."));
/** After publishing, the same screen shows the page's code and link. */
const live = [
  part("tour.setup.live.qr", w("Your QR code", "رمز QR لصفحتك"), w("Guests scan it with their phone to open your page.", "يمسحه العميل بهاتفه ليفتح صفحتك.")),
  part("tour.setup.live.link", w("Your link", "رابطك"), w("The address of your page, for your Instagram or Facebook.", "عنوان صفحتك، لتضعه في إنستجرام أو فيسبوك.")),
  part("tour.setup.live.share", w("Share, copy or print", "شارك أو انسخ أو اطبع"), w("Send the link, copy it, or print the code for your tables.", "أرسل الرابط أو انسخه، أو اطبع الرمز لطاولاتك.")),
];
const afterPublish = part("tour.setup.live.next", big, w("Goes on to the next part. At the end, opens your page.", "ينقلك إلى الجزء التالي، أو يفتح صفحتك في النهاية."));

/** Key: the setup's screen (workers domain/setup-screens.ts). A new screen needs its parts here. */
const pages = {
  send: { title: w("Your photos", "صورك"), parts: [
    part("tour.setup.send.name", w("Your name", "اسمك"), w("Your own name, not the café's. Guests do not see it.", "اسمك أنت، وليس اسم المقهى. لا يراه العملاء.")),
    part("tour.setup.send.logo", w("Logo", "الشعار"), w("Add your logo. It shows in a circle on your page.", "أضف شعارك. يظهر داخل دائرة في صفحتك.")),
    part("tour.setup.send.cover", w("Cover photo", "صورة الغلاف"), w("The big photo at the top. Your place, inside or out, works.", "الصورة الكبيرة أعلى الصفحة. صورة لمكانك تناسبها.")),
    part("tour.setup.send.social", w("Your social pages", "صفحاتك الاجتماعية"), w("Add screenshots of them. We read your hours and numbers there.", "أضف لقطات من صفحاتك. نقرأ منها مواعيدك وأرقامك.")),
    part("tour.setup.send.menu", w("Menu photos or PDF", "صور القائمة أو PDF"), w("Add every page of your menu, so you do not type it.", "أضف كل صفحات قائمتك حتى لا تكتبها بنفسك.")),
    next(w("Done here? It uses what you added to start your page.", "انتهيت هنا؟ يبدأ الزر صفحتك بما أضفته.")),
    skip(w("No photos with you? Press this and type everything yourself.", "لا توجد صور معك؟ اضغط هنا واكتب كل شيء بنفسك."), small),
  ] },
  cafe: { title: w("Your café", "مقهاك"), parts: [
    steps,
    part("tour.setup.cafe.name", w("Name", "الاسم"), w("Your café's name in both languages. Correct it if it is wrong.", "اسم مقهاك باللغتين. صحّحه إن كان فيه خطأ.")),
    part("tour.setup.cafe.place", w("Place", "المكان"), w("The area under your name, so guests know which one you are.", "المنطقة تحت اسمك، ليعرف العميل أي مكان تقصد.")),
    part("tour.setup.cafe.photos", w("Logo and cover", "الشعار والغلاف"), w("Press it to add or change either photo.", "اضغط هنا لإضافة أي من الصورتين أو تغييرها.")),
    part("tour.setup.cafe.rating", w("Rating", "التقييم"), w("Your stars from Google, for example. Leave it empty to hide it.", "تقييمك على جوجل مثلًا. اتركه فارغًا لإخفائه.")),
    next(w("Everything right? This goes on to the look of your page.", "كل شيء صحيح؟ انتقل بهذا إلى شكل صفحتك.")),
    skip(w("Not sure yet? Skip it. It waits for you under “All steps”.", "لست متأكدًا؟ تخطَّها. تبقى في انتظارك في «كل الخطوات».")),
  ] },
  look: { title: w("Look and colours", "الشكل والألوان"), parts: [
    part("tour.setup.look.styles", w("The looks", "الأشكال"), w("Your page in each look. Swipe, or press the one beside it.", "صفحتك في كل شكل. اسحب، أو اضغط الشكل المجاور.")),
    part("tour.setup.look.full", w("See the full page", "الصفحة كاملة"), w("Opens this look as a whole page. It shows every part.", "يفتح هذا الشكل كصفحة كاملة. ترى فيها كل الأجزاء.")),
    part("tour.setup.look.own", w("Your colours", "ألوانك"), w("Colours from your logo or posts. Press one for looks that match.", "ألوان من شعارك أو منشوراتك. اضغط لونًا لترى ما يناسبه.")),
    part("tour.setup.look.other", w("Another colour", "لون آخر"), w("Want another colour? Press it to see the closest looks.", "تريد لونًا آخر؟ اضغطه لترى أقرب الأشكال إليه.")),
    part("tour.setup.look.all", w("All looks", "كل الأشكال"), w("Shows every look, when none of these suits you.", "يعرض كل الأشكال، إن لم يناسبك أي من هذه.")),
    next(w("Goes on with this look. Later, only NexTap can change it.", "يتابع بهذا الشكل. بعد ذلك لا يغيّره إلا NexTap.")),
  ] },
  hours: { title: w("Opening hours", "مواعيد العمل"), parts: [
    part("tour.setup.hours.days", w("Days", "الأيام"), w("Press the days with the same hours. Dark ones are chosen.", "اضغط الأيام التي لها المواعيد نفسها. الغامق هو المختار.")),
    part("tour.setup.hours.times", w("Opens and closes", "الفتح والإغلاق"), w("The hours of the chosen days. Closing after midnight is fine.", "مواعيد الأيام المختارة. يمكن الإغلاق بعد منتصف الليل.")),
    part("tour.setup.hours.closed", w("Closed these days", "مغلق في هذه الأيام"), w("Turn it on for the days you do not open.", "شغّله للأيام التي لا تفتح فيها.")),
    part("tour.setup.hours.special", w("Holiday or special day", "إجازة أو يوم خاص"), w("For one date, like Eid: closed, or other hours.", "لتاريخ واحد مثل العيد: مغلق، أو بمواعيد أخرى.")),
    part("tour.setup.hours.clock", w("Clock", "التوقيت"), w("Your city's time. Change it if your café is somewhere else.", "توقيت مدينتك. غيّره إن كان مقهاك في مكان آخر.")),
    next(w("Hours right? This goes on. You can change them any day.", "المواعيد صحيحة؟ تابع بهذا الزر. يمكنك تغييرها في أي يوم.")),
  ] },
  reach: { title: w("Numbers, place, pay", "الأرقام والمكان والدفع"), parts: [
    part("tour.setup.reach.number", w("Your number", "رقمك"), w("Guests call or message you on it. Check every digit.", "يتصل بك العملاء أو يراسلونك عليه. راجع كل رقم.")),
    part("tour.setup.reach.address", w("Map and directions", "الخريطة والاتجاهات"), w("Type your address or paste a map link, so guests find you.", "اكتب عنوانك أو الصق رابط الخريطة ليصل إليك العملاء.")),
    part("tour.setup.reach.branches", w("Branches", "الفروع"), w("More than one place? Add each one here.", "لديك أكثر من مكان؟ أضف كل فرع هنا.")),
    part("tour.setup.reach.wifi", w("Wi-Fi for guests", "واي فاي للعملاء"), w("Your network and password, so guests do not ask for them.", "اسم الشبكة وكلمة السر، حتى لا يسأل عنهما العملاء.")),
    part("tour.setup.reach.link", w("A page or a payment", "صفحة أو وسيلة دفع"), w("One of your pages or payment numbers. Press it to change it.", "إحدى صفحاتك أو أرقام الدفع. اضغط لتعديلها.")),
    part("tour.setup.reach.add", w("Add a number or link", "أضف رقمًا أو رابطًا"), w("Something missing, like Instagram or InstaPay? Add it here.", "ينقصك شيء، مثل إنستجرام أو إنستاباي؟ أضفه من هنا.")),
    next(w("All correct? This goes on to how your page sounds.", "كل شيء صحيح؟ انتقل بهذا إلى أسلوب الكلام.")),
  ] },
  voice: { title: w("Tone of voice", "أسلوب الكلام"), parts: [
    part("tour.setup.voice.tick", w("A voice", "أسلوب"), w("Tick the one or two that sound like you.", "علّم على أسلوب أو اثنين يشبهان كلامك.")),
    part("tour.setup.voice.edit", w("The pencil", "القلم"), w("Like it, but not every word? Change the words here.", "أعجبك الأسلوب إلا بعض الكلمات؟ غيّرها من هنا.")),
    part("tour.setup.voice.own", w("Write your own way", "اكتب بطريقتك"), w("None sounds like you? Write a few lines yourself.", "لا يشبهك أي منها؟ اكتب بضعة أسطر بنفسك.")),
    part("tour.setup.voice.more", w("More voices", "أساليب أخرى"), w("Other voices. Press one to add it to the list.", "أساليب أخرى. اضغط واحدًا لإضافته إلى القائمة.")),
    part("tour.setup.voice.language", w("The language guests see first", "اللغة التي يراها العملاء أولًا"), w("Press it to choose Arabic or English for guests.", "اضغط لتختار العربية أو الإنجليزية للعملاء.")),
    next(w("Uses what you ticked for the words on your page.", "يستخدم ما اخترته في كلام صفحتك."), w("Write my page like this", "اكتب صفحتي هكذا")),
  ] },
  services: { title: w("Services", "الخدمات"), parts: [
    part("tour.setup.services.tick", w("Show or hide", "إظهار أو إخفاء"), w("Ticked services show on your page. Untick one you do not offer.", "تظهر في صفحتك الخدمات المختارة. أزل العلامة عمّا لا تقدمه.")),
    part("tour.setup.services.open", w("Open a service", "فتح خدمة"), w("Press it to change its photo, words, price or button.", "اضغط لتغيير الصورة أو الكلام أو السعر أو الزر.")),
    part("tour.setup.services.idea", w("An idea", "فكرة"), w("Offer this too? Press it and its card comes ready.", "تقدّم هذه أيضًا؟ اضغطها فتأتي بطاقتها جاهزة.")),
    part("tour.setup.services.own", w("Add your own service", "أضف خدمة من عندك"), w("For anything not listed here, such as catering.", "لأي خدمة غير موجودة هنا، مثل تجهيز المناسبات.")),
    // one service, open
    part("tour.setup.services.sides", w("Front and back", "الوجه والظهر"), w("A card has two sides. Press one to change what it says.", "للبطاقة وجه وظهر. اضغط أحدهما لتغيير ما فيه.")),
    part("photo.service", w("Photo", "الصورة"), w("The photo on the card. Use one of your own work.", "الصورة على البطاقة. استخدم صورة من عملك.")),
    part("tour.setup.services.description", w("Short description", "وصف قصير"), w("One or two lines on what the guest gets.", "سطر أو سطران عمّا يحصل عليه العميل.")),
    part("tour.setup.services.points", w("Up to 3 points", "حتى 3 نقاط"), w("Short facts on the back, like “For 10 to 50 people”.", "معلومات قصيرة على الظهر، مثل «من 10 إلى 50 شخصًا».")),
    part("tour.setup.services.opens", w("What it opens", "ماذا يفتح"), w("What its button opens: WhatsApp, a call, or a link.", "ماذا يفتح زر البطاقة: واتساب أو اتصال أو رابط.")),
    part("tour.setup.services.message", w("The message", "الرسالة"), w("What the guest sends you, already written. Press it to change it.", "ما يرسله لك العميل، مكتوبًا مسبقًا. اضغط لتغييره.")),
    part("tour.setup.services.other", w("The other language", "اللغة الأخرى"), w("The same words in the other language. Check them here.", "الكلام نفسه باللغة الأخرى. راجعه من هنا.")),
    part("tour.setup.done", w("Done", "تم"), w("Back to all your services. Your changes are kept.", "يعيدك إلى كل خدماتك، وتبقى تعديلاتك.")),
    next(w("Ticked what you offer? This goes on.", "علّمت على ما تقدمه؟ تابع بهذا الزر."), w("Continue", "متابعة")),
  ] },
  questions: { title: w("Questions", "الأسئلة"), parts: [
    part("tour.setup.questions.tick", w("A question", "سؤال"), w("Tick what guests often ask you. Only ticked ones show.", "علّم على ما يسألك عنه العملاء. لا يظهر إلا المختار.")),
    part("tour.setup.questions.edit", w("The pencil", "القلم"), w("Opens the answer. Make sure it is true for your café.", "يفتح الإجابة. تأكد أنها صحيحة لمقهاك.")),
    part("tour.setup.questions.own", w("Add your own question", "أضف سؤالًا من عندك"), w("Guests ask you something else? Write it with its answer.", "يسألك العملاء عن شيء آخر؟ اكتبه مع إجابته.")),
    next(w("Adds the ticked questions to your page and goes on.", "يضيف الأسئلة المختارة إلى صفحتك ويتابع.")),
    skip(w("No questions now? Skip it and come back any time.", "لا أسئلة الآن؟ تخطَّها وعُد إليها في أي وقت.")),
  ] },
  place: { title: w("About and photos", "نبذة وصور"), parts: [
    part("tour.setup.place.about", w("About your place", "عن مكانك"), w("A few words about your café. Press to write or change them.", "كلمات قليلة عن مقهاك. اضغط لكتابتها أو تغييرها.")),
    part("tour.setup.place.photos", w("Add photos", "إضافة صور"), w("Photos of your place for the gallery. Pick several at once.", "صور لمكانك في المعرض. اختر عدة صور معًا.")),
    part("tour.setup.place.review", w("Add a review", "أضف رأي عميل"), w("A kind word a real customer gave you. Copy it here.", "كلام جميل قاله عميل حقيقي. انقله إلى هنا.")),
    next(w("Ready? This goes on to the words on your page.", "جاهز؟ انتقل بهذا إلى كلام صفحتك."), w("Continue", "متابعة")),
    skip(w("No photos with you now? Skip it and add them later.", "لا صور معك الآن؟ تخطَّها وأضفها لاحقًا.")),
  ] },
  words: { title: w("Buttons and texts", "الأزرار والنصوص"), parts: [
    part("tour.setup.words.tabs", w("Which words", "أي كلمات"), w("The words of your page, in four groups. Look through each.", "كلام صفحتك في أربع مجموعات. راجع كل واحدة.")),
    part("tour.setup.words.button", w("A button's words", "كلام زر"), w("What this button says. Press it for words of your own.", "ما يقوله هذا الزر. اضغط لتكتب كلامك أنت.")),
    part("tour.setup.words.title", w("A title", "عنوان"), w("A heading on your page. Press it to change it.", "عنوان في صفحتك. اضغط لتغييره.")),
    part("tour.setup.words.cart", w("When guests order", "عند الطلب"), w("Words guests see while ordering. Change one only if you prefer.", "كلام يراه العميل أثناء الطلب. غيّره فقط إن أردت.")),
    part("tour.setup.words.message", w("A message about a service", "رسالة عن خدمة"), w("What a guest sends you about a service. Press to change it.", "ما يرسله لك العميل عن خدمة. اضغط لتغييره.")),
    part("tour.setup.words.line", w("The order message", "رسالة الطلب"), w("The order as you receive it. Press a line to change it.", "الطلب كما يصل إليك. اضغط أي سطر لتغييره.")),
    part("tour.setup.words.ready", w("Back to the ready words", "ارجع إلى الكلام الجاهز"), w("Changed too much? This brings back our ready messages.", "غيّرت كثيرًا؟ هذا الزر يعيد رسائلنا الجاهزة.")),
    part("tour.setup.words.big", w("The big word", "الكلمة الكبيرة"), w("The large word at the end of your page. Press to change.", "الكلمة الكبيرة في آخر صفحتك. اضغط لتغييرها.")),
    part("tour.setup.words.footer-line", w("Your line", "سطرك"), w("One line of your own under it, if you want one.", "سطر من عندك تحتها، إن أردت.")),
    part("tour.setup.words.links", w("Links", "الروابط"), w("Choose which of your links show at the bottom too.", "اختر أي روابطك تظهر أيضًا أسفل الصفحة.")),
    part("tour.setup.words.logo", w("Logo", "الشعار"), w("Another logo for the bottom, if yours is hard to see there.", "شعار آخر للأسفل، إن كان شعارك غير واضح هناك.")),
    part("tour.setup.words.contact", w("Saved to their phone", "ما يُحفظ في هاتف العميل"), w("What a guest's phone keeps when they save your number.", "ما يبقى في هاتف العميل عندما يحفظ رقمك.")),
    next(w("Read all four groups? This goes on to publishing.", "راجعت المجموعات الأربع؟ انتقل بهذا إلى النشر."), w("These words are right", "الكلام مناسب")),
  ] },
  "page-ready": { title: w("Check, then publish", "راجع ثم انشر"), parts: [
    fix,
    part("tour.setup.ready.page", w("Your page", "صفحتك"), w("Your page as guests will see it. Press it to scroll through.", "صفحتك كما سيراها العملاء. اضغط لتتصفّحها.")),
    part("tour.setup.ready.parts", w("Move or hide parts", "رتّب الأجزاء أو أخفِها"), w("Put what matters most first, or hide a part you don't need.", "ضع الأهم أولًا، أو أخفِ جزءًا لا تحتاجه.")),
    part("tour.setup.ready.news", w("Today's news", "خبر اليوم"), w("One line at the top, like “Fresh pastries today”.", "سطر أعلى الصفحة، مثل «مخبوزات طازجة اليوم».")),
    part("tour.setup.ready.again", w("Change anything again", "غيّر أي شيء"), w("Something wrong? Open any step here and correct it.", "فيها خطأ؟ افتح أي خطوة من هنا وصحّحه.")),
    publish,
    keepGoing,
    ...live, afterPublish,
  ] },
  sections: { title: w("Sections", "الأقسام"), parts: [
    steps,
    part("tour.setup.sections.move", w("Move a section", "نقل قسم"), w("Drag it up or down. Guests see your sections in this order.", "اسحبه لأعلى أو لأسفل. يرى العملاء الأقسام بهذا الترتيب.")),
    part("tour.setup.sections.edit", w("The pencil", "القلم"), w("Changes a section's name or photo, or deletes it.", "يغيّر اسم القسم أو صورته، أو يحذفه.")),
    part("tour.setup.sections.idea", w("An idea", "فكرة"), w("A section your menu could use. Tick it to add it.", "قسم قد يفيد قائمتك. علّم عليه لإضافته.")),
    part("tour.setup.sections.type", w("Type items", "اكتب الأصناف"), w("Write your items one after another. Best for a short menu.", "اكتب أصنافك واحدًا بعد الآخر. الأنسب لقائمة قصيرة.")),
    part("tour.setup.sections.paste", w("Paste a list", "الصق قائمة"), w("Have your menu in a file? Paste it all at once.", "قائمتك موجودة في ملف؟ الصقها كلها مرة واحدة.")),
    part("tour.setup.sections.tick", w("A ready section", "قسم جاهز"), w("Tick the sections you sell. Each comes with common items.", "علّم على الأقسام التي تبيعها. يأتي كل قسم بأصناف شائعة.")),
    part("tour.setup.sections.own", w("Add your own section", "أضف قسمًا من عندك"), w("Your section is not here? Name a new one.", "لا ترى قسمك هنا؟ أضف قسمًا جديدًا باسمه.")),
    part("tour.setup.sections.wait", w("Type items while you wait", "اكتب أصنافًا أثناء الانتظار"), w("We are still reading. Add items yourself meanwhile if you like.", "ما زلنا نقرأ. أضف أصنافًا بنفسك الآن إن أردت.")),
    next(w("Sections right? This goes on with your items.", "الأقسام صحيحة؟ تابع بهذا الزر مع أصنافك.")),
  ] },
  flavours: { title: w("Flavours", "النكهات"), parts: [
    part("tour.setup.flavours.preview", w("As a guest sees it", "كما يراه العميل"), w("Your flavours as one item. The guest picks one of them.", "نكهاتك في صنف واحد، ويختار العميل منها.")),
    part("tour.setup.flavours.tick", w("Joined", "مدمجة"), w("Ticked: one item with flavours. Untick to keep the lines apart.", "مع العلامة: صنف واحد بنكهات. أزلها لتبقى السطور منفصلة.")),
    part("tour.setup.flavours.edit", w("The pencil", "القلم"), w("Changes the name, the flavours and their prices.", "يغيّر الاسم والنكهات وأسعارها.")),
    part("tour.setup.flavours.own", w("Join items yourself", "ادمج أصنافًا بنفسك"), w("We missed some? Pick the items that are one drink.", "فاتنا بعضها؟ اختر الأصناف التي هي مشروب واحد.")),
    next(w("Keeps what you see here and goes on to prices.", "يحفظ ما تراه هنا وينتقل إلى الأسعار.")),
    skip(w("Not sure? Skip it. You can join items any time.", "لست متأكدًا؟ تخطَّها. يمكنك الدمج في أي وقت.")),
  ] },
  prices: { title: w("Names and prices", "الأسماء والأسعار"), parts: [
    part("tour.setup.prices.tabs", w("Sections", "الأقسام"), w("Your sections. Press each one and check its prices.", "أقسام قائمتك. اضغط كل قسم وراجع أسعاره.")),
    part("tour.setup.prices.doubts", w("Hard to read", "لم يظهر بوضوح"), w("We could not read these well. Check the orange ones first.", "لم نقرأ هذه جيدًا. راجع ما هو بالبرتقالي أولًا.")),
    part("tour.setup.prices.open", w("An item", "صنف"), w("Press it for its photo, description, sizes and extras.", "اضغط لترى صورته ووصفه وأحجامه وإضافاته.")),
    part("tour.setup.prices.price", w("Its price", "سعره"), w("Press the number and type the right price.", "اضغط الرقم واكتب السعر الصحيح.")),
    part("tour.setup.prices.add", w("Add an item", "أضف صنفًا"), w("An item is missing? Add it here, in this section.", "ينقصك صنف؟ أضفه من هنا إلى هذا القسم.")),
    part("tour.setup.prices.several", w("Choose several", "اختر عدة"), w("The same change for many items: move, price, hide or delete.", "تغيير واحد لعدة أصناف: نقل أو سعر أو إخفاء أو حذف.")),
    // one item, open
    part("photo.catalog", w("Photo", "الصورة"), w("The photo guests see. Add one, or change it here.", "الصورة التي يراها العميل. أضفها أو غيّرها من هنا.")),
    part("tour.setup.prices.words", w("The pencil", "القلم"), w("Changes the name, the price and the description.", "يغيّر الاسم والسعر والوصف.")),
    part("tour.setup.prices.extras", w("Add to this item", "أضف إلى هذا الصنف"), w("It comes in sizes or with extras? Add them here.", "له أحجام أو إضافات؟ أضفها من هنا.")),
    part("tour.setup.prices.tags", w("Tags and more info", "العلامات ومعلومات أكثر"), w("Say what is special: spicy, vegan, or new.", "اذكر ما يميّزه: حار أو نباتي أو جديد.")),
    part("tour.setup.prices.place", w("Section, visibility, code", "القسم والظهور والرمز"), w("Move it to another section, or hide it from guests.", "انقله إلى قسم آخر، أو أخفِه عن العملاء.")),
    part("tour.setup.prices.guests", w("As guests see it", "كما يراه العميل"), w("Finished? See this item the way guests will.", "انتهيت؟ شاهد هذا الصنف كما سيراه العملاء.")),
    // the item, as guests see it
    part("tour.setup.prices.seen", w("The guest's view", "ما يراه العميل"), w("The item on your page. Press its choices to try them.", "الصنف في صفحتك. اضغط اختياراته لتجرّبها.")),
    part("tour.setup.done", big, w("Takes you back. What you changed is kept.", "يعيدك إلى ما قبله، وتبقى تعديلاتك.")),
    next(w("All sections checked? This goes on.", "راجعت كل الأقسام؟ تابع بهذا الزر.")),
  ] },
  choices: { title: w("Choices and extras", "الاختيارات والإضافات"), parts: [
    part("tour.setup.choices.tabs", w("Sections", "الأقسام"), w("Each section has its own choices. Look at every one.", "لكل قسم اختياراته. راجع كل قسم.")),
    part("tour.setup.choices.tick", w("A choice", "اختيار"), w("Tick what guests may choose, like milk or sugar.", "علّم على ما يختاره العميل، مثل اللبن أو السكر.")),
    part("tour.setup.choices.edit", w("The pencil", "القلم"), w("Changes its name, and what the guest can pick.", "يغيّر اسمه وما يختار العميل منه.")),
    part("tour.setup.choices.price", w("Extra price", "السعر الإضافي"), w("Costs more? Type how much is added. Empty means free.", "يكلّف أكثر؟ اكتب الزيادة. الفارغ يعني مجانًا.")),
    part("tour.setup.choices.which", w("Which items get them", "أي أصناف تأخذها"), w("Not for every item? Choose here which ones get these.", "لا تناسب كل الأصناف؟ اختر من هنا ما يأخذها.")),
    part("tour.setup.choices.own", w("Add your own choice", "أضف اختيارًا من عندك"), w("Something else guests pick? Make your own here.", "يختار العميل شيئًا آخر؟ أنشئه من هنا.")),
    next(w("Adds what you ticked to your items and goes on.", "يضيف ما اخترته إلى أصنافك ويتابع.")),
  ] },
  photos: { title: w("Item photos", "صور الأصناف"), parts: [
    part("tour.setup.photos.check", w("Photos to check", "صور للمراجعة"), w("We are not sure about these. Say which item each is.", "لسنا متأكدين من هذه. حدّد صنف كل صورة.")),
    part("tour.setup.photos.add", w("Add photos", "أضف صورًا"), w("Add many photos of this section. We match them to items.", "أضف عدة صور لهذا القسم، ونضع كل صورة على صنفها.")),
    part("tour.setup.photos.open", w("Open the section", "فتح القسم"), w("Opens its items, to add or change one photo yourself.", "يفتح أصنافه، لتضيف صورة أو تغيّرها بنفسك.")),
    part("tour.setup.photos.split", w("Real sections", "أقسام حقيقية"), w("Turn on to show guests smaller sections, not one long one.", "شغّله ليرى العملاء أقسامًا أصغر بدل قسم طويل.")),
    part("tour.setup.photos.tips", w("Good photo tips", "نصائح لصورة جيدة"), w("Taking photos now? Read these four short tips first.", "ستصوّر الآن؟ اقرأ أولًا هذه النصائح الأربع القصيرة.")),
    // one section, by hand
    part("tour.setup.photos.tabs", w("Sections", "الأقسام"), w("Press a section to see its items.", "اضغط قسمًا لترى أصنافه.")),
    part("tour.setup.photos.one", w("Add a photo", "أضف صورة"), w("This item has no photo. Add one with this button.", "هذا الصنف بلا صورة. أضف صورته بهذا الزر.")),
    part("tour.setup.photos.change", w("Change", "غيّر"), w("Wrong photo? Swap it, move it to another item, or remove it.", "صورة خطأ؟ بدّلها، أو انقلها إلى صنف آخر، أو احذفها.")),
    // one photo we are not sure of
    part("tour.setup.photos.which", w("The item", "الصنف"), w("Press the item in the photo. Our best guess comes first.", "اضغط الصنف الذي في الصورة. الأقرب يأتي أولًا.")),
    part("tour.setup.photos.other", w("Another item", "صنف آخر"), w("None of these? Find the item in your whole menu.", "ليس أيًّا من هذه؟ ابحث عنه في قائمتك كلها.")),
    part("tour.setup.photos.type", w("Type what it is", "اكتب ما هو"), w("Not on your menu yet? Name it, and we add it.", "ليس في قائمتك بعد؟ اكتب اسمه ونضيفه.")),
    part("tour.setup.photos.not", w("Not on the menu", "ليس في القائمة"), w("A photo of something else. We keep it for your gallery.", "صورة لشيء آخر. نحتفظ بها في معرض الصور.")),
    next(w("Done here? This button takes you on.", "انتهيت هنا؟ تابع بهذا الزر.")),
    skip(w("Want to leave it? Press this and come back later.", "تريد تركها الآن؟ اضغط هنا وعُد إليها لاحقًا."), small),
  ] },
  times: { title: w("Time to make", "وقت التحضير"), parts: [
    part("tour.setup.times.minutes", w("Minutes", "الدقائق"), w("How long these items take. Press the closest number.", "كم تستغرق هذه الأصناف. اضغط أقرب رقم.")),
    part("tour.setup.times.move", w("Move a section to another group", "انقل قسمًا إلى مجموعة أخرى"), w("A section in the wrong group? Move it here.", "قسم في المجموعة الخطأ؟ انقله من هنا.")),
    part("tour.setup.times.longer", w("An item that takes longer", "صنف يستغرق وقتًا أطول"), w("One slow item? Give it a time of its own.", "لديك صنف يتأخر؟ حدّد له وقتًا خاصًا به.")),
    next(w("Times right? This puts them on your items.", "الأوقات مناسبة؟ يضعها هذا الزر على أصنافك.")),
    skip(w("Do not know yet? Skip it and set them another day.", "لا تعرف بعد؟ تخطَّها وحدّد الأوقات في يوم آخر.")),
  ] },
  "menu-ready": { title: w("Check, then publish", "راجع ثم انشر"), parts: [
    fix,
    part("tour.setup.ready.page", w("Your menu", "قائمتك"), w("Your menu as guests will see it. Press it to try it.", "قائمتك كما سيراها العملاء. اضغط لتجرّبها.")),
    part("tour.setup.ready.menu", w("Sections and items", "الأقسام والأصناف"), w("Something wrong in your menu? Go back to it here.", "في قائمتك خطأ؟ ارجع إليها من هنا.")),
    part("tour.setup.ready.no-price", w("No price", "بلا سعر"), w("Guests do not see these yet. Press it to add prices.", "لا يراها العملاء بعد. اضغط لإضافة الأسعار.")),
    part("tour.setup.ready.no-photo", w("No photo", "بلا صورة"), w("These still show, without a photo. Add photos when you can.", "تظهر هذه بلا صورة. أضف الصور عندما يتيسر.")),
    publish,
    keepGoing,
    ...live, afterPublish,
  ] },
  ways: { title: w("Ways to order", "طرق الطلب"), parts: [
    part("tour.setup.ways.ways", w("Ways to order", "طرق الطلب"), w("Press every way you offer. Dark frames are on.", "اضغط كل طريقة تقدمها. الإطار الغامق يعني أنها مفعّلة.")),
    part("tour.setup.ways.tables", w("How many tables?", "كم طاولة لديك؟"), w("So guests can only pick a table you have.", "حتى لا يختار العميل إلا طاولة موجودة لديك.")),
    part("tour.setup.ways.price", w("Delivery price", "سعر التوصيل"), w("Added to each delivery order. Type what you charge.", "يُضاف إلى كل طلب توصيل. اكتب ما تأخذه.")),
    part("tour.setup.ways.free", w("Free delivery", "التوصيل مجانًا"), w("You do not charge for delivery? Press this.", "لا تأخذ مقابلًا للتوصيل؟ اضغط هنا.")),
    part("tour.setup.ways.times", w("When do you take orders?", "متى تستقبل الطلبات؟"), w("While you are open suits most cafés. Change it if needed.", "«أثناء العمل» تناسب معظم المقاهي. غيّرها عند الحاجة.")),
    part("tour.setup.ways.chosen", w("Your chosen times", "مواعيدك المحددة"), w("The hours you take orders. Press to change them.", "ساعات استقبال الطلبات. اضغط لتغييرها.")),
    part("tour.setup.ways.stop", w("Stop a bit before closing", "أوقف قبل الإغلاق بقليل"), w("Kitchen closes early? Stop orders some minutes before.", "المطبخ يغلق مبكرًا؟ أوقف الطلبات قبل الإغلاق بدقائق.")),
    next(w("Ready? This goes on to what is added to the bill.", "جاهز؟ انتقل بهذا إلى ما يُضاف على الحساب."), w("Continue", "متابعة")),
  ] },
  bill: { title: w("The bill", "الفاتورة"), parts: [
    part("tour.setup.bill.tax", w("Tax", "الضريبة"), w("On only if you add tax. Ask your accountant first.", "شغّلها فقط إن كنت تضيف ضريبة. اسأل محاسبك أولًا.")),
    part("tour.setup.bill.service", w("Table service", "خدمة الطاولة"), w("Adds service to table orders. Press the name to set how much.", "تضيف خدمة على طلبات الطاولة. اضغط الاسم لتحديد قيمتها.")),
    part("tour.setup.bill.taxed", w("Which orders pay tax?", "أي الطلبات عليها ضريبة؟"), w("Tax not on every order? Choose which ones here.", "الضريبة ليست على كل الطلبات؟ اختر أيها من هنا.")),
    part("tour.setup.bill.currency", w("Currency", "العملة"), w("The money of every price on your page.", "العملة التي تُكتب بها كل أسعار صفحتك.")),
    next(w("Looks like your own bill? This goes on.", "يشبه حسابك المعتاد؟ تابع بهذا الزر."), w("The bill is right", "الحساب صحيح")),
    later(w("Need to ask someone first? Do it later.", "تحتاج أن تسأل أحدًا أولًا؟ أجّلها.")),
  ] },
  arrive: { title: w("Where orders arrive", "أين تصل الطلبات"), parts: [
    part("tour.setup.arrive.number", w("The WhatsApp number", "رقم واتساب"), w("Delivery and pickup orders come here. Press to change the number.", "تصل هنا طلبات التوصيل والاستلام. اضغط لتغيير الرقم.")),
    part("tour.setup.arrive.phone", w("The counter phone", "هاتف الكاونتر"), w("A phone at the café that rings for orders. Connect it here.", "هاتف في المقهى يرن مع الطلبات. وصّله من هنا.")),
    part("tour.setup.arrive.test", w("Send a test ring", "جرّب الرنين"), w("After connecting, ring it once to be sure it works.", "بعد التوصيل، جرّب رنة واحدة لتتأكد أنه يعمل.")),
    part("tour.setup.arrive.remote", w("Delivery and pickup too?", "التوصيل والاستلام أيضًا؟"), w("Choose if they also ring, or only table orders do.", "اختر إن كانت ترن أيضًا، أم طلبات الطاولة فقط.")),
    part("tour.setup.arrive.scan", w("Your waiter scans", "النادل يمسح الرمز"), w("How table orders reach you: the waiter scans the guest's phone.", "هكذا تصل طلبات الطاولة: يمسح النادل رمز هاتف العميل.")),
    part("tour.setup.arrive.waiter", w("The waiter page", "صفحة النادل"), w("Opens the code and link to give your waiters.", "يفتح الرمز والرابط لتعطيهما للنُدُل.")),
    next(w("Number checked? This goes on.", "راجعت الرقم؟ تابع بهذا الزر."), w("Continue", "متابعة")),
  ] },
  "ready-time": { title: w("Ready time", "وقت التجهيز"), parts: [
    part("tour.setup.ready-time.example", w("An example", "مثال"), w("What a guest is told after you accept an order.", "ما يظهر للعميل بعد قبول طلبه.")),
    part("tour.setup.ready-time.extra", w("Extra minutes", "دقائق إضافية"), w("Often busy? Add minutes, so orders are not late.", "مزدحم عادةً؟ أضف دقائق حتى لا تتأخر الطلبات.")),
    part("tour.setup.ready-time.untimed", w("Items without a time", "أصناف بلا وقت"), w("The time to show when no item in the order has one.", "الوقت الذي يظهر إن لم يكن لأصناف الطلب وقت.")),
    part("tour.setup.ready-time.red", w("Turn an order red", "تحويل الطلب إلى الأحمر"), w("An unanswered order turns red after this, so nobody misses it.", "يصبح الطلب أحمر بعد هذا الوقت، حتى لا يفوتكم.")),
    part("tour.setup.ready-time.limits", w("Limits against fake orders", "حدود ضد الطلبات الوهمية"), w("Stops one table or phone from sending too many orders.", "تمنع طاولة أو هاتفًا من إرسال طلبات كثيرة.")),
    next(w("Times look right? This goes on.", "الأوقات مناسبة؟ تابع بهذا الزر.")),
    later(w("Not sure of your times? Do it later.", "لست متأكدًا من أوقاتك؟ أجّلها.")),
  ] },
  offers: { title: w("Offers", "العروض"), parts: [
    part("tour.setup.offers.tick", w("An offer", "عرض"), w("Tick an offer you like. It comes off the bill by itself.", "علّم على عرض يعجبك. يُخصم من الحساب وحده.")),
    part("tour.setup.offers.edit", w("The pencil", "القلم"), w("Changes its items, its amount or its name.", "يغيّر أصنافه أو قيمته أو اسمه.")),
    part("tour.setup.offers.own", w("Make your own offer", "أنشئ عرضك الخاص"), w("Have another offer in mind? Build it here.", "لديك عرض آخر؟ أنشئه من هنا.")),
    part("tour.setup.offers.both", w("If an order gets both", "إذا استحق الطلب العرضين"), w("Choose if the guest gets both, or only the bigger one.", "اختر إن كان العميل يأخذ العرضين أم الأكبر فقط.")),
    part("tour.setup.offers.bill", w("The guest's bill", "حساب العميل"), w("An example bill. Check that you still earn enough.", "حساب للمثال. تأكد أن ما يبقى لك كافٍ.")),
    next(w("Keeps the ticked offers and goes on.", "يحفظ العروض المختارة ويتابع.")),
    later(w("No offers now? You can add them any time.", "لا عروض الآن؟ يمكنك إضافتها في أي وقت.")),
  ] },
  stamps: { title: w("Stamp card", "بطاقة الأختام"), parts: [
    part("tour.setup.stamps.needed", w("Stamps needed", "عدد الأختام"), w("Orders needed before something is free. Fewer brings guests back sooner.", "عدد الطلبات قبل الشيء المجاني. العدد الأقل يعيد العميل أسرع.")),
    part("tour.setup.stamps.free", w("What is free?", "ما المجاني؟"), w("What a full card gives. Pick something guests love.", "ما تعطيه البطاقة المكتملة. اختر ما يحبه العملاء.")),
    part("tour.setup.stamps.rules", w("Rules", "القواعد"), w("Time between stamps, smallest order, and cashier limits.", "الوقت بين ختمين، وأقل طلب، وحدود الكاشير.")),
    next(w("Ready to start? This keeps your card and goes on.", "جاهز للبدء؟ يحفظ هذا الزر بطاقتك ويتابع.")),
    skip(w("Do not want stamps? Press this to go on without them.", "لا تريد الأختام؟ اضغط هنا للمتابعة بدونها."), w("No stamp card", "بدون بطاقة أختام")),
  ] },
  people: { title: w("Your team", "فريقك"), parts: [
    part("tour.setup.people.edit", w("The pencil", "القلم"), w("Changes this person's job or PIN, or stops them.", "يغيّر عمل هذا الشخص أو رقمه السري، أو يوقفه.")),
    part("tour.setup.people.manager", w("Add a manager", "أضف مديرًا"), w("Start with a manager: their PIN opens the counter phone.", "ابدأ بمدير: رقمه السري يفتح هاتف الكاونتر.")),
    part("tour.setup.people.add", w("Add a person", "أضف شخصًا"), w("Someone at the counter? Give them a name and a PIN.", "يعمل معك أحد على الكاونتر؟ أضف اسمه ورقمًا سريًا.")),
    part("tour.setup.people.invite", w("Invite a helper", "ادعُ مساعدًا"), w("Someone to help with your page? Invite them by email.", "تريد من يساعدك في صفحتك؟ ادعه بالبريد الإلكتروني.")),
    next(w("Everyone added? This goes on to the last check.", "أضفت الجميع؟ انتقل بهذا إلى المراجعة الأخيرة."), w("Continue", "متابعة")),
    skip(w("Work alone for now? Press this. Add people any time.", "تعمل وحدك الآن؟ اضغط هنا. أضف غيرك في أي وقت."), w("Just me for now", "أنا فقط الآن")),
  ] },
  "orders-ready": { title: w("Check, then publish", "راجع ثم انشر"), parts: [
    fix,
    part("tour.setup.ready.page", w("Your page and menu", "صفحتك وقائمتك"), w("What guests will see. Press a picture to scroll through it.", "ما سيراه العملاء. اضغط أي صورة لتتصفّحها.")),
    part("tour.setup.ready.done", w("What is ready", "ما هو جاهز"), w("A tick means it is ready. Press a line to change it.", "العلامة تعني أنه جاهز. اضغط أي سطر لتغييره.")),
    part("tour.setup.ready.left", w("Still to do", "ما بقي"), w("Not done yet. Press it now, or do it another day.", "لم يكتمل بعد. اضغطه الآن، أو أكمله في يوم آخر.")),
    part("tour.setup.ready.again", w("Change anything again", "غيّر أي شيء"), w("Something wrong? Open any step here and correct it.", "فيها خطأ؟ افتح أي خطوة من هنا وصحّحه.")),
    publish,
    skip(w("Want one last look? See the whole page before you publish.", "تريد نظرة أخيرة؟ شاهد الصفحة كاملة قبل النشر."), w("See my page first", "شاهد صفحتي أولًا")),
    ...live,
    part("tour.setup.live.lessons", w("All lessons", "كل الدروس"), w("Want to learn something later? Every lesson is in Help.", "تريد تعلّم شيء لاحقًا؟ كل الدروس في «المساعدة».")),
    part("tour.setup.live.special", w("A menu for a day or a season", "قائمة ليوم أو موسم"), w("Optional: a menu only for Ramadan, or only for Fridays.", "اختياري: قائمة لرمضان فقط، أو لأيام الجمعة فقط.")),
    afterPublish,
  ] },
} satisfies Record<SetupScreen, { title: Words; parts: Step[] }>;

export type SetupPage = `setup-${SetupScreen}`;

export const setupTours: readonly Topic[] = Object.entries(pages).map(([screen, { title, parts }]) =>
  ({ id: `tour-setup-${screen}`, tour: true, within: "setup", title, steps: parts.map((one) => ({ ...one, screen: `setup-${screen}` })) }));

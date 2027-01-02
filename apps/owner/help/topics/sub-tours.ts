// The page tours of full-screen pages and windows inside a route (one product's page, the windows of Products, ...), opened
// by the "?" in that page's own header (TourButton in ui.tsx, which names the page by its key here) and ended when it is
// gone. Look only, like tours.ts.
// Apart from tours.ts, whose offer loads that file alone: a page here is never offered by itself.
import type { Topic } from "../types";
import type { SetupPage } from "./setup-tours";
import { w } from "./steps";
import { pageTours } from "./sub-tours-page";
import { part } from "./tours";

/** Key: the page's name. `within`: the route segment it is in. How to add one: INDEX.md, "A sub-page's tour". */
const pages = {
  "catalog-product": { within: "catalog", help: "catalog", title: w("One product", "صفحة المنتج"), parts: [
    part("photo.catalog", w("Photo", "الصورة"), w("The photo customers see. Add one, or change it here.", "الصورة التي يراها العميل. أضفها أو غيّرها من هنا.")),
    part("catalog.product.words", w("Edit", "تعديل"), w("Opens the name, price and description, so you can change them.", "يفتح الاسم والسعر والوصف لتعديلها.")),
    part("catalog.product.offer", w("Offer", "العرض"), w("Lowers this item's price, with a start and an end.", "يخفّض سعر هذا الصنف، ببداية ونهاية.")),
    part("catalog.product.category", w("Category", "الفئة"), w("Where it stands on your menu. Without one, customers don't see it.", "مكانه في قائمتك. بدون فئة لا يراه العملاء.")),
    part("catalog.product.sold-out", w("Sold out today", "نفد اليوم"), w("Ran out? Switch it on. It comes back at 4 AM.", "نفد الصنف؟ شغّله. يعود وحده الساعة 4 صباحًا.")),
    part("catalog.product.hidden", w("Hidden from customers", "مخفي عن العملاء"), w("Takes it off your page, once you save and publish.", "يزيله من صفحتك بعد الحفظ والنشر.")),
    part("catalog.product.options.add", w("Add to this item", "أضف إلى هذا الصنف"), w("Adds sizes, choices or extras for the customer to pick.", "يضيف أحجامًا أو اختيارات أو إضافات يختارها العميل.")),
  ] },
  "catalog-add-product": { within: "catalog", help: "catalog", title: w("Add a product", "إضافة منتج"), parts: [
    part("tour.photo.tile", w("Photo", "الصورة"), w("Add a photo now, or later from the product's page.", "أضف صورة الآن، أو لاحقًا من صفحة المنتج.")),
    part("catalog.add-product.names", w("Name", "الاسم"), w("The name customers see. Fill at least the first box.", "الاسم الذي يراه العميل. املأ الخانة الأولى على الأقل.")),
    part("catalog.add-product.price", w("Price", "السعر"), w("What the customer pays. Without one, customers don't see the product.", "ما يدفعه العميل. بدون سعر لا يرى العملاء المنتج.")),
    part("catalog.add-product.category", w("Category", "الفئة"), w("Where it stands on your menu. “+ New” makes a new category.", "مكانه في قائمتك. زر «+ جديدة» ينشئ فئة جديدة.")),
    part("catalog.add-product.options", w("Options and extras", "خيارات وإضافات"), w("Sold in sizes or with extras? Add them here.", "له أحجام أو إضافات؟ أضفها من هنا.")),
    part("catalog.add-product.next", w("Add and next", "إضافة والتالي"), w("Adding several? This saves it and clears the form.", "تضيف أكثر من منتج؟ يحفظ هذا ويفرغ الخانات للتالي.")),
    part("catalog.add-product.save", w("Add and close", "إضافة وإغلاق"), w("Last one? Saves and closes. Customers see it once you publish.", "آخر منتج؟ يحفظ ويغلق. يراه العملاء بعد النشر.")),
  ] },
  "catalog-category": { within: "catalog", help: "catalog", title: w("One category", "الفئة"), parts: [
    part("catalog.category.names", w("Name", "الاسم"), w("The heading customers see above these products, such as Coffee.", "العنوان الذي يراه العميل فوق هذه المنتجات، مثل القهوة.")),
    part("photo.catalog", w("Photo", "الصورة"), w("Optional. Without it, customers see a product's photo.", "اختيارية. بدونها تظهر صورة منتج من هذه الفئة.")),
    part("catalog.category.place", w("Place", "الترتيب"), w("Move it up to show this category earlier on your menu.", "حرّكها لأعلى لتظهر الفئة مبكرًا في قائمتك.")),
    part("catalog.category.delete", w("Delete category", "احذف الفئة"), w("No longer needed? Products only here move to another category first.", "لم تعد تحتاجها؟ تُنقل المنتجات الموجودة هنا فقط إلى فئة أخرى.")),
    part("catalog.categories.save", w("Save category", "احفظ الفئة"), w("Keeps your changes. Customers see them once you publish.", "يحفظ تعديلاتك، ويراها العملاء بعد النشر.")),
  ] },
  "catalog-offer": { within: "catalog", help: "catalog", title: w("An item's offer", "عرض المنتج"), parts: [
    part("tour.offer.item", w("The item", "المنتج"), w("The item this offer is for, with its usual price.", "المنتج الذي عليه العرض، وسعره المعتاد.")),
    part("tour.offer.mode", w("Offer", "العرض"), w("Pick “% off” or “New price”. “No offer” ends one.", "اختر «خصم %» أو «سعر جديد». و«بلا عرض» ينهي العرض.")),
    part("catalog.offer.amount", w("The number", "الرقم"), w("Type the number here. Below it, see what the customer pays.", "اكتب الرقم هنا. وتحته يظهر ما يدفعه العميل.")),
    part("tour.offer.sticker", w("Sticker on the photo", "الملصق على الصورة"), w("The sticker customers see on the photo. Tap another to change.", "الملصق الذي يراه العميل على الصورة. اضغط غيره لتغييره.")),
    part("catalog.offer.starts", w("Starts", "يبدأ"), w("When it begins. Leave it for an offer that starts now.", "متى يبدأ. اتركه إذا كان العرض يبدأ الآن.")),
    part("catalog.offer.ends", w("Ends", "ينتهي"), w("It stops by itself then. Set the last day here.", "يتوقف العرض وحده في هذا الموعد. حدّده من هنا.")),
    part("catalog.offer.words", w("Title and text", "العنوان والنص"), w("An offer name and a line about it, if you want.", "اسم للعرض وسطر عنه، إن أردت.")),
    part("catalog.offer.shared", w("An offer made elsewhere", "عرض من مكان آخر"), w("This offer was made elsewhere, so it is not changed here.", "هذا العرض أُنشئ في مكان آخر، ولا يتغير من هنا.")),
    part("tour.offer.open", w("Open Offers", "افتح العروض"), w("Opens your page's offers, where you can change or end it.", "يفتح عروض صفحتك، حيث يمكنك تغييره أو إنهاؤه.")),
    part("catalog.offer.save", w("Save offer", "احفظ العرض"), w("Saves it. An offer starting now reaches customers after you publish.", "يحفظ العرض. وإن كان يبدأ الآن، يراه العملاء بعد النشر.")),
  ] },
  "catalog-sold-out": { within: "catalog", help: "catalog", title: w("Sold out today", "نفد اليوم"), parts: [
    part("tour.sold-out.until", w("Until 4 AM", "حتى 4 صباحًا"), w("Customers can't order these now. Each returns by itself at 4 AM.", "لا يمكن للعملاء طلبها الآن. تعود وحدها الساعة 4 صباحًا.")),
    part("tour.sold-out.item", w("An item", "منتج"), w("An item that ran out today. Check here what is missing.", "منتج نفد اليوم. راجع هنا ما ينقص قائمتك.")),
    part("catalog.sold-out.again", w("Sell again", "إعادة البيع"), w("Have it again? Tap it so customers can order it.", "توفر من جديد؟ اضغطه ليطلبه العملاء.")),
    part("tour.sold-out.all", w("Sell all again", "أعد بيع الكل"), w("Everything is back? Puts all of them on sale in one tap.", "توفرت كلها؟ يعيد بيعها جميعًا بضغطة واحدة.")),
  ] },
  "catalog-menu-times": { within: "catalog", help: "catalog", title: w("Menu times", "أوقات القائمة"), parts: [
    part("tour.times.runs", w("What guests see", "ما يراه العملاء"), w("The menu customers get today. The next days are below it.", "القائمة التي يراها العميل اليوم، وتحتها الأيام التالية.")),
    part("tour.times.warning", w("A warning", "تنبيه"), w("Something here needs a fix, such as hours with nothing to order.", "شيء يحتاج إلى تصحيح، مثل ساعات بلا شيء للطلب.")),
    part("tour.times.bar", w("The day", "اليوم"), w("Your day at a glance: when each time starts and ends.", "يومك في نظرة: متى يبدأ كل وقت ومتى ينتهي.")),
    part("tour.times.empty", w("No times yet", "لا توجد أوقات بعد"), w("Nothing is timed yet. Customers can order everything, all day.", "لا توجد أوقات بعد. يطلب العملاء كل شيء طوال اليوم.")),
    part("tour.times.row", w("One time", "وقت"), w("Its days and hours, and what you serve then.", "أيامه وساعاته، وما تقدّمه فيه.")),
    part("tour.times.time", w("One time", "وقت"), w("A part of the day. Tap to change hours and sections.", "وقت من اليوم. اضغطه لتغيير ساعاته وأقسامه.")),
    part("tour.times.hours", w("Hours", "الساعات"), w("When it starts and ends. Each change saves by itself.", "متى يبدأ وينتهي. يُحفظ كل تغيير وحده.")),
    part("tour.times.days", w("Days", "الأيام"), w("Tap to choose its days, like Friday only.", "اضغط لاختيار أيامه، مثل الجمعة فقط.")),
    part("tour.times.sections", w("Sections", "الأقسام"), w("Tick sections to serve them at this time, not all day.", "علّم على الأقسام لتُقدَّم في هذا الوقت، لا طوال اليوم.")),
    part("tour.times.edit", w("Name and dates", "الاسم والتاريخان"), w("Change its name, or run it only between two dates.", "غيّر اسمه، أو شغّله بين تاريخين فقط.")),
    part("tour.times.delete", w("Delete", "حذف"), w("Not needed any more? You are asked before it goes.", "لم تعد تحتاجه؟ نسألك قبل الحذف.")),
    part("tour.times.menu", w("A special menu", "قائمة خاصة"), w("A menu for some days. Tap to change or end it.", "قائمة لأيام معينة. اضغطها لتغييرها أو إنهائها.")),
    part("tour.times.ended", w("Ended", "انتهت"), w("A menu that ended. Tap it to use it again.", "قائمة انتهت. اضغطها لاستخدامها مرة أخرى.")),
    part("tour.times.menu-change", w("Change", "تغيير"), w("Change its days, hours or items.", "غيّر أيامها أو ساعاتها أو منتجاتها.")),
    part("tour.times.menu-again", w("Use again", "استخدمها مرة أخرى"), w("Runs this menu again. You check its days and items first.", "تشغّل القائمة مرة أخرى، بعد أن تراجع أيامها ومنتجاتها.")),
    part("tour.times.menu-skip", w("Leave out", "أوقفها فقط"), w("Skips only the next time. Later it runs as usual.", "يوقفها المرة القادمة فقط، ثم تعمل كالمعتاد.")),
    part("tour.times.menu-end", w("End now", "أنهها الآن"), w("Stop it early. Your usual menu returns once you publish.", "أوقفها مبكرًا. تعود قائمتك المعتادة بعد النشر.")),
    part("tour.times.menu-delete", w("Delete", "حذف"), w("Not needed any more? You are asked before it goes.", "لم تعد تحتاجها؟ نسألك قبل الحذف.")),
    part("tour.times.new", w("New time", "وقت جديد"), w("Serve some sections at set hours only, like breakfast.", "قدّم بعض الأقسام في ساعات محددة فقط، مثل الفطار.")),
    part("tour.times.special", w("Special menu", "قائمة خاصة"), w("For Ramadan, a holiday or weekends. Your usual menu then returns.", "لرمضان أو عيد أو نهاية الأسبوع، ثم تعود قائمتك المعتادة.")),
  ] },
  "catalog-menu-time": { within: "catalog", help: "catalog", title: w("One menu time", "وقت في القائمة"), parts: [
    part("tour.time.preset", w("A ready-made time", "وقت جاهز"), w("Breakfast comes with its hours. Tap the one closest to yours.", "الفطار جاهز بساعاته. اختر الأقرب إلى ما تريد.")),
    part("tour.time.dated", w("For Ramadan", "لرمضان"), w("Made for Ramadan: it runs only between two dates.", "لرمضان: يعمل بين تاريخين فقط.")),
    part("tour.time.own", w("Your own", "وقت من اختيارك"), w("None fits? Start empty and set your own hours.", "لا يناسبك أي منها؟ ابدأ فارغًا وحدد ساعاتك.")),
    part("tour.time.name", w("Name", "الاسم"), w("What customers see this time called, like Breakfast.", "اسم الوقت كما يراه العميل، مثل الفطار.")),
    part("tour.time.hours", w("Hours", "الساعات"), w("When customers can order it. It may end after midnight.", "متى يمكن للعملاء الطلب. وقد ينتهي بعد منتصف الليل.")),
    part("tour.time.days", w("Days", "الأيام"), w("Dark days are on. Tap a day to leave it out.", "الأيام الغامقة مفعّلة. اضغط يومًا لإيقافه.")),
    part("tour.time.dates", w("Only between two dates", "بين تاريخين فقط"), w("For a season only, like Ramadan. Leave “No” for all year.", "لموسم فقط، مثل رمضان. اترك «لا» ليعمل طوال العام.")),
    part("tour.time.stops", w("Stop these on those days", "أوقف هذه في تلك الأيام"), w("Tick times to pause on those days, like Breakfast in Ramadan.", "علّم على ما يتوقف في تلك الأيام، مثل الفطار في رمضان.")),
    part("tour.time.save", w("Save", "حفظ"), w("Saves it. On the page, open it to pick its sections.", "يحفظ الوقت. بعدها افتحه من الصفحة لاختيار أقسامه.")),
  ] },
  "catalog-special-menu": { within: "catalog", help: "catalog", title: w("A special menu", "قائمة خاصة"), parts: [
    part("tour.special.start-days", w("Days of the week", "أيام في الأسبوع"), w("Runs on the days you choose, every week or once.", "تعمل في الأيام التي تختارها، كل أسبوع أو مرة واحدة.")),
    part("tour.special.start-ramadan", w("Ramadan", "رمضان"), w("Its dates come filled in. Check them: the moon may differ.", "تاريخاها مكتوبان مسبقًا. راجعهما، فقد يغيّرهما الهلال.")),
    part("tour.special.start-dates", w("Other dates", "تاريخ آخر"), w("For any other day, like your anniversary. You set the dates.", "لأي مناسبة أخرى، مثل ذكرى الافتتاح. تحدد أنت التاريخين.")),
    part("tour.special.days", w("Days", "الأيام"), w("Tap the days it runs. Dark ones are chosen.", "اضغط الأيام التي تعمل فيها. الغامق هو المختار.")),
    part("tour.special.often", w("How often", "كم مرة"), w("“Every week” repeats by itself. For one time, pick “Next time only”.", "«كل أسبوع» يتكرر وحده. ولمرة واحدة اختر «المرة القادمة فقط».")),
    part("tour.special.day", w("Which day", "أي يوم"), w("Pick the Christmas day your customers celebrate.", "اختر يوم الكريسماس الذي يحتفل به عملاؤك.")),
    part("tour.special.dates", w("First and last day", "أول يوم وآخر يوم"), w("Its first and last day. It starts and ends by itself.", "أول يوم وآخر يوم. تبدأ وتنتهي وحدها.")),
    part("tour.special.hours", w("Hours", "الساعات"), w("All day, or only some hours, like an evening menu.", "طوال اليوم، أو ساعات معينة مثل قائمة المساء.")),
    part("tour.special.mode", w("What guests can order", "ما يمكن للعملاء طلبه"), w("“Only this menu” pauses the rest until it ends. Otherwise, both show.", "«هذه القائمة فقط» توقف الباقي حتى تنتهي. وإلا تظهر القائمتان معًا.")),
    part("tour.special.name", w("Name", "الاسم"), w("Comes ready from the occasion. Change it if you like.", "يأتي جاهزًا من المناسبة. غيّره إن أردت.")),
    part("tour.special.rival", w("Two menus meet", "قائمتان معًا"), w("Two menus meet on these days. Pick which one customers see.", "قائمتان في الأيام نفسها. اختر ما يراه العميل.")),
    part("tour.special.next", w("Next: its items", "التالي: منتجاتها"), w("Days done? Go on to tick this menu's items.", "انتهيت من الأيام؟ انتقل لاختيار منتجاتها.")),
    part("tour.special.back", w("Change", "تغيير"), w("Your choices so far. “Change” goes back to the days.", "اختياراتك حتى الآن. «تغيير» يعيدك إلى الأيام.")),
    part("tour.ticks.search", w("Search", "بحث"), w("A long menu? Type part of a name to find it.", "قائمتك طويلة؟ اكتب جزءًا من الاسم للوصول إليه.")),
    part("tour.ticks.item", w("Its items", "منتجاتها"), w("Tick each item you want on this menu.", "علّم على كل منتج تريده في هذه القائمة.")),
    part("tour.special.save", w("Save", "حفظ"), w("Saves the menu. Customers get it after you publish.", "يحفظ القائمة. تصل إلى العملاء بعد النشر.")),
  ] },
  "catalog-served": { within: "catalog", help: "catalog", title: w("When an item is served", "متى يُقدَّم المنتج"), parts: [
    part("tour.served.same", w("Same as its section", "مثل قسمه"), w("Best for most items: it follows its section's times.", "الأنسب لمعظم المنتجات: يتبع أوقات قسمه.")),
    part("tour.served.all-day", w("All day", "طوال اليوم"), w("For an item you serve at any hour, like water.", "لمنتج تقدّمه في أي ساعة، مثل الماء.")),
    part("tour.served.time", w("One time", "وقت"), w("Tick a time to serve it then, not with its section.", "علّم على وقت ليُقدَّم فيه بدلًا من أوقات قسمه.")),
    part("tour.served.special", w("A special menu", "قائمة خاصة"), w("A special menu. Tick it to add this item there too.", "قائمة خاصة. علّم عليها لإضافة هذا المنتج إليها أيضًا.")),
    part("tour.served.new", w("New time", "وقت جديد"), w("No times yet? Make one here to serve this item then.", "لا توجد أوقات بعد؟ أنشئ وقتًا ليُقدَّم المنتج فيه.")),
    part("tour.served.save", w("Save", "حفظ"), w("Keeps your choice. Customers see it once you publish.", "يحفظ اختيارك، ويراه العملاء بعد النشر.")),
  ] },
  "catalog-options": { within: "catalog", help: "catalog", title: w("Choices and extras", "الاختيارات والإضافات"), parts: [
    part("catalog.option.choice", w("A choice they must make", "اختيار لا بد منه"), w("For sizes: the customer must pick one before ordering.", "للأحجام: لا بد أن يختار العميل واحدًا قبل الطلب.")),
    part("catalog.option.extras", w("Extras", "إضافات"), w("For additions like an extra shot. The customer may skip them.", "لإضافات مثل جرعة إضافية. يمكن للعميل تخطيها.")),
    part("catalog.option.items", w("Items from your menu", "منتجات من قائمتك"), w("Offer another item of yours with it, like a croissant.", "اعرض معه منتجًا آخر من قائمتك، مثل الكرواسون.")),
    part("tour.option.search", w("Search", "بحث"), w("A long menu? Type part of a name to find it.", "قائمتك طويلة؟ اكتب جزءًا من الاسم للوصول إليه.")),
    part("catalog.option.item", w("An item", "منتج"), w("Tick what goes well with it. Then choose its price here.", "علّم على ما يناسبه، ثم اختر سعره هنا.")),
    part("tour.option.must", w("Customer must pick one", "لا بد أن يختار العميل"), w("Turn on if the customer cannot order without one.", "شغّله إذا كان لا بد للعميل من اختيار واحد.")),
    part("catalog.option.name.show", w("Title guests see", "العنوان الذي يراه العملاء"), w("The line customers read above these items. Tap to change.", "العنوان الذي يقرؤه العميل فوقها. اضغط لتغييره.")),
    part("tour.option.name", w("Name", "الاسم"), w("What customers read above these choices, like Size.", "ما يقرؤه العميل فوق هذه الاختيارات، مثل الحجم.")),
    part("tour.option.required", w("Must the customer pick?", "هل يجب الاختيار؟"), w("Yes for sizes: no order without a choice. No for extras.", "«نعم» للأحجام: لا طلب بدون اختيار. و«لا» للإضافات.")),
    part("tour.option.many", w("How many?", "كم يختار؟"), w("“Only one” for sizes. “More than one” for extras like sauces.", "«واحد فقط» للأحجام، و«أكثر من واحد» للإضافات.")),
    part("catalog.option.row", w("One choice", "اختيار"), w("One choice and its extra price. Tick “Sold out” if finished.", "اختيار واحد وسعره الإضافي. علّم «نفد» إذا انتهى.")),
    part("tour.option.add", w("Add a choice", "أضف اختيارًا"), w("Add one more choice here, like Medium.", "أضف اختيارًا آخر من هنا، مثل وسط.")),
    part("catalog.option.remove", w("Remove this group", "احذف هذه المجموعة"), w("No longer offered? This takes the whole group off the item.", "لم تعد تقدمها؟ يحذف المجموعة كلها من المنتج.")),
    part("catalog.option.done", w("Done", "تم"), w("Puts these choices on the item. Save the item after it.", "يضع الاختيارات على المنتج. ثم احفظ المنتج بعدها.")),
    part("catalog.option.items.add", w("Add them", "إضافتها"), w("Tick an item first. Then this button adds it.", "علّم على منتج أولًا، ثم يضيفه هذا الزر.")),
  ] },
  "catalog-from-menu": { within: "catalog", help: "catalog", title: w("Add items from your menu", "إضافة منتجات من قائمتك"), parts: [
    part("tour.ticks.search", w("Search", "بحث"), w("A long menu? Type part of a name to find it.", "قائمتك طويلة؟ اكتب جزءًا من الاسم للوصول إليه.")),
    part("tour.ticks.item", w("An item", "منتج"), w("Tick each item that belongs here too. It keeps its other categories.", "علّم على كل منتج يناسب هذه الفئة أيضًا. ويبقى في فئاته الأخرى.")),
    part("tour.from-menu.add", w("Add", "أضف"), w("Adds the ticked items here. Tick at least one first.", "يضيف المنتجات المختارة هنا. علّم على واحد على الأقل أولًا.")),
  ] },
  "catalog-product-words": { within: "catalog", help: "catalog", title: w("Name, price and description", "الاسم والسعر والوصف"), parts: [
    part("tour.words.name", w("Title", "العنوان"), w("The name customers see. Fill the other language in the next box.", "الاسم الذي يراه العميل. اكتبه باللغة الأخرى في الخانة التالية.")),
    part("catalog.product.price", w("Price", "السعر"), w("What the customer pays. Without one, customers don't see the product.", "ما يدفعه العميل. بدون سعر لا يرى العملاء المنتج.")),
    part("tour.words.description", w("Description", "الوصف"), w("A line or two about what is in it. Optional.", "ما يحتويه المنتج في سطر أو سطرين. يمكنك تركه فارغًا.")),
    part("catalog.product.words.done", w("Done", "تم"), w("Back to the product. Then save, and publish when you are ready.", "يعيدك إلى المنتج. بعدها احفظ، ثم انشر عندما تكون جاهزًا.")),
  ] },
  more: { within: "more", title: w("More", "المزيد"), parts: [
    part("tour.more.account", w("Your account", "حسابك"), w("Your name and sign-in email. Sign out from here too.", "اسمك وبريد الدخول. ويمكنك تسجيل الخروج من هنا أيضًا.")),
    part("tour.more.page", w("Your page", "صفحتك"), w("Share your link and QR code, or plan a change for later.", "شارك رابطك ورمز QR، أو جهّز تغييرًا لوقت لاحق.")),
    part("tour.more.orders", w("Orders", "الطلبات"), w("Stamp cards for regulars, and the phones that ring for orders.", "بطاقات الأختام للعملاء الدائمين، والهواتف التي ترن مع الطلبات.")),
    part("tour.more.customers", w("Customers", "العملاء"), w("See what customers press, and who left their details.", "شاهد ما يضغطه العملاء، ومن ترك بياناته.")),
    part("tour.more.settings", w("Settings", "الإعدادات"), w("Things you set up once: photos, Wi-Fi, your team, and help.", "ما تضبطه مرة واحدة: الصور والواي فاي وفريقك والمساعدة.")),
    part("tour.more.copy", w("Copy the editing link", "نسخ رابط التعديل"), w("For your team: it opens this page for someone you invited.", "لفريقك: يفتح هذه الصفحة لمن دعوته.")),
    part("tour.more.contact", w("Contact NexTap", "تواصل مع NexTap"), w("Stuck, or need something we do for you? Message us here.", "واجهتك مشكلة أو تحتاج شيئًا منا؟ راسلنا من هنا.")),
  ] },
  account: { within: "account", title: w("Your account", "حسابك"), parts: [
    part("tour.account.name", w("Your name", "اسمك"), w("The name your team sees. It saves when you leave the box.", "الاسم الذي يراه فريقك. يُحفظ عند الخروج من الخانة.")),
    part("tour.account.email", w("Email you sign in with", "البريد الذي تسجّل به الدخول"), w("Your sign-in email. Message us here to change it.", "بريد الدخول. راسلنا من هنا لتغييره.")),
    part("tour.account.lost", w("Lost a phone?", "فقدت هاتفًا؟"), w("Signs out every other phone. Use it if one is lost.", "يسجّل الخروج من كل الهواتف الأخرى. استخدمه إن فُقد أحدها.")),
    part("tour.account.out", w("Sign out of this phone", "تسجيل الخروج من هذا الهاتف"), w("Lending this phone or changing it? Sign out first.", "ستعير هذا الهاتف أو تغيّره؟ سجّل الخروج أولًا.")),
  ] },
  ...pageTours,
} satisfies Record<string, Pick<Topic, "title"> & { help?: Topic["help"]; within: string; parts: Topic["steps"] }>;

/** What a "?" can name: a page here, or a screen of the new café setup (setup-tours.ts). */
export type SubPage = keyof typeof pages | SetupPage;

export const subTours: readonly Topic[] = Object.entries(pages).map(([page, { parts, ...topic }]) =>
  ({ ...topic, id: `tour-${page}`, tour: true, steps: parts.map((one) => ({ ...one, screen: page })) }));

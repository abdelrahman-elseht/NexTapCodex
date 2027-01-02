// The page tours of the cashier phone, opened by the "?" in its header (screens/counter/header.tsx). Look only: nothing on
// the page can be tapped. Apart from the owner's tours (tours.ts), whose offer loads that file alone. Markers only on the
// page around an open order, never inside it.
import type { Anchor } from "../anchors";
import type { Step, Topic, Words } from "../types";
import { step, w } from "./steps";

export const part = (anchor: Anchor, name: Words, say: Words): Step => step("read", anchor, name, say);
/** `screen`: `counter-<page of the bottom bar>` (cashier-work.tsx), so another page ends the tour. */
export const tour = (screen: string, title: Words, parts: Step[], more: Partial<Topic> = {}): Topic =>
  ({ id: `tour-${screen}`, tour: true, counter: true, ...more, title, steps: parts.map((one) => ({ ...one, screen })) });

export const counterTours: readonly Topic[] = [
  tour("counter-orders", w("Orders", "الطلبات"), [
    part("tour.counter.tabs", w("The tabs", "التبويبات"), w("Orders go from New to Making to Ready. Later holds booked ones.", "ينتقل الطلب من «جديد» إلى «قيد التحضير» ثم «جاهز». و«لاحقًا» للمحجوز.")),
    // one of these three is on screen: the list, New with nothing in it, or another tab (or no alerts) with nothing in it
    part("tour.counter.list", w("Orders in this tab", "طلبات هذا التبويب"), w("These are the orders in this tab. Tap one to open it.", "هذه طلبات هذا التبويب. اضغط على أي طلب لفتحه.")),
    part("tour.counter.empty-new", w("New orders", "الطلبات الجديدة"), w("New orders come here by themselves. You do not need to refresh.", "تصل الطلبات الجديدة إلى هنا وحدها، دون تحديث الصفحة.")),
    part("tour.counter.empty", w("Nothing here yet", "لا شيء هنا بعد"), w("No orders here now. This line says what will show here.", "لا توجد طلبات هنا الآن. يوضح هذا السطر ما سيظهر هنا.")),
    part("tour.counter.scan", w("Scan order", "مسح طلب"), w("Customer's order did not arrive? Scan the code on their phone.", "لم يصل طلب العميل؟ امسح الرمز الظاهر على هاتفه.")),
    part("tour.counter.ring", w("The ring", "الرنين"), w("Says if this phone will ring for orders. Tap for its settings.", "يوضح هل سيرن هذا الهاتف للطلبات. اضغط لفتح الإعدادات.")),
    part("counter.nav-stamps", w("Stamps", "الأختام"), w("Customers' stamps and free items are here.", "هنا أختام العملاء وهداياهم.")),
    part("counter.nav-more", w("More", "المزيد"), w("Stop orders, mark items sold out, or change the cashier.", "أوقف الطلبات، أو حدد ما نفد، أو غيّر الكاشير.")),
    part("tour.counter.help", w("Show me this page", "اعرض لي هذه الصفحة"), w("Tap this any time to see this page explained again.", "اضغط هنا في أي وقت لمشاهدة شرح هذه الصفحة مرة أخرى.")),
  ], { examples: true }),
  // What is on screen is one of: loyalty off, the form, the camera, a card by number (new or known), a card by its code.
  tour("counter-stamps", w("Stamps", "الأختام"), [
    part("tour.counter.stamps.off", w("Stamps are off", "الأختام متوقفة"), w("You cannot add stamps now. Ask the owner to turn them on.", "لا يمكنك إضافة أختام الآن. اطلب من المالك تشغيلها.")),
    part("tour.counter.stamps.point", w("The camera", "الكاميرا"), w("Hold this phone over the customer's code. It reads by itself.", "ضع هذا الهاتف فوق كود العميل، فيُقرأ وحده.")),
    part("tour.counter.stamps.photo", w("Take a photo", "التقط صورة"), w("The camera did not open? Take a photo of the customer's code.", "لم تفتح الكاميرا؟ التقط صورة للكود على هاتف العميل.")),
    part("tour.counter.stamps.cancel", w("Cancel", "إلغاء"), w("No code to scan? Press Cancel to go back to the number.", "لا يوجد كود؟ اضغط «إلغاء» للرجوع إلى رقم الهاتف.")),
    part("tour.counter.stamps.phone", w("Customer's number", "رقم العميل"), w("Type the customer's phone number first. Then press a button below.", "اكتب رقم هاتف العميل أولًا، ثم اضغط زرًا بالأسفل.")),
    part("tour.counter.card.count", w("Their stamps", "أختام العميل"), w("The customer's stamps so far, and any free item that is ready.", "أختام العميل حتى الآن، والهدية إن كانت جاهزة.")),
    part("tour.counter.card.new", w("New customer", "عميل جديد"), w("This number has no card yet. Add a name if you like.", "لا توجد بطاقة لهذا الرقم بعد. أضف اسمًا إن أردت.")),
    part("tour.counter.card.held", w("Gift in an order", "الهدية في طلب"), w("The gift is in a waiting order. Answer that order first.", "الهدية في طلب ينتظر الرد. رد على ذلك الطلب أولًا.")),
    part("tour.counter.card.confirm", w("Give it", "سلّم"), w("Press Give it only when you hand the customer the gift.", "اضغط «سلّم» فقط عندما تعطي العميل هديته.")),
    part("tour.counter.stamps.add", w("Add a stamp", "إضافة ختم"), w("Press after the customer pays. It adds one stamp to their card.", "اضغط بعد أن يدفع العميل، فيُضاف ختم واحد إلى بطاقته.")),
    part("tour.counter.stamps.add-bill", w("Add a stamp", "إضافة ختم"), w("Customer paid this amount or more? Tick the box, then press.", "دفع العميل هذا المبلغ أو أكثر؟ حدد المربع، ثم اضغط الزر.")),
    part("tour.counter.card.wait", w("Next stamp", "الختم التالي"), w("Already stamped. You can add the next stamp from this time.", "أخذ العميل ختمه. يمكن إضافة الختم التالي من هذا الوقت.")),
    part("tour.counter.card.give", w("Give the gift", "تسليم الهدية"), w("Their gift is ready. Press when they want it, then confirm.", "هدية العميل جاهزة. اضغط عندما يطلبها، ثم أكّد التسليم.")),
    part("tour.counter.card.give-code", w("Give the gift", "تسليم الهدية"), w("Customer wants the gift? Scan their code, or ask a manager.", "يريد العميل هديته؟ امسح الكود على هاتفه، أو اطلب من المدير.")),
    part("tour.counter.card.undo", w("Undo last stamp", "إلغاء آخر ختم"), w("Stamped by mistake? Press this soon. Later, tell the owner.", "أضفت ختمًا بالخطأ؟ اضغط هنا سريعًا. بعد ذلك أخبر المالك.")),
    part("tour.counter.card.pin", w("Customer's PIN", "الرقم السري للعميل"), w("Customer forgot their PIN? A manager can clear it here.", "نسي العميل رقمه السري؟ يمكن للمدير مسحه من هنا.")),
    part("tour.counter.card.message", w("Send on WhatsApp", "إرسال على واتساب"), w("Tell the customer their stamps. WhatsApp opens, and you press send.", "أخبر العميل بعدد أختامه. يفتح واتساب، ثم تضغط أنت إرسال.")),
    part("tour.counter.card.next", w("Next customer", "العميل التالي"), w("Finished? Press this to start with another customer's number.", "انتهيت؟ اضغط هنا لتبدأ برقم عميل آخر.")),
    part("tour.counter.stamps.find", w("Find card", "ابحث عن البطاقة"), w("Opens their card without a stamp, to undo or change the name.", "افتح بطاقة العميل دون إضافة ختم، لإلغاء ختم أو تغيير الاسم.")),
    part("tour.counter.stamps.scan", w("Scan free-item code", "امسح كود الهدية"), w("Customer wants their free item? Scan the code on their phone.", "يريد العميل هديته؟ امسح الكود الظاهر على هاتفه.")),
    part("tour.counter.stamps.how", w("How stamps work", "كيف تعمل الأختام"), w("Not sure about a stamp? Press this to read the rules.", "لست متأكدًا؟ اضغط هنا لقراءة قواعد الأختام.")),
  ]),
  tour("counter-more", w("More", "المزيد"), [
    part("tour.counter.more.stops", w("Stop orders", "إيقاف الطلبات"), w("Too busy or closing? Stop new orders here, then turn them on.", "ضغط عمل أو إغلاق؟ أوقف الطلبات الجديدة، وشغّلها مرة أخرى من هنا.")),
    part("tour.counter.more.unpublished", w("Stop orders", "إيقاف الطلبات"), w("This works after the owner publishes the customer page.", "يعمل هذا بعد أن ينشر المالك صفحة العملاء.")),
    part("counter.sold-out", w("Sold out today", "نفد اليوم"), w("An item ran out? Press here, then mark it sold out.", "انتهى صنف؟ اضغط هنا، ثم حدد أنه نفد.")),
    part("tour.counter.more.alerts", w("Alerts and ring", "التنبيهات والرنين"), w("No ring for new orders? Press here and turn it on.", "لا يرن الهاتف للطلبات الجديدة؟ اضغط هنا وشغّل الرنين.")),
    part("tour.counter.more.help", w("Help", "مساعدة"), w("Written steps for every job. Press when you need to read them.", "خطوات مكتوبة لكل مهمة. اضغط عندما تحتاج إلى قراءتها.")),
    part("tour.counter.more.cashier", w("Change cashier", "تغيير الكاشير"), w("New shift? Press this, and the next cashier signs in.", "بدأت وردية جديدة؟ اضغط هنا ليسجل الكاشير التالي دخوله.")),
    part("tour.counter.more.leave", w("Leave cashier mode", "الخروج من وضع الكاشير"), w("Only to stop using this cashier screen. It needs a manager's PIN.", "فقط لإنهاء استخدام شاشة الكاشير. يحتاج إلى رقم المدير السري.")),
  ]),
  tour("counter-sold-out", w("Sold out today", "نفد اليوم"), [
    part("tour.counter.sold-out.until", w("Until 4 AM", "حتى الساعة 4 صباحًا"), w("Sold-out items come back by themselves at 4 AM.", "تعود الأصناف التي نفدت إلى البيع وحدها الساعة 4 صباحًا.")),
    part("tour.counter.sold-out.failed", w("The menu did not load", "لم تُفتح القائمة"), w("Check the internet, then press Try again to see the menu.", "تأكد من الإنترنت، ثم اضغط «حاول مرة أخرى» لعرض القائمة.")),
    part("counter.sold-out.unpublished", w("Not published yet", "لم تُنشر بعد"), w("No items to mark yet. Ask the owner to publish the page.", "لا توجد أصناف هنا بعد. اطلب من المالك نشر الصفحة.")),
    part("counter.sold-out.empty", w("No items yet", "لا توجد أصناف بعد"), w("Items show here after the owner adds them to the menu.", "تظهر الأصناف هنا بعد أن يضيفها المالك إلى القائمة.")),
    part("tour.counter.sold-out.search", w("Search items", "ابحث عن صنف"), w("Long menu? Type the item's name to find it quickly.", "القائمة طويلة؟ اكتب اسم الصنف لتجده سريعًا.")),
    part("tour.counter.sold-out.mark", w("Sold out", "نفد"), w("Item ran out? Press Sold out, and customers cannot order it.", "انتهى الصنف؟ اضغط «نفد»، فلا يمكن للعملاء طلبه.")),
    part("tour.counter.sold-out.again", w("Sell again", "إعادة البيع"), w("Item is back? Press Sell again, and customers can order it.", "توفر الصنف؟ اضغط «إعادة البيع»، فيمكن للعملاء طلبه مرة أخرى.")),
    part("tour.counter.sold-out.back", w("Back", "رجوع"), w("Finished? Press Back to return to More.", "انتهيت؟ اضغط «رجوع» للعودة إلى «المزيد».")),
  ]),
];

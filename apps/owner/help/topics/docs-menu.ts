// Menu (Products) documents. A topic with a live lesson shows that lesson's steps, so the two cannot disagree.
import type { HelpDoc } from "../types";
import { changePrice, productOffer, readyTime } from "./menu";
import { soldOut } from "./menu-items";
import { menuJobDocs } from "./docs-menu-jobs";
import { fromLesson, lessonDoc } from "./from-lesson";

export const menuDocs: HelpDoc[] = [
  {
    id: "change-price", screen: "catalog", need: { feature: "catalog" }, lesson: changePrice.id, related: "old-price",
    title: changePrice.title,
    job: { en: "change a price", ar: "أغيّر سعرًا" },
    words: { en: "price cost money cheaper expensive product item menu save publish", ar: "سعر اسعار السعر فلوس تمن ثمن بكام غلي رخص صنف منتج المنيو" },
    steps: fromLesson(changePrice),
  },
  {
    id: "sold-out", screen: "catalog", need: { feature: "catalog" }, lesson: soldOut.id,
    title: soldOut.title,
    job: { en: "mark an item sold out", ar: "أعلن أن صنفًا نفد" },
    words: { en: "sold out finished not available stock gone today list sell again", ar: "خلص نفد خلصان انتهى مش موجود مفيش مخزون النهارده اليوم صنف القايمة القائمة إعادة البيع رجعه للبيع" },
    steps: fromLesson(soldOut, { 2: { tips: [{ en: "It turns itself off at 4 AM, so you don’t have to remember.", ar: "يعود للبيع تلقائيًا الساعة 4 صباحًا، فلا تحتاج إلى تذكّره." }] } }),
  },
  lessonDoc(productOffer, "catalog", { en: "offer discount percent off new price start end product item deal", ar: "عرض خصم تخفيض سعر جديد بداية نهاية صنف منتج" },
    { feature: "offers" }, { job: { en: "put one item on offer", ar: "أعمل عرضًا على صنف" } }),
  lessonDoc(readyTime, "catalog", { en: "ready time preparation minutes wait countdown item product", ar: "وقت التحضير جاهز خلال دقيقة دقايق انتظار صنف" },
    { feature: "catalog" }, { job: { en: "set how long an item takes", ar: "أحدد وقت تحضير صنف" } }),
  {
    id: "menu-times", screen: "catalog", need: { feature: "menuTimesEdit" },
    title: { en: "Set menu times", ar: "تحديد أوقات القائمة" },
    job: { en: "serve breakfast only in the morning", ar: "أقدّم الفطار في الصباح فقط" },
    words: { en: "menu times breakfast lunch dinner iftar suhoor ramadan hours schedule serve served only morning night section item own time all day", ar: "اوقات القائمة مواعيد المنيو فطار غدا عشا افطار سحور رمضان الصبح بالليل ساعات قسم صنف يقدم وقت خاص طوال اليوم" },
    steps: [
      { title: { en: "Open Products, then tap Menu times.", ar: "افتح «المنتجات»، ثم اضغط «أوقات القائمة»." },
        line: { en: "It is above the first category.", ar: "تجدها فوق أول فئة." } },
      { title: { en: "Tap New time and pick one.", ar: "اضغط «وقت جديد» واختر واحدًا." },
        line: { en: "Breakfast, Lunch, Dinner, Iftar, Suhoor, or your own. Change anything, then tap Save.", ar: "الفطار أو الغداء أو العشاء أو الإفطار أو السحور، أو وقت من اختيارك. غيّر ما تريد ثم اضغط «حفظ»." },
        tips: [{ en: "For Ramadan, set the two dates and tick what to stop on those days.", ar: "في رمضان، حدّد التاريخين وعلّم على ما يتوقف في تلك الأيام." }] },
      { title: { en: "Open the time and tick its sections.", ar: "افتح الوقت وعلّم على أقسامه." },
        line: { en: "A category with no time is served all day. Each change is saved, with Undo.", ar: "الفئة التي ليس لها وقت تُقدَّم طوال اليوم. يُحفظ كل تغيير، ومعه «تراجع»." },
        careful: [{ en: "If everything has a time, an open hour with no time has nothing to order. The page warns you.", ar: "إذا كان لكل شيء وقت، فلن يمكن طلب شيء في ساعة عمل لا يغطيها أي وقت. تنبهك الصفحة إلى ذلك." }] },
      { title: { en: "For one item, tap the Served box under it.", ar: "ولصنف واحد، اضغط خانة «يُقدَّم» تحته." },
        line: { en: "Keep the same as its category, choose All day, or tick one or more times, then tap Save.", ar: "اتركه مثل فئته، أو اختر «طوال اليوم»، أو علّم على وقت أو أكثر، ثم اضغط «حفظ»." },
        tips: [{ en: "An item with its own choice shows Own time. It no longer follows its category.", ar: "الصنف الذي اخترت له بنفسك يظهر عليه «وقت خاص»، ولا يعود يتبع فئته." }] },
      { title: { en: "Tap Publish changes.", ar: "اضغط «نشر التغييرات»." },
        line: { en: "Customers see the times after you publish. After that they start and end by themselves.", ar: "يرى العملاء الأوقات بعد النشر، ثم تبدأ وتنتهي من تلقاء نفسها." },
        tips: [{ en: "First, open Your page, tap See my page and move See the menu at: it shows your menu at any hour.", ar: "قبل ذلك، افتح «صفحتك» واضغط «عرض صفحتي» وحرّك «شاهد القائمة في الساعة» لترى قائمتك في أي ساعة." }] },
    ],
  },
  ...menuJobDocs,
];

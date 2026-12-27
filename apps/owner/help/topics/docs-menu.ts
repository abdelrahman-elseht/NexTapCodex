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
  ...menuJobDocs,
];

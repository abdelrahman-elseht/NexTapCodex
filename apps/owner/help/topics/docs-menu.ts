// Menu (Products) documents. A topic with a live lesson shows that lesson's steps, so the two cannot disagree.
import type { DocStep, HelpDoc, Topic } from "../types";
import { changePrice } from "./menu";

export const stepsFrom = (lesson: Topic): DocStep[] => lesson.steps.map((step) => ({
  title: step.say,
  ...(step.line ? { line: step.line } : {}),
  ...(step.careful ? { careful: [step.careful] } : {}),
}));

export const menuDocs: HelpDoc[] = [
  {
    id: "change-price", screen: "catalog", need: { feature: "catalog" }, lesson: changePrice.id, related: "old-price",
    title: changePrice.title,
    job: { en: "change a price", ar: "أغيّر سعر" },
    words: { en: "price cost money cheaper expensive product item menu save publish", ar: "سعر اسعار السعر فلوس تمن ثمن بكام غلي رخص صنف منتج المنيو" },
    steps: stepsFrom(changePrice),
  },
  {
    id: "sold-out", screen: "catalog", need: { feature: "catalog" },
    title: { en: "An item runs out", ar: "صنف خلص" },
    job: { en: "mark an item sold out", ar: "أقول إن صنف خلص" },
    words: { en: "sold out finished not available stock gone today hide item", ar: "خلص نفد خلصان مش موجود مفيش مخزون النهارده صنف" },
    steps: [
      { shot: { screen: "overview", ring: "nav.catalog" }, title: { en: "Open Products, or the item on your page", ar: "افتح «المنتجات»، أو الصنف في صفحتك" } },
      {
        shot: { screen: "catalog", open: ["catalog.product.open"], ring: "catalog.product.sold-out" },
        title: { en: "Turn on Sold out today", ar: "شغّل «نفد اليوم»" },
        line: { en: "Guests see it right away.", ar: "الزباين بيشوفوه على طول." },
        tips: [{ en: "It turns itself off at 4 in the morning the next day, so you don't have to remember.", ar: "بيرجع لوحده الساعة ٤ الفجر تاني يوم، فمش لازم تفتكر." }],
      },
    ],
  },
];

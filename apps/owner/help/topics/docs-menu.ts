// Menu (Products) documents. A topic with a live lesson shows that lesson's steps, so the two cannot disagree.
import type { HelpDoc } from "../types";
import { changePrice } from "./menu";
import { soldOut } from "./menu-items";
import { menuJobDocs } from "./docs-menu-jobs";
import { stepsFrom } from "./steps-from";

export const menuDocs: HelpDoc[] = [
  {
    id: "change-price", screen: "catalog", need: { feature: "catalog" }, lesson: changePrice.id, related: "old-price",
    title: changePrice.title,
    job: { en: "change a price", ar: "أغيّر سعر" },
    words: { en: "price cost money cheaper expensive product item menu save publish", ar: "سعر اسعار السعر فلوس تمن ثمن بكام غلي رخص صنف منتج المنيو" },
    steps: stepsFrom(changePrice),
  },
  {
    id: "sold-out", screen: "catalog", need: { feature: "catalog" }, lesson: soldOut.id,
    title: soldOut.title,
    job: { en: "mark an item sold out", ar: "أقول إن صنف خلص" },
    words: { en: "sold out finished not available stock gone today", ar: "خلص نفد خلصان مش موجود مفيش مخزون النهارده صنف" },
    steps: stepsFrom(soldOut).map((step, index) => index === 2 ? { ...step, tips: [{ en: "It turns itself off at 4 in the morning the next day, so you don't have to remember.", ar: "بيرجع لوحده الساعة ٤ الفجر تاني يوم، فمش لازم تفتكر." }] } : step),
  },
  ...menuJobDocs,
];

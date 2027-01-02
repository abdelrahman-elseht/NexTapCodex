// The page tours of full-screen pages inside a route (one product's page, ...), opened by the "?" in that page's own
// header (TourButton in ui.tsx, which names the page by its key here) and ended when it is gone. Look only, like tours.ts.
// Apart from tours.ts, whose offer loads that file alone: a page here is never offered by itself.
import type { Topic } from "../types";
import { w } from "./steps";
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
} satisfies Record<string, Pick<Topic, "title" | "help"> & { within: string; parts: Topic["steps"] }>;

export type SubPage = keyof typeof pages;

export const subTours: readonly Topic[] = Object.entries(pages).map(([page, { parts, ...topic }]) =>
  ({ ...topic, id: `tour-${page}`, tour: true, steps: parts.map((one) => ({ ...one, screen: page })) }));

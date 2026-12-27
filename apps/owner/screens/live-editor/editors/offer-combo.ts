// Owns how the offer card starts from Sales "What to do": the two items chosen and a title made of their names, so the
// owner only types the price. Excludes the card (offer-form.tsx) and the address it comes from (offer-start.ts).
import { TEXT_LIMITS } from "../text-limits";
import { pick, type Locale } from "../copy";
import { defaultOfferStickerText } from "@/workers/phase1-foundation/src/domain/offer-stickers";

type MenuItem = { id: string; title: { en?: string; ar?: string } };

/** A name made of the items' names, in each language that has them all; too long for a title, the offer is "Combo". */
export function comboNames(menu: ReadonlyArray<MenuItem>): { title: string; titleAr: string } {
  const joined = (names: Array<string | undefined>, short: { combo: string; one: string }) => {
    if (names.some((name) => !name)) return "";
    const title = names.join(" + ");
    // a name too long for a title: several items are a "Combo", one item alone is an "Offer"
    return title.length <= TEXT_LIMITS.offerTitle.max ? title : names.length > 1 ? short.combo : short.one;
  };
  return {
    title: joined(menu.map((product) => product.title.en || product.title.ar), { combo: "Combo", one: "Offer" }),
    titleAr: joined(menu.map((product) => product.title.ar), { combo: "كومبو", one: "عرض" }),
  };
}

/** What to put in a new bundle, and the line that says so. An item no longer on the menu leaves the form empty. */
export function comboStart(items: ReadonlyArray<{ id?: string; name: string }>, products: ReadonlyArray<MenuItem>, locale: Locale) {
  const found = items.map((item) => products.find((product) => product.id === item.id)
    // sold before items had ids: the same name is the same item
    ?? (item.id ? undefined : products.find((product) => product.title.en === item.name || product.title.ar === item.name)));
  const gone = items.filter((_, at) => !found[at]).map((item) => item.name);
  if (gone.length) {
    const names = gone.join(pick(locale, " and ", " و"));
    return { fill: {}, note: pick(locale, `“${names}” ${gone.length > 1 ? "are" : "is"} no longer on your menu, so nothing is chosen for you.`,
      `لم يعد «${names}» ضمن قائمتك، لذلك لم نختر شيئًا.`) };
  }
  const menu = found as MenuItem[];
  return {
    fill: { productIds: [...new Set(menu.map((product) => product.id))], ...comboNames(menu), badge: "combo" as const, stickerText: defaultOfferStickerText("combo") },
    note: pick(locale, "Filled in from your sales. Set the price, press Save offer, then publish your page.",
      "ملأنا العرض من مبيعاتك. اكتب السعر، ثم اضغط «احفظ العرض»، ثم انشر صفحتك."),
  };
}

// Owns how the bundle form starts from Sales "What to do": the two items chosen and a title made of their names, so the
// owner only types the price. Excludes the form (offers-editor.tsx) and the address it comes from (offer-start.ts).
import { TEXT_LIMITS } from "../text-limits";
import { pick, type Locale } from "../copy";
import { defaultOfferStickerText } from "@/workers/phase1-foundation/src/domain/offer-stickers";

type MenuItem = { id: string; title: { en?: string; ar?: string } };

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
  const joined = (names: Array<string | undefined>, short: string) => {
    if (names.some((name) => !name)) return "";
    const title = names.join(" + ");
    return title.length <= TEXT_LIMITS.offerTitle.max ? title : short;
  };
  return {
    fill: {
      productIds: [...new Set(menu.map((product) => product.id))],
      title: joined(menu.map((product) => product.title.en || product.title.ar), "Combo"),
      titleAr: joined(menu.map((product) => product.title.ar), "كومبو"),
      badge: "combo" as const, stickerText: defaultOfferStickerText("combo"),
    },
    note: pick(locale, "Filled in from your sales. Set the price, press Done, then publish your page.",
      "ملأنا العرض من مبيعاتك. اكتب السعر، ثم اضغط «تم»، ثم انشر صفحتك."),
  };
}

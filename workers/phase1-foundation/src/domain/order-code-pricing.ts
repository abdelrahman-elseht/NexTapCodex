// Owns pricing a scanned order code (Job 8 item 3). The code a guest's cart draws (public site group-cart.js waiterCode)
// carries names only, so the QR stays small: each line is matched to the published page's items by name (either language,
// cut as the code cuts it) and then priced by priceOrder, whose "Group: Choice" rule checks the options. When two items
// share a name, the one whose options all match (and that can be ordered) wins. A line no item has is flagged
// "not_on_menu"; "gone" stays for an item that was on the page and left it (priceOrder's own flag, the guest route's).
// Excludes the scan route's checks and push (routes/owner-counter.ts) and the price math itself (order-pricing.ts).
import { priceOrder, type PricedLine, type PricedOrder, type PricingItem, type PricingSource } from "./order-pricing";

type Text = string | { en?: string; ar?: string } | undefined;
/** No product has this id, so priceOrder names the line as the code did (flagged "gone"; priceOrderCode renames the flag). */
const NOT_ON_MENU = "__not_on_menu__";
const names = (value: Text): string[] => (typeof value === "string" ? [value] : [value?.en, value?.ar])
  .flatMap((name) => (typeof name === "string" && name.trim() ? [name.trim()] : []));
/** A title in one language, else the other (catalog-data.js text). */
const title = (value: Text, language: "en" | "ar") => typeof value === "string" ? value.trim()
  : value?.[language]?.trim() || value?.[language === "en" ? "ar" : "en"]?.trim() || "";
/** The code's name is cut to 80 letters (site/pager-request.js), or 60 on a guest page from before Job 8 item 5. */
const sentAs = (name: string, line: string) => { const letters = Array.from(name); return letters.slice(0, 80).join("") === line || letters.slice(0, 60).join("") === line; };
const rank = (problem: PricedLine["problem"] | "none") => ["none", "sold_out", "off_time", "option", "gone"].indexOf(problem ?? "none");

/** The code's lines with the item id each one names on the published page (NOT_ON_MENU when none does). */
export function codeItemIds(source: PricingSource, items: readonly PricingItem[], input: Parameters<typeof priceOrder>[2]): PricingItem[] {
  const byId = new Map(source.products.map((product) => [product.id, product]));
  const bundles = (source.liveOffers ? source.liveOffers.offers : source.offers) ?? [];
  // a bundle is named by its title, or by its items' names joined with " + " (catalog-data.js), in either language
  const bundleNames = bundles.map((bundle) => bundle.title ? names(bundle.title) : (["en", "ar"] as const)
    .map((language) => bundle.productIds.map((id) => byId.get(id)).filter(Boolean).map((member) => title(member!.title, language)).join(" + ")));
  return items.map((item) => {
    const name = item.name.trim();
    const ids = [...source.products.filter((product) => [...names(product.title), ...(product.productCode ? [product.productCode] : [])].some((one) => sentAs(one, name)))
      .map((product) => product.id), ...bundleNames.flatMap((list, index) => (list.some((one) => sentAs(one, name)) ? [`__bundle_offer_${index}`] : []))];
    const best = ids.length < 2 ? ids[0] : ids.map((id) => ({ id, rank: rank(priceOrder(source, [{ ...item, id }], input)!.lines[0]!.problem ?? "none") }))
      .sort((a, b) => a.rank - b.rank)[0]!.id;
    return { ...item, id: best ?? NOT_ON_MENU };
  });
}

/** A priced line of a scanned order: priceOrder's flags plus "not_on_menu", a line no item on the page has. */
export type ScannedLine = Omit<PricedLine, "problem"> & { problem?: PricedLine["problem"] | "not_on_menu" };
export type ScannedPricedOrder = Omit<PricedOrder, "lines"> & { lines: ScannedLine[] };

/** The scanned order priced from the published page: every line has a price or a flag (sold_out, off_time, option, gone, or
 * not_on_menu when no item on the page has that name). */
export function priceOrderCode(source: PricingSource, items: readonly PricingItem[], input: Parameters<typeof priceOrder>[2]): ScannedPricedOrder {
  const coded = codeItemIds(source, items, input);
  const priced = priceOrder(source, coded, input)!;
  return { ...priced, lines: priced.lines.map((line, at): ScannedLine => coded[at]?.id === NOT_ON_MENU ? { ...line, problem: "not_on_menu" } : line) };
}

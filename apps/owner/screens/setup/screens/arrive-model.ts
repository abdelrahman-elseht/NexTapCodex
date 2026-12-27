// Owns the rules of the "arrive" screen of the new setup: which ways to order the page has, and the example order the
// WhatsApp preview shows (items from the menu, the total as the guest's bill adds it up). Excludes the screen
// (arrive.tsx) and the message's words (the page's own, live-editor/editors/visitor-messages.ts). Pure: no DOM, no network.
import type { CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { calculateOrderCharges, type OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import { effectiveOrderModes, getBusinessTypePreset, takesTableOrders } from "@/workers/phase1-foundation/src/domain/profile-presentation";
import type { Lang } from "./menu-model";

export type Ways = { delivery: boolean; pickup: boolean; tables: boolean };

/** The ways guests can order, as the page will publish them. */
export function waysOf(model: ProfileModel, presetId: string | null | undefined): Ways {
  const preset = getBusinessTypePreset(presetId ?? null);
  const modes = effectiveOrderModes(preset, model.orderModes);
  return { delivery: modes.includes("delivery"), pickup: modes.includes("pickup"), tables: takesTableOrders(preset.id, modes.includes("onsite")) };
}

export type ExampleOrder = { mode: "delivery" | "pickup"; items: Array<{ name: string; priceMinor: number }>; totalMinor: number; made: boolean };

/** Shown only while the menu holds no priced item. */
const SAMPLE: Array<{ name: Record<Lang, string>; priceMinor: number }> = [
  { name: { en: "Flat white", ar: "فلات وايت" }, priceMinor: 9_500 },
  { name: { en: "Cappuccino", ar: "كابتشينو" }, priceMinor: 9_000 },
  { name: { en: "Butter croissant", ar: "كرواسون بالزبدة" }, priceMinor: 7_000 },
];

/** Up to three priced items, from different sections first, and what a guest would pay for one of each. */
export function exampleOrder(menu: CatalogDraft | null, ways: Ways, charges: OrderCharges | undefined, locale: Lang): ExampleOrder {
  const mode = ways.delivery ? "delivery" : "pickup";
  const priced = (menu?.products ?? []).filter((product) => typeof product.priceMinor === "number" && product.priceMinor > 0);
  const firsts = priced.filter((product, index) => priced.findIndex((other) => other.categoryIds?.[0] === product.categoryIds?.[0]) === index);
  const picked = [...firsts, ...priced.filter((product) => !firsts.includes(product))].slice(0, 3);
  const items = picked.length
    ? picked.map((product) => ({ name: product.title[locale] || product.title.en || product.title.ar || "", priceMinor: product.priceMinor! }))
    : SAMPLE.map((item) => ({ name: item.name[locale], priceMinor: item.priceMinor }));
  const { totalMinor } = calculateOrderCharges(items.map((item) => ({ amountMinor: item.priceMinor })), charges?.[mode]);
  return { mode, items, totalMinor, made: picked.length === 0 };
}

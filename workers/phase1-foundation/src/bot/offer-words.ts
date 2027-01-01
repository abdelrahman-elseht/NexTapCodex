// Owns the one line that says what a checkout offer gives and its conditions, the same in the answer to "what offers are
// running", in the confirmation before a change and in its result. Names are plain data. Excludes the words themselves
// (texts.ts) and item and meal offers (report-replies.ts).
import type { OrderDeal } from "../domain/order-deals";
import { reportText as words } from "./texts";

/** A name as data: one line, no control or direction characters, not too long. */
export const plainName = (value: string) => value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);
export const dayMonth = (day: string) => `${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}`;

/** `itemNames` (by item id) names the items of a one-item "buy and get" offer; without it they are only called chosen items. */
export function dealLine(deal: OrderDeal, money: (minor: number) => string, itemNames?: ReadonlyMap<string, string>): string {
  const only = (ids: string[] | undefined) => ids?.length === 1 ? itemNames?.get(ids[0]!) : undefined;
  const bought = only(deal.productIds), given = deal.freeIds ? only(deal.freeIds) : bought;
  const what = deal.kind === "free_delivery" ? words.freeDelivery : deal.kind === "buy_get" ? words.buyGet(deal.buy ?? 0, deal.get ?? 0, deal.pct, bought && given && !deal.freeAllItems && !deal.freeCategoryIds ? [plainName(bought), plainName(given)] : undefined)
    : words.orderOff(deal.pct ? words.percentOff(deal.pct) : words.amountOff(money(deal.amountMinor ?? 0)));
  const conditions = [
    ...(deal.minSubtotalMinor ? [words.minimum(money(deal.minSubtotalMinor))] : []),
    ...(deal.hours ? [words.hoursOf(deal.hours[0], deal.hours[1])] : []),
    ...(deal.modes && deal.kind !== "free_delivery" ? [deal.modes.map((mode) => words.modes[mode]).join(" و")] : []),
    ...(deal.to ? [words.until(dayMonth(deal.to))] : []),
  ];
  const own = deal.i18n?.ar?.name ?? deal.name;
  return `${own ? `${plainName(own)}: ` : ""}${what}${conditions.length ? ` (${conditions.join("، ")})` : ""}`;
}

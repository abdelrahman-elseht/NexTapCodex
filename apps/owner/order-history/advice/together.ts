// Suggestion: an item often ordered alone, with what is most often added to it. The amount assumes 1 in 10 of those orders
// adds it, and the sentence says so; the amount is never rounded up. Shows from 100 confirmed orders.
import { money } from "../sales-money";
import { adviceCopy } from "./copy";
import type { Suggestion } from "./types";

const FROM_ORDERS = 100;
/** One in this many of the orders is assumed to add the second item. */
const ONE_IN = 10;

const together: Suggestion = ({ advice, currency, locale, itemName }) => {
  const t = adviceCopy[locale];
  if (advice.confirmed < FROM_ORDERS) return { kind: "wait", id: "together", title: t.togetherTitle, when: t.atOrders(FROM_ORDERS) };
  const found = advice.together;
  if (!found || found.partner.currency !== currency) return null;
  const item = itemName(found.item), partner = itemName(found.partner);
  const amount = Math.floor(found.orders * found.partner.minor / ONE_IN);
  return { kind: "do", id: "together", tone: "good", sign: 1, tip: t.togetherTip, amount, unit: t.togetherUnit, title: t.togetherName(item, partner),
    line: t.togetherLine(found.orders, item, partner, money(amount, currency, locale)), button: t.makeOffer(item, partner),
    go: "offers", start: { kind: "combo", items: [{ ...(found.item.id ? { id: found.item.id } : {}), name: item },
      { ...(found.partner.id ? { id: found.partner.id } : {}), name: partner }] } };
};
export default together;

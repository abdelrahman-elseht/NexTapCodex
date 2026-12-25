// Suggestion: an item often ordered alone, with what is most often added to it. The amount assumes 1 in 10 of those orders
// adds it, and the sentence says so. Shows from 100 confirmed orders.
import { adviceCopy } from "./copy";
import type { Suggestion } from "./types";

const FROM_ORDERS = 100;
/** How many of the orders are assumed to add the second item. */
const ADDS = 0.1;

const together: Suggestion = ({ advice, currency, locale, age, itemName }) => {
  const t = adviceCopy[locale];
  if (advice.confirmed < FROM_ORDERS) return { kind: "wait", id: "together", title: t.togetherTitle, when: t.atOrders(FROM_ORDERS) };
  const found = advice.together;
  if (!found || found.partner.currency !== currency) return null;
  const item = itemName(found.item), partner = itemName(found.partner);
  return { kind: "do", id: "together", amount: Math.round(found.orders * ADDS) * found.partner.minor, month: age >= 30,
    line: t.togetherLine(found.orders, item, partner), button: t.makeOffer(item, partner),
    go: "offers", start: { kind: "combo", items: [{ ...(found.item.id ? { id: found.item.id } : {}), name: item },
      { ...(found.partner.id ? { id: found.partner.id } : {}), name: partner }] } };
};
export default together;

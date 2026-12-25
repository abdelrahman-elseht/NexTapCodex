// Suggestion: the best selling item on the menu with a small price step, about 5% of its price, and what that would bring in a
// month. An estimate, always said with "if sales stay the same". Shows after 30 days, for an item sold 100 times in them.
import { adviceCopy } from "./copy";
import { money } from "../sales-money";
import { itemsBack, onMenu } from "./totals";
import type { Suggestion } from "./types";

const DAYS = 30, SOLD = 100, STEP = 0.05;

const price: Suggestion = ({ data, currency, locale, age, itemName }) => {
  const t = adviceCopy[locale];
  if (age < DAYS) return { kind: "wait", id: "price", title: t.priceTitle, when: t.inWeeks(Math.ceil((DAYS - age) / 7)) };
  const menu = onMenu(data);
  const best = [...itemsBack(data, DAYS).values()].filter((item) => item.id && menu.has(item.id) && item.minor > 0)
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))[0];
  if (!best || best.quantity < SOLD) return null;
  // whole units of money, one at least
  const step = Math.max(100, Math.round(best.minor / best.quantity * STEP / 100) * 100);
  const amount = step * best.quantity;
  return { kind: "do", id: "price", tone: "good", sign: 1, tip: t.priceTip, amount, unit: t.priceUnit, title: t.priceName(money(step, currency, locale), itemName({ id: best.id, name: best.name })),
    line: t.priceLine(money(step, currency, locale), itemName({ id: best.id, name: best.name }), money(amount, currency, locale)), button: t.openItem, go: "item", key: best.key };
};
export default price;

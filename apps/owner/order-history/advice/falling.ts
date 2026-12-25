// Suggestion: the item on the menu that sold clearly less in the last 4 weeks than in the 4 before, and the money that is.
// Sold-out days are not saved, so it never says why.
import { money } from "../sales-money";
import { adviceCopy } from "./copy";
import { itemsBack, onMenu } from "./totals";
import type { Suggestion } from "./types";

const WEEKS = 4;
/** It sold this many before, and now this share of it or less. */
const SOLD_BEFORE = 10, FALLEN_TO = 0.7;

const falling: Suggestion = ({ data, currency, locale, age, itemName }) => {
  const t = adviceCopy[locale], need = WEEKS * 2 * 7;
  if (age < need) return { kind: "wait", id: "falling", title: t.fallingTitle, when: t.inWeeks(Math.ceil((need - age) / 7)) };
  const now = itemsBack(data, WEEKS * 7), before = itemsBack(data, need, WEEKS * 7), menu = onMenu(data);
  let worst: { key: string; id: string; name: string; before: number; now: number; drop: number } | null = null;
  for (const [key, was] of before) {
    if (!was.id || !menu.has(was.id) || was.quantity < SOLD_BEFORE) continue;
    const quantity = now.get(key)?.quantity ?? 0, drop = was.minor - (now.get(key)?.minor ?? 0);
    if (quantity <= was.quantity * FALLEN_TO && drop > (worst?.drop ?? 0)) worst = { key, id: was.id, name: was.name, before: was.quantity, now: quantity, drop };
  }
  if (!worst) return null;
  return { kind: "do", id: "falling", tone: "bad", sign: -1, tip: t.fallingTip, amount: worst.drop, unit: t.fallingUnit, title: t.fallingName(itemName(worst)),
    line: t.fallingLine(itemName(worst), worst.before, worst.now, money(worst.drop, currency, locale)), button: t.openItem, go: "item", key: worst.key };
};
export default falling;

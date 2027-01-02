// Suggestion: the item on the menu that sold clearly less in the last 4 weeks than in the 4 before, and the money that is.
// Which item it is is domain/offer-ideas.ts, which the Telegram bot suggests offers from too. Sold-out days are not saved, so
// it never says why.
import { FALLING_DAYS, fallenItem } from "@/workers/phase1-foundation/src/domain/offer-ideas";
import { money } from "../sales-money";
import { adviceCopy } from "./copy";
import { onMenu } from "./totals";
import type { Suggestion } from "./types";

const falling: Suggestion = ({ data, currency, locale, age, itemName }) => {
  const t = adviceCopy[locale];
  if (age < FALLING_DAYS) return { kind: "wait", id: "falling", title: t.fallingTitle, when: t.inWeeks(Math.ceil((FALLING_DAYS - age) / 7)) };
  const worst = fallenItem(data.days, data.today, onMenu(data));
  if (!worst) return null;
  return { kind: "do", id: "falling", tone: "bad", sign: -1, tip: t.fallingTip, amount: worst.dropMinor, unit: t.fallingUnit, title: t.fallingName(itemName(worst)),
    line: t.fallingLine(itemName(worst), worst.before, worst.now, money(worst.dropMinor, currency, locale)), button: t.openItem, go: "item", key: worst.key };
};
export default falling;

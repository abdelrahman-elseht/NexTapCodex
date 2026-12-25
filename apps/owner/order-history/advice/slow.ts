// Suggestion: two hours in which confirmed orders wait long and guests cancel (domain/order-advice.ts finds them), and what
// the cancelled orders were worth. It never says they cancelled because they waited: a cancel keeps no time.
import { hour } from "../sales-copy";
import { money } from "../sales-money";
import { adviceCopy } from "./copy";
import type { Suggestion } from "./types";

const FROM_DAYS = 14;

const slow: Suggestion = ({ advice, currency, locale, age }) => {
  const t = adviceCopy[locale];
  if (age < FROM_DAYS) return { kind: "wait", id: "slow", title: t.slowTitle, when: t.inWeeks(Math.ceil((FROM_DAYS - age) / 7)) };
  const found = advice.slow;
  if (!found) return null;
  const amount = found.money[currency] ?? 0;
  return { kind: "do", id: "slow", tone: "bad", sign: -1, tip: t.slowTip, amount, unit: t.slowUnit, title: t.slowName(hour(found.hour, locale), hour(found.hour + 2, locale)),
    line: t.slowLine(hour(found.hour, locale), hour(found.hour + 2, locale), found.minutes, found.cancelled, amount ? money(amount, currency, locale) : ""), button: t.addPhone, go: "phones" };
};
export default slow;

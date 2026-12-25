// Suggestion: orders never confirmed (still waiting when their day ended), and the two hours most of them came in. Shows
// from the first day.
import { hour } from "../sales-copy";
import { money } from "../sales-money";
import { adviceCopy } from "./copy";
import type { Suggestion } from "./types";

const waiting: Suggestion = ({ advice, currency, locale }) => {
  const t = adviceCopy[locale], { orders, money: worth, peak } = advice.waiting;
  if (!orders) return null;
  const amount = worth[currency] ?? 0;
  return { kind: "do", id: "waiting", tone: "bad", sign: -1, tip: t.waitingTip, amount, unit: t.waitingUnit, title: t.waitingName(orders),
    line: [t.waitingLine(orders, amount ? money(amount, currency, locale) : ""), peak ? t.peak(peak.orders, hour(peak.hour, locale), hour(peak.hour + 2, locale)) : ""].filter(Boolean).join(" "),
    button: t.seeOrders, go: "orders" };
};
export default waiting;

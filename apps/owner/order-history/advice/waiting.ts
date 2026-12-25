// Suggestion: orders never confirmed (still waiting when their day ended), and the two hours most of them came in. Shows
// from the first day.
import { hour } from "../sales-copy";
import { adviceCopy } from "./copy";
import type { Suggestion } from "./types";

const waiting: Suggestion = ({ advice, currency, locale, age }) => {
  const t = adviceCopy[locale], { orders, money, peak } = advice.waiting;
  if (!orders) return null;
  return { kind: "do", id: "waiting", amount: money[currency] ?? 0, month: age >= 30,
    line: [t.waitingLine(orders), peak ? t.peak(peak.orders, hour(peak.hour, locale), hour(peak.hour + 2, locale)) : ""].filter(Boolean).join(" "),
    button: t.seeOrders, go: "orders" };
};
export default waiting;

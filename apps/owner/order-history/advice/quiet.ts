// Suggestion: the two hours of one week day that sell much less than the same hours on other days, over the last 4 weeks,
// from the daily totals. Which hours they are is domain/offer-ideas.ts, which the Telegram bot suggests offers from too.
import { QUIET_DAYS, quietSlot } from "@/workers/phase1-foundation/src/domain/offer-ideas";
import { hour } from "../sales-copy";
import { money } from "../sales-money";
import { adviceCopy } from "./copy";
import type { Suggestion } from "./types";

const quiet: Suggestion = ({ data, currency, locale, age }) => {
  const t = adviceCopy[locale];
  if (age < QUIET_DAYS) return { kind: "wait", id: "quiet", title: t.quietTitle, when: t.inWeeks(Math.ceil((QUIET_DAYS - age) / 7)) };
  const slot = quietSlot(data.days, data.today, currency);
  if (!slot) return null;
  const { weekday, from, to, monthlyMinor: amount } = slot, start = hour(from, locale), end = hour(to, locale);
  return { kind: "do", id: "quiet", tone: "watch", sign: -1, tip: t.quietTip, amount, unit: t.quietUnit, title: t.quietName(weekday, start, end),
    line: t.quietLine(weekday, start, end, money(amount, currency, locale)), button: t.dayOffer(weekday),
    go: "offers", start: { kind: "day", weekday, from, to } };
};
export default quiet;

// Suggestion: regular customers who stopped ordering (domain/order-advice.ts says who), and what they used to pay in a
// month. Shows after 3 weeks of orders.
import { adviceCopy } from "./copy";
import type { Suggestion } from "./types";

const FROM_DAYS = 21;

const stopped: Suggestion = ({ advice, currency, locale, age, skipped }) => {
  const t = adviceCopy[locale];
  if (age < FROM_DAYS) return { kind: "wait", id: "stopped", title: t.stoppedTitle, when: t.inWeeks(Math.ceil((FROM_DAYS - age) / 7)) };
  const people = advice.stopped.filter((person) => !skipped.has(person.phone));
  if (!people.length) return null;
  return { kind: "do", id: "stopped", amount: people.reduce((sum, person) => sum + (person.monthly[currency] ?? 0), 0), month: true,
    line: t.stoppedLine(people.length), button: t.message, go: "message" };
};
export default stopped;

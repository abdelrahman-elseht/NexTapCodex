// Suggestion: people who ordered once in the kept days (45) and nothing for 2 weeks, and what those orders paid. The same
// one-by-one WhatsApp list as for regulars, and the same "Don't message".
import { money } from "../sales-money";
import { adviceCopy } from "./copy";
import type { Suggestion } from "./types";

const FROM_DAYS = 21;

const once: Suggestion = ({ advice, currency, locale, age, skipped }) => {
  const t = adviceCopy[locale];
  if (age < FROM_DAYS) return { kind: "wait", id: "once", title: t.onceTitle, when: t.inWeeks(Math.ceil((FROM_DAYS - age) / 7)) };
  const people = advice.once.people - advice.once.list.filter((person) => skipped.has(person.phone)).length;
  if (people <= 0) return null;
  const amount = advice.once.money[currency] ?? 0;
  return { kind: "do", id: "once", tone: "watch", sign: 0, tip: t.onceTip, amount, unit: t.onceUnit, title: t.onceName(people),
    line: t.onceLine(people, amount ? money(amount, currency, locale) : ""), button: t.message, go: "once" };
};
export default once;

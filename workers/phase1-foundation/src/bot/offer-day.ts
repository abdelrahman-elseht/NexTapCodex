// Owns the question whether one week day is the coming date or every week: its buttons, what one means and a typed answer. Shared by an offer on
// the order (offers.ts) and on an item or a meal (timed-offer-chat.ts). Pure. Excludes reading the day in a message (offer-times.ts).
import type { Choice } from "./chat";
import { plain } from "./number-words";
import { offerChatText as say } from "./offer-chat-texts";
import { comingDates, readOfferTimes } from "./offer-times";
import type { OfferWhen } from "./session";

const WEEKLY = "weekly";
const valuesOf = (when: OfferWhen, today: string) => [...comingDates(when, today), ...(when.weekday!.once ? [] : [WEEKLY])];

export function dayQuestion(when: OfferWhen, today: string): { text: string; choices: Choice[] } {
  const { day, once } = when.weekday!;
  return { text: say.whichDay(day, Boolean(once)), choices: valuesOf(when, today).map((value) => ({ value: `offer:day:${value}`, label: value === WEEKLY ? say.everyWeek(day) : say.onDate(value, day, value === today) })) };
}

/** The offer's time once the day is chosen: one date, or that week day with the first and last day that were said. */
export const withDay = ({ weekday, ...when }: OfferWhen = {}, value: string): OfferWhen => value === WEEKLY ? { ...when, ...(weekday ? { days: [weekday.day] } : {}) } : { ...when, from: value, to: value };

/** What a typed answer chooses, as a button's value; null for anything else. */
export function typedDay(text: string, when: OfferWhen, today: string): string | null {
  const values = valuesOf(when, today), message = plain(text), { rest, when: said = {}, unclear, badDates } = readOfferTimes(text, today), { day } = when.weekday!;
  if (/^(?:(?:لا )?كل (?:اسبوع|مره)|اسبوعيا?|(?:no )?(?:every week|weekly))$/.test(message)) return values.includes(WEEKLY) ? WEEKLY : null;
  if (/^(?:مره(?: واحده)?(?: بس)?|(?:just |only )?once|one time)$/.test(message)) return values.filter((value) => value !== WEEKLY).length === 1 ? values[0]! : null;
  if (rest.trim() || unclear || badDates || said.times || said.hours) return null;
  if (said.days) return said.days.length === 1 && said.days[0] === day && values.includes(WEEKLY) ? WEEKLY : null;
  return said.from && said.from === said.to && values.includes(said.from) ? said.from : null;
}

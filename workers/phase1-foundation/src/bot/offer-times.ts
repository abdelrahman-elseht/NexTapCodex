// Owns when a checkout offer runs, as a message says it: a last day, a first one, week days, hours, today only. It takes those phrases out of
// the message and leaves the offer itself to offer-read.ts. Each phrase is read by the readers there are (special-menu-read.ts, hours-read.ts,
// announcement-read.ts); what is said and not surely read is `unclear`, never dropped. Also whether such an offer runs at all. Pure.
import { shiftDay, weekdayOf } from "../domain/cafe-day";
import type { DealWhen } from "../domain/order-deal-edit";
import { readUntil, UNTIL_REMOVED } from "./announcement-read";
import { EVERY_DAY, plainClock } from "./hours-read";
import type { OfferWhen } from "./session";
import { plainDates, readDates, readHours, readSpecial, readTimes } from "./special-menu-read";

const setOf = (words: string) => new Set(words.split(/\s+/));
const JOINS = setOf("من ل لحد لغايه الي حتي و في ب يوم ايام الساعه بين ما from to until till through at on in and the between"), ONLY = setOf("بس فقط only");
const UNTIL = setOf("لحد لغايه الي حتي ل until till through"), LASTS = setOf("لمده for اخر لاخر نهايه لنهايه"), SINCE = setOf("من from");
const CLOCK_START = setOf("من الساعه بين ما from between at");
const DAY_START = /^(?:كل|يوم|ايام|من|في|every|each|on|from|this|next|weekends?|(?:لل|[بل])?ال\p{L}+|(?:sun|mon|tues|wednes|thurs|fri|satur)days?|(?:ويك|ويكند|نهايه).*)$/u;
const EVERY = /(?<= )(?:كل|every|each)(?= )/, LONG_UNTIL = /(?<= )(?:لحد|لغايه|الي|until|till|through)(?= )/;
/** A word beside a phrase that turns what it means: "except Friday", "after 4". */
const TURNS = /^(?:مش|ما ?عدا|عدا|الا|غير|قبل|بعد|ليوم|اول|الجاي|الجايه|القادم|القادمه|لحد|لغايه|الي|حتي|من|ل|not|no|after|before|except|but|excluding|until|till|from|to|next|last)$/;
const BUYS = /^(?:اشتري|يشتري|تشتري|buy)$/;
const MONEY = /^(?:[%٪]|pct|percent|جنيه|ج|egp|le|pounds?|في|بالميه|بالمية)/;
const MONTH_END = /^(?:(?:لحد|لغايه|ل|until|till|to) )?(?:the )?ل?(?:اخر|نهايه|end of) (?:the |this )?(?:ال)?(?:شهر|month)(?: ده)?$/;
const MOST_WORDS = 9;

export interface OfferTimes {
  /** The message without those phrases, as written. */
  rest: string;
  when?: OfferWhen | undefined;
  /** Something about the time is said that was not read. */
  unclear?: true | undefined;
  /** A day that is over, or an end before the start. */
  badDates?: true | undefined;
}
type Phrase = OfferWhen | "bad" | "unclear" | null;

/** The same day next month, or that month's last day. */
export function monthLater(day: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number], last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date, last))).toISOString().slice(0, 10);
}
const monthEnd = (day: string) => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)), 0)).toISOString().slice(0, 10);

/** The last day when these words say one and nothing else. An empty answer: it has no end. */
function readEnd(said: string, today: string): OfferWhen | null {
  const words = said.trim();
  if (MONTH_END.test(words)) return { to: monthEnd(today) };
  if (/^(?:لمده|for) (?:شهر(?: واحد)?|(?:a|one|1) month)$/.test(words)) return { to: shiftDay(monthLater(today), -1) };
  if (/^(?:لمده|for) (?:اسبوعين|(?:two|2) weeks|2 اسابيع)$/.test(words)) return { to: shiftDay(today, 13) };
  const to = readUntil(words.replace(/^حتي /, "لحد "), today);
  return to === UNTIL_REMOVED ? {} : to ? { to } : null;
}

/** What one run of words says of the time, when every one of them is about it. */
function readPhrase(written: string, today: string): Phrase {
  const said = plainDates(written), words = said.trim().split(" "), first = words[0]!, last = words.at(-1)!;
  if (JOINS.has(last) && !/^(?:يوم|ايام)$/.test(last)) return null;
  if (UNTIL.has(first) || LASTS.has(first)) return readEnd(said, today);
  if (said.replace(EVERY_DAY, " ").trim() === "" || (words.length < 3 && readHours(written) === "day")) return {};
  if (JOINS.has(last)) return null;

  const dates = readDates(said, today), others = dates.rest.trim().split(/\s+/).filter((word) => word !== "zdate");
  if (dates.rest !== said) {
    if (others.some((word) => !JOINS.has(word) && !ONLY.has(word))) return null;
    if (!dates.span || dates.span.from < today) return "bad";
    const { from, to } = dates.span;
    return from === to && SINCE.has(first) ? from === today ? {} : { from } : { from, to };
  }

  const clock = plainClock(written), times = readTimes(clock), minutes = times.minutes.map((minute, at) => minute ?? times.unsaid[at]);
  if (minutes.length === 2 && minutes.every((minute) => minute !== null && minute !== undefined) && !/[%٪]/.test(written) && times.rest.trim().split(/\s+/).every((word) => word === "" || JOINS.has(word))
    && (CLOCK_START.has(first) || (/^\d/.test(first) && times.minutes.some((minute) => minute !== null) && !/^ [\d\sلto]+$/.test(clock)))) {
    if (minutes[0] === minutes[1] && !times.minutes.includes(null)) return "unclear";
    return { times: minutes.map((minute, at) => times.minutes[at] === null ? { minute: minute!, unsaid: true } : { minute: minute! }) };
  }

  if (!DAY_START.test(first) || (EVERY.test(said) && LONG_UNTIL.test(said))) return null;
  const near = /(?<= )(?:دي|ده|this)(?= )/, { when, strict } = readSpecial(said.replace(near, " "), today), { days } = when;
  if (!strict || !days || when.occasion !== "days") return null;
  if (days.length === 1 && (near.test(said) || when.weekly === false || (SINCE.has(first) && !EVERY.test(said)))) {
    const ahead = (days[0]! - weekdayOf(today) + 7) % 7, day = shiftDay(today, ahead || (when.weekly === false ? 7 : 0));
    return SINCE.has(first) ? { from: day } : { from: day, to: day };
  }
  return near.test(said) || when.weekly === false ? null : days.length === 7 ? {} : { days };
}

/** `today`: the café's date. A message that says nothing of a time comes back as it is. */
export function readOfferTimes(text: string, today: string): OfferTimes {
  const tokens = text.trim().split(/\s+/), plain = tokens.map((token) => plainDates(token).trim()), taken = tokens.map(() => false), when: OfferWhen = {};
  let unclear = false, bad = false, found = false;
  for (let at = 0; at < tokens.length; at += 1) {
    let end = Math.min(tokens.length, at + MOST_WORDS), phrase: Phrase = null;
    const words = (to: number) => tokens.slice(at, to).join(" ").replace(/^و(?=(?:من|كل|لحد|لمد[هة]|يوم|النهارد[هة]|ال\S+)(?:\s|$))/, "");
    for (; end > at; end -= 1) {
      // "الحد الأدنى" is not Sunday, and "من 10 لـ 20%" is not an hour
      if (/^(?:ال)?(?:ادني|اقصي)$/.test(plain[end] ?? "") || (/\d$/.test(tokens[end - 1]!) && MONEY.test(tokens[end] ?? ""))) continue;
      phrase = readPhrase(words(end), today);
      if (phrase) break;
    }
    // "until" a date that is over
    if (!phrase && UNTIL.has(plain[at]!) && readDates(plainDates(words(at + 2)), today).span === null) { phrase = "bad"; end = at + 2; }
    if (!phrase) continue;
    found = true;
    if (ONLY.has(plain[end] ?? "")) end += 1;
    taken.fill(true, at, end);
    at = end - 1;
    if (phrase === "bad") bad = true;
    if (phrase === "unclear") unclear = true;
    if (typeof phrase === "string") continue;
    if ((Object.keys(phrase) as Array<keyof OfferWhen>).some((key) => when[key] !== undefined)) unclear = true;
    Object.assign(when, phrase);
  }
  if (!found) return { rest: text };
  const buys = plain.findIndex((word) => BUYS.test(word)), lastKept = taken.lastIndexOf(false);
  taken.forEach((mine, at) => {
    if (!mine) return;
    if ((!taken[at - 1] && TURNS.test(plain[at - 1] ?? "")) || (taken[at + 1] === false && TURNS.test(plain[at + 1]!))) unclear = true;
    // inside what is bought or given it may be part of an item's name
    if (buys >= 0 && buys < at && at < lastKept) unclear = true;
  });
  if (when.from && when.to && when.from > when.to) bad = true;
  return { rest: tokens.filter((_, at) => !taken[at]).join(" "), when, ...(unclear ? { unclear } : {}), ...(bad ? { badDates: true } : {}) };
}

/** What hours said with no morning or evening may be: two pairs; of two such times the end is the next one after the start. */
export function hourChoices(times: NonNullable<OfferWhen["times"]>): Array<[number, number]> {
  const [start, end] = times as [typeof times[number], typeof times[number]], after = (from: number, to: number) => (to - from + 1440) % 1440 || 1440;
  return [0, 720].map((half): [number, number] => {
    const from = start.unsaid ? start.minute % 720 + half : start.minute;
    if (!end.unsaid) return [from, end.minute];
    const both = [end.minute % 720, end.minute % 720 + 720] as const;
    return [from, start.unsaid ? both[after(from, both[0]) < after(from, both[1]) ? 0 : 1] : both[half ? 1 : 0]];
  }).filter(([from, to]) => from !== to);
}

/** False when no day and hour it runs on is still ahead. `minute`: of the café's day now. */
export function everRuns({ from, to, days, hours }: DealWhen, today: string, minute: number): boolean {
  const first = from && from > today ? from : today;
  return Array.from({ length: 8 }, (_, ahead) => shiftDay(first, ahead)).some((day) => (!to || day <= to) && (!days || days.includes(weekdayOf(day)))
    && !(day === today && hours && hours[0] < hours[1] && hours[1] <= minute));
}

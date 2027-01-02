// Owns when a checkout offer runs, as a message says it: a last day, a first one, week days, hours, today only. It takes those phrases out of
// the message and leaves the offer itself to offer-read.ts. Each phrase is read by the readers there are (special-menu-read.ts, hours-read.ts,
// announcement-read.ts); what is said and not surely read is `unclear`, never dropped. Also whether such an offer runs at all. Pure.
import { shiftDay, weekdayOf } from "../domain/cafe-day";
import type { DealWhen } from "../domain/order-deal-edit";
import { readUntil, UNTIL_REMOVED } from "./announcement-read";
import { EVERY_DAY, plainClock } from "./hours-read";
import type { OfferWhen } from "./session";
import { HALF_DAYS, MONTH, monthOf, plainDates, readDates, readHours, readSpecial, readTimes } from "./special-menu-read";

const setOf = (words: string) => new Set(words.split(/\s+/));
const JOINS = setOf("من ل لحد لغايه الي حتي و في ب يوم ايام الساعه بين ما from to until till through at on in and the between"), ONLY = setOf("بس فقط only");
const UNTIL = setOf("لحد لغايه الي حتي ل until till through"), LASTS = setOf("لمده for اخر لاخر نهايه لنهايه"), SINCE = setOf("من from");
const CLOCK_START = setOf("من الساعه بين ما from between at");
const DAY_START = /^(?:كل|يوم|ايام|من|في|every|each|on|from|this|next|coming|weekends?|(?:لل|[بل])?ال\p{L}+|(?:sun|mon|tues|wednes|thurs|fri|satur)days?|(?:ويك|ويكند|نهايه).*)$/u;
const EVERY = /(?<= )(?:كل|every|each)(?= )/, LONG_UNTIL = /(?<= )(?:لحد|لغايه|الي|until|till|through)(?= )/;
/** A word beside a phrase that turns what it means: "except Friday", "after 4". */
const TURNS = /^(?:مش|ما ?عدا|عدا|الا|غير|قبل|بعد|ليوم|اول|الجاي|الجايه|القادم|القادمه|لحد|لغايه|الي|حتي|من|ل|not|no|after|before|except|but|excluding|until|till|from|to|next|last)$/;
const BUYS = /^(?:اشتري|يشتري|تشتري|buy)$/;
const MONEY = /^(?:[%٪]|pct|percent|جنيه|ج|egp|le|pounds?|في|بالميه|بالمية)/;
const MONTH_END = /^(?:(?:لحد|لغايه|ل|until|till|to) )?(?:the )?ل?(?:اخر|نهايه|end of) (?:the |this )?(?:ال)?(?:شهر|month)(?: ده)?$/;
const NAMED_END = new RegExp(`^(?:(?:لحد|لغايه|ل|until|till|to) )?(?:the )?ل?(?:اخر|نهايه|end(?: of)?) (?:يوم )?(?:في |in )?(?:شهر )?(${MONTH})(?: (\\d{4}))?$`);
const END_HOUR = new RegExp(`(?<= )(?:(?:الساعه|at) )?\\d{1,2}(?:c\\d\\d)? (?:${HALF_DAYS})(?= )|(?<= )(?:الساعه|at) \\d{1,2}(?:c\\d\\d)?(?= )`, "g");
const MOST_WORDS = 9;
/** A day with no year whose date in this year is over by this many days at most is over; an older one is next year's. */
const JUST_OVER = 180;
const NTH = "(?:st|nd|rd|th)?", HAS_YEAR = new RegExp(`iso|sl\\d+sl|(?<= )(?:${MONTH})(?: \\d{1,2}${NTH})? \\d{4} `);
const NO_YEAR = new RegExp(`(?<= )(?:(\\d{1,2})sl(\\d{1,2})|(\\d{1,2})${NTH} (?:of )?(${MONTH})|(${MONTH}) (\\d{1,2})${NTH})(?= )`, "g");

export interface OfferTimes {
  /** The message without those phrases, as written. */
  rest: string;
  when?: OfferWhen | undefined;
  /** Something about the time is said that was not read. */
  unclear?: true | undefined;
  /** A day that is over, or an end before the start. */
  badDates?: true | undefined;
  /** An end at an hour of a day, which no offer keeps; `unclear` too. */
  endHour?: true | undefined;
}
type Phrase = OfferWhen | "bad" | "unclear" | "endHour" | null;

/** Dates as plainDates writes them, with this year put on one that has just passed: the shared readers would take it for next year's. */
export function datesJustOver(said: string, today: string): string {
  if (HAS_YEAR.test(said)) return said;
  const year = today.slice(0, 4), since = shiftDay(today, -JUST_OVER);
  return said.replace(NO_YEAR, (date: string, d1?: string, m1?: string, d2?: string, m2?: string, m3?: string, d3?: string) => {
    const month = m1 ?? monthOf((m2 ?? m3)!), day = `${year}-${String(month).padStart(2, "0")}-${(d1 ?? d2 ?? d3)!.padStart(2, "0")}`;
    return day < today && day >= since ? `${date}${d1 ? "sl" : " "}${year}` : date;
  });
}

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
  const [, month, year] = NAMED_END.exec(words) ?? [];
  if (month) {
    const last = (each: number) => monthEnd(`${each}-${String(monthOf(month)).padStart(2, "0")}-01`), now = Number(today.slice(0, 4));
    return { to: last(year ? Number(year) : last(now) < shiftDay(today, -JUST_OVER) ? now + 1 : now) };
  }
  if (/^(?:لمده|for) (?:شهر(?: واحد)?|(?:a|one|1) month)$/.test(words)) return { to: shiftDay(monthLater(today), -1) };
  if (/^(?:لمده|for) (?:اسبوعين|(?:two|2) weeks|2 اسابيع)$/.test(words)) return { to: shiftDay(today, 13) };
  const to = readUntil(words.replace(/^حتي /, "لحد "), today);
  return to === UNTIL_REMOVED ? {} : to ? { to } : null;
}

/** What one run of words says of the time, when every one of them is about it. */
function readPhrase(written: string, today: string): Phrase {
  const said = datesJustOver(plainDates(written), today).replace(/ اللي (?=جايه? )/g, " ال"), words = said.trim().split(" "), first = words[0]!, last = words.at(-1)!;
  if (JOINS.has(last) && !/^(?:يوم|ايام)$/.test(last)) return null;
  if (UNTIL.has(first) || LASTS.has(first)) {
    const end = readEnd(said, today), clock = plainClock(written);
    if (!end && clock.match(END_HOUR)?.length === 1 && readEnd(clock.replace(END_HOUR, " ").replace(/ +/g, " "), today)?.to) return "endHour";
    // "until" one date, and it is over
    const only = end ? null : readDates(said, today);
    if (only?.span === null && only.rest.trim().split(/\s+/).filter((word) => !JOINS.has(word)).join(" ") === "zdate") return "bad";
    return end?.to && end.to < today ? "bad" : end;
  }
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
    // "from 3 to 6 pm", "from 10 to 2 pm": the start is the nearest one before that end
    const gap = (times.minutes[1]! - minutes[0]! + 1440) % 720;
    if (times.minutes[0] === null && gap && / [ap]m $/.test(clock)) return { times: [{ minute: (times.minutes[1]! - gap + 1440) % 1440 }, { minute: times.minutes[1]! }] };
    // "from 4 pm to 7", "from 10 am to 2": the end is the next such hour after the start
    const length = times.minutes[1] === null ? (minutes[1]! - minutes[0]! + 1440) % 720 : 0;
    if (length && times.minutes[0] !== null) return { times: [{ minute: minutes[0]! }, { minute: (minutes[0]! + length) % 1440 }] };
    return { times: minutes.map((minute, at) => times.minutes[at] === null ? { minute: minute!, unsaid: true } : { minute: minute! }) };
  }

  if (!DAY_START.test(first) || (EVERY.test(said) && LONG_UNTIL.test(said))) return null;
  const near = /(?<= )(?:دي|ده|this)(?= )/, { when, strict } = readSpecial(said.replace(near, " "), today), { days } = when;
  if (!strict || !days || when.occasion !== "days") return null;
  if (days.length === 1 && (near.test(said) || when.weekly === false || (SINCE.has(first) && !EVERY.test(said)))) {
    const ahead = (days[0]! - weekdayOf(today) + 7) % 7, day = shiftDay(today, ahead || (when.weekly === false ? 7 : 0));
    return SINCE.has(first) ? { from: day } : { from: day, to: day };
  }
  if (near.test(said) || when.weekly === false) return null;
  return days.length === 7 ? {} : days.length === 1 && !when.weekly ? { weekday: { day: days[0]! } } : { days };
}

/** The next date of the week day that is asked about; today and a week later when today is one. */
export function comingDates({ weekday, from, to }: OfferWhen, today: string): string[] {
  const first = from && from > today ? from : today, next = shiftDay(first, (weekday!.day - weekdayOf(first) + 7) % 7);
  return (next === today ? [today, shiftDay(today, 7)] : [next]).filter((day) => !to || day <= to);
}

/** One week day with the rest of what was said: the same day as a date, one date only, or still to be asked. True when they do not fit. */
function settleDay(when: OfferWhen, today: string): boolean {
  const { weekday, from, to } = when;
  if (!weekday) return false;
  const dates = comingDates(when, today), single = from && from === to;
  if (weekday.once && to) delete weekday.once;
  if (!single && dates.length && !(weekday.once && dates.length === 1)) return false;
  delete when.weekday;
  if (single) return weekdayOf(from) !== weekday.day;
  Object.assign(when, dates.length ? { from: dates[0], to: dates[0] } : { days: [weekday.day] });
  return false;
}

/** `today`: the café's date. A message that says nothing of a time comes back as it is. */
export function readOfferTimes(text: string, today: string): OfferTimes {
  const tokens = text.trim().split(/\s+/), plain = tokens.map((token) => plainDates(token).trim()), taken = tokens.map(() => false), when: OfferWhen = {};
  let unclear = false, bad = false, found = false, endHour = false;
  for (let at = 0; at < tokens.length; at += 1) {
    let end = Math.min(tokens.length, at + MOST_WORDS), phrase: Phrase = null;
    const words = (to: number) => tokens.slice(at, to).join(" ").replace(/^و(?=(?:من|كل|لحد|لمد[هة]|يوم|النهارد[هة]|ال\S+)(?:\s|$))/, "");
    for (; end > at; end -= 1) {
      // "الحد الأدنى" is not Sunday, and "من 10 لـ 20%" is not an hour
      if (/^(?:ال)?(?:ادني|اقصي)$/.test(plain[end] ?? "") || (/\d$/.test(tokens[end - 1]!) && MONEY.test(tokens[end] ?? ""))) continue;
      phrase = readPhrase(words(end), today);
      // "until Friday 4 pm to 7 pm" is an end and hours
      if (phrase === "endHour" && UNTIL.has(plain[end] ?? "")) phrase = null;
      if (phrase) break;
    }
    if (!phrase) continue;
    found = true;
    if (ONLY.has(plain[end] ?? "")) end += 1;
    taken.fill(true, at, end);
    const start = at;
    at = end - 1;
    if (phrase === "bad") bad = true;
    if (phrase === "unclear" || phrase === "endHour") unclear = true;
    if (phrase === "endHour") endHour = true;
    if (typeof phrase === "string") continue;
    if (phrase.weekday && (plain.slice(start, end).some((word) => ONLY.has(word)) || plain[start - 1] === "only")) phrase.weekday.once = true;
    // a second named day: both, every week
    if ((phrase.weekday || phrase.days) && (when.weekday || when.days)) {
      when.days = [...new Set([phrase, when].flatMap((each) => each.days ?? [each.weekday!.day]))].sort((a, b) => a - b);
      delete when.weekday;
      continue;
    }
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
  if (settleDay(when, today)) unclear = true;
  if (when.from && when.to && when.from > when.to) bad = true;
  return { rest: tokens.filter((_, at) => !taken[at]).join(" "), when, ...(unclear ? { unclear } : {}), ...(bad ? { badDates: true } : {}), ...(endHour ? { endHour } : {}) };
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

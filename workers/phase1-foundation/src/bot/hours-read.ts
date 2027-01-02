// Owns reading a message about the opening hours or about taking orders with patterns only, in Egyptian Arabic and English: what it asks, the
// days or the date, the times, and which orders for how long. `strict`: every word is known, so no model is needed. Days, dates and times of
// day are read by special-menu-read.ts. What is not said, or could be morning or evening, is left for hours.ts to ask. Pure.
import { shiftDay, weekdayOf } from "../domain/cafe-day";
import type { OrderStopType, StopDuration } from "../domain/order-stops";
import { COUNTS } from "./number-words";
import type { HoursDraft } from "./session";
import { plainDates, readDates, readDays, readTimes, word } from "./special-menu-read";

const PRE = "(?:و ?)?(?:لل|[بل])?(?:ال)?";
const HOURS = word(`${PRE}(?:مواعيد|مواعيدنا|مواعيدي|ميعاد|معاد)(?: (?:ال)?(?:شغل|عمل|محل|كافيه|فتح))?|${PRE}ساعات (?:ال)?(?:عمل|شغل)|(?:opening |working |business )?hours`);
const OPEN = word("(?:و ?)?[هحب]?[انت]?فتح(?:ي|وا|و|لي)?|فاتح(?:ه|ين)?|open(?:s|ing)?|re ?open");
const RESUME = word("(?:و ?)?[نا]?رجع(?:ي|لي|وا|و)?|شغل(?:ي|لي)?|resume|turn on|start");
const CLOSE = word("(?:و ?)?[هحب]?[انت]?قفل(?:ي|وا|و|لي|ه)?|قافل(?:ه|ين)?|مقفول(?:ه|ين)?|مغلق|(?:ال)?اجازه|clos(?:e|es|ed|ing)|shut|day off");
const STOP = word("(?:و ?)?[انه]?وقف(?:ي|لي|وا|و)?|stop|pause|halt");
const ORDERS = word(`${PRE}(?:اوردر|اوردرات|طلب|طلبات)|(?:taking |all )?orders?|ordering`);
const TYPES: ReadonlyArray<[OrderStopType, RegExp]> = [
  ["delivery", word(`${PRE}(?:دليفري|ديليفري|دلفري|توصيل)|deliver(?:y|ies)`)],
  ["pickup", word(`${PRE}(?:استلام|بيك ?اب|تيك ?اواي)|pick ?ups?|take ?away`)],
  ["dine_in", word(`${PRE}(?:ترابيزات|طاولات|صاله)|(?:جوه|داخل|في) (?:ال)?(?:مكان|كافيه)|tables?|dine ?in`)],
];
const HALF_HOUR = word("(?:لمده )?(?:نص|نصف) ساعه|(?:لمده )?(?:ال)?30 (?:دقيقه|دقايق)|(?:for )?(?:half an hour|30 min(?:ute)?s?)");
const UNTIL_ON = word("لحد ما (?:ا|ن)?(?:فتح|شغل|رجع)(?:ها|هم|ه)?(?: (?:بنفسي|انا|تاني))?|until (?:i|we) (?:open|turn|say|start)(?: (?:it|them|on|again|back))*");
const OTHER_DURATION = word("(?:لمده )?(?:\\d+ )?(?:دقيقه|دقايق|ساعه|ساعتين|ساعات)|(?:for )?(?:\\d+|an|one|two) (?:min(?:ute)?s?|hours?)");
const ALL_DAY = word("24 ساعه|طول اليوم|24 hours|all day|24 7");
export const EVERY_DAY = word("كل (?:يوم|الايام)|كل ايام (?:ال)?اسبوع|طول (?:ال)?اسبوع|يوميا|every ?day|daily|all week|each day");
export const EXCEPT = word("ما ?عدا|ماعدا|الا|except(?: for)?|but");
const ASKS = word("ايه|امتي|لامتي|كام|وريني|ورينا|قولي|هل|what|when|show|tell me|how late");
const CHANGE = word("غير|غيرلي|عدل|عدلي|ظبط|خلي|خليها|خلينا|change|set|make|update|edit");
const THIS = word("(?:ال)?(?:جمعه|سبت|حد|احد|اتنين|اثنين|تلات|ثلاثاء|اربع|اربعاء|خميس) دي|this [a-z]+day");
const NOT = word("مش|مفيش|بلاش|ما ?[بهن]*(?:قفل|فتح)[وي]*ش|dont|don t|not|never");
const KNOWN = new Set(`و ل ب في من ومن على يوم ليوم ايام عايز عايزه عاوز عاوزه عايزين عاوزين ممكن لو سمحت من فضلك احنا انا الكافيه كافيه المحل المكان الشغل الساعه ساعه بس كله كلها كل جميع لحد الي لغايه
  دلوقتي حالا بقيه باقي اليوم تاني عادي زي العاده وبعدين وبعدها يا الصبح من دي هيبقي يبقي يكون شكرا الاسبوع
  i we is are want to would like can you please the a an our us my are at on for from until till to and then it cafe shop store now today rest of again back as usual only just be will ll re s this day`.split(/\s+/));
const HALF = "ص|صباحا|الصبح|الفجر|am|م|مساء|الضهر|الظهر|العصر|المغرب|العشا|pm|بالليل|بليل|الليل";

/** The numbers said as words, two letters or fewer left out ("ست" is also a lady). */
export const HOUR_WORDS: Readonly<Record<string, number>> = { ...Object.fromEntries(Object.entries(COUNTS).filter(([name]) => name.length > 2)), عشره: 10, حداشر: 11, اتناشر: 12, ten: 10, eleven: 11, twelve: 12 };
const NAMES = Object.keys(HOUR_WORDS).join("|");
/** Plain words with the ways of saying a time written as digits: "عشرة ونص" is "10c30", midnight is "12 بالليل". */
export function plainClock(text: string): string {
  const past = (hour: string, minute: number) => `${hour}c${String(minute).padStart(2, "0")}`, before = (hour: string, minute: number) => past(String((Number(hour) + 10) % 12 + 1), minute);
  return plainDates(text.replace(/\b([ap])\.m\.?/gi, "$1m"))
    .replace(/(?<= )(ل)?(?:نص|منتصف) (?:ال)?ليل(?= )/g, "$1 12 بالليل").replace(/(?<= )midnight(?= )/g, "12 am").replace(/(?<= )noon(?= )/g, "12 pm")
    .replace(new RegExp(`(?<= (?:من|ل|لحد|لغايه|الي|الساعه|from|to|at|until|till) )(?:${NAMES})(?= )`, "g"), (name) => String(HOUR_WORDS[name]))
    .replace(new RegExp(`(?<= )ل(${NAMES})(?= (?:${HALF}|ونص|وربع) )`, "g"), (_all, name: string) => `ل ${HOUR_WORDS[name]}`)
    .replace(/(?<= )(\d{1,2}) الا ربع(?= )/g, (_all, hour: string) => before(hour, 45)).replace(/(?<= )(\d{1,2}) الا تلت(?= )/g, (_all, hour: string) => before(hour, 40))
    .replace(/(?<= )(\d{1,2}) و ?نص(?= )/g, (_all, hour: string) => past(hour, 30)).replace(/(?<= )(\d{1,2}) و ?ربع(?= )/g, (_all, hour: string) => past(hour, 15)).replace(/(?<= )(\d{1,2}) و ?تلت(?= )/g, (_all, hour: string) => past(hour, 20))
    .replace(/(?<= \d{1,2}(?:c\d\d)? )(صبح|فجر|ضهر|ظهر|عصر|مغرب)ا?(?= )/g, "ال$1").replace(/(?<= )(?:ال)?مسا(?:ءا?)?(?= )|in the evening/g, "مساء").replace(/(?<= )صباح(?= )|in the morning/g, "الصبح").replace(/(?<= )بعد (?=ال(?:ضهر|ظهر|عصر) )|o clock/g, "").replace(/ {2,}/g, " ");
}

export interface HoursRead { wish: HoursDraft; strict: boolean; negated: boolean }

/** Whether a message may be about this at all, before the café's date is read for it. */
export const mayBeHours = (text: string): boolean => { const plain = plainDates(text); return [HOURS, OPEN, CLOSE, STOP, RESUME].some((pattern) => pattern.test(plain)) || (/\d/.test(plain) && readDays(plain).days.length > 0); };

export function readHoursWish(text: string, today: string): HoursRead {
  let rest = plainClock(text);
  const has = (pattern: RegExp) => pattern.test(rest), take = (pattern: RegExp) => { const found = has(pattern); if (found) rest = rest.replace(new RegExp(pattern, "g"), " ").replace(/ {2,}/g, " "); return found; };
  const negated = has(NOT), duration: StopDuration | undefined = take(HALF_HOUR) ? "30_minutes" : take(UNTIL_ON) ? "until_on" : undefined;
  const allDay = take(ALL_DAY), openAt = rest.search(OPEN), closeAt = rest.search(CLOSE);
  const types = TYPES.flatMap(([type, pattern]) => take(pattern) ? [type] : []), orders = take(ORDERS) || types.length > 0;
  const stop = take(STOP), resume = take(RESUME), open = take(OPEN), close = take(CLOSE);
  const asks = take(ASKS) || /^ *(?:is|are) /.test(rest), hours = take(HOURS), change = take(CHANGE);
  const done = (wish: HoursDraft, known = true): HoursRead => ({ wish, negated, strict: known && !negated && rest.trim().split(" ").every((token) => token === "" || KNOWN.has(token) || token === "zdate") });

  if (orders && (stop || close || open || resume)) {
    const other = !duration && take(OTHER_DURATION), dates = readDates(rest, today);
    rest = dates.rest;
    const type = types.length === 1 ? types[0] : types.length ? undefined : "all";
    if (stop || close) return done({ act: "stop", type, duration: duration ?? (dates.span?.from === today && dates.span.to === today || /بقيه|rest of/.test(rest) ? "today" : undefined), ...(other ? { cannot: "duration" as const } : {}) }, types.length < 2);
    return done({ act: "open", what: "orders", ...(type && type !== "all" ? { type } : {}) }, types.length < 2);
  }

  const dates = readDates(rest, today), near = THIS.test(dates.rest), read = readTimes(dates.rest.replace(/(?<=ه) دي(?= )/g, ""));
  // "until 11", "لحد 11": the time it closes
  const until = new RegExp(`(?<= )(?:ل|لحد|الي|لغايه|until|till|to) \\d{1,2}(?:c\\d\\d)?(?= )`).test(dates.rest);
  rest = ` ${read.rest.trim()} `;
  const everyDay = take(EVERY_DAY), [kept = "", left] = rest.split(EXCEPT), named = readDays(kept), not = left === undefined ? null : readDays(left);
  const days = everyDay || (not && !named.days.length) ? [0, 1, 2, 3, 4, 5, 6].filter((day) => !not?.days.includes(day)) : named.days.filter((day) => !not?.days.includes(day));
  rest = ` ${[...named.left, ...not?.left ?? []].join(" ")} `;
  const once = days.length > 0 && !everyDay && (near || named.weekly === false), ahead = once ? (days[0]! - weekdayOf(today) + 7) % 7 || (near ? 0 : 7) : 0;
  const date = dates.span?.from === dates.span?.to ? dates.span?.from : undefined, on = date ?? (once && days.length === 1 ? shiftDay(today, ahead) : undefined);
  const cannot = dates.span === null || (dates.span && !date) || (once && days.length > 1) ? { cannot: "dates" as const } : {};
  const where = on ? { act: "date" as const, date: on } : { act: "week" as const, ...(days.length ? { days } : {}) };

  const times = read.minutes.map((minute, at) => minute === null ? { minute: read.unsaid[at] ?? -1, unsaid: true } : { minute });
  const clear = !times.some(({ minute }) => minute < 0);
  if (allDay && !close) return done({ ...where, ...cannot, allDay: true }, open || hours || change);
  if (times.length && clear && (times.length === 1 || times.length % 2 === 0)) {
    const side = close && !open ? "close" : open && close ? undefined : until ? "close" : "open";
    const ordered = open && close && closeAt < openAt && times.length === 2 ? [times[1]!, times[0]!] : times;
    return done({ ...where, ...cannot, times: ordered, ...(times.length === 1 && side ? { only: side } : {}) }, open || close || hours || change || Boolean(days.length || on));
  }
  if (times.length) return done({ ...where, ...cannot }, false);
  if (asks || (hours && !change && !open && !close && !days.length)) return done(hours || on !== today ? { act: "show" } : { act: "show", date: today }, hours || open || close);
  if (close) return done(on === today ? { act: "today" } : on || days.length ? { ...where, ...cannot, closed: true } : { closed: true, ...cannot });
  if (open && !days.length && (!on || on === today) && !hours) return done({ act: "open" });
  if (open || hours) return done({ ...where, ...cannot }, true);
  return done({ ...(days.length || on ? where : {}), ...cannot }, false);
}

// Owns reading a message about what the bot sends without being asked (the daily report and the three alerts), with patterns only, in Egyptian
// Arabic and English: see it, turn it on or off, the report's hour and week days. `strict`: every word is known, so no model is needed. A
// question about the figures (`figures`) and a message that also is about the orders, offers or hours themselves (`partly`) never become a
// change. The clock words are the opening hours' (hours-read.ts), the days special-menu-read.ts's. Pure.
import { EVERY_DAY as ALL_DAYS, type NoticeKind } from "./notices";
import { EVERY_DAY, EXCEPT, plainClock } from "./hours-read";
import { readPeriod } from "./report-ask";
import type { NoticeDraft } from "./session";
import { readDays, readTimes, word } from "./special-menu-read";

export const ALERTS = ["order_waiting", "orders_stopped", "offer_ending"] as const satisfies readonly NoticeKind[];

const DAILY = word("(?:ال)?(?:تقرير|تقارير) (?:ال)?(?:يومي|يوميه)|(?:a )?daily (?:\\S+ )?reports?");
/** "a daily report", which is not the one of today. */
const A_DAILY = word("(?:تقرير|تقارير) (?:يومي|يوميه)|a daily (?:\\S+ )?report");
const REPORT = word("(?:و ?)?(?:لل|[بل])?(?:ال)?(?:تقرير|تقارير|ريبورت)(?: (?:ال)?(?:يومي|يوميه))?(?: (?:ال)?مبيعات)?|(?:daily |nightly |sales )*reports?");
const ALERT = word("(?:و ?)?(?:لل|[بل])?(?:ال)?(?:تنبيه|تنبيهات|اشعار|اشعارات)|alerts?|notifications?");
const ORDER = "(?:و ?)?(?:لل|[بل])?(?:ال)?(?:اوردر|اوردرات|طلب|طلبات)", STILL = "(?:(?:لسه|تبقي|تكون|تفضل|بتبقي|فضلت|كانت) )*";
const STOPPED = word(`(?<=(?:تنبيه|تنبيهات) )(?:وقف|توقف|ايقاف) ${ORDER}|${ORDER} ${STILL}(?:ال)?(?:واقفه|واقف|موقوفه|متوقفه|مقفوله|تقف|بتقف)|(?:stopped|paused) orders?|orders? (?:(?:are|is|still|being) )*(?:stopped|paused|off)`);
const ORDERS = word(`${ORDER}|orders?`);
const OFFERS = word("(?:و ?)?(?:لل|[بل])?(?:ال)?(?:عرض|عروض|اوفر|اوفرز|اوفرات)(?: (?:او|و) ?(?:ال)?منيو(?: (?:ال)?خاص)?)?|(?:و ?)?(?:لل|[بل])?(?:ال)?منيو (?:ال)?خاص|offers?|special menus?");
const KIND = word(`${ORDERS.source}|${OFFERS.source}`);
/** A word between the alert and what it is about that starts another wish: "stop the orders and the alerts". */
const JOINS = / (?:و|and|or)(?= )| و(?!قف |قت |اقف)\S/;

const NO_SEND = word("(?:و ?)?م(?:ا ?)?ت(?:بعت|نبه|قول|جيب)[وي]?(?:لي|ني|هولي)?ش|(?:dont|don t|do not|stop|quit) (?:send(?:ing)?|message|messaging|notify|notifying|tell(?:ing)?|alert(?:ing)?(?= me))(?: me)?");
const NO_WANT = word("مش (?:عايز|عاوز|محتاج)(?:ه|ين|ك|اك)?|بلاش|(?:i )?(?:dont|don t|do not) (?:want|need)|no more");
const OFF = word("[انت]?وقف(?:ي|لي|وا|و)?|ايقاف|الغي(?:لي)?|اقفل(?:ي|لي)?|بطل(?:ي)?|شيل(?:ي)?|stop|turn off|switch off|disable|cancel|mute|pause");
const ON = word("[انت]?شغل(?:ي|لي)?|رجع(?:ي|لي)?|فعل(?:ي|لي)?|turn on|switch on|start|enable|resume");
const YOU_SEND = word("بتبعت(?:لي|ي?ه|هولي|هالي|هوملي|هملي)?|(?:بيجي|بييجي|بيوصل|بتيجي|بتوصل)(?:لي|ني)?|(?:do |does )?(?:you|it|the bot) (?:send|come)(?: to)?(?: me)?");
const TELL = word("(?:و ?)?(?:ابعت|ابعتي)(?:لي|هولي|ه)?|(?:و ?)?(?:هات|جيب)(?:لي)?|(?:و ?)?نبهني|(?:and )?(?:send|give|message|notify|tell|alert)(?: me)?(?= )");
const SEND = word("ت(?:بعت|جيب|نبه)(?: ?لي|يلي|هولي|ني|ه)?|ي(?:تبعت|وصل|ي?جي)(?: ?لي|ني)?|get");
const WANT = word("(?:انا )?(?:عايز|عاوز|محتاج)(?:ه|ين|ك|اك)?|(?:i )?(?:want|need|would like|d like)(?: to)?|نفسي");
const CHANGE = word("[انت]?(?:غير|عدل|ظبط)(?:لي|ي)?|خلي(?:لي|ه)?|اجل|قدم|change|set|make|move|edit|update");
const SETTINGS = word("(?:ال)?(?:اعدادات|ضبط|ظبط)|settings?");
const ASK_TIME = word("امتي|(?:ال)?ساعه كام|when|what time"), ASKS = word("ايه|ايش|وريني|ورينا|اشوف|اعرف|قولي|what|which|show|list|see");
const HOUR = word("(?:ال)?(?:ساعه|معاد|ميعاد|مواعيد|وقت)|hour|time"), ONLY = word("بس|فقط|only|just");
const PART_OF_DAY = word("بالليل|باليل|بليل|الصبح|الفجر|الضهر|الظهر|العصر|المغرب|(?:at )?night|morning|evening|الساعه(?= $)");
const LAST = word("(?:اللي )?(?:فات|فاتت|فاتوا)|last|past|اخر"), EVERY_NIGHT = word("كل ليله|every night|nightly");
const COUNTED = word("(?<!(?:الساعه|at) )\\d+ (?:ايام|يوم|دقايق|دقيقه|ساعات|ساعه|days?|hours?|min(?:ute)?s?)");
/** What the report is about; its day is a word of it only when it is said for every day. */
const HAPPENED = word("(?:ب|عن )?(?:كل )?اللي (?:حصل|عملناه|بعناه)(?: في)?|(?:of|with|about) (?:what happened|sales)|(?:ب|عن )?(?:ال)?مبيعات");
const THE_DAY = word("(?:النهارده|انهارده|النهرده|نهارده|النهاردا|اليوم|امبارح|today|yesterday)(?: كله)?");
const TIMED = word("النهارده|انهارده|النهرده|بكره|بكرا|اليوم|الاسبوع|اسبوع|الشهر|شهر|ساعه|ساعات|دقيقه|دقايق|لحد|شويه|دلوقتي|today|tomorrow|tonight|week|month|hours?|minutes?|until|till|now");
const POLITE = word("من فضلك|لو سمحت|بعد اذنك|please|thanks|thank you|شكرا", "g");
const ABOUT_ALERT = word("لما|عن|لو|ان|when|about|if|for");

const split = (words: string) => words.trim().split(/\s+/);
const KNOWN = new Set(split(`و ل ب في علي لي انا يا بوت البوت يوم ايام كل كلها كله جميع تاني كمان يبقي يكون هيبقي الساعه خالص ممكن ده دي اللي عندي عندنا انت هو هي
  شغاله شغال i we can could you the a an my our me it is are be to at on all any again back every day days and that have do for of`));
const ALERT_KNOWN = new Set(split(`لما عن لو ان لسه يقرب قرب قربت يخلص يخلصوا تخلص هيخلص بيخلص ينتهي تنتهي بتخلص يستني مستني مستنيه متاكد متاكدش متاكدتش يتاكد محدش ماحدش اكده اكد رد عليه
  when if about ending ends end expires expiring expire soon near waiting unconfirmed not confirmed is an that still`));
const OFFER_DAY = word("بكره|بكرا|tomorrow"), FIVE = word("(?:بقاله |من |for )?5 (?:دقايق|minutes)");

export interface NoticeRead {
  /** Null: not about what the bot sends. */
  wish: NoticeDraft | null;
  strict: boolean;
  /** It asks for the figures. */
  figures: boolean;
  /** Something in it has no place in the wish, so it is not to be acted on. */
  partly: boolean;
}
const NOTHING: NoticeRead = { wish: null, strict: false, figures: false, partly: false };

/** The days said, as the bits of notices.ts. */
const bits = (days: readonly number[]) => days.reduce((sum, day) => sum | 1 << day, 0);

/** Whether the alert and the orders or offers of a message are two wishes. */
function twoWishes(rest: string): boolean {
  const alert = rest.search(ALERT);
  if (alert < 0) return false;
  const first = rest.search(KIND), after = rest.slice(alert).search(KIND);
  return (first >= 0 && first < alert && JOINS.test(rest.slice(first, alert + 3))) || (after >= 0 && JOINS.test(` ${rest.slice(alert, alert + after + 3).replace(/^و/, "")}`));
}

export function readNoticeWish(text: string): NoticeRead {
  let rest = plainClock(text).replace(/(?<= )(\d{1,2}(?:c\d\d)?) بعد 12 بالليل(?= )/g, "$1 الفجر").replace(/(?<= )(\d{1,2}(?:c\d\d)?) after 12 am(?= )/g, "$1 am")
    .replace(/(?<= )(turn|switch) ((?:[a-z]+ ){1,5}?)(on|off)(?= )/g, "$1 $3 $2").replace(/(?<= )(?:ال)?تنبيه (?=(?:ال)?تقرير )/g, "").replace(POLITE, " ").replace(/ {2,}/g, " ");
  const has = (pattern: RegExp) => pattern.test(rest);
  const take = (pattern: RegExp) => { const found = has(pattern); if (found) rest = rest.replace(new RegExp(pattern, "g"), " ").replace(/ {2,}/g, " "); return found; };

  const two = twoWishes(rest), daily = has(DAILY), each = has(A_DAILY), report = take(REPORT), stopped = has(STOPPED);
  const noSend = take(NO_SEND), noWant = take(NO_WANT), youSend = take(YOU_SEND), tell = take(TELL);
  const named = has(ALERT) || /نبه/.test(text) || /\b(?:alert|notify)/i.test(text);
  const alerts = named || ((noSend || noWant || tell || has(SEND)) && !report && has(ABOUT_ALERT) && has(KIND));
  if (!report && !alerts && !youSend) return NOTHING;

  const kinds: NoticeKind[] = report ? ["daily_report"] : [];
  if (alerts) {
    if (stopped) take(STOPPED);
    take(ALERT);
    const offers = take(OFFERS), waiting = take(ORDERS);
    if (waiting) take(FIVE);
    if (offers) take(OFFER_DAY);
    const which = ALERTS.filter((kind) => kind === "order_waiting" ? waiting : kind === "orders_stopped" ? stopped : offers);
    kinds.push(...(which.length ? which : ALERTS));
  }
  const offWord = take(OFF), on = take(ON), send = take(SEND) || tell, want = take(WANT), off = offWord || noSend || noWant;
  const everyDay = take(EVERY_NIGHT) || take(EVERY_DAY);
  const figures = report && !everyDay && !off && (readPeriod(text).period !== null || has(LAST));
  if (figures) return { ...NOTHING, figures };
  if (report) { take(HAPPENED); if (everyDay) take(THE_DAY); }
  const settings = take(SETTINGS), askTime = take(ASK_TIME), asks = take(ASKS), change = take(CHANGE), counted = has(COUNTED);

  const times = readTimes(rest);
  rest = ` ${times.rest.trim()} `;
  const [kept = "", left] = rest.split(EXCEPT), some = readDays(kept), not = left === undefined ? null : readDays(left);
  const days = not && (everyDay || !some.days.length) ? [0, 1, 2, 3, 4, 5, 6].filter((day) => !not.days.includes(day)) : everyDay ? [0, 1, 2, 3, 4, 5, 6] : some.days;
  rest = ` ${[...some.left, ...not?.left ?? []].join(" ")} `;
  const only = take(ONLY), vague = !times.minutes.length && take(PART_OF_DAY), hour = change && take(HOUR);
  const minute = times.minutes[0] ?? times.unsaid[0], timed = times.minutes.length > 0;
  // one day of this week, a second hour, a word of time nothing was made of, off together with an hour or a wish to send
  const partly = two || counted || times.minutes.length > 1 || (timed && minute === undefined) || (timed && minute === null) || /\d/.test(rest) || has(TIMED) || has(LAST) || (not !== null && !not.days.length)
    || some.weekly === false || (off && (on || timed || everyDay || tell || not !== null)) || (offWord && (noSend || noWant)) || (!alerts && (has(ORDERS) || has(OFFERS))) || ((timed || days.length > 0) && (alerts || !report));
  const known = split(rest).every((token) => token === "" || KNOWN.has(token) || (alerts && ALERT_KNOWN.has(token)));
  const done = (wish: NoticeDraft | null, sure = true): NoticeRead => ({ wish, strict: wish !== null && sure && known && !partly, figures: false, partly });

  if (off) return done({ act: "change", kinds, ...(days.length ? { without: bits(days) } : { on: false }) });
  if (!on && (settings || askTime || youSend)) return done({ act: "show" }, settings || askTime || asks || report);
  if (!report) return done(on || send || want ? { act: "change", kinds, on: true } : { act: "show" });
  const meant = on || everyDay || some.weekly === true || only || not !== null || change || timed;
  if (timed || (days.length && meant)) return done({ act: "change", kinds, on: true, ...(timed ? { minute: minute ?? 0, ...(times.minutes[0] === null ? { unsaid: true } : {}) } : {}), ...(days.length ? { weekdays: bits(days) } : {}) });
  if (on) return done({ act: "change", kinds, on: true });
  if (vague || (change && hour)) return done({ act: "hour" }, !days.length);
  if (each && (want || send)) return done({ act: "change", kinds, on: true, weekdays: ALL_DAYS });
  return done({ act: "show" }, change || (daily && !send && !asks));
}

export const asksFigures = (text: string): boolean => readNoticeWish(text).figures;

/** A button of the list names what it does, so an older list still works and each press is asked about again. */
export const noticeData = (wish: NoticeDraft): string => wish.act === "hour" ? "n:hour" : `n:${wish.kinds![0]!}:${wish.on ? "on" : "off"}`;
export function noticeFromData(data: string): NoticeDraft | null {
  if (data === "n:hour") return { act: "hour" };
  const [tag, name, how, more] = data.split(":"), kind = (["daily_report", ...ALERTS] as const).find((each) => each === name);
  return tag === "n" && kind && more === undefined && (how === "on" || how === "off") ? { act: "change", kinds: [kind], on: how === "on" } : null;
}

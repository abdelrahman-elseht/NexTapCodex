// Owns understanding a question about the café's numbers and offers, read only: the no-model patterns (the whole message
// must be one known question, so a menu change is never taken for one), the period words, the buttons' data, and the
// decision model's two closed questions (questions.ts) when the intent call says "analytics". The text model is never used
// here, and no figure is ever sent to a model. Excludes the numbers (report-numbers.ts, report-offers.ts) and the replies.
import type { DecisionModel } from "./models";
import { offerWish } from "./offer-ideas-ask";
import { normaliseName } from "./item-search";
import { westernDigits } from "./numbers";
import { answerOf, classify } from "./understanding";
import { periodQuestion, reportQuestion } from "./questions";

/** "profit" is the sales figure with a line saying it is not profit: the system knows no costs. */
export const REPORTS = ["sales", "profit", "items", "unsold", "hours", "quiet", "offers", "best"] as const;
export type Report = typeof REPORTS[number];
export const PERIODS = ["today", "yesterday", "7", "30"] as const;
export type Period = typeof PERIODS[number];
export type Asked = { report: Report; period: Period };

const plain = (text: string) => ` ${westernDigits(normaliseName(text))} `;
/** A pattern of whole words, written with normalised letters (ا for أ إ, ي for ى, ه for ة). */
const words = (source: string) => new RegExp(`(?<= )(?:${source})(?= )`, "g");

const PERIOD_WORDS: Array<[Period, RegExp]> = [
  ["yesterday", words("امبارح|مبارح|انبارح|امبارحه|البارح|yesterday")],
  ["today", words("(?:النهارده|انهارده|النهرده|نهارده|النهاردا|انهاردا|اليوم|today)(?: لحد دلوقتي)?|لحد دلوقتي|so far(?: today)?")],
  ["7", words("(?:اخر )?(?:7|سبع|سبعه) (?:ايام|يوم)|(?:اخر )?(?:الاسبوع|اسبوع)(?: (?:ده|دا|اللي فات))?|(?:the )?(?:(?:last|past) )?7 days|(?:the )?(?:this|last|past) week")],
  ["30", words("(?:اخر )?(?:30|تلاتين|ثلاثين) (?:يوم|ايام)|(?:اخر )?(?:الشهر|شهر)(?: (?:ده|دا|اللي فات))?|(?:the )?(?:(?:last|past) )?30 days|(?:the )?(?:this|last|past) month")],
];
const FILLERS = words("من فضلك|لو سمحت|عايز اعرف|عايزه اعرف|قول لي|قولي لي|قوللي|قولي|وريني|ورينا|هاتلي|ممكن|يا|بوت|طيب|طب|كده|بقي|احنا|في|خلال|بتاع|بتاعت|بتاعه|please|tell me|show me|the|our|us");

/** The period words of a message and what is left without them. `period` is null with no period word, "several" with two. */
export function readPeriod(text: string): { period: Period | "several" | null; rest: string } {
  let rest = plain(text);
  const found = new Set<Period>();
  for (const [period, pattern] of PERIOD_WORDS) rest = rest.replace(pattern, () => { found.add(period); return ""; }).replace(/\s+/g, " ");
  rest = rest.replace(FILLERS, "").replace(/\s+/g, " ").trim();
  return { period: found.size > 1 ? "several" : [...found][0] ?? null, rest };
}

const OFFERS = "(?:ال)?(?:عروض|اوفرز|اوفرات|عروضنا|اوفرزنا)";
const TIMES = "(?:ال)?(?:فترات|فتره|اوقات|وقت|ساعات|ساعه)";
const THINGS = "(?:ال)?(?:حاجات|حاجه|اصناف|صنف|منتجات|منتج|مشروبات|مشروب|اكل|اكله)";
const ORDERS = "(?:اوردرات|طلبات|اوردر|طلب|شغل)";
const whole = (source: string) => new RegExp(`^(?:${source})$`);
/** Each pattern is the whole of what is left of a message. The first that fits wins. */
const QUESTIONS: Array<[Report, RegExp]> = [
  ["best", whole(`(?:ايه )?(?:هو |هي )?(?:احسن|اكتر|اقوي|افضل|انجح) (?:ال)?(?:عروض|عرض|اوفرز|اوفر|اوفرات)(?: (?:اشتغلت|اشتغل|اتستخدمت|اتستخدم|استخداما|مستخدم|شغال|شغاله|جابت|نجح|نجحت))?(?: ايه)?`)],
  ["best", whole(`${OFFERS} (?:ال)?(?:اكتر|اكثر) (?:استخداما|استخدام|اتستخدمت)|(?:what (?:are|were) )?(?:best|top|most used) offers?|(?:which|what) offers? (?:did|performed|worked) best`)],
  ["offers", whole(`(?:ايه )?(?:هي )?(?:عندنا )?(?:ايه )?${OFFERS}(?: (?:ايه|عندنا|اللي|شغاله|شغال|دلوقتي|الشغاله|الحاليه|حاليا|موجوده|الموجوده|نازله))*`)],
  ["offers", whole("(?:what )?(?:current |running |active |live )?offers(?: (?:do we have|are running|are on))?(?: now)?")],
  ["unsold", whole(`(?:ايه )?(?:هي )?(?:${THINGS} )?(?:اللي )?(?:لسه )?(?:ما ?|م)(?:باع|اتباع|تباع|باعت|اتباعت|تباعت|بيتباع|بتتباع)ش(?: خالص| ولا مره)?(?: ايه)?`)],
  ["unsold", whole("(?:what )?(?:did not|didn t|has not|hasn t) (?:sell|sold)|(?:unsold|not sold)(?: items?)?")],
  ["items", whole(`(?:ايه )?(?:هو |هي )?(?:اكتر|اكثر|احسن|افضل|اعلي) ${THINGS}(?: (?:اتباعت|اتباع|باعت|بتتباع|بيتباع|بتبيع|مبيعا|مبيع|بيعا|مبيعه|مطلوبه|مطلوب|طلبا))?(?: ايه)?`)],
  ["items", whole(`(?:ايه )?${THINGS} (?:اللي )?(?:باعت|باع|اتباعت|اتباع|بتتباع|بيتباع|بتبيع) (?:كتير|اكتر|جامد)(?: ايه)?|(?:ال)?(?:اصناف )?(?:ال)?(?:اكتر|اكثر) (?:مبيعا|مبيع|بيعا)`)],
  ["items", whole("(?:ايه )?(?:اللي )?(?:باع|باعت|بيتباع|بتتباع|اتباع|اتباعت|بعناه) (?:اكتر|اكثر|كتير)(?: حاجه)?(?: ايه)?|(?:ايه )?اكتر حاجه (?:بعناها|بنبيعها)(?: ايه)?")],
  ["items", whole("(?:what (?:are|were) )?(?:best|top) (?:sellers?|selling items?|items)|best selling(?: items?)?|what (?:sells|sold|is selling) (?:best|most)")],
  ["quiet", whole(`(?:ايه )?${TIMES} (?:اللي )?(?:ما ?كانش|ما ?كانتش|ما ?كنش|مكنش|ما ?فيش|ما ?جالناش|ما ?جاش|ما ?جتش|ما ?جاتش) (?:(?:فيها|فيه) )?(?:ولا )?${ORDERS}(?: خالص)?`)],
  ["quiet", whole(`(?:ايه )?(?:ال)?(?:فترات|اوقات|ساعات) (?:ال)?(?:فاضيه|هاديه|ميته)|(?:what (?:are|were) )?quiet (?:hours|times)|(?:hours|times) with no orders|when (?:is|was) it quiet`)],
  ["hours", whole(`(?:ايه )?${TIMES} (?:ال)?(?:زحمه|ذروه)(?: ايه)?|(?:ال)?زحمه (?:امتي|ايه)`)],
  ["hours", whole(`(?:ايه )?${TIMES} (?:اللي )?(?:(?:كان|كانت) )?(?:(?:فيها|فيه) )?(?:${ORDERS}|زحمه) (?:اكتر|اكثر|كتير)(?: ايه)?`)],
  ["hours", whole(`(?:ايه )?(?:اكتر ${TIMES}|${TIMES} (?:اللي )?(?:(?:كان|كانت) )?(?:فيها|فيه) (?:اكتر|اكثر)) (?:(?:فيها|فيه) )?(?:زحمه|${ORDERS})(?: ايه)?`)],
  ["hours", whole("امتي (?:(?:بنبقي|بنكون|بيبقي|الدنيا بتبقي) )?(?:اكتر )?(?:ال)?(?:زحمه|مزحومين)(?: اكتر)?|(?:what (?:are|is) )?(?:busiest|peak) (?:hours?|times?)|when (?:are|were) we (?:busiest|busy)|when is it busiest")],
  ["profit", whole("(?:ايه )?(?:ال)?(?:مكسبنا|مكسب|ربحنا|ربح|ارباحنا|ارباح)(?: ايه| كام)?|(?:كسبنا|ربحنا) (?:ب)?(?:كام|ايه|قد ايه)|(?:what (?:is|was) )?profit|how much profit(?: did we make)?")],
  ["sales", whole("(?:ايه )?(?:ال)?(?:مبيعات|مبيعاتنا|ايراد|ايرادات|دخل|ارقام|تقرير)(?: المبيعات)?(?: ايه| كام| عامله ايه| عامل ايه)?")],
  ["sales", whole("(?:بقينا|وصلنا|بعنا|بيعنا|عملنا|دخلنا|قبضنا|جالنا) (?:ب)?(?:كام|قد ايه)(?: (?:طلب|اوردر|طلبيه|جنيه|فلوس))?|(?:بعنا|عملنا) ايه")],
  ["sales", whole("كام (?:طلب|اوردر)(?: (?:جالنا|جه|اتعمل|عملنا))?|(?:عدد )?(?:ال)?(?:طلبات|اوردرات)(?: كام)?")],
  ["sales", whole("how (?:much|many)(?: orders)? (?:did|have) we (?:sell|sold|make|made|get|got|have|had)|how many orders(?: we (?:got|had))?")],
  ["sales", whole("(?:sales|orders|revenue|takings)(?: report| numbers)?|(?:what (?:are|were)|how are) (?:sales|orders)")],
];

/** A wish for suggestions ("suggest offers"), which is not a question about the offers there are. */
export const wantsSuggestion = (text: string) => ["ideas", "maybe"].includes(offerWish(text) ?? "");

/** L0: the question a whole message asks, with no model; today when it names no period. Null when it is anything else. */
export function askedReport(text: string): Asked | null {
  const { period, rest } = readPeriod(text);
  if (period === "several" || offerWish(text)) return null;
  const report = QUESTIONS.find(([, pattern]) => pattern.test(rest))?.[0];
  return report ? { report, period: period ?? "today" } : null;
}

const ANY_OFFER = words("(?:ال|لل|[بو])?(?:عرض|عروض|اوفر|اوفرز|اوفرات|خصم|خصومات|تخفيض|تخفيضات)|offers?|deals?|discounts?");
const ASKING = /^ (?:(?:طب|طيب|هو|هي) )*(?:هل|ليه|is there|are there|do we have|why) /;
/** A wish to change something, a question about sales or the past, or one about another subject. */
const NOT_OFFERS = words(`\\S*(?:عمل|ضيف|ضف|نزل|حط|وقف|لغي|شيل|مسح|غير|مدد)\\S*|شغل\\S*|ممكن|(?:عايز|عاوز|محتاج)\\S*|add|make|create|start|stop|remove|cancel|put|run|can|could|should|would|want|need|extend|change
  |ب?كام|بعنا|\\S*(?:باع|جاب|استخدم|كسب)\\S*|مبيعات|اكتر|احسن|افضل|how|best|most|sold|sales|used|worked|performed|امبارح|فات|فاتت|كان|كانت|yesterday|last|was|were|did
  |\\S*(?:اعلان|منيو|تنبيه|تقرير|بعت)\\S*|(?:ال)?(?:لويالتي|ولاء|ختم|اختام|نقط)|announcements?|menus?|loyalty|stamps?|alerts?|report`.replace(/\n\s*/g, ""));
/** A question about the offers there are, whatever else it names ("is there an offer on the mocha?"): answered with them, never made into one. */
export function asksAboutOffers(text: string): boolean {
  const message = plain(text), asking = ASKING.test(message);
  return (asking || (/[?؟]/.test(text) && !/\d/.test(message))) && message.search(ANY_OFFER) >= 0 && message.search(NOT_OFFERS) < 0 && !offerWish(text);
}

const LOOSE = /مبيعات|ايراد|مكسب|بعنا|طلبات|اوردرات|زحمه|ذروه|عروض|اوفرز|sales|orders|offers|busiest|revenue|profit/;
const CHANGE = /اعمل|ضيف|اضف|الغي|وقف|شيل|امسح|غير|add|create|stop|remove|make an?/;
/** Words of a numbers question and none of a change: only used to offer the report buttons, never to answer. */
export function looksLikeReport(text: string): boolean {
  const { rest } = readPeriod(text);
  return LOOSE.test(plain(text)) && !CHANGE.test(rest) && !/\d/.test(rest) && !offerWish(text);
}

export const reportData = ({ report, period }: Asked) => `q:${report}:${period}`;
/** A report button's data; it names no business or page, so a press only ever reads the linked person's own. */
export function reportFromData(data: string): Asked | null {
  const [tag, report, period, more] = data.split(":");
  return tag === "q" && more === undefined && REPORTS.includes(report as Report) && PERIODS.includes(period as Period)
    ? { report: report as Report, period: period as Period } : null;
}

export type ModelAsk =
  | ({ kind: "report" } & Asked)
  /** Not sure which report (or the model is down): buttons. */
  | { kind: "which_report"; reports: Report[]; period: Period }
  /** `other`: the message asks for days the bot does not have. */
  | { kind: "which_period"; report: Report; other?: true }
  /** A number the bot does not have. */
  | { kind: "not_covered"; what: "report" | "one_item" }
  | { kind: "suggestion" };

const PROFIT = /مكسب|كسبنا|كسبان|ربح|ارباح|profit|earn/;
/** The buttons of "which one": profit is the sales button. */
export const CHOICES: Report[] = REPORTS.filter((report) => report !== "profit");

/** The decision model's closed answers for a message the intent call read as a question about the numbers. `namesItem`:
 *  the message names a menu item, and the bot has no per-item figure, so the shop's total is never given for it. */
export async function askReportModel(decision: DecisionModel, text: string, namesItem: boolean): Promise<ModelAsk> {
  if (wantsSuggestion(text)) return { kind: "suggestion" };
  const named = readPeriod(text).period;
  const answers = await classify(decision, { text, purpose: "bot.report", questions: named ? [reportQuestion] : [reportQuestion, periodQuestion] });
  const period = named && named !== "several" ? named : "today";
  if (!answers) return { kind: "which_report", reports: CHOICES, period };
  const answer = answerOf(answers, reportQuestion);
  let picked = answer.decided ? answer.optionId : null;
  if (PROFIT.test(plain(text)) && (picked === null || picked === "sales" || picked === "other")) picked = "profit";
  if (picked === null) {
    const likely = answer.decided ? [] : answer.candidates.filter((id): id is Report => REPORTS.includes(id as Report));
    return { kind: "which_report", reports: likely.length ? likely : CHOICES, period };
  }
  if (picked === "one_item" || (namesItem && ["sales", "profit", "items", "unsold"].includes(picked))) return { kind: "not_covered", what: "one_item" };
  if (!REPORTS.includes(picked as Report)) return { kind: "not_covered", what: "report" };
  const report = picked as Report;
  // the offers running now have no period
  if (report === "offers" || named) return named === "several" && report !== "offers" ? { kind: "which_period", report } : { kind: "report", report, period };
  const said = answerOf(answers, periodQuestion);
  if (!said.decided) return { kind: "which_period", report };
  if (said.optionId === "other") return { kind: "which_period", report, other: true };
  return { kind: "report", report, period: PERIODS.includes(said.optionId as Period) ? said.optionId as Period : "today" };
}

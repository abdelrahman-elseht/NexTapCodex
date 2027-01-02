// Owns that no checkout offer or price is made wider than the message: every word of an offer request must be known, or it is said back
// (`unread`); a condition that cannot be kept is named (`limit`) or sent to the app. Plain words are shared with timed-offer-read.ts, which does
// the same for an offer on an item. Pure. Excludes reading the offer itself (offer-read.ts), its days and hours (offer-times.ts) and the replies.
import { normaliseName, type SearchItem } from "./item-search";
import { COUNTS, MIN_WORD, NUMBER, PERCENT } from "./number-words";
import { namesSize } from "./offer-items";
import { hasConditions, OFF, plain, sidesOf } from "./offer-read";
import { readOfferTimes, type OfferTimes } from "./offer-times";
import type { OfferDraft } from "./session";
import { itemWords, menuWords, namedItems } from "./timed-offer-names";
import { PLAIN } from "./timed-offer-read";

const word = (source: string) => new RegExp(`(?<= )(?:${source.replace(/\n\s*/g, "")})(?= )`);
const setOf = (words: string) => new Set(words.split(/\s+/));
const PRE = "(?:و)?(?:عال|بال|فال|لل|ال|[لبع])?", CURRENCY = "(?:جنيه|جنيها|ج|egp|le|pounds?)", PEOPLE = "(?:عميل|عملاء|زبون|زباين|زبائن|ناس)", DAY = "(?:ال)?(?:يوم|اسبوع|شهر|سنه|حد|اتنين|اثنين|تلات|ثلاثاء|اربع|اربعاء|خميس|جمعه|سبت|ويك ?اند)";
const PAST = word(`${PRE}(?:امبارح|مبارح)|yesterday|${PRE}${DAY} (?:اللي )?(?:فات|فاتت)|${PRE}${DAY} (?:اللي (?:عدي|عدت)|الماضي|الماضيه|السابق)|last (?:week|month|year|night|weekend|(?:sun|mon|tues|wednes|thurs|fri|satur)day)(?! of )`);
/** Who, how it is paid, where, how much at most, what is left out: nothing keeps these, here or in the app. */
const LIMIT = word(`${PRE}(?:حد (?:ال)?اقصي|ماكسيمم|كتير)(?: ${NUMBER}(?: ${CURRENCY})?)?|(?:لحد|لغايه|حتي) ${NUMBER} ${CURRENCY}|(?:مش|ما|لا) (?:يزيد|يزيدش|تزيد|يعدي|يعديش|اكتر|اكبر)(?: (?:عن|من))?(?: ${NUMBER})?|(?:مي|ما)(?:زيدش|عديش)(?: عن)?(?: ${NUMBER})?
  |(?:max|maximum|cap|capped|up to|(?:not|no) (?:more|over))(?: (?:discount|of|at|than|is))*(?: ${NUMBER})?
  |(?:و)?(?:ل|لل|ال)?${PEOPLE} (?:ال)?(?:جديد|جديده|جداد|جدد|قديم|قدام|قدامي|دايمين)|(?:new|existing|loyal|regular|returning) (?:customers?|clients?|guests?|users?)
  |${PRE}اول (?:${PEOPLE}|مره|(?:ال)?(?:طلب|اوردر|طلبيه|زياره)|${NUMBER}(?: \\S+)?)|(?:the |for )*first(?: (?:orders?|time|visit|customers?|\\d+(?: \\S+)?))?
  |(?:(?:واحد|واحده|${NUMBER}) (?:بس )?لكل ${PEOPLE}|مره|مرتين|مرات)(?: (?:واحده|بس|لكل ${PEOPLE}))*|once|(?:one )?per (?:person|customer|guest|client|order|day|table)
  |${PRE}(?:طلبه|طلاب|طالب|موظفين|موظف|ستات|بنات|اطفال|اعضاء|مشتركين)|students?|staff|employees?|members?|kids|ladies|women|seniors?
  |${PRE}(?:كاش|نقدي|نقدا|فيزا|كارت|انستا ?باي|فودافون كاش|اونلاين)|cash|cards?|visa|insta ?pay|online
  |${PRE}(?:فرع|فروع)(?: \\S+)?|branch(?:es)?|${PRE}(?:طربيزه|ترابيزه|تربيزه|طاوله)(?: \\S+)?|tables?(?: \\d+)?|(?:ما ?)?عدا(?: \\S+)?|باستثناء(?: \\S+)?|الا(?: \\S+)?|(?:except|excluding)(?: \\S+)?`);
/** The app's form has these, or days and hours that were not read here. */
const IN_APP = word(`${PRE}(?:دليفري|ديليفري|دليفيري|توصيل|استلام|تيك ?اواي|سفري|صاله)|(?:جوه|داخل|في) (?:ال)?(?:مكان|محل)|deliver(?:y|ies)|pick ?up|take ?(?:away|out)|to go|dine ?in|dining|eat ?in|in store
  |بليل|باليل|(?:ب)?الليل|${PRE}(?:صبح|فجر|ضهر|ظهر|عصر|مغرب|عشا)|مساء|صباحا|(?:بعد|قبل) (?:${NUMBER}|بكره|(?:ال)?(?:ساعه|عيد|فطار|سحور|اسبوع|شهر))|(?:ال)?(?:جاي|جايه|قادم|قادمه)
  |mornings?|evenings?|afternoons?|nights?|noon|(?:after|before) \\d+\\S*|next|${PRE}(?:يناير|فبراير|مارس|ابريل|مايو|يونيو|يوليو|اغسطس|سبتمبر|اكتوبر|نوفمبر|ديسمبر)|january|february|march|april|june|july|august|september|october|november|december`);
const SECTION = word(`${PRE}(?:قسم|سكشن|فئه)|section|category`);

/** Beside the shared plain words: who an offer is for when that is everyone, talk, and that it goes on. */
const TALK = setOf(`تعملي تعمللي تعملنا هنعمل اعملوا نزلي ضيفي حطي عرض العرض عروض اوفر offer offers deal deals discount تخفيضات خصومات ناس للناس الناس زباين للزباين الزباين عملاء للعملاء العملاء زبون عميل للعميل للزبون للزبائن للكل الكل للجميع الجميع كلهم كلها كله كل اي لكل عندنا لينا حاجه حلوه حلو كويس كويسه
  دايما طول ابتداء تمام ماشي اه ايوه اوك اوكي طيب طب بقا كمان كده ده دي يعني عشان علشان هاي اهلا مرحبا ابدا اشتغل يشتغل شغله استاذ فضلك ازيك
  ok okay yes hi hello hey thanks thank let lets give everyone everybody customers customer guests people all any every each always have and that from as be are there some want so`);
const ORDER = new RegExp(`^${PRE}(?:اوردر|اوردرات|اوردارات|طلب|طلبات|طلبيه|طلبيات|فاتوره|فواتير|حساب|شيك|اجمالي|مجموع|قيمه|قيمته|orders?|bills?|checks?|cart|total|whole|entire|value)$`);
/** How a smallest order is said; a number left without "at least" is asked about (offers.ts). */
const LEAST = setOf("لو اذا لما اللي يكون تكون يبقي وصل وصلت يوصل توصل عدي عدت يعدي تعدي زاد يزيد تزيد عن وطالع فيما if when is are reaches reach than or more worth spend spending above least");
const GIVES = setOf("اشتري يشتري تشتري شراء buy buying خد خود ياخد تاخد وخد get gets هديه مجانا مجاني ببلاش فري free زيه زيهم منه منهم نفسه نفس الصنف same more تاني تالت ثالث رابع خامس سادس التاني التالت الثالث الرابع الخامس السادس second third fourth fifth قصاد مقابل اللي لو لما هيشتري هياخد");
/** In an offer on the whole order these would name something else. */
const ONE_THING = setOf("صنف طبق كوب item واحد one");
const MOST_SAID = 8;
/** Where a name ends and a condition may begin: "… for doctors". */
const SCOPE = /^(?:لل.+|ل|علي|ع|عند|في|مع|لو|for|on|at|in|if|when|with|per)$/;

const without = (text: string, patterns: readonly string[]) => patterns.reduce((left, pattern) => left.replace(new RegExp(`(?<= )(?:${pattern})(?= )`, "g"), " ").replace(/ {2,}/g, " "), text);
const isCount = (each: string) => /^\d/.test(each) || Object.hasOwn(COUNTS, each);
const listed = (words: readonly string[]) => words.slice(0, MOST_SAID).join(" ");
/** The words nobody knows. "و" stuck to a known word is not part of it. */
const unknown = (words: readonly string[], known: (each: string) => boolean) => listed(words.filter((each) => each && each !== "و" && !known(each) && !(/^و.{2}/.test(each) && known(each.slice(1)))));
const padded = (text: string) => ` ${plain(text)} `;
const talk = (text: string) => without(padded(text), ["يا \\S+", "صباح الخير|مساء الخير|السلام عليكم", `(?:[وب]|عليه )?(?:${OFF})`]);
const app = (why: OfferDraft["why"], said?: string): OfferDraft => ({ kind: "app", why, ...(said ? { said } : {}) });

/** What of an offer on the whole order was not understood. */
function unreadOrder(text: string): string {
  const left = without(talk(text), [`(?:من غير|بدون|without|no|مفيش) (?:اي |a |any )?(?:(?:ال)?حد (?:ال)?ادني|minimum)`, `(?:ب )?${PERCENT}`]), range = new RegExp(`(?<= )${NUMBER} (?:ل|الي|to|او|or) ${PERCENT}(?= )`).exec(padded(text))?.[0];
  const rest = without(left, [MIN_WORD, CURRENCY]), numbers = rest.match(new RegExp(`(?<= )${NUMBER}(?= )`, "g")) ?? [];
  if (range || numbers.length > 1) return (range ?? numbers.join(" ")).replace(" pct", "%").replaceAll("d", ".");
  return unknown(rest.trim().split(" "), (each) => /^\d/.test(each) || ORDER.test(each) || LEAST.has(each) || TALK.has(each) || (PLAIN.has(each) && !ONE_THING.has(each)));
}

/** What of "buy and get" was not understood. Words with no exact name are the item's own, as its question shows, up to where a condition may begin. */
export function unreadBuyGet(text: string, items: readonly SearchItem[]): string {
  const message = talk(text), names = menuWords(items), sides = sidesOf(message), money = new RegExp(`(?<= )${NUMBER} ${CURRENCY}(?= )`).exec(message)?.[0];
  if (money) return money;
  const known = (each: string) => isCount(each) || GIVES.has(each) || TALK.has(each) || PLAIN.has(each);
  const beside = (said: string) => namedItems(said.trim().split(" ").filter(Boolean), items, new Set()).flatMap((part) => part.extra);
  if (!sides) return unknown(beside(message), known);
  return [sides.before, sides.buy, sides.get].map((said, at) => {
    const words = said.trim().split(" "), extra = beside(said), exact = namedItems(words, items, new Set()).some((part) => part.ids.length);
    if (at === 0 || exact) return unknown(extra, known);
    const scope = words.findIndex((each, index) => index > 0 && SCOPE.test(each) && !names.has(itemWords(each)[0] ?? "") && !known(words[index + 1] ?? "") && !names.has(itemWords(words[index + 1] ?? "")[0] ?? ""));
    const people = words.findIndex((each, index) => index > 0 && /^لل/.test(each) && !known(each));
    return scope < 0 && people < 0 ? "" : listed(words.slice(people < 0 ? scope : scope < 0 ? people : Math.min(scope, people)));
  }).filter(Boolean).join(" ");
}

/** The message without the exact names of these items: a name may hold any word. */
const nameless = (message: string, items: readonly Pick<SearchItem, "title">[]) => items.flatMap((item) => Object.values(item.title)).map(normaliseName).filter(Boolean).sort((a, b) => b.length - a.length)
  .reduce((left, name) => left.replaceAll(` ${name} `, " zitem ").replaceAll(` ال${name} `, " zitem "), message);

/** The offer with its days and hours; "bad" for a day that is over; "app" with the reason when the message says more than can be kept. */
export function guarded(read: OfferDraft, text: string, { rest, when, unclear, badDates, endHour }: OfferTimes, items: readonly SearchItem[] = []): OfferDraft | "bad" {
  if (PAST.test(padded(text))) return "bad";
  if (read.kind === "app") return read;
  if (endHour) return app("endHour");
  if (unclear) return app("conditions");
  const message = nameless(padded(rest), items), limit = LIMIT.exec(message)?.[0];
  if (limit) return app("limit", limit.replaceAll("d", (each, at: number) => /\d/.test(limit[at - 1] ?? "") ? "." : each));
  if (SECTION.test(message)) return app("item");
  if (hasConditions(message) || IN_APP.test(message)) return app("conditions");
  const percents = message.match(new RegExp(PERCENT, "g")) ?? [];
  if (read.kind === "buy_get") {
    if (percents.length || word("ب?نص(?: (?:ال)?(?:تمن|سعر))?|half").test(message)) return app("other");
    if (new RegExp(`(?<= )(?:${MIN_WORD}) ${NUMBER}(?= )`).test(message)) return app("conditions");
  } else {
    if (percents.length > 1) return app("oneByOne");
    // an amount off the order, not a percent
    if (!percents.length && word(`${NUMBER} ${CURRENCY}`).test(message) && !word(MIN_WORD).test(message)) return app("other");
    const unread = read.kind === "order_off" ? unreadOrder(rest) : "";
    if (unread) return app("unread", unread);
  }
  return badDates ? "bad" : when && Object.keys(when).length ? { ...read, when } : read;
}

/** A typed answer to one part of an offer, with what else it says: the same rules as for a whole message. */
export function guardedAnswer(offer: OfferDraft, text: string, times: OfferTimes, item: boolean, items: readonly SearchItem[] = []): OfferDraft | "bad" {
  const found = item ? items.filter((one) => namedItems(plain(text).split(" "), [one], new Set()).some((part) => part.ids.length)) : [];
  if (found.length === 1 && namesSize(text, found[0]!)) return app("size");
  // a name alone may have a day in it
  if (found.length && !answerUnread(text, items)) return offer;
  const read = guarded(item ? { kind: "buy_get" } : {}, text, times, items);
  if (read === "bad" || read.kind === "app") return read;
  const unread = item ? answerUnread(times.rest, items) : unknown(without(talk(times.rest), [PERCENT, NUMBER, MIN_WORD, CURRENCY]).trim().split(" "), (each) => isCount(each) || ORDER.test(each) || LEAST.has(each) || TALK.has(each) || PLAIN.has(each) || each === "pct" || menuWords(items).has(itemWords(each)[0] ?? ""));
  if (unread) return app("unread", unread);
  if (!read.when) return offer;
  return offer.when ? app("conditions") : { ...offer, when: read.when };
}
/** As one side of "buy and get": a name that is not exact is the owner's own word for the item. */
const answerUnread = (text: string, items: readonly SearchItem[]) => unreadBuyGet(`اشتري ${text} وخد 1`, items);

const POLITE_IF = "سمحت|سمحتي|سمحتو|سمحتوا|سمحتم|تسمح|تسمحي|تسمحوا|ممكن|امكن|ينفع|تقدر|تقدري|تكرمت|تكرمتي|فضلك|possible|you (?:can|could|please|don t mind)";
const ON_IF = new RegExp(`(?<= )و?(?:(?:لو|اذا|لما|if|when) (?!(?:${POLITE_IF}) )\\S|بشرط|طالما|unless|provided|(?:مع|معاه|معاها|with) (?!(?:ال)?(?:شكر|شكري|تحياتي|السلامه|سلامه|thanks|\\d\\S*) )(?:the )?(?<beside>\\S+))`, "g");
/** Who or what the price is only for: "only for …", "for … only". */
const ONLY_FOR = /(?<= )(?:(?:بس|فقط|only) (?:(?:ل|علي|عند|في|for|on|at|in) (?:the )?)?(?<after>لل\S+|(?<=(?:ل|علي|عند|في|for|on|at|in) (?:the )?)\S+)|(?:for (?:the )?)?(?<before>لل\S+|(?<=for (?:the )?)\S+) (?:بس|فقط|only))(?= )/g;
const EVERYONE = /^(?:zitem|\d.*|(?:لل|ال)?(?:كل|جميع|ناس|زباين|عملاء|منيو|موقع|صفحه)|كله|دلوقتي|now|everyone|all|everybody|menu|page|it|this|طول|ده|دي)$/;
/** A condition on a price: only its item's own words may follow "with". */
function priceIf(message: string, item: Pick<SearchItem, "title" | "options">): boolean {
  const own = new Set(plain(JSON.stringify([item.title, item.options ?? []])).split(" ").map((each) => itemWords(each)[0] ?? each)), isOwn = (said: string) => own.has(itemWords(said)[0] ?? said) || own.has(said.replace(/^لل/, "")) || own.has(said.replace(/^ل/, ""));
  return [...message.matchAll(ON_IF)].some(({ groups }) => !groups?.beside || !isOwn(groups.beside))
    || [...message.matchAll(ONLY_FOR)].some(({ groups }) => { const who = (groups!.after ?? groups!.before)!; return !EVERYONE.test(who) && !isOwn(who); });
}

/** A new price is for now, for everyone and until it is changed: true when the message says it is not (a day, hours, delivery only, a condition). */
export function notForNow(text: string, item: Pick<SearchItem, "title" | "options">, today: string): boolean {
  const message = nameless(padded(text), [item]), { when = {}, rest, unclear, badDates } = readOfferTimes(message.replace(/(\d)d(?=\d)/g, "$1."), today), said = padded(rest);
  // "from 5 to 10" is two prices
  const hours = when.times && (/\d/.test(rest) || when.times.some((time) => !time.unsaid)), days = Object.keys(when).some((key) => key !== "times");
  return Boolean(hours || days || badDates || (unclear && !when.times)) || PAST.test(message) || LIMIT.test(said) || IN_APP.test(said) || hasConditions(rest) || priceIf(message, item);
}

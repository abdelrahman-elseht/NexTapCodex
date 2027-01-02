// Owns reading an offer on one item or a meal out of a message with patterns only: the percent or the new price, the price said to be today's,
// the items by their exact names on the menu, and when it runs (offer-times.ts). Every word must be known: one that is not is said back
// (`unread`), never dropped. Pure. Excludes the names that are not exact and the checks (timed-offer-chat.ts), and checkout offers (offer-read.ts).
import { normaliseName, type MenuMap } from "./item-search";
import { COUNTS, NUMBER, PERCENT, numberOf, plain } from "./number-words";
import { onePriceMinor } from "./numbers";
import { namesSize } from "./offer-items";
import { hasConditions, OFF } from "./offer-read";
import { readOfferTimes, type OfferTimes } from "./offer-times";
import type { OfferWhen } from "./session";
import { MONTH } from "./special-menu-read";
import { itemWords, menuWords, namedItems, type NamedPart } from "./timed-offer-names";

export type TimedStop = "badDates" | "endHour" | "conditions" | "size" | "count" | "section" | "amount" | "oneByOne" | "unread";
export interface TimedRead {
  pct?: number;
  priceMinor?: number;
  /** "بدل 50": the price the owner says it has now. */
  was?: number;
  itemIds: string[];
  /** Words for items with no exact name. */
  words: string[];
  /** false: several items at one price, and nothing says they are one meal. */
  meal?: boolean;
  when?: OfferWhen;
  needsEnd?: true;
  /** It cannot be made as said, and why. */
  stop?: TimedStop;
  /** The words that were not understood. */
  unread?: string;
}

const setOf = (words: string) => new Set(words.split(/\s+/));
const OFFER = setOf("عرض العرض عروض اوفر الاوفر وجبه الوجبه كومبو الكومبو offer deal meal combo bundle special");
const OFFS = new RegExp(`(?<= )(?:[وب]|عليه |عليها )?(?:${OFF})(?= )`, "g");
/** Words that change nothing: asking, making, and what joins an item to its offer. */
export const PLAIN = setOf(`من فضلك لو سمحت عايز عايزه عاوز عاوزه محتاج ممكن نفسي اعمل اعملي اعمللي اعملنا نعمل تعمل عمل ضيف حط حطلي نزل شغل ابدا خلي خليه خليها خللي جديد جديده سعر السعر سعره سعرها بسعر واحد
  يبقي يبقوا بقي تبقي هيبقي هو هي علي ع عليه عليها عليهم في ل ب ال بس فقط صنف طبق كوب شكرا يا ريت الاتنين معا بعض مع دلوقتي حالا من الان
  please can you i we want to would like make add create start set put run a an the new our my for on off at of one item its price it now only just is with together get`);
const JOIN = setOf("zand و مع and with plus");
const CURRENCY = "(?:جنيه|جنيها|ج|egp|le|pounds?)", AMOUNT = `${NUMBER}(?: ${CURRENCY})?`;
const WAS = new RegExp(`(?<= )(?:(?:و )?(?:بدل|بدلا|instead of|rather than|down from|كان|was)(?: (?:من|ما|كان|ب|سعره|سعرها))*) (?<was>${NUMBER})(?: ${CURRENCY})?(?= )`, "g");
const PRICE = new RegExp(`(?<= )(?:(?:ب|بسعر|يبقي|for|at|only) )+(${AMOUNT})(?= )|(?<= )(${NUMBER} ${CURRENCY})(?= )`, "g");
/** A bare number that closes the message, or comes just before "instead of". */
const LAST_PRICE = new RegExp(`(?<= )(?:(?:ل|الي|to|سعر) )?(${NUMBER})(?= (?:zwas )?$| zwas )`);
const AMOUNT_OFF = new RegExp(`(?<= )(?:${OFF}) (?:ب )?${NUMBER}(?! pct)(?= )|(?<= )${NUMBER} (?:${CURRENCY} )?(?:off|خصم|discount)(?= )`);
/** About something else, or a second request beside this one, which the decision model tells apart. */
const ELSEWHERE = new RegExp(`(?<= )(?:(?:ال)?اعلان(?:ات)?|بوست|announcement|مواعيد(?:نا)?|hours|(?:ال)?(?:ختم|اختام|لويالتي|ولاء|نقط)|loyalty|stamps?|اشتري|يشتري|تشتري|buy
  |و?(?:خلص|خلصت|خلصان|رجع|رجعت|اخفي|شيل|امسح|وقف|الغي|عدل)|sold out|hide|remove|stop|و(?:سعر|خصم|عرض|ضيف|اعمل|نزل|غير)|صنف جديد|new item|(?:منيو|menu) (?:خاص|رمضان)|special menu)(?= )`.replace(/\n\s*/g, ""));
const ORDER = /(?<= )(?:(?:لل|ال)?(?:اوردر|اوردرات|طلب|طلبات|طلبيه|فاتوره|حساب)|orders?|bill)(?= )/;
const NEW_ITEM = new RegExp(`^ (?:(?:عايز|عاوز|ممكن|please) )*(?:ضيف|اضف|add) (?!(?:an? |new )*(?:ال)?(?:عرض|اوفر|خصم|offer|discount|deal|${NUMBER} pct))`);
const LIMITS = /(?<= )(?:(?:ل(?:ل)?)?(?:ال)?(?:عميل|عملاء|زبون|زباين|زبائن|طلبه|طالب|موظفين|ستات|اطفال)|لاول|اول|لو|اذا|لما|بشرط|if|when|first|customers?|students?|members?|staff|every|كل)(?= )/;
/** What is left of a time that was not read: a condition, never an item or how many. */
const CLOCK_LEFT = new RegExp(`(?<= )(?:(?:ال)?(?:صبح|فجر|ضهر|ظهر|عصر|مغرب|مساء?|ليل|ساعه)ا?|صباحا|[بل]الليل|بليل|ليلا|am|pm|noon|midnight|mornings?|evenings?|afternoons?|nights?|o clock|(?:من|from|بين|between|at) \\d\\S*|${MONTH})(?= )`);
const SECTION = /(?<= )(?:(?:علي )?(?:كل|جميع) (?:ال)?(?:اصناف|منيو|حاجه|حاجات|مشروبات)|(?:ال)?(?:منيو|اصناف|قسم|سكشن|فئه)|(?:the )?(?:whole |entire )?menu|everything|all items|section|category)(?= )/;
const THIS_WEEK = /(?:^|\s)(?:في\s+)?(?:ال)?[اأ]سبوع\s+(?:ده|دا|دي)(?=\s|$)|\b(?:for\s+)?this\s+week\b/giu, THIS_MONTH = /(?:في\s+)?(?:ال)?شهر\s+(?:ده|دا)(?=\s|$)|\b(?:for\s+)?this\s+month\b/giu;

/** When it runs. A length counts from a first day that is ahead, not from today. */
function timesOf(text: string, today: string): OfferTimes {
  const times = readOfferTimes(text, today), { from, to } = times.when ?? {}, length = /(?:^|\s)(?:لمد[هة]|for)\s+((?:\S+\s*){1,2})/iu;
  if (!from || !to || from === to || from <= today) return times;
  const said = text.match(new RegExp(length.source, "giu"))?.map((each) => readOfferTimes(each, from).when?.to ?? readOfferTimes(each.trim().split(/\s+/).slice(0, 2).join(" "), from).when?.to).find(Boolean);
  return said ? { ...times, when: { ...times.when, to: said } } : times;
}

/** `loose`: the decision model said it is an item offer, so what is missing is left to be asked; otherwise the words alone must show it. */
export function readTimedOffer(text: string, today: string, menu: MenuMap, loose = false): TimedRead | null {
  if (/[?؟]/.test(text)) return null;
  const week = text.search(THIS_WEEK) >= 0, times = timesOf(text.replace(THIS_WEEK, " ").replace(THIS_MONTH, (said) => /\p{Script=Arabic}/u.test(said) ? " لاخر الشهر " : " until end of month "), today), { when } = times;
  let left = ` ${plain(times.rest.replace(/[+&]|[،,](?!\d)/g, " zand "))} `.replace(/(?<= )(و?[بل])(?=\d)/g, "$1 ").replace(/(?<=\d)(?=(?:جنيه|جنيها|ج|egp|le) )/g, " ");
  left = left.replace(/^ (?:غير|غيرلي|change) /, " ");
  const whole = left;
  if (ELSEWHERE.test(left) || NEW_ITEM.test(left)) return null;
  const take = (pattern: RegExp, put = " ") => { const found = [...left.matchAll(pattern)]; if (found.length) left = left.replace(pattern, put).replace(/ {2,}/g, " "); return found; };
  const amountOff = AMOUNT_OFF.test(left) && !/ pct /.test(left);
  const percents = take(new RegExp(`(?<= )(?:ب )?${PERCENT}(?= )`, "g")), off = take(OFFS).length > 0, was = take(WAS, " zwas ");
  const prices = take(PRICE).map((match) => match[1] ?? match[2]!), stated = prices.length > 0;
  if (!stated) { const last = LAST_PRICE.exec(left); if (last && !(percents.length)) { prices.push(last[1]!); left = left.replace(LAST_PRICE, " "); } }
  left = left.replace(/ zwas(?= )/g, "");

  const parts = namedItems(left.trim().split(" ").filter(Boolean), menu.items, JOIN), named = parts.filter((part) => part.ids.length);
  const beside = (part: NamedPart) => part.extra.filter((word) => !PLAIN.has(word) && !OFFER.has(word));
  const offerWord = parts.some((part) => part.extra.some((word) => OFFER.has(word))), unknown = parts.filter((part) => !part.ids.length && beside(part).length);
  const words = unknown.map((part) => beside(part).join(" ")), others = ` ${parts.flatMap(beside).join(" ")} `, spoken = ` ${parts.flatMap((part) => part.extra).join(" ")} `;
  const clear = named.flatMap((part) => part.ids.length === 1 ? [part.ids[0]!] : []), vague = named.filter((part) => part.ids.length > 1).map((part) => part.said);
  const names = named.length + words.length, timed = Boolean(times.badDates || week || (when && Object.keys(when).some((key) => key !== "from"))), strong = was.length > 0 || offerWord || off;
  const limited = hasConditions(spoken) || Boolean(times.unclear) || ((strong || percents.length > 0) && CLOCK_LEFT.test(spoken));
  const signals = strong || timed || limited;
  // an item and the order in one wish ("لو الطلب فوق 200") is a condition; the order alone is a checkout offer
  const order = ORDER.test(whole);
  if (order && !(named.length && percents.length && off)) return null;
  const answer = (more: Partial<TimedRead>): TimedRead => ({ itemIds: clear, words: [...vague, ...words], ...more });
  const stop = (why: TimedStop, unread?: string) => answer({ stop: why, ...(unread ? { unread } : {}) });

  if (!loose) {
    if (percents.length ? !off && !offerWord : !prices.length && !amountOff) return null;
    if (!percents.length && !amountOff) {
      // a price alone is a price change (commands.ts); two items at one price are asked about
      if (!signals && (names < 2 || unknown.length > 0 || !stated)) return null;
      if (!named.length && !(stated && (strong || when?.to || week))) return null;
    }
    if (!names && !SECTION.test(whole)) return null;
    if (!named.length && (LIMITS.test(whole) || amountOff) && !SECTION.test(whole)) return null;
  }
  const sections = menu.sections.flatMap((section) => Object.values(section.title).map((title) => itemWords(normaliseName(title)).join(" ")));
  if (!named.length && (SECTION.test(whole) || words.some((each) => sections.includes(itemWords(each).join(" "))))) return stop("section");
  if (percents.length > 1 || prices.length > 1 || was.length > 1) return stop("oneByOne");
  if (times.endHour) return stop("endHour");
  if (limited || order) return stop("conditions");
  if (amountOff && !was.length) return stop("amount");
  if (times.badDates) return stop("badDates");

  // "2 برجر", "برجرين": more than one of an item changes what the price is for
  const known = menuWords(menu.items), isCount = (word: string) => /^\d/.test(word) || (Object.hasOwn(COUNTS, word) && word.length > 2);
  const extras = parts.flatMap(beside), isOne = (word: string) => (COUNTS[word] ?? (/^\d/.test(word) ? numberOf(word) : 0)) === 1;
  const pair = (word: string) => { const bare = itemWords(word)[0] ?? ""; return !known.has(bare) && /..ين$/.test(bare) && [bare.slice(0, -2), bare.replace(/تين$/, "ه")].some((one) => known.has(one)); };
  if (unknown.some((part) => beside(part).every(isCount)) || extras.some((word) => (isCount(word) && !isOne(word)) || pair(word))) return stop("count");
  for (const part of named) {
    const extra = beside(part).filter((word) => !isOne(word)), item = menu.items.find((each) => each.id === part.ids[0]);
    if (extra.length) return item && part.ids.length === 1 && namesSize(extra.join(" "), item) ? stop("size") : stop("unread", extra.join(" "));
  }
  if (LIMITS.test(others)) return stop("unread", others.trim());
  if (percents.length && (prices.length || was.length)) return stop("unread", plain(prices[0] ?? was[0]!.groups!.was!).replace("d", "."));
  if (percents.length && names > 1) return stop("section");

  const pct = percents[0] && numberOf(percents[0][0].replace(/[^\dd]/g, "")), minor = (said: string) => onePriceMinor(said.replace("d", ".")) ?? 0;
  return answer({ ...(pct ? { pct } : {}), ...(prices[0] ? { priceMinor: minor(prices[0]) } : {}), ...(was[0] ? { was: minor(was[0].groups!.was!) } : {}), ...(names > 1 ? { meal: signals } : {}),
    ...(when && Object.keys(when).length ? { when } : {}), ...(week && !when?.to ? { needsEnd: true as const } : {}) });
}

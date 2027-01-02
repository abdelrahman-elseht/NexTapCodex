// Owns reading an offer request with patterns only, numbers included: "buy N get M free", a percent off the whole order
// with an optional smallest order, and "end the offer". A whole message that fits needs no model; the looser reading is
// for a message the decision model already called an offer. What is not clearly said stays absent, so offers.ts asks.
// Pure. Excludes which menu item the words mean (offers.ts) and any write.
import { MAX_DEAL_UNITS, MAX_ORDER_OFF_PCT } from "../domain/order-deals";
import { COUNTS, MIN_WORD, NUMBER, PERCENT, numberOf, plain as plainWords } from "./number-words";
import { onePriceMinor } from "./numbers";
import type { OfferDraft, OfferSide } from "./session";

export const OFF = "(?:ال)?(?:خصم|تخفيض|ديسكاونت)|discount|off";
const OR_MORE = new RegExp(`(?<= )(?:(?:${MIN_WORD}) )?(${NUMBER}(?: (?:جنيه|جنيها|ج|egp|le|pounds?))?) (?:(?:(?:او|و|or|and) ?)(?:اكتر|اكثر|اكبر|اعلي|ازيد|فوق|طالع|more|above|over|up|higher)|(?:ف|في|و) ?ما فوق|علي الاقل|at least)(?= )(?! (?:من|عن|than) )`, "g");
/** The message as plain words, with "200 or more" said as "over 200", which is how a smallest order is read. */
export const plain = (text: string) => ` ${plainWords(text)} `.replace(OR_MORE, "فوق $1").trim();
const LEAD = "(?:(?:من فضلك|لو سمحت|عايز|عايزه|عاوز|عاوزه|اعمل|اعملي|اعمللي|اعملنا|نعمل|ضيف|حط|نزل|شغل|ابدا|عرض|اوفر|جديد|please|make|add|create|start|a|an|new|offer) )*";
const WHOLE_ORDER = "(?:علي |ع ?)?(?:(?:كل|اي|اجمالي) )?(?:ال)?(?:اوردر|اوردرات|طلب|طلبات|طلبيه|فاتوره|حساب)(?: (?:كله|كلها))?|(?:on |off )?(?:(?:the|any|all|every|whole|entire|total) )*(?:orders?|bill)";
const MINIMUM = `(?:لل\\S+ )?(?:(?:لو|اذا|لما|اللي|if|of|when|that)(?: \\S+){0,3}? )?(?:${MIN_WORD}) ${NUMBER}(?: (?:جنيه|ج|egp|le|pounds?))?`;
const BUY = "(?:(?:اللي|لو|لما) )?(?:اشتري|يشتري|تشتري|buy)";
const TAKE = "(?:(?:و ?)?(?:خد|خود|ياخد|ويا ?خد|تاخد)|(?:and )?get)";
const FREE = /(?<= )(?:هديه|مجانا|مجاني|ببلاش|فري|for free|free)(?= )/g;
/** "and the third is free", "and one of the same": the item bought is the item given. */
const NTH = /^(?:ال)?(?:تاني|تالت|ثالث|رابع|خامس|سادس)$|^the (?:second|third|fourth|fifth)(?: one)?$/;
const SAME = /^(?:زيه|زيهم|منه|منهم|نفسه|نفس الصنف|كمان|the same|of the same|more)?$/;
/** An end, hours, order types or a cap: none of them can be set from here, and dropping one silently would change the offer. */
const CONDITIONS = /(?<= )(?:النهارده|انهارده|النهرده|بكره|لحد|لغايه|(?<!كل )(?<!طول )(?:يوم|اليوم)|ايام|لمده|الجمعه|السبت|الخميس|(?:ال)?اسبوع|(?:ال)?شهر|(?:ال)?ساعه|ساعات|الصبح|بالليل|الضهر|العصر|رمضان|دليفري|(?:ال)?توصيل|(?:ال)?استلام|تيك ?اواي|(?:ب)?(?:ال)?حد (?:ال)?اقصي|تحت|اقل من|من \d+ (?:ل|الي|لحد) ?\d+|today|tonight|tomorrow|until|till|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|weekends?|days?|weeks?|months?|hours?|delivery|pickup|takeaway|max|maximum|up to|under|below|less than|from \d+ to \d+)(?= )/;
const LATER = /(?<= )(?:بكره|بعد|الساعه|tomorrow|after|at \d+)(?= )/;
/** A second request in the same message: the model splits it, so neither is lost. */
const ANOTHER = /(?<= )و?(?:خلص|خلصت|خلصان|رجع|رجعت|سعر|السعر|ضيف|اضف|اعمل|شغل|نزل|اخفي|غير|خلي|add|make|start|hide|change|sold out)(?= )/;
/** "half the price" is what is given, not a price change. */
const PART_PRICE = /(?<= )(?:ب ?)?(?:نص|نصف|ربع|تلت|نفس) (?:ال)?سعر(?:ه|ها)?(?= )/g;
const END = /^(?:(?:من فضلك|لو سمحت|عايز|عايزه|عاوز|please) )*(?:وقف|وقفلي|اوقف|نوقف|اقفل|الغي|انهي|شيل|امسح|بطل|end|stop|cancel|remove|turn off) (?:(?:the|our|all|كل) )*(?:ال)?(?:عرض|عروض|اوفر|اوفرز|خصم|خصومات|offers?|discounts?)(?<rest>(?: .*)?)$/;

const whole = (source: string) => new RegExp(`^${LEAD}(?:${source})$`);
const BUY_GET = new RegExp(`^${LEAD}${BUY} (?<buy>.+?) ${TAKE} (?<get>.+)$`);
const LOOSE_BUY_GET = new RegExp(`(?<= )${BUY} (?<buy>.+?) ${TAKE} (?<get>.+?) $`);
const DISCOUNT = `(?:(?:${OFF}) )?${PERCENT}(?: (?:${OFF}))?`;
const ORDER_OFF = [whole(`${DISCOUNT} (?:${WHOLE_ORDER})(?: ${MINIMUM})?`), whole(`${DISCOUNT} ${MINIMUM}`)];
const BARE_OFF = whole(DISCOUNT);
const ITEM_OFF = new RegExp(`^${LEAD}${DISCOUNT} (?:علي |ع ?|on |off )(?<item>.+)$`);
const SAYS_OFF = new RegExp(`(?<= )(?:ب?(?:${OFF})|pct|ب?(?:نص|نصف|ربع|تلت|نفس) (?:ال)?(?:تمن|سعر)(?:ه|ها)?|half)(?= )`);

export type OfferRead =
  | { intent: "new_offer"; offer: OfferDraft }
  /** A percent off something that is not the whole order: an item offer when it names an item. */
  | { intent: "item_offer"; words: string }
  | { intent: "end_offer"; later: boolean };

/** "stop the latte offer": the name comes first. */
const END_NAMED = /^(?:please )?(?:end|stop|cancel|remove|turn off) (?<rest>(?:the |our )?(?:\S+ ){1,6})(?:offer|discount|deal)$/;

/** The whole message is one offer request, or null. A question is never one. */
export function readOffer(text: string): OfferRead | null {
  if (/[?؟]/.test(text)) return null;
  const message = plain(text), padded = ` ${message} `;
  const end = (END.exec(message) ?? END_NAMED.exec(message))?.groups, sides = BUY_GET.exec(message)?.groups;
  if (ANOTHER.test(` ${end?.rest ?? sides?.get ?? ""} `.replace(PART_PRICE, " "))) return null;
  if (end) return { intent: "end_offer", later: LATER.test(padded) };
  if (sides) return { intent: "new_offer", offer: buyGetOf(padded, sides) };
  const discount = new RegExp(`(?<= )(?:${OFF})(?= )`).test(padded);
  if (!discount) return null;
  if (ORDER_OFF.some((pattern) => pattern.test(message))) return { intent: "new_offer", offer: { ...readOrderOff(text), kind: "order_off" } };
  if (BARE_OFF.test(message)) return { intent: "new_offer", offer: readOrderOff(text) };
  const item = ITEM_OFF.exec(message)?.groups?.item;
  return item ? { intent: "item_offer", words: item } : null;
}

/** The same two offers inside a longer message, or null when its words do not say "buy and get". */
export function readBuyGet(text: string): OfferDraft | null {
  const padded = ` ${plain(text)} `, sides = LOOSE_BUY_GET.exec(padded)?.groups;
  return sides ? buyGetOf(padded, sides) : null;
}

/** The words of such a message before "buy", after it, and after "get". */
export function sidesOf(message: string): { before: string; buy: string; get: string } | null {
  const found = LOOSE_BUY_GET.exec(message);
  return found && { before: message.slice(0, found.index), buy: found.groups!.buy!, get: found.groups!.get! };
}

export const hasConditions = (text: string) => CONDITIONS.test(` ${plain(text)} `);

/** The percent and the smallest order; a number that is not clearly one of them leaves the smallest order to be asked. */
export function readOrderOff(text: string): OfferDraft {
  const message = plain(text), percents = message.match(new RegExp(PERCENT, "g")) ?? [];
  const rest = message.replace(new RegExp(PERCENT, "g"), " "), numbers = rest.match(new RegExp(NUMBER, "g")) ?? [];
  const said = new RegExp(`(?:^| )(?:${MIN_WORD})(?: |$)`).test(rest);
  const pct = percents.length === 1 ? percentOf(numberOf(percents[0]!.replace("pct", "").trim())) : undefined;
  const min = !numbers.length && !said ? null : numbers.length === 1 && said ? onePriceMinor(String(numberOf(numbers[0]!))) ?? undefined : undefined;
  return { ...(pct ? { pct } : {}), ...(min === undefined ? {} : { minMinor: min }) };
}

const inRange = (value: number, most: number) => Number.isInteger(value) && value >= 1 && value <= most ? value : undefined;
const percentOf = (value: number) => inRange(value, MAX_ORDER_OFF_PCT);

/** A typed answer that is one number, as a word or digits: a percent or how many of an item. */
export function typedNumber(text: string, what: "percent" | "count"): number | undefined {
  const words = plain(text).replace(/pct/g, "").trim().split(/\s+/).filter((word) => Object.hasOwn(COUNTS, word) || /^\d/.test(word));
  if (words.length !== 1) return undefined;
  const value = COUNTS[words[0]!] ?? numberOf(words[0]!);
  return what === "percent" ? percentOf(value) : inRange(value, MAX_DEAL_UNITS);
}

function buyGetOf(message: string, sides: Record<string, string | undefined>): OfferDraft {
  // the bot gives the item free; a part of its price, or an offer with an end, is made in the app
  if (SAYS_OFF.test(message)) return { kind: "app", why: "other" };
  const given = ` ${sides.get} `.replace(FREE, "").replace(/\s+/g, " ").trim();
  const buy = sideOf(sides.buy!), get = NTH.test(given) ? { count: 1 } : sideOf(given);
  const same = !get.text || SAME.test(get.text);
  return { kind: "buy_get", buy, get: same ? { count: get.count } : get, ...(same ? { same } : {}) };
}

/** "2 كابتشينو": how many (absent when no number or several) and the words left for the item. */
function sideOf(words: string): OfferSide {
  const tokens = words.split(" "), isCount = (token: string) => Object.hasOwn(COUNTS, token) || new RegExp(`^${NUMBER}$`).test(token);
  const counts = tokens.filter(isCount), text = tokens.filter((token) => !isCount(token)).join(" ");
  const count = counts.length === 1 ? inRange(COUNTS[counts[0]!] ?? numberOf(counts[0]!), MAX_DEAL_UNITS) : undefined;
  return { ...(count ? { count } : {}), ...(text ? { text } : {}) };
}

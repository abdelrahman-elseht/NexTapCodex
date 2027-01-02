// Owns telling a wish for offer suggestions ("اقترح عليا عرض") from a message that already says its offer ("نعمل عرض خصم 10%
// على الأوردر"), which is made as said. Patterns only, pure. Excludes the questions about the offers there are
// (report-ask.ts) and the parts of an offer itself (offer-read.ts).
import { PERCENT, plain } from "./number-words";
import { hasConditions, readBuyGet } from "./offer-read";
import type { Intent } from "./questions";

// every pattern is of normalised letters (ا for أ إ, ي for ى, ه for ة)
const words = (source: string) => new RegExp(`(?<= )(?:${source})(?= )`);
const ASK = "(?:ال)?اقتراح(?:ات|اتك|ك)?|اقترح(?:لي|يلي|ي|وا|لنا)?|تقترح(?:لي|يلي|ي|وا|لنا)?|رشح(?:لي|يلي|لنا)?|ترشح(?:لي|يلي|لنا)?|[ات]نصح(?:ني|يني|نا|ي)?|suggest(?:ions?)?|recommend(?:ations?)?";
const IDEA = "فكره|افكار|ideas?";
const OFFER = "(?:لل|ال|ل|ب)?(?:عرض|عروض|اوفر|اوفرز|اوفرات|خصم|خصومات)|offers?|deals?|discounts?|promos?|promotions?";
const WHAT = "ب?ايه|اي|انهي|what|which", MAKE = "(?:نعمل|ننزل|اعمل|انزل|نقدم|اقدم)(?:ها|ه|هم|لهم)?|[تي](?:نفع|ناسب)(?:ني|نا|لي|لنا)?|should|can|could|suits?|fits?|works?(?= (?:for|best) )";
/** From the café's own figures, which is what the suggestions are made of. */
const SALES = "(?:ال)?مبيعات(?:ي|نا)?|(?:ال)?ارقام(?:ي|نا)?|(?:our |my |the )?sales";
const POLITE = "من|فضلك|لو|سمحت|يا|بوت|طب|طيب|كده|عندك|عندكم|عندكو|ممكن|علي|عليا|علينا|لي|ليا|لينا|لنا|عايز|عايزه|عاوز|عاوزه|عايزين|عاوزين|محتاج|محتاجه|محتاجين|هات|هاتلي|هاتلنا|قولي|قوللي|اديني|ادينا|في|هي|هو|اللي|شويه|بعض|حلو|حلوه|حلوين|كويس|كويسه|كويسين|جديد|جديده|مناسب|مناسبه|مناسبين|تاني|تانيه|كمان|بناء|حسب|اقدر|نقدر|انسب|احسن|افضل|دلوقتي"
  + "|you|please|me|us|we|i|to|a|an|some|any|new|good|other|more|for|the|our|my|of|do|have|give|make|run|create|want|need|would|like|based|on|from|is|are|that|best|now|works?";
const KNOWN = new RegExp(`^(?:${[ASK, IDEA, OFFER, WHAT, MAKE, SALES, POLITE].join("|")})$`);

const [asks, idea, offer, what, make] = [ASK, IDEA, OFFER, WHAT, MAKE].map(words) as [RegExp, RegExp, RegExp, RegExp, RegExp];
/** Not wanted, or the owner's own idea, which comes next. */
const NOT = words("مش|بلاش|بطل|وقف|\\S*تقترحش|عندي (?:اقتراح|فكره)|don t|stop|no|not|i have (?:an |some )?\\S+");
/** What is asked for is something other than an offer; the second only when no offer is named. */
const WORDING = words("(?:ال|لل|ل)?(?:اسم|اسامي|وصف|صوره|صور|اعلان|كلام)|names?|descriptions?|photos?|post"), OTHER = words("(?:ال|لل|ل)?(?:سعر|اسعار|صنف|اصناف|منيو)|prices?|items?|menu");
/** "let us make ... an offer", "offers ... we could make": a wish for suggestions only when nothing says which offer. */
const LOOSE = /(?<= )(?:(?:نعمل|ننزل)\S* (?:\S+ )*?\S*(?:عرض|عروض|اوفر)|\S*(?:عرض|عروض|اوفر)\S* (?:\S+ )*?(?:ممكن|نعمل|ننزل)|(?:what|which) (?:offer|deal|discount)s? (?:should|can|could))/;
const ON = new RegExp(`(?<= )(?:علي|ع|on) (?!(?:${[ASK, IDEA, OFFER, WHAT, MAKE, SALES, POLITE, "بعض"].join("|")}) )\\S`);

const padded = (text: string) => ` ${plain(text)} `;

/** The whole message asks for suggestions and every word of it is known, so nothing said with it is passed over: no model is needed. */
export function asksForIdeas(text: string): boolean {
  const message = padded(text);
  if (NOT.test(message) || !message.trim().split(" ").every((word) => KNOWN.test(word))) return false;
  return asks.test(message) || (offer.test(message) && (idea.test(message) || (what.test(message) && make.test(message))));
}

/** What a message that speaks of an offer not yet made wants. "ideas": suggestions; "offer": the one it says (its percent, item, days or
 *  hours); "maybe": an offer, and nothing of which. Null for any other message. */
export function offerWish(text: string): "ideas" | "offer" | "maybe" | null {
  if (asksForIdeas(text)) return "ideas";
  const message = padded(text), asked = asks.test(message) || (idea.test(message) && offer.test(message));
  if (!asked && !LOOSE.test(message)) return null;
  if (offer.test(message) && (new RegExp(PERCENT).test(message) || ON.test(message) || readBuyGet(text) || hasConditions(text))) return "offer";
  if (!asked) return "maybe";
  return NOT.test(message) || WORDING.test(message) || (!offer.test(message) && OTHER.test(message)) ? null : "ideas";
}

/** The model's "new offer" and "question about the offers" are close for such a message, so its words say which: suggestions are
 *  answered with the questions ("analytics"), and an offer that is said is made. */
export function intentByWish(intent: Intent, text: string): Intent {
  const wish = offerWish(text);
  return intent === "new_offer" && wish === "ideas" ? "analytics" : intent === "analytics" && wish === "offer" ? "new_offer" : intent;
}

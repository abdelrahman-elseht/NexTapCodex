// Owns reading a wish about the loyalty settings with patterns only, every number included: who gets a stamp in a group
// order, the stamps needed, a percent prize, the wait between two stamps and the smallest order, one or several in a
// message. A message about stamps whose every word is known needs no model; the loose reading is for a message the decision
// model already called loyalty. What is not clearly said is asked (loyalty.ts). Pure. Excludes the limits and any write.
import { COUNTS, MIN_WORD, NUMBER, PERCENT, numberOf, plain } from "./number-words";
import { westernDigits } from "./numbers";
import type { LoyaltyDraft, LoyaltyField } from "./session";

export type LoyaltyRead = { kind: "change"; wish: LoyaltyDraft } | { kind: "show" | "which" | "on_off" };

const MANY: Readonly<Record<string, number>> = { ...COUNTS, عشره: 10, عشر: 10, ten: 10, twelve: 12 };
const SEPARATOR = "zz";
const QUANTITY = `(?:${NUMBER}|${Object.keys(MANY).join("|")})`;
const STAMP = "(?:لل|[بل])?(?:ال)?(?:ختم|ختما|ختمه|اختام|ختمات|ختوم|ستامب|ستامبس|ستامبات|استامب|استامبات|نقطه|نقط|stamps?|points?)";
const LOYALTY = "(?:لل|[بل])?(?:ال)?(?:لويالتي|لوياليتي|ولاء|loyalty)";
const ORDER = "(?:لل|[بل])?(?:ال)?(?:اوردر|اوردرات|طلب|طلبات|طلبيه|فاتوره|حساب|orders?|bill)";
const MONEY = "(?:جنيه|جنيها|ج|egp|le|pounds?)";
const OFF = "(?:ب|ال)?(?:خصم|تخفيض|ديسكاونت)|discount|off";
const PRIZE = "(?:ال|لل|ب)?(?:هديه|جايزه|مكافاه)|prize|reward|gift";
const NO = "(?:من غير|منغير|بدون|بلاش|شيل|الغي|no|without|remove)";
const ONLY = "(?:بس|فقط|لوحده|only|just|alone)";
const MINUTES: ReadonlyArray<[RegExp, number]> = [[/دقي?ق|دقايق|min/, 1], [/ساع|hour|hr/, 60], [/يوم|ايام|day/, 1440], [/اسبوع|اسابيع|week/, 10_080]];
const UNIT = "(?:ال)?(?:دقيقه|دقايق|ساعه|ساعات|يوم|ايام|اسبوع|اسابيع)|minutes?|mins?|hours?|hrs?|days?|weeks?";
const DURATION = `(?:(?:نص|ربع|half an|half a) (?:ساعه|يوم|hour|day)|(?:${QUANTITY} )?(?:${UNIT})(?: واحده?)?(?: و ?نص)?|دقيقتين|ساعتين|يومين|اسبوعين)`;
const SPACE = "(?:ال)?(?:وقت|انتظار|فاصل|مده|فرق)|gap|wait(?:ing)?(?: time)?|time|cooldown";
const LINK = "(?:(?:يبقي|تبقي|يكون|تكون|يبقوا|خليه|خليها|هو|هي|ل|ب|علي الاقل|is|be|to|of|at least|a|an) )*";
const BETWEEN = `(?:ما ?)?بين (?:كل )?(?:${STAMP}|(?:ال)?ختمين)(?: و ?(?:ال)?(?:تاني|تانيه|${STAMP}|اللي بعده))?|between (?:(?:each|every|the|two|2|one) )*${STAMP}(?: and (?:the )?(?:next|another|other)(?: one)?)?`;
const AT_LEAST = "علي الاقل|او اكتر|واكتر|فما فوق|وفوق|كحد ادني|حد ادني|or more|and (?:up|above|more)|at least|minimum";
const ORDERER = `(?:اللي|للي) (?:طلب|بيطلب|طالب|(?:عمل|بيعمل|بعت|بيبعت) ${ORDER})|(?:ل|لل)?صاحب ${ORDER}|(?:for |to )?(?:the )?(?:one|person|guest|customer) (?:who|that) (?:orders?|ordered|placed (?:it|the order))|(?:for |to )?whoever (?:orders?|ordered)`;
const GROUP = "(?:ال)?(?:جروب|طلب|اوردر|ترابيزه|شله)";
const FRIENDS = `(?:لل|[بل])?(?:ال)?(?:صحاب|اصحاب|صحابه|اصحابه|صحابهم|اصحابهم|فريندز|شله)|(?:كل|لكل) (?:واحد|حد) (?:في|علي|ع) ${GROUP}|(?:ل|لل)?(?:ال)?جروب كله|(?:for |to )?(?:(?:the|their|his|her|all) )*friends|(?:for |to )?(?:everyone|everybody|each (?:one|person|guest)) (?:in|on|at) (?:the )?(?:group|order|table)|(?:for |to )?the whole group`;
const EVERYONE = "لكل واحد|كل واحد|للكل|الكل|(?:for |to )?(?:everyone|everybody)";
const NOT = "(?:مش|not)";

/** A pattern of whole words, with an "and" before it allowed. */
const words = (source: string, flags = "") => new RegExp(`(?<= )(?:و ?|and )?(?:${source})(?= )`, flags);
const OLD_VALUE = words(`(?:بدل|instead of) (?:${DURATION}|${QUANTITY}(?: (?:${STAMP}|${MONEY}|pct))?)|(?:من|from) ${QUANTITY}(?= (?:ل|الي|to) )`, "g");
const PERCENT_PRIZE = words(`(?:(?:${PRIZE}) ${LINK})?(?:(?:a )?(?:${OFF}) )?(?<pct>${PERCENT})(?: (?:${OFF}))?(?: (?:(?:علي|ع|on|off|from) )?(?:(?:the|his|their|whole|entire|total|next|an|any|كل|اجمالي|اي) )*${ORDER}(?: (?:كله|كلها|الجاي|اللي بعده))?)?`);
const MONEY_PRIZE = words(`(?:${OFF}) ${NUMBER} ${MONEY}|${NUMBER} ${MONEY} (?:${OFF})`);
/** Right after a percent: an item, a smallest order or a cap of the prize itself, none of which is set from here. */
const PRIZE_CONDITION = new RegExp(`^ (?:(?:علي|ع|on|off) |(?:(?:لو|اذا|لما|if|when) )?(?:فوق|اكتر من|ب?حد (?:ادني|اقصي)|over|above|more than|at least|up to|max)(?= ))`);
const NO_GAP = words(`${NO} (?:(?:اي|any|a) )?(?:${SPACE})(?: (?:${BETWEEN}))?`);
const GAPS = [
  words(`(?:(?:${SPACE}) )?${LINK}(?<time>${DURATION}) ${LINK}(?:(?:${SPACE}) )?(?:${BETWEEN})`),
  words(`(?:(?:${SPACE}) )?(?:${BETWEEN}) ${LINK}(?<time>${DURATION})`),
  words(`(?:(?<many>${QUANTITY}) )?${STAMP} (?:(?<after>واحد|1) )?(?:${ONLY} )?(?:كل|لكل|في|per|a|each|every) (?<time>${DURATION})`),
  words(`(?:${SPACE}|يستني|waits?) ${LINK}(?:for )?(?<time>${DURATION})(?: (?:قبل|before) (?:(?:the|a) )?(?:(?:next|another) )?${STAMP}(?: (?:ال)?تاني)?)?`),
];
const NO_MINIMUM = words(`${NO} (?:(?:اي|any|a|the) )?(?:(?:ال)?حد (?:ال)?ادني|اقل (?:طلب|اوردر)|minimum|smallest)(?: (?:${ORDER}|${STAMP}|for))*|(?:علي )?(?:اي|any) ${ORDER}(?: (?:ياخد|gets?|earns?|a))* ${STAMP}|${STAMP} (?:(?:علي|ع|for|on) )?(?:اي|any) ${ORDER}`);
const AMOUNT = `(?<amount>${NUMBER})(?= )(?! (?:${STAMP}|${UNIT}|pct) )(?: ${MONEY})?`;
const MINIMUMS = [
  words(`(?:(?:لو|اذا|لما|if|when) )?(?:(?:the|an) )?(?:${ORDER} ${LINK})?(?:ال)?(?:${MIN_WORD}|smallest)(?: (?:${ORDER}|${STAMP}|ياخد|for|of|a|an|is|to|ب|ل|يبقي|يكون|قيمه))* ${AMOUNT}(?: (?:${AT_LEAST}))?`),
  words(`${ORDER} ${LINK}${AMOUNT} (?:${AT_LEAST})`),
];
const TWO_COUNTS = words(`${QUANTITY} (?:او|or) ${QUANTITY} ${STAMP}|${STAMP} ${LINK}${NUMBER} (?:او|or) ${NUMBER}`);
/** A guest who "gets 2 stamps" is not a card of 2 stamps. */
const COUNT = words(`(?<!(?:ياخد|ياخدوا|ادي|اديهم|اديله|زود|give|gets?|gives|earns?|add) )(?<count>${QUANTITY}) ${STAMP}|${STAMP} (?:(?:المطلوبه|المطلوب|needed|required|for a prize|for a gift) )*${LINK}(?<number>${NUMBER})(?= )(?! (?:${MONEY}|${UNIT}|pct) )`, "g");
const NOT_JUST = words(`${NOT} (?:(?<before>${ONLY}) )?(?:${STAMP} )?(?:${ORDERER})(?: (?<after>${ONLY}))?`);
const NO_FRIENDS = words(`(?:${NO}|${NOT}|وقف|stop) (?:(?:اي|any) )?(?:${STAMP} )?(?:${FRIENDS})`);
const JUST_ORDERER = words(`${ONLY} (?:${ORDERER})|(?:${ORDERER}) ${ONLY}`);
const SWITCH = new RegExp(`^ (?:(?:من فضلك|لو سمحت|عايز|عايزه|please) )*(?:(?:وقف|اوقف|اقفل|قفل|الغي|شغل|افتح|ابدا|turn on|turn off|stop|start|enable|disable|cancel|pause) (?:(?:the|our|my|نظام|برنامج|كل) )*(?:${LOYALTY}|${STAMP})(?: (?:program|programme|stamps|card|دلوقتي|خالص))*|turn (?:(?:the|our|my) )*(?:${LOYALTY}|stamps) (?:on|off)) $`);
const ABOUT_WORDS = `${STAMP}|${LOYALTY}`;
const ABOUT = words(ABOUT_WORDS);
const NAMED: ReadonlyArray<[LoyaltyField, RegExp]> = [["prize", words(PRIZE)], ["gap", words(`${BETWEEN}|${SPACE}`)], ["minimum", words(`(?:ال)?(?:${MIN_WORD})`)], ["friends", words(FRIENDS)], ["stamps", words(`(?:ال)?عدد ${STAMP}|number of ${STAMP}|${STAMP} needed`)]];
const REQUEST = words("خلي|خليه|خليها|خلينا|تخلي|تخليها|غير|عايز|عايزه|عاوز|عاوزه|اعمل|ادي|زود|قلل|ممكن|make|set|change|give|want|can|could");
const EDIT = words("غير|اغير|تغيير|عدل|اعدل|تعديل|change|edit|update");

/** Words that add nothing to a wish; with the ones read above they are all a message may say to need no model. */
const PLAIN_WORDS = new Set(`zz و ال ل ب من في علي ع من فضلك لو سمحت عايز عايزه عاوز عاوزه خلي خليه خليها خلينا اعمل اعملي اعمللي نعمل غير غيرلي غيري نغير اغير تغيير عدل عدلي اعدل تعديل ممكن
  ادي ياخد ياخدوا ياخدو تاخد يبقي تبقي يبقوا يكون تكون بقي يجمع يجمعوا اجمع تجمع جمع يكمل كمل يوصل بعد كل لكل كمان برضو ايضا بس لازم محتاج علشان عشان لما اذا كده تمام عدد المطلوبه المطلوب
  كارت الكارت كروت الكروت برنامج البرنامج نظام هديه الهديه للهديه جايزه الجايزه مكافاه المكافاه هديته العميل عميل الزبون زبون العملاء الزباين اللي نفس قيمه
  please make set change update edit let want would like can could you we i to the a an of for on with and then is are be it so that should must need needs needed required get gets have has collect collects collecting after every each
  guest guests customer customers card program programme reward prize gift they them their our my also too as well number when if`.split(/\s+/));
const QUESTION_WORDS = new Set("ايه ايش كام هو هي هل اعدادات الاعدادات ضبط قواعد وريني ورينا قولي قوللي اعرف عندنا عندي بتاعنا بتاعي عامله عامل دلوقتي حاليا show what whats s how many much does do settings rules tell me see now current".split(" "));

/** What goes with a wish only: alone ("رجع الختم") they ask for something else. */
const WISH_WORDS = new Set([...PLAIN_WORDS, ..."رجع رجعي تخلي تخليها تكفي له ليه ليهم give giving back".split(" ")]);
const QUESTIONS = new Set([...PLAIN_WORDS, ...QUESTION_WORDS]);
const DENIED = words("مش|مو|بلاش|not|don t|dont|never");

/** The message as plain words between spaces: numbers apart from letters, and "zz" where a comma or a line ended. */
const messageOf = (text: string) => ` ${plain(westernDigits(text).replace(/(?<!\d)[,+]|[,+](?!\d)|[;؛\n]|\.(?!\d)/g, ` ${SEPARATOR} `))
  .replace(/(?<=[^\d\s])(?<!\dd)(?=\d)/g, " ").replace(/(?<=\d)(?=[^\d\s])(?!d\d)/g, " ")} `;
const quantityOf = (token: string) => MANY[token] ?? numberOf(token);

function minutesOf(duration: string): number {
  const unit = MINUTES.find(([pattern]) => pattern.test(duration))![1];
  const first = duration.split(" ")[0]!, part = /^(?:نص|half)$/.test(first) ? 0.5 : first === "ربع" ? 0.25 : undefined;
  const count = part ?? (/تين$|يومين|اسبوعين/.test(duration) ? 2 : Object.hasOwn(MANY, first) || /^\d/.test(first) ? quantityOf(first) : 1);
  return Math.round((count + (/ و ?نص$/.test(duration) ? 0.5 : 0)) * unit);
}

/** Every wish the patterns find, and the words left over. */
function find(text: string): { message: string; wish: LoyaltyDraft; rest: string } {
  const message = messageOf(text), wish: LoyaltyDraft = {}, ask = new Set<LoyaltyField>();
  let rest = message.replace(OLD_VALUE, "").replace(/ +/g, " ");
  const take = (pattern: RegExp) => {
    const match = pattern.exec(rest);
    if (match) rest = `${rest.slice(0, match.index)}${SEPARATOR}${rest.slice(match.index + match[0].length)}`;
    return match;
  };
  const percent = PERCENT_PRIZE.exec(rest);
  if (percent && PRIZE_CONDITION.test(rest.slice(percent.index + percent[0].length)) || MONEY_PRIZE.test(rest)) {
    wish.prizeInApp = true;
    if (!take(MONEY_PRIZE)) take(new RegExp(`${PERCENT_PRIZE.source}(?: (?!zz|و|بعد |after )\\S+)*`));
  } else if (take(PERCENT_PRIZE)) {
    wish.prize = numberOf(percent!.groups!.pct!.replace("pct", "").trim());
    if (take(PERCENT_PRIZE)) { delete wish.prize; ask.add("prize"); }
  }
  if (take(NO_GAP)) wish.gap = 0;
  for (const pattern of GAPS) {
    const gap = take(pattern)?.groups;
    if (!gap) continue;
    const minutes = minutesOf(gap.time!);
    // "two stamps a day" has no setting of its own
    if ((gap.many && quantityOf(gap.many) !== 1) || (wish.gap !== undefined && wish.gap !== minutes)) ask.add("gap"); else wish.gap = minutes;
  }
  if (take(NO_MINIMUM)) wish.minimum = 0;
  for (const pattern of MINIMUMS) {
    const amount = take(pattern)?.groups?.amount;
    if (amount === undefined) continue;
    const minor = Math.round(numberOf(amount) * 100);
    if (wish.minimum !== undefined && wish.minimum !== minor) ask.add("minimum"); else wish.minimum = minor;
  }
  if (take(TWO_COUNTS)) ask.add("stamps");
  const counts = new Set<number>();
  rest = rest.replace(COUNT, (match, ...args) => {
    const groups = args.at(-1) as Record<string, string | undefined>, count = quantityOf((groups.count ?? groups.number)!);
    // "a stamp", "one stamp" is a stamp, not a card of one
    if (groups.count && count === 1) return match;
    counts.add(count);
    return SEPARATOR;
  });
  if (counts.size === 1) wish.stamps = [...counts][0]!; else if (counts.size) ask.add("stamps");
  rest = readFriends(rest, wish, ask);
  for (const field of ask) delete wish[field];
  return { message, rest, wish: { ...wish, ...(ask.size ? { ask: [...ask] } : {}) } };
}

function readFriends(message: string, wish: LoyaltyDraft, ask: Set<LoyaltyField>): string {
  let rest = message;
  const take = (source: RegExp) => { const match = source.exec(rest); if (match) rest = rest.replace(source, SEPARATOR); return match; };
  const notJust = take(NOT_JUST), no = [take(NO_FRIENDS), take(JUST_ORDERER)].some(Boolean);
  const yes = Boolean(take(words(FRIENDS))) || Boolean(notJust && take(words(EVERYONE)));
  const clear = notJust && (notJust.groups!.before || notJust.groups!.after || yes);
  if (!notJust && !no && !yes) return message;
  // "for the friends, not the one who ordered" and the like: no such setting
  if ((no && (yes || notJust)) || (notJust && !clear)) ask.add("friends"); else wish.friends = no ? "owner" : "members";
  return rest;
}

/** The prize is called something the bot does not know: an item, or words for the counter. */
function namesPrize(rest: string): boolean {
  const beside = words(`(?:(?<before>\\S+) )?(?:${PRIZE}) ${LINK}(?<after>\\S+)?`).exec(rest)?.groups;
  return /(?<= )(?:free|مجاني|مجانيه|مجانا|ببلاش)(?= )/.test(rest) || [beside?.before, beside?.after].some((word) => word && unknown(word, PLAIN_WORDS));
}

const isEmpty = (wish: LoyaltyDraft) => !Object.keys(wish).length;
const unknown = (rest: string, known: ReadonlySet<string>) => rest.trim().split(/\s+/).some((word) => word && !known.has(word) && !(word.startsWith("و") && known.has(word.slice(1))));

/** What the whole message wants of the loyalty settings, or null: no word of stamps or loyalty in it, or a word not known here. */
export function readLoyalty(text: string): LoyaltyRead | null {
  const { message, rest, wish } = find(text);
  if (!ABOUT.test(message)) return null;
  if (SWITCH.test(message)) return { kind: "on_off" };
  const left = rest.replace(words(ABOUT_WORDS, "g"), " ");
  const asks = /[?؟]/.test(text) && !REQUEST.test(message);
  if (!asks && !isEmpty(wish)) return unknown(left, WISH_WORDS) ? null : { kind: "change", wish };
  if (unknown(left, QUESTIONS)) return null;
  if (!EDIT.test(message)) return { kind: "show" };
  const named = NAMED.find(([, pattern]) => pattern.test(message))?.[0];
  return named ? { kind: "change", wish: { ask: [named] } } : { kind: "which" };
}

/** The wishes inside any message, for one already known to be about loyalty. `partly`: a number in it was not understood. */
export function looseLoyalty(text: string): LoyaltyDraft {
  const { rest, wish: found } = find(text);
  // "I don't want 5 stamps" says what is meant, not the value: it is asked
  const wish: LoyaltyDraft = !isEmpty(found) && DENIED.test(rest) ? { ask: NAMED.map(([field]) => field).filter((field) => found[field] !== undefined || found.ask?.includes(field)) } : found;
  return { ...wish, ...(wish.prize === undefined && namesPrize(rest) ? { prizeInApp: true } : {}), ...(/\d/.test(rest) ? { partly: true } : {}) };
}

/** Several loyalty wishes in one message, which the intent question can call "more than one request". */
export function isLoyaltyWish(text: string): boolean {
  const { message, wish } = find(text);
  return ABOUT.test(message) && !isEmpty(wish);
}

/** A typed answer to the one field that was asked: a whole wish of it, a bare number, or a time alone. Undefined when it says neither. */
export function typedField(text: string, field: LoyaltyField): LoyaltyDraft[LoyaltyField] | undefined {
  const { message, wish } = find(text);
  if (wish[field] !== undefined) return wish[field];
  if (field === "gap") {
    const time = words(`(?<time>${DURATION})`).exec(message)?.groups?.time;
    return time ? minutesOf(time) : undefined;
  }
  const numbers = message.trim().split(" ").filter((word) => Object.hasOwn(MANY, word) || /^\d/.test(word));
  if (field === "friends" || numbers.length !== 1) return undefined;
  const value = quantityOf(numbers[0]!);
  return field === "minimum" ? Math.round(value * 100) : value;
}

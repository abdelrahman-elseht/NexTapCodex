// Owns the words of an offer on one item or a meal with a start and an end (timed-offers.ts, timed-offer-check.ts, timed-offer-write.ts), in
// Egyptian Arabic. Excludes the numbers in them, which code works out.
import { clock, reportText } from "./texts";

export const WEEK_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
/** A checkout offer that takes a percent off one item, in the one line every list of offers uses (offer-words.ts). */
export const itemOffLine = (percent: number, item: string) => `خصم ${percent}% على ${item}`;
const listed = (names: readonly string[]) => names.join("، ");

export const timedOfferText = {
  money: reportText.money,
  /** A price after one already said with its currency. */
  bare: (minor: number) => (minor / 100).toLocaleString("en-US", { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 }),

  meal: (items: readonly string[], title?: string) => title ? `${title} (${items.join(" + ")})` : items.join(" + "),
  items: listed,
  at: (price: string, before?: string) => `بـ ${price}${before ? ` بدل ${before}` : ""}`,
  percentAside: (percent: number) => `(خصم ${percent}%)`,
  percent: (percent: number, each: boolean) => `خصم ${percent}%${each ? " على كل صنف" : ""}`,
  amount: (amount: string, each: boolean) => `خصم ${amount}${each ? " على كل صنف" : ""}`,
  noDrop: "(سعره دلوقتي مش أعلى من كده، فالعرض مش بينزّل حاجة)",
  /** `day` is YYYY-MM-DD on the café's clock; the year only when the date alone could be read as another one. */
  moment: (day: string, minute: number, withYear: boolean) => `${WEEK_DAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]} ${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}${withYear ? `/${day.slice(0, 4)}` : ""} الساعة ${clock(minute)}`,
  from: (moment: string) => `من ${moment}`,
  until: (moment: string) => `لحد ${moment}`,

  refused: {
    not_in_plan: "العروض مش ضمن باقتك.",
    not_published: "صفحتك لسه متنشرتش. انشرها من التطبيق الأول، وبعدين نعمل العرض.",
    no_items: "العرض محتاج صنف واحد على الأقل.",
    too_many_items: (most: number) => `العرض ياخد لحد ${most} صنف.`,
    same_item_twice: "الوجبة هنا ياخد فيها كل صنف مرة واحدة. لو عايز اتنين من نفس الصنف، اعمله صنف في المنيو من التطبيق.",
    bad_percent: "الخصم لازم يبقى رقم صحيح من 1 لـ 90 في المية.",
    bad_price: "اكتب سعر أكبر من صفر.",
    meal_needs_price: "عرض على أكتر من صنف بيبقى وجبة بسعر واحد، فاكتب سعر الوجبة.",
    not_shown: (names: readonly string[]) => `مش ظاهر للزباين في المنيو: ${listed(names)}. أظهره وانشر المنيو الأول.`,
    no_price: (names: readonly string[]) => `مالوش سعر في المنيو: ${listed(names)}. حط السعر وانشر المنيو الأول.`,
    price_waiting: (name: string, draft: string, live: string) => `سعر ${name} اتغيّر لـ ${draft} ولسه متنشرش، والزباين شايفين ${live}. انشر المنيو الأول علشان العرض يتحسب صح.`,
    not_lower: (name: string, price: string) => `سعر العرض لازم يبقى أقل من سعر ${name} دلوقتي (${price}).`,
    meal_not_lower: (sum: string) => `سعر الوجبة لازم يبقى أقل من مجموع أسعار أصنافها (${sum}).`,
    bad_time: "مواعيد العرض مش مفهومة. اكتبها تاني.",
    ended: "الوقت ده عدّى. اختار نهاية لسه جاية.",
    ends_before_start: "العرض لازم يخلص بعد ما يبدأ.",
    overlap: (other: string) => `فيه عرض تاني في نفس الوقت: ${other}. وقّفه الأول أو اختار وقت تاني.`,
    too_many_choices: "أصناف الوجبة دي فيها اختيارات إجبارية أكتر من اللي الطلب يشيله. شيل صنف منها.",
  },
  warned: {
    choices: (names: readonly string[]) => `العرض على السعر الأساسي بس. الأحجام والاختيارات اللي ليها سعر في ${listed(names)} بتزود فرقها زي ما هي.`,
    checkout: (offers: readonly string[]) => `خد بالك، فيه كمان عرض على الطلب ممكن يتحسب معاه: ${offers.join("، ")}`,
  },

  made: (line: string) => `تمام، عملت العرض: ${line}.`,
  ended: (line: string) => `تمام، وقفت العرض: ${line}.`,
  undoneMake: (line: string) => `رجّعت اللي فات، والعرض ده وقف: ${line}.`,
  undoneEnd: (line: string) => `رجّعت اللي فات، والعرض ده رجع بنفس سعره وميعاد نهايته: ${line}.`,
  over: "العرض ده مش شغال دلوقتي.",
  timeOver: "وقت العرض خلص، فمش هينفع يرجع. اعمل عرض جديد.",
  overlaps: "فيه عرض تاني على نفس الصنف في نفس الوقت، فمعملتش حاجة.",
  itemsGone: "صنف من العرض مبقاش في المنيو، فمعملتش حاجة.",
  changedMeanwhile: "العرض أو الأسعار اتغيّرت بعد ما سألتك، فمعملتش حاجة. راجعه تاني.",
  changedSince: "العرض أو الأسعار اتغيّرت بعد كده، فمش هرجّعه من غير ما تشوفه. غيّره من التطبيق.",
} as const;

/** The questions and answers of the conversation (timed-offer-chat.ts, timed-offer-confirm.ts, offer-end.ts). */
export const timedAskText = {
  whichItem: "العرض على أنهي صنف؟ اختار أو اكتب اسمه.",
  whichMeant: (said: string) => `«${said}» أنهي صنف في المنيو؟ اختار أو اكتب اسمه.`,
  value: "الخصم كام في المية، أو السعر الجديد كام؟ اختار أو اكتب، زي \"20%\" أو \"40 جنيه\".",
  mealPrice: "الوجبة كلها بكام؟ اكتب السعر.",
  percentOrPrice: (number: number) => `${number} في المية خصم، ولا السعر الجديد؟`,
  asPercent: (percent: number) => `خصم ${percent}%`,
  asPrice: (price: string) => `السعر ${price}`,
  end: "العرض ده لحد إمتى؟ اختار أو اكتب آخر يوم، زي \"لحد 30/1\".",
  ends: { day: "النهارده بس", firstDay: "أول يوم بس", week: "أسبوع", month: "شهر" },
  oneMeal: (items: readonly string[], price: string) => `تقصد ${items.join(" + ")} مع بعض وجبة واحدة بـ ${price}؟\nلو عايز تغيّر سعر كل صنف، قول لأ وابعت كل صنف لوحده.`,
  otherPrice: (item: string, now: string, said: string) => `سعر ${item} دلوقتي ${now} مش ${said}. أكمّل العرض على السعر ده؟`,
  otherSum: (now: string, said: string) => `مجموع أسعار الأصناف دي دلوقتي ${now} مش ${said}. أكمّل العرض على كده؟`,
  /** `instead`: the percent nearest to that price, and what the item then costs. */
  priceRepeats: (instead?: { percent: number; price: string }) => `سعر جديد بينفع لفترة واحدة متواصلة، مش لأيام أو ساعات بتتكرر. اللي بيتكرر من هنا هو الخصم بالنسبة${instead ? `: خصم ${instead.percent}% يعني ${instead.price}. أعمله كده؟` : "، زي \"20%\". اكتب النسبة."}\nلو عايز حاجة تانية، اعملها من التطبيق.`,
  mealRepeats: "الوجبة بسعر واحد بتشتغل من هنا لفترة واحدة متواصلة، مش لأيام أو ساعات بتتكرر. ابعتها تاني بآخر يوم بس، زي \"لحد الجمعة\"، أو اعملها من التطبيق.",
  count: "الوجبة من هنا بتاخد كل صنف مرة واحدة، فالعدد ده مش هيتحسب. اعملها من التطبيق، أو ابعت الأصناف تاني من غير عدد.",
  amount: "الخصم على صنف من هنا بيبقى بالنسبة أو بالسعر الجديد. ابعته تاني زي \"خصم 20% على الكابتشينو\" أو \"الكابتشينو بـ 40 بدل 50\".",
  oneByOne: "ابعت كل عرض لوحده.",
  unread: (words: string) => `مفهمتش «${words}» في العرض ده، فمعملتش حاجة. ابعته تاني بالصنف والخصم أو السعر والمدة بس، ولو ده شرط في العرض، اعمله من التطبيق.`,

  confirm: (offer: string) => `عرض جديد:\n${offer}`,
  inCart: "الزبون بيشوف الخصم ده في السلة، مش على سعر الصنف في المنيو.",
  onChoices: "وبيتحسب كمان على فرق سعر الأحجام والاختيارات.",
  itemOfferToo: (offers: readonly string[]) => `خد بالك، فيه كمان عرض على الصنف نفسه، والخصمين هيتحسبوا فوق بعض: ${offers.join("، و")}`,
  priceNow: (after: string, before: string) => `يعني بـ ${after} بدل ${before}.`,

  noneOn: (items: readonly string[]) => `مفيش عرض على ${items.join("، ")}. أوقف عرض تاني من دول؟`,
  noneOnAny: (items: readonly string[]) => `مفيش عرض على ${items.join("، ")}.`,
} as const;

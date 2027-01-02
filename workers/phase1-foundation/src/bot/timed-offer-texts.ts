// Owns the words of an offer on one item or a meal with a start and an end (timed-offers.ts, timed-offer-check.ts, timed-offer-write.ts), in
// Egyptian Arabic. Excludes the numbers in them, which code works out, and the questions of the conversation.
import { clock, reportText } from "./texts";

const WEEK_DAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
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
  undoneMake: "رجّعت اللي فات: العرض وقف.",
  undoneEnd: "رجّعت اللي فات: العرض رجع بنفس سعره وميعاد نهايته.",
  over: "العرض ده مش شغال دلوقتي.",
  timeOver: "وقت العرض خلص، فمش هينفع يرجع. اعمل عرض جديد.",
  overlaps: "فيه عرض تاني على نفس الصنف في نفس الوقت، فمعملتش حاجة.",
  itemsGone: "صنف من العرض مبقاش في المنيو، فمعملتش حاجة.",
  changedMeanwhile: "العرض أو الأسعار اتغيّرت بعد ما سألتك، فمعملتش حاجة. راجعه تاني.",
  changedSince: "العرض أو الأسعار اتغيّرت بعد كده، فمش هرجّعه من غير ما تشوفه. غيّره من التطبيق.",
} as const;

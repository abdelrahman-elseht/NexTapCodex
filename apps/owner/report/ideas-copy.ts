// Owns the words of the report page's ready-made suggestions: an order in one sentence, why it follows (always with the time it
// was counted over, as it is longer than the day shown), and the button. Figures come from ideas.ts.
import { arCount, enCount } from "@/apps/shared/plural";
import { dayNames, type Locale } from "../order-history/sales-copy";
import { stop } from "./copy";

const en = {
  title: "Suggestion", seeLost: "See the suggestion in Lost",
  addPhone: "Add the second phone", prepare: "Prepare the offer", create: "Create an offer", openItem: "Open the item", message: "Message them", seeOrders: "See these orders", changeOffer: "Change the offer", seeItems: "See these items",
  secondPhone: (when: string) => `A second phone ${when}`, anyPhone: "A second phone for orders",
  twoPhones: (when: string) => `Take orders on two phones ${when}.`,
  waiting: (n: number, worth: string, then: number) => `In the last 30 days, nobody answered ${enCount(n, "order")}${worth ? `, worth ${worth}` : ""}.${then ? ` ${then} of them came at this time.` : ""}`,
  review: "Look at the orders nobody answered, and call those customers.",
  slow: (minutes: number, n: number, worth: string) => `In the last 30 days, orders at this time usually waited ${enCount(minutes, "minute")}, and customers cancelled ${enCount(n, "order")}${worth ? `, worth ${worth}` : ""}.`,
  quiet: (day: number, when: string) => `Try an offer on ${dayNames.en.long[day]}s ${when} only.`,
  quietWhy: (worth: string) => `In the last 4 weeks, this time sold about ${worth} a month less than on other days. Check the result after two weeks.`,
  combo: (item: string, partner: string) => `Offer ${item} and ${partner} together.`,
  comboWhy: (n: number, item: string, partner: string, worth: string) => `In the last 30 days, ${enCount(n, "order")} had only ${item}. If 1 in 10 of them added ${partner}, you would sell about ${worth} more.`,
  falling: (item: string) => `Check the price and photo of ${item}.`,
  price: (step: string) => `${step} for 4 weeks.`,
  priceWhy: (worth: string) => `If you sell as many as in the last 30 days, that is about ${worth} more a month. If it sells less, change the price back.`,
  stopped: (n: number) => `Send a short message to ${enCount(n, "regular customer")} who stopped ordering.`,
  stoppedWhy: (worth: string) => `They used to order often in the last 45 days${worth ? `, for about ${worth} a month` : ""}.`,
  once: (n: number) => `Invite ${enCount(n, "person", "people")} who ordered only once to come back.`,
  offer: (name: string) => `Change the words or the price of ${name ? `“${name}”` : "this offer"}, or stop it.`,
  unsold: "Add a photo to the items that do not sell, or hide them.",
};
const ar: typeof en = {
  title: "اقتراح", seeLost: "شاهد الاقتراح في الضائعة",
  addPhone: "أضف الهاتف الثاني", prepare: "جهّز العرض", create: "أنشئ عرضًا", openItem: "افتح الصنف", message: "أرسل لهم رسالة", seeOrders: "شاهد هذه الطلبات", changeOffer: "عدّل العرض", seeItems: "شاهد هذه الأصناف",
  secondPhone: (when) => `هاتف ثانٍ ${when}`, anyPhone: "هاتف ثانٍ للطلبات",
  twoPhones: (when) => `استقبل الطلبات على هاتفين ${when}.`,
  waiting: (n, worth, then) => stop(`في آخر 30 يومًا، ${arCount(n, ["طلب واحد لم يرد عليه أحد", "طلبان لم يرد عليهما أحد", "طلبات لم يرد عليها أحد", "طلبًا لم يرد عليها أحد"])}${worth ? `، ${n === 1 ? "قيمته" : n === 2 ? "قيمتهما" : "قيمتها"} ${worth}` : ""}.`)
    + (then ? ` وصل ${then} منها في هذا الوقت.` : ""),
  review: "راجع الطلبات التي لم يرد عليها أحد، واتصل بأصحابها.",
  slow: (minutes, n, worth) => stop(`في آخر 30 يومًا، انتظرت الطلبات في هذا الوقت ${arCount(minutes, ["دقيقة واحدة", "دقيقتين", "دقائق", "دقيقة"])} عادةً، وألغى العملاء ${arCount(n, ["طلبًا واحدًا", "طلبين", "طلبات", "طلبًا"])}${worth ? `، ${n === 1 ? "قيمته" : n === 2 ? "قيمتهما" : "قيمتها"} ${worth}` : ""}.`),
  quiet: (day, when) => `جرّب عرضًا يوم ${dayNames.ar.long[day]} ${when} فقط.`,
  quietWhy: (worth) => `في آخر 4 أسابيع، بعت في هذا الوقت أقل من باقي الأيام بحوالي ${worth} في الشهر. راجع النتيجة بعد أسبوعين.`,
  combo: (item, partner) => `اعرض ${item} مع ${partner}.`,
  comboWhy: (n, item, partner, worth) => stop(`في آخر 30 يومًا، ${arCount(n, ["طلب واحد فيه", "طلبان فيهما", "طلبات فيها", "طلبًا فيها"])} ${item} فقط. لو أضاف 1 من كل 10 منهم ${partner}، تزيد مبيعاتك حوالي ${worth}.`),
  falling: (item) => `راجع سعر ${item} وصورته.`,
  price: (step) => `جرّب ${step} لمدة 4 أسابيع.`,
  priceWhy: (worth) => `إذا بعت مثل آخر 30 يومًا، تزيد مبيعاتك حوالي ${worth} في الشهر. وإذا قلّ البيع، أعد السعر كما كان.`,
  stopped: (n) => `أرسل رسالة قصيرة إلى ${arCount(n, ["عميل دائم واحد توقف", "عميلين دائمين توقفا", "عملاء دائمين توقفوا", "عميلًا دائمًا توقفوا"])} عن الطلب.`,
  stoppedWhy: (worth) => `كانت طلباتهم متكررة في آخر 45 يومًا${worth ? `، بحوالي ${worth} في الشهر` : ""}.`,
  once: (n) => `ادعُ ${arCount(n, ["شخصًا واحدًا طلب", "شخصين طلبا", "أشخاص طلبوا", "شخصًا طلبوا"])} مرة واحدة إلى العودة.`,
  offer: (name) => `غيّر كلمات ${name ? `عرض «${name}»` : "هذا العرض"} أو سعره، أو أوقفه.`,
  unsold: "أضف صورة للأصناف التي لا تُباع، أو أخفِها.",
};
export const ideasCopy: Record<Locale, typeof en> = { en, ar };

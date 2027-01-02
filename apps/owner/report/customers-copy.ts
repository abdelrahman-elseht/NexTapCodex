// Owns the words of the report page's Customers place and of its row in the summary, in English and formal Arabic, each true for
// the days it is about (today so far, a day, 7 days, 30) and for one, two, a few and many people. What is counted is the Worker's
// (domain/returning-customers.ts, domain/loyalty-report.ts); the page's other words are copy.ts.
import { arCount, enCount } from "@/apps/shared/plural";
import type { Locale } from "../order-history/sales-copy";
import { spanWords } from "./copy";
import type { Span } from "./numbers";

const range = (span: Span) => span === "7" || span === "30";
const enAt: Record<Span, string> = { ...spanWords.en, yesterday: " yesterday", day: " on this day" };
const arAt: Record<Span, string> = { ...spanWords.ar, today: " اليوم حتى الآن", yesterday: " أمس", day: " في هذا اليوم" };
const near = (text: string) => text.replace(" ", "\u00a0");

const en = {
  tab: "Customers", row: "Customers",
  cameBack: (back: number) => back ? `${back} came back` : "None came back", ofLeft: (left: number) => `Of ${left} who left their phone number`,
  nobodyRow: "Nobody left their number", notKept: "The customers of these orders were not saved.",
  /** In a range someone can come back to an order of the same range. */
  left: (left: number, back: number, span: Span) => {
    const who = `${near(enCount(left, "customer"))} left their number${range(span) ? ` in ${span}\u00a0days` : spanWords.en[span]}`;
    if (!back) return `${who}, and we found no earlier order from them.`;
    const some = left === 1 ? "" : back < left ? `${back}\u00a0` : left === 2 ? "both " : "all ";
    return `${who}, and ${range(span) ? `${some}came back` : `${some && `${some}of\u00a0them `}had ordered before`}.`;
  },
  nobody: (span: Span) => `Nobody left their number with an order${enAt[span]}.`, onlyByNumber: "We know who came back only by their phone number.",
  black: "Black: came back.", grey: (looked: number | undefined) => looked ? `Grey: first order in ${enCount(looked, "day")}.` : "Grey: no earlier order found.",
  drawing: (left: number, back: number) => `${back} of ${left} customers came back`,
  who: "Who came back", more: "Ordered 3 times or more", second: "Ordered for the second time", paid: (span: Span) => `Paid${enAt[span]}`,
  card: "Stamp card", stamps: (span: Span) => `Stamps given${enAt[span]}`, gifts: (span: Span) => `Gifts used${enAt[span]}`, near: "Customers one stamp away from a gift now",
  noCard: "There is no stamp card on your page.",
  message: (n: number) => `Message ${near(enCount(n, "regular"))} who stopped ordering.`,
  messageWhy: (n: number, worth: string) => worth ? `${n === 1 ? "They" : "Together they"} paid about ${worth} a month, and have not ordered for two weeks or more.` : "They used to order often, and have not ordered for two weeks or more.",
  see: (n: number): string => n === 1 ? "See them and send a message" : "See them and send the message", yourself: "You send it yourself on WhatsApp.",
};
const ar: typeof en = {
  tab: "العملاء", row: "العملاء",
  cameBack: (back) => back === 0 ? "لم يعد أحد" : back === 1 ? "عاد واحد" : back === 2 ? "عاد اثنان" : `${back} عادوا`,
  ofLeft: (left) => left === 1 ? "من عميل واحد ترك رقم هاتفه" : left === 2 ? "من عميلين تركا رقم هاتفهما" : `من ${left} تركوا رقم هاتفهم`,
  nobodyRow: "لم يترك أحد رقمه", notKept: "عملاء هذه الطلبات لم يُحفظوا.",
  left: (left, back, span) => {
    const who = `ترك ${near(arCount(left, ["عميل واحد رقمه", "عميلان رقمهما", "عملاء", "عميلًا"]))}${left > 2 ? " رقمهم" : ""}${spanWords.ar[span]}، `;
    if (!back) return `${who}ولم نجد ${left === 1 ? "له" : left === 2 ? "لهما" : "لهم"} طلبًا سابقًا.`;
    const some = left === 2 ? "منهما" : "منهم", all = back === left;
    if (range(span)) return `${who}${all ? (left === 1 ? "وعاد" : left === 2 ? "وعاد كلاهما" : "وعادوا كلهم") : `وعاد ${back === 1 ? "واحد" : back === 2 ? "اثنان" : back}\u00a0${some}`}.`;
    return `${who}${all ? (left === 1 ? "وطلب" : left === 2 ? "وكلاهما طلب" : "وكلهم طلبوا") : back === 1 ? `وواحد ${some} طلب` : back === 2 ? "واثنان منهم طلبا" : `و${back}\u00a0منهم طلبوا`} منك من قبل.`;
  },
  nobody: (span) => `لم يترك أحد رقمه مع طلبه${arAt[span]}.`, onlyByNumber: "نعرف من عاد من رقم هاتفه فقط.",
  black: "الأسود: عادوا.", grey: (looked) => looked ? `الرمادي: أول طلب لهم خلال ${arCount(looked, ["يوم واحد", "يومين", "أيام", "يومًا"])}.` : "الرمادي: لم نجد لهم طلبًا سابقًا.",
  drawing: (left, back) => `من عادوا: ${back}، ومن تركوا رقمهم: ${left}`,
  who: "من عادوا", more: "طلبوا 3 مرات أو أكثر", second: "طلبوا للمرة الثانية", paid: (span) => `دفعوا${arAt[span]}`,
  card: "بطاقة الأختام", stamps: (span) => `أختام أخذها العملاء${arAt[span]}`, gifts: (span) => `هدايا استُخدمت${arAt[span]}`, near: "عملاء ينقصهم ختم واحد للهدية الآن",
  noCard: "لا توجد بطاقة أختام في صفحتك.",
  message: (n) => `راسل ${arCount(n, ["عميلًا دائمًا واحدًا توقف", "عميلين دائمين توقفا", "عملاء دائمين توقفوا", "عميلًا دائمًا توقفوا"])} عن الطلب.`,
  messageWhy: (n, worth) => {
    const [paid, often, not] = n === 1 ? ["كان يدفع", "كان يطلب كثيرًا", "ولم يطلب"] : n === 2 ? ["كانا يدفعان معًا", "كانا يطلبان كثيرًا", "ولم يطلبا"] : ["كانوا يدفعون معًا", "كانوا يطلبون كثيرًا", "ولم يطلبوا"];
    return `${worth ? `${paid} نحو ${worth} في الشهر` : often}، ${not} منذ أسبوعين أو أكثر.`;
  },
  see: (n) => `${n === 1 ? "شاهده" : n === 2 ? "شاهدهما" : "شاهدهم"} وأرسل الرسالة`, yourself: "أنت ترسلها بنفسك من واتساب.",
};
export const customersCopy: Record<Locale, typeof en> = { en, ar };

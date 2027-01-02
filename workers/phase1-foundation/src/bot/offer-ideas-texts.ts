// Owns the words of the offer suggestions: a title and one reason line with its numbers for each, what still needs more sales,
// and "nothing now". The offer's proposed value is asked as a question; no line says what an offer would earn (costs are not
// saved), or that an item is unwanted (when it was added is not saved). Item names are plain data.
import type { LaterIdea, OfferIdea } from "../domain/offer-ideas";
import { plainName } from "./offer-words";
import type { OfferIdeas } from "./offer-ideas-read";
import { clock, counted, reportText } from "./texts";

const DAYS = ["الحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
const KINDS: Record<OfferIdea["kind"], string> = { quiet: "عرض على الساعات الهادية", together: "وجبة من صنفين", falling: "خصم على صنف بيعه قل", unsold: "خصم على صنف ما اتباعش" };

const lastsFor = (days: number) => days === 7 ? "أسبوع" : counted(days, "يوم واحد", "يومين", "أيام", "يوم");
const left = ({ days, orders }: LaterIdea): string => days === undefined ? counted(orders ?? 0, "طلب متأكد واحد كمان", "طلبين متأكدين كمان", "طلبات متأكدة كمان", "طلب متأكد كمان")
  : days < 7 ? `مبيعات ${counted(days, "يوم واحد", "يومين", "أيام", "يوم")} كمان` : `مبيعات ${counted(Math.ceil(days / 7), "أسبوع", "أسبوعين", "أسابيع", "أسبوع")} كمان`;

export const offerIdeasText = {
  intro: "اقتراحات عروض من مبيعاتك:",
  nothing: "مفيش عرض واضح أقترحه دلوقتي من المبيعات المتسجلة.",
  laterTitle: "لسه محتاج مبيعات أكتر عشان أقترح:",
  make: (number: number, title: string) => { const label = `اعمل رقم ${number}: ${title}`; return label.length > 60 ? `${label.slice(0, 59)}…` : label; },
  notNow: "مش دلوقتي",
  otherPercent: "نسبة تانية",
  otherPrice: "سعر تاني",
  later: (idea: LaterIdea) => `${KINDS[idea.id]}: لسه محتاج ${left(idea)}`,
} as const;

/** An idea's title and its reason with the proposed offer as a question. */
export function ideaText(idea: OfferIdea, { names, currency }: Pick<OfferIdeas, "names" | "currency">): { title: string; reason: string } {
  const money = (minor: number) => reportText.money(minor, currency), item = (id: string) => `«${plainName(names.get(id) ?? id)}»`;
  switch (idea.kind) {
    case "quiet": {
      const day = `يوم ${DAYS[idea.weekday]!}`, hours = `من ${clock(idea.from * 60)} لـ ${clock(idea.to * 60)}`;
      return { title: `خصم ${day} ${hours}`, reason: `${day} ${hours} بيبيع أقل من باقي الأيام في نفس الساعات بحوالي ${money(idea.monthlyMinor)} في الشهر. خصم ${idea.pct}% على الطلب في الوقت ده؟` };
    }
    case "together": {
      const both = `${item(idea.itemId)} مع ${item(idea.partnerId)}`;
      const offer = idea.priceMinor === undefined ? `سعرهم لوحدهم ${money(idea.sumMinor)}. تعملهم وجبة بسعر أقل؟` : `وجبة من الاتنين بـ ${money(idea.priceMinor)} بدل ${money(idea.sumMinor)}؟`;
      return { title: `وجبة ${both}`, reason: `${item(idea.itemId)} اتطلب لوحده في ${reportText.orders(idea.aloneOrders)} آخر 30 يوم، وأكتر حاجة بتتطلب معاه ${item(idea.partnerId)}. ${offer}` };
    }
    case "falling":
      return { title: `خصم على ${item(idea.itemId)}`, reason: `${item(idea.itemId)} اتباع منه ${idea.now} في آخر 4 أسابيع، وكان ${idea.before} في الـ 4 أسابيع اللي قبلهم. خصم ${idea.pct}% عليه لمدة ${lastsFor(idea.days)}؟` };
    case "unsold":
      return { title: `خصم على ${item(idea.itemId)}`, reason: `${item(idea.itemId)} مش متسجل له بيع في آخر 30 يوم (لو لسه نازل المنيو جديد ده طبيعي). خصم ${idea.pct}% عليه لمدة ${lastsFor(idea.days)}؟` };
  }
}

/** The whole answer as lines: the ideas, or that there is none, then what needs more sales. */
export function offerIdeasLines(found: OfferIdeas): string[] {
  const { ideas, later } = found;
  return [...(ideas.length ? [offerIdeasText.intro, ...ideas.map((idea, index) => `${index + 1}. ${ideaText(idea, found).reason}`)] : [offerIdeasText.nothing]),
    ...(later.length ? ["", offerIdeasText.laterTitle, ...later.map((idea) => `• ${offerIdeasText.later(idea)}`)] : [])];
}

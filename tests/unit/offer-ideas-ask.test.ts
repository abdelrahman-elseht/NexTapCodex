import { describe, expect, it } from "vitest";
import { asksForIdeas, intentByWish, offerWish } from "../../workers/phase1-foundation/src/bot/offer-ideas-ask";
import { askedReport, looksLikeReport } from "../../workers/phase1-foundation/src/bot/report-ask";
// Covers telling a wish for offer suggestions from a message that says its offer, in Egyptian Arabic and English
// (bot/offer-ideas-ask.ts): what needs no model, what the words decide after it, and the questions about offers left alone.

const ASKS = ["عندك اقتراح لأوفرات ممكن نعملها", "اقترح عليا عرض", "اقترحلي عروض جديدة", "ممكن تقترح عليا أوفر؟", "عايز اقتراحات عروض من فضلك", "تنصحني بإيه", "انصحني بعرض كويس", "عندك أفكار عروض؟",
  "ايه العروض اللي ممكن نعملها؟", "نعمل عرض ايه", "اقترح عليا عرض بناء على المبيعات", "suggest an offer", "Can you recommend a deal?", "what offers should we run", "any offer ideas?",
  "ايه العروض اللي تنفع أعملها؟", "ايه العروض اللي تنفعني؟", "ايه العروض اللي أقدر أعملها", "ايه أنسب عرض أعمله؟", "انهي عروض تناسبنا", "what offers can I make?", "which offers would work for us?", "what are the best offers I should run"];
const SAYS = ["نعمل عرض خصم 10% على الأوردر", "نعمل عرض على الكابتشينو", "ممكن نعمل عرض على الكابتشينو؟", "نعمل عرض اشتري 2 لاتيه وخد 1 هدية", "اقترح عليا عرض على اللاتيه", "عايزين ننزل عرض يوم الجمعة", "suggest 20% discount on orders"];

describe("offer suggestions wished for in words", () => {
  it.each(ASKS)("asks for suggestions with no model: %s", (text) => {
    expect([asksForIdeas(text), offerWish(text) !== null, askedReport(text)]).toEqual([true, true, null]);
  });
  it.each(SAYS)("says its own offer: %s", (text) => {
    expect([asksForIdeas(text), offerWish(text), intentByWish("analytics", text), intentByWish("new_offer", text)]).toEqual([false, "offer", "new_offer", "new_offer"]);
  });
  it.each(["اعمل عرض", "نعمل عرض", "ممكن نعمل عرض", "خصم 10% على الأوردر", "اللاتيه خلص واقترح عليا عرض", "اقترح عليا عرض وابعته للعملاء", "مش عايز اقتراحات عروض", "عندي فكرة عرض", "اقترح اسم للعرض الجديد",
    "ايه العروض اللي عندنا", "ايه العروض اللي شغالة", "ايه العروض اللي شغالة دلوقتي؟", "what offers are on now", "ينفع خصم 10% على الأوردر", "what offers do you have", "ايه احسن العروض", "وقف العرض", "I have an offer idea"])("is never taken for suggestions at once: %s", (text) => {
    expect(asksForIdeas(text)).toBe(false);
  });
  it("leaves the questions about offers, and what is not about an offer, as they were", () => {
    expect(askedReport("ايه العروض اللي عندنا")).toEqual({ report: "offers", period: "today" });
    expect(looksLikeReport("ممكن تفاصيل العروض")).toBe(true);
    for (const text of ["اقترح اسم للصنف", "اقترح اسم للعرض الجديد", "suggest a description for the latte", "بلاش اقتراحات عروض", "عندي فكرة عرض"]) expect([text, offerWish(text)]).toEqual([text, null]);
    expect(intentByWish("new_offer", "اقترحلي حاجة حلوة أعملها عروض للناس")).toBe("analytics");
    expect(intentByWish("new_offer", "ممكن نعمل عرض")).toBe("new_offer");
  });
});

// Owns what the bot says when a checkout offer or a new price has words it cannot keep (offer-guard.ts), in Egyptian Arabic. Each line says that
// nothing was made and what to send instead. Excludes the offer conversation's own words (texts.ts `offerText`).
import { offerChatText } from "./offer-chat-texts";
import type { OfferDraft } from "./session";
import { offerText } from "./texts";

export const offerGuardText = {
  unread: (words: string) => `مفهمتش «${words}» في العرض ده، فمعملتش حاجة. لو الكلام ده مش مهم، ابعت العرض تاني من غيره. ولو ده شرط، شوف لو موجود في العروض في التطبيق.`,
  limit: (words: string) => `مقدرش أعمل عرض بالشرط ده: «${words}». ومن غيره العرض هيبقى أوسع من اللي طلبته، فمعملتش حاجة. لو موافق عليه من غير الشرط، ابعته تاني من غيره.`,
  oneByOne: "فيه أكتر من نسبة خصم في الرسالة، فمعملتش حاجة. ابعت كل عرض لوحده بنسبته.",
  priceNow: "السعر من هنا بيتغيّر فورًا، ولكل الطلبات، وبيفضل لحد ما تغيّره، فمغيّرتش حاجة. لو عايز سعر أقل لفترة، لازم تقول آخر يوم، زي \"الكابتشينو بـ 40 لحد الجمعة\". ولو عايز السعر يتغيّر بعدين، ابعته في وقته.",
} as const;

/** Why an offer is not made from here. */
export const appLine = ({ why = "other", said = "" }: OfferDraft): string => why === "unread" || why === "limit" ? offerGuardText[why](said) : why === "oneByOne" ? offerGuardText.oneByOne : why === "endHour" ? offerChatText.endHour : offerText.inApp[why];

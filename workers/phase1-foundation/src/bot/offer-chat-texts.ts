// Owns the words added to the offers chat after it was tried out: one week day that may be one date or every week, an end said with an hour, and a
// button whose conversation is over. Egyptian Arabic. Excludes the other words of the offers (texts.ts `offerText`, timed-offer-texts.ts).
import { dayMonth } from "./offer-words";
import { specialText } from "./special-menu-texts";
import { WEEK_DAYS } from "./timed-offer-texts";

export const offerChatText = {
  /** `once`: the message says it is one day only, and that day's name is today's too. */
  whichDay: (weekday: number, once: boolean) => once ? `العرض يوم ${WEEK_DAYS[weekday]!} ده ولا الجاي؟` : `العرض يوم ${WEEK_DAYS[weekday]!} مرة واحدة بس، ولا كل أسبوع؟`,
  onDate: (date: string, weekday: number, today: boolean) => today ? `النهارده بس (${dayMonth(date)})` : `${WEEK_DAYS[weekday]!} ${dayMonth(date)} بس`,
  everyWeek: (weekday: number) => specialText.when({ days: [weekday] }),
  endHour: "العرض بيخلص في آخر اليوم، مش على ساعة معيّنة، فمعملتش حاجة. ابعته تاني بآخر يوم بس، زي \"لحد 30/1\".",
  oldMessage: "الرسالة دي قديمة، فمغيّرتش حاجة. ابعت الطلب تاني.",
} as const;

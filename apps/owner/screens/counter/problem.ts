// What a cashier reads when a cashier-screen request fails (routes/owner-counter.ts error codes), in English and Arabic.
import { clockTime } from "@/apps/shared/clock";
import { arCount, enCount } from "@/apps/shared/plural";
import { shownZone } from "../../order-history/safety";
import { minimumRefusal } from "../loyalty-minimum";
import type { Answer, CardView } from "./counter-api";

/** On the café's clock, not the phone's. */
export const clock = (iso: string, ar: boolean) => clockTime(iso, ar ? "ar" : "en", shownZone());

export function problem(answer: Answer<unknown>, ar: boolean, rewardName: string): string {
  if (answer.ok) return "";
  const at = typeof answer.body.lockedUntil === "string" ? clock(answer.body.lockedUntil, ar) : "";
  const card = answer.body.card as CardView | undefined;
  const messages: Record<string, [string, string]> = {
    wrong_pin: ["Wrong PIN.", "الرقم السري غير صحيح."],
    pin_locked: [`Too many wrong PINs. Try again at ${at}.`, `محاولات خاطئة كثيرة. حاول مرة أخرى الساعة ${at}.`],
    manager_pin_required: ["Only a manager's PIN can leave cashier mode.", "الخروج من وضع الكاشير يحتاج رقم المدير السري."],
    too_soon: [`Already stamped. Next stamp from ${card?.nextStampAt ? clock(card.nextStampAt, false) : "later"}.`,
      `تم الختم بالفعل. الختم التالي من ${card?.nextStampAt ? clock(card.nextStampAt, true) : "لاحقًا"}.`],
    cashier_daily_cap: [`You reached today's limit of ${enCount(Number(answer.body.cap), "stamp")}.`, `وصلت لحد اليوم وهو ${arCount(Number(answer.body.cap), ["ختم واحد", "ختمان", "أختام", "ختمًا"])}.`],
    loyalty_off: ["Loyalty stamps are off. The owner can turn them on.", "أختام الولاء متوقفة. يمكن للمالك تشغيلها."],
    invalid_phone: ["Check the phone number.", "راجع رقم الهاتف."],
    undo_unavailable: ["That stamp can no longer be undone.", "لم يعد ممكنًا إلغاء هذا الختم."],
    stamp_too_old: ["This stamp was waiting more than a day, so it was not given. Stamp again if the customer is here.", "هذا الختم انتظر أكثر من يوم فلم يُسجَّل. اختم مرة أخرى لو العميل موجود."],
    already_redeemed: [`This ${rewardName} was already given.`, `تم تسليم ${rewardName} بالفعل.`],
    not_enough_stamps: ["Not enough stamps for a free item yet.", "الأختام لا تكفي لهدية بعد."],
    card_code_invalid: ["This code is not for this place, or it no longer works.", "هذا الكود ليس لهذا المكان، أو لم يعد صالحًا."],
    card_not_found: ["No card found for this customer.", "لا توجد بطاقة لهذا العميل."],
    offline: ["No connection, or your sign-in expired. Try again.", "لا يوجد اتصال، أو انتهى تسجيل الدخول. حاول مرة أخرى."],
  };
  const minimum = minimumRefusal(answer.error, answer.body, ar);
  if (minimum) return minimum;
  const pair = messages[answer.error];
  return pair ? pair[ar ? 1 : 0] : ar ? "حدث خطأ. حاول مرة أخرى." : "Something went wrong. Try again.";
}

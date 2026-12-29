// The words of one notice about an order (session.ts), for the cashier's bottom bar and the red ringing screen.
import { cancelledText, readyText } from "../../order-made";
import { groupText, lostGiftText, onlyGroupText, stampedText, stampProblem } from "../../order-stamp";
import { customerWords } from "../../order-words";
import type { ShownNotice } from "./session";
import { placeName } from "./words";

export const alreadyText = (by: string, ar: boolean, notIgnored?: boolean) => ar
  ? `تم تأكيده بالفعل${by ? ` بواسطة ${by}` : ""}${notIgnored ? "، فلم يتم تجاهله" : ""}.`
  : `Already confirmed${by ? ` by ${by}` : ""}${notIgnored ? ", so it was not ignored" : ""}.`;

export function noticeText(notice: ShownNotice, ar: boolean): string {
  const place = placeName(notice.order, ar ? "ar" : "en");
  const say = (text: string) => `${place} · ${customerWords(text)}`;
  switch (notice.kind) {
    case "already": return say(alreadyText(notice.by, ar, notice.notIgnored));
    case "ignored_elsewhere": return say(ar ? "تم تجاهله من هاتف آخر." : "Ignored on another phone.");
    case "guest_cancelled": return say(ar ? "ألغى العميل هذا الطلب." : "The customer cancelled this order.");
    case "staff_cancelled": return say(ar ? "ألغى الموظفون هذا الطلب." : "Staff cancelled this order.");
    case "no_stamp": return say(`${notice.groupStamped ? `${ar ? "تم التأكيد." : "Confirmed."} ${onlyGroupText(notice.groupStamped, ar)}`
      : ar ? "تم التأكيد بدون ختم." : "Confirmed, no stamp."} ${stampProblem(notice.error, ar, notice.nextStampAt)}`);
    case "gift_lost": return say(lostGiftText(notice.gift, ar));
    case "stamped": return say(stampedText(notice.card, ar) + groupText(notice.groupStamped, notice.group, ar));
    // the order says the rest; here only what needs doing
    case "ready": return say(notice.answer.open || notice.answer.told ? readyText(notice.answer, ar, notice.order)
      : ar ? "جاهز، لكن لم يصل تنبيه للعميل." : "Ready, but the customer was not told.");
    case "cancelled": return say(cancelledText(notice, ar));
  }
}
/** A notice that needs someone to look. */
export const serious = (notice: ShownNotice) => notice.kind === "no_stamp" || notice.kind === "gift_lost" || notice.kind === "guest_cancelled" || notice.kind === "staff_cancelled"
  || (notice.kind === "already" && Boolean(notice.notIgnored)) || (notice.kind === "ready" && !notice.answer.open && !notice.answer.told);

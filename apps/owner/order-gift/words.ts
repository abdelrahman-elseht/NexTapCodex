// The staff app's words for a customer's gift on an order, in English and formal Arabic. None of them says or hints whether
// the customer has a PIN or an email.
import { orderMoney } from "../screens/order-money";

export const amount = (minor: number, currency: string, ar: boolean, western = false) => orderMoney(minor, currency || "EGP", ar ? "ar" : "en", western);

/** Why a gift cannot go on an order (the Worker's GiftRefusal and apply errors). */
const REASONS: Record<string, [string, string]> = {
  off: ["Loyalty gifts are off.", "هدايا الولاء متوقفة."],
  order_not_found: ["This order can no longer take a gift.", "لم يعد ممكنًا إضافة هدية إلى هذا الطلب."],
  order_cancelled: ["This order is cancelled.", "هذا الطلب ملغي."],
  order_ignored: ["This order was ignored.", "تم تجاهل هذا الطلب."],
  order_closed: ["The customer already has this order.", "استلم العميل هذا الطلب بالفعل."],
  too_old: ["This order is too old for a gift.", "هذا الطلب أقدم من أن تضاف إليه هدية."],
  group_order: ["In a group order, a gift is added only from the customer's own phone.", "في الطلب الجماعي، تُضاف الهدية من هاتف العميل نفسه فقط."],
  has_gift: ["This order already has a gift.", "هذا الطلب فيه هدية بالفعل."],
  no_number: ["This order has no customer number.", "لا يوجد رقم عميل على هذا الطلب."],
  no_card: ["This customer has no stamp card yet.", "لا توجد بطاقة أختام لهذا العميل بعد."],
  no_gift: ["No gift is ready for this customer.", "لا توجد هدية جاهزة لهذا العميل."],
  held: ["The gift is in another order. Confirm or ignore that one first.", "الهدية في طلب آخر. أكّد ذلك الطلب أو تجاهله أولًا."],
  earned_here: ["This order won the gift, so it is used next time.", "هذا الطلب هو الذي كسب الهدية، فتُستخدم في المرة القادمة."],
  stamp_pending: ["This order's stamp is not finished. Try again in a moment.", "ختم هذا الطلب لم يكتمل بعد. حاول بعد لحظة."],
  by_hand: ["This gift does not come off a bill. Give it from Stamps.", "هذه الهدية لا تُخصم من الفاتورة. سلّمها من «الأختام»."],
  unpriced: ["A line on this order has no price, so the gift cannot come off.", "في الطلب صنف بدون سعر، فلا يمكن خصم الهدية."],
  rules_changed: ["Prices or offers changed since this order, so the gift cannot come off.", "تغيرت الأسعار أو العروض بعد هذا الطلب، فلا يمكن خصم الهدية."],
  no_effect: ["The gift takes nothing off this order.", "الهدية لا تخصم شيئًا من هذا الطلب."],
  prices_changed: ["The total changed. Check it and try again.", "تغيّر الإجمالي. راجعه وحاول مرة أخرى."],
  gift_failed: ["Not saved. Try again.", "لم يُحفظ. حاول مرة أخرى."],
  customer_needed: ["The customer or a manager must approve it.", "تلزم موافقة العميل أو المدير."],
  card_code_invalid: ["That code does not work for this order. Ask the customer to open it again.", "هذا الكود لا يصلح لهذا الطلب. اطلب من العميل فتحه مرة أخرى."],
};
export const giftReason = (reason: string | undefined, ar: boolean): string =>
  REASONS[reason ?? ""]?.[ar ? 1 : 0] ?? (ar ? "تعذر استخدام الهدية. حاول مرة أخرى." : "The gift could not be used. Try again.");

export function giftWords(ar: boolean) {
  const say = (en: string, arabic: string) => ar ? arabic : en;
  return {
    has: say("Has a gift", "لديه هدية"),
    use: say("Use", "استخدم"),
    useNamed: (name: string) => say(name ? `Use the gift: ${name}` : "Use the gift", name ? `استخدم الهدية: ${name}` : "استخدم الهدية"),
    checking: say("Checking the gift…", "جارٍ التحقق من الهدية…"),
    gift: (name: string) => say(`Gift: ${name}`, `الهدية: ${name}`),
    now: say("Total now", "الإجمالي الآن"),
    withGift: say("With the gift", "مع الهدية"),
    ask: say("Ask the customer", "اطلب موافقة العميل"),
    scan: say("Scan their code", "امسح كود العميل"),
    askHow: say("If you ask, they approve it on their own phone.", "عند طلب الموافقة، يوافق العميل من هاتفه."),
    useGift: say("Use the gift", "استخدم الهدية"),
    confirm: (name: string, total: string) => say(`Use ${name} on this order? The customer pays ${total}. Cancelling the order gives it back.`,
      `استخدام ${name} في هذا الطلب؟ يدفع العميل ${total}، وإلغاء الطلب يعيد الهدية إليه.`),
    useIt: say("Use it", "استخدمها"),
    cancel: say("Cancel", "إلغاء"),
    close: say("Close", "إغلاق"),
    retry: say("Try again", "حاول مرة أخرى"),
    offline: say("No connection. Check the internet, then try again.", "لا يوجد اتصال. تأكد من الإنترنت، ثم حاول مرة أخرى."),
    unavailable: say("Gifts on orders are not available yet.", "استخدام الهدية في الطلبات غير متاح بعد."),
    orAsk: say("ask the customer instead", "اطلب موافقة العميل بدلًا من ذلك"),
    waiting: say("Waiting for the customer to approve on their phone.", "في انتظار موافقة العميل من هاتفه."),
    left: (time: string) => say(`${time} left`, `باقي ${time}`),
    askedBy: (name: string) => say(`Asked by ${name}`, `طلبها ${name}`),
    takeBack: say("Take back", "سحب الطلب"),
    notTakenBack: say("Not taken back. Try again.", "لم يُسحب الطلب. حاول مرة أخرى."),
    declined: say("The customer said no. Nothing was used.", "رفض العميل. لم تُستخدم الهدية."),
    expired: say("No answer in time. Nothing was used.", "انتهى الوقت دون رد. لم تُستخدم الهدية."),
    refused: (reason: string) => say(`The gift was not used. ${reason}`, `لم تُستخدم الهدية. ${reason}`),
    onOrder: (name: string) => say(`Gift on this order: ${name}`, `هدية على هذا الطلب: ${name}`),
    total: (total: string, was: string) => say(`Total ${total}${was ? ` (was ${was})` : ""}`, `الإجمالي ${total}${was ? ` (كان ${was})` : ""}`),
    back: (total: string) => say(`The gift went back to the customer. Total ${total}.`, `عادت الهدية إلى العميل. الإجمالي ${total}`),
    lost: (total: string) => say(`The gift was already used, so it does not count on this order. Charge ${total}.`, `الهدية استُخدمت من قبل، فلا تُحسب في هذا الطلب. حصّل ${total}`),
  };
}

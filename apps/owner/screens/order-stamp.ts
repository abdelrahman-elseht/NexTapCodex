// Owns what the staff's order page (order-page.tsx) and counter mode's list (counter-ring/counter-ring-host.tsx) know about an
// order's loyalty stamp: the Worker's answer to Confirm (routes/owner-loyalty.ts confirmAnswer), why there was no stamp in a
// few words, and the outcome line. Excludes the stamping rules (the Worker's domain/loyalty-confirm.ts) and the requests
// (workspace.tsx for the owner app, counter/cashier-app.tsx for the cashier screen).
import { clockTime } from "@/apps/shared/clock";
import { arCount, enCount } from "@/apps/shared/plural";
import { shownZone } from "../order-history/safety";
import { orderMoney } from "./order-money";
import { readOrderStamp, stampsTowardNext, type OrderStampAnswer } from "./guest-card-share";

export type OrderStampCard = { firstName: string | null; stamps: number; stampsNeeded: number; rewardsReady: number };
/** `eventId` names the stamp for Undo (missing from an older Worker). `link` is the guest's private card address, when one
 *  could be made; `freeLink` the guest's free-item page, once a free item is ready. `groupStamped`: the other guests' cards of a
 *  group order that were stamped with it (missing from an older Worker), also when the order's own was refused. */
export type Stamped = { ok: true; card: OrderStampCard; eventId?: string | undefined; link?: string | null | undefined; freeLink?: string | null | undefined; reward?: string | undefined; place?: string | undefined; groupStamped?: number | undefined };
export type StampOutcome = Stamped | { ok: false; error: string; nextStampAt?: string | null | undefined; groupStamped?: number | undefined };

/** Another phone closed the order first: who confirmed it, the guest said a waiter took it by hand, or staff cancelled it. */
export type MarkAlready = { by: string; guestCancelled: boolean; staffCancelled?: true };
/** Confirm's answer: `already` when the order was closed before this tap, `stamp` when a stamp was asked. */
export type ConfirmOutcome = { already?: MarkAlready | undefined; stamp?: StampOutcome | undefined; gift?: GiftReply | undefined };
/** The loyalty gift the order uses (the Worker's domain/loyalty-gift-settle.ts). "lost": it was given elsewhere before this Confirm, so staff charge
 * `totalMinor`, with this service and tax and without the offers at these places (`at`); "failed": not written yet, and the Worker settles it by itself later. */
export type GiftReply = { state: "used" | "lost" | "failed"; en: string; ar: string; totalMinor?: number; currency?: string; service?: number; tax?: number; at?: number[] };
export type ConfirmReply = { already?: MarkAlready; gift?: GiftReply; stamp?: ({ ok: true } & OrderStampAnswer) | { ok: false; error: string; nextStampAt?: string | null; groupStamped?: number } };

export const readConfirm = (reply: ConfirmReply | undefined, ar: boolean, place?: string): ConfirmOutcome => ({
  ...(reply?.already ? { already: reply.already } : {}),
  ...(reply?.gift ? { gift: reply.gift } : {}),
  ...(reply?.stamp ? { stamp: reply.stamp.ok ? readOrderStamp(reply.stamp, ar, place) : reply.stamp } : {}),
});

/** What to charge when the gift was gone by the Confirm; "" for a gift that was used. */
export function lostGiftText(gift: GiftReply | null | undefined, ar: boolean, western = false): string {
  if (gift?.state !== "lost") return "";
  const total = gift.totalMinor !== undefined && gift.currency ? orderMoney(gift.totalMinor, gift.currency, ar ? "ar" : "en", western) : "";
  return ar ? `الهدية استُخدمت من قبل، فلا تُحسب في هذا الطلب.${total ? ` حصّل ${total}.` : ""}` : `The gift was already used, so it does not count on this order.${total ? ` Charge ${total}.` : ""}`;
}

/** The stamp key of an order's own stamp, as Confirm uses it on the server (domain/loyalty-confirm.ts orderStampKey): a tap on
 *  Stamp after a Confirm whose answer was lost still gives one stamp. */
export const orderStampKey = (orderId: string) => `order-${orderId}`;

/** "Stamped: 4 of 5", and a free item that is ready. */
export const stampedText = (card: OrderStampCard, ar: boolean) => (ar ? `تم الختم: ${stampsTowardNext(card)} من ${card.stampsNeeded}` : `Stamped: ${stampsTowardNext(card)} of ${card.stampsNeeded}`)
  + (card.rewardsReady > 0 ? (ar ? " · الهدية جاهزة" : " · free item ready") : "");

/** The group guests' cards stamped with the order, after its own: " · 2 group cards", or " · 1 of 2 group cards" when one had a
 *  stamp a short while ago. Nothing when none was asked. */
export const groupText = (done: number | null | undefined, asked: number, ar: boolean) => done === null || done === undefined || asked < 1 ? ""
  : done < asked ? (ar ? ` · ${done} من ${asked} من بطاقات المجموعة` : ` · ${done} of ${asked} group cards`)
  : ` · ${groupCards(done, ar)}`;
const groupCards = (count: number, ar: boolean) => ar ? `${arCount(count, ["بطاقة واحدة", "بطاقتان", "بطاقات", "بطاقة"])} من المجموعة` : enCount(count, "group card");
/** The order's own card got no stamp, but the group's did. */
export const onlyGroupText = (count: number, ar: boolean) => ar ? `تم ختم ${groupCards(count, ar).replace("بطاقتان", "بطاقتين")}.` : `Stamped ${groupCards(count, ar)}.`;

/** The friends of a group order whose cards are stamped with the order's, after "Also adds 1 stamp to 010…": " and 2 friends". */
export const friendsText = (count: number, ar: boolean) => count < 1 ? "" : ar ? ` وإلى ${arCount(count, ["صاحب واحد", "صاحبين", "أصحاب", "صاحبًا"])}` : ` and ${enCount(count, "friend")}`;

/** Why there is no stamp, in a few words. */
export function stampProblem(error: string, ar: boolean, nextStampAt?: string | null): string {
  const at = nextStampAt ? clockTime(nextStampAt, ar ? "ar" : "en", shownZone()) : "";
  const messages: Record<string, [string, string]> = {
    already_stamped: ["This order is already stamped.", "تم ختم هذا الطلب بالفعل."],
    too_soon: [at ? `This guest got a stamp a short while ago. Next stamp from ${at}.` : "This guest got a stamp a short while ago.",
      at ? `حصل هذا العميل على ختم منذ قليل. الختم التالي من ${at}.` : "حصل هذا العميل على ختم منذ قليل."],
    cashier_daily_cap: ["You reached today's stamp limit.", "وصلت لحد الأختام اليوم."],
    loyalty_off: ["Loyalty stamps are off. The owner can turn them on.", "أختام الولاء متوقفة. يمكن للمالك تشغيلها."],
    feature_not_entitled: ["Stamps are not part of this plan.", "الأختام ليست ضمن هذه الباقة."],
    cashier_sign_in_required: ["Sign in with your PIN to stamp.", "سجّل الدخول برقمك السري للختم."],
    no_number: ["This order has no loyalty number.", "لا يوجد رقم ولاء على هذا الطلب."],
    invalid_phone: ["Check the number. Type it as the guest uses it on WhatsApp.", "تأكد من الرقم. اكتبه كما يستخدمه العميل على واتساب."],
    order_cancelled: ["The guest cancelled this order, so it can't be stamped.", "ألغى العميل هذا الطلب، لذلك لا يمكن ختمه."],
    below_minimum: ["This order is under the minimum for a stamp, so no stamp is given.", "هذا الطلب أقل من الحد الأدنى للختم، فلا يُعطى ختم."],
    minimum_confirm_required: ["This order has no total on file. Stamp it only if the bill reached your minimum for a stamp.",
      "هذا الطلب ليس له إجمالي مسجل. اختمه فقط إذا وصلت الفاتورة للحد الأدنى للختم."],
    order_not_found: ["This order can no longer be stamped. Orders can be stamped for 24 hours.", "لم يعد ممكنًا ختم هذا الطلب. يمكن ختم الطلبات خلال 24 ساعة."],
    undo_unavailable: ["This stamp can't be undone any more: the undo time passed, or the guest got a newer stamp or their free item.",
      "لم يعد ممكنًا إلغاء هذا الختم: انتهى وقت الإلغاء، أو حصل العميل على ختم أحدث أو على هديته."],
    offline: ["No connection. Try again.", "لا يوجد اتصال. حاول مرة أخرى."],
  };
  const pair = messages[error];
  return pair ? pair[ar ? 1 : 0] : ar ? "لم يتم الختم. حاول مرة أخرى." : "Not stamped. Try again.";
}

/** A tap on Stamp can still give this order's stamp (a dropped request, a server fault, or a number to type again). */
export const canStampAgain = (error: string) => !["already_stamped", "too_soon", "cashier_daily_cap", "loyalty_off", "feature_not_entitled", "cashier_sign_in_required", "below_minimum", "order_cancelled", "order_not_found"].includes(error);

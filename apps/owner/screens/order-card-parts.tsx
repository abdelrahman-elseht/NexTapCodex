// The parts of an opened order that its staff page (order-page.tsx) and the cashier's open order (counter/orders/) draw the
// same: the warnings, the group cards, the typed loyalty number, and what the stamp did with its Undo, WhatsApp message and
// retry. Each decides by itself whether it shows, from order-card-state.ts. `cashier` says "customer" where the card says "guest".
import { Button } from "@/apps/shared/components/ui/button";
import { arCount } from "@/apps/shared/plural";
import { groupText, lostGiftText, onlyGroupText, stampedText, stampProblem, type GiftReply } from "./order-stamp";
import { ShareCard } from "./counter/share-card";
import type { OrderCard } from "./order-card-state";
import type { PagerOrder } from "./pager-order";
import { customerWords } from "./order-words";

/** `plain`: no border of its own, inside a line of the order's page. */
type Part = { card: OrderCard; cashier?: boolean | undefined; plain?: boolean | undefined };
const worded = (cashier: boolean | undefined) => cashier ? customerWords : (text: string) => text;

/** "Check before you make it": a flagged order (by the customer's phone, or by the internet address for a phone not seen
 *  before: domain/pager-order-guard.ts), or the same items again. */
export function OrderWarnings({ order, ar, gift, western }: { /** order-money.ts orderMoney. */ western?: boolean; order: PagerOrder; ar: boolean; /** Confirm's answer about the order's loyalty gift. */ gift?: GiftReply | null | undefined }) {
  const lost = lostGiftText(gift, ar, western);
  return (<>
    {lost && <p role="alert" data-testid="gift-lost" className="rounded-md bg-amber-100 p-2 text-sm font-semibold text-amber-950">{lost}</p>}
    {order.gift === "missed" && <p role="note" className="rounded-md bg-amber-100 p-2 text-sm text-amber-950">{ar ? "طلب العميل استخدام هديته، لكنها لم تكن متاحة. الإجمالي بدون الهدية." : "The guest asked to use their gift, but it was not available. The total is without it."}</p>}
    {order.flagged && <p role="note" className="rounded-md bg-amber-100 p-2 text-sm text-amber-950">{ar ? "تحقق قبل التحضير: تم مؤخرًا تجاهل أو إلغاء طلب من هذا الهاتف أو من اتصال الإنترنت نفسه، أو تكررت محاولات الطلب." : "Check before you make it: orders from this phone or the same internet connection were lately ignored, cancelled or tried too often."}</p>}
    {order.repeat && (
      <p role="note" className="rounded-md bg-amber-100 p-2 text-sm text-amber-950">
        {ar
          ? `قد يكون طلبًا مكررًا: نفس الأصناف وصلت ${order.mode ? "من نفس الرقم" : "من هذه الطاولة"} خلال آخر 10 دقائق. تأكد قبل التحضير.`
          : `Possible repeat: the same items came ${order.mode ? "from this number" : "from this table"} in the last 10 minutes. Check before making it.`}
      </p>
    )}
  </>);
}

/** What the count of the other guests stands for now: Confirm stamps them all with the order's own card, unless staff lower it. */
function groupHint({ ar, stamped, isConfirmed, typing, typed }: OrderCard): string {
  if (stamped) return ar ? "اختم فقط للعملاء الموجودين على الطاولة." : "Stamp only the guests you can see at the table.";
  const lower = ar ? "قلّل العدد لو أحدهم ليس على الطاولة." : "Lower the number if someone isn't at the table.";
  if (typing && !typed) return `${ar ? "تُختم بطاقاتهم مع بطاقة صاحب الطلب، فاكتب رقمه أيضًا." : "Their cards are stamped with the card of the guest who ordered, so type that number too."} ${lower}`;
  if (isConfirmed) return `${ar ? "ختم هذا الطلب يختم بطاقاتهم أيضًا." : "Stamping this order stamps their cards too."} ${lower}`;
  return `${ar ? "التأكيد يختم بطاقاتهم أيضًا." : "Confirm stamps their cards too."} ${lower}`;
}

/** The other guests of a group order who added a number: their cards are stamped with the order's, as many as the count says. */
export function GroupStamps({ card, cashier, plain }: Part) {
  const { ar, order, canStamp, cancelled, groupDone, stamped, stampedBefore, hasSteps, group, setGroup, stamping } = card;
  const say = worded(cashier);
  return canStamp && !cancelled && order?.groupStamps && groupDone === null && (stamped ? hasSteps : !stampedBefore) ? (
    <div className={plain ? "grid gap-1.5" : "grid gap-1.5 rounded-md border border-amber-300 p-3"}>
      <p className="text-sm font-medium">{ar ? `طلب جماعي: ${order.groupStamps} من العملاء الآخرين أضافوا أرقامهم.`
        : say(`Group order: ${order.groupStamps} other ${order.groupStamps === 1 ? "guest" : "guests"} added a number.`)}</p>
      <p className="text-xs text-muted-foreground">{say(groupHint(card))}</p>
      <div className="flex items-center gap-3">
        <Button type="button" size="sm" variant="outline" aria-label={ar ? "أقل" : "Fewer"} disabled={group === 0} onClick={() => setGroup(group - 1)}>−</Button>
        <span className="min-w-28 text-center text-sm tabular-nums" aria-live="polite">{ar ? arCount(group, ["بطاقة إضافية واحدة", "بطاقتان إضافيتان", "بطاقات إضافية", "بطاقة إضافية"]) : `${group} more ${group === 1 ? "card" : "cards"}`}</span>
        <Button type="button" size="sm" variant="outline" aria-label={ar ? "أكثر" : "More"} disabled={group >= order.groupStamps} onClick={() => setGroup(group + 1)}>+</Button>
      </div>
      {stamped && <Button type="button" size="sm" variant="secondary" className="justify-self-start" disabled={stamping || group === 0} onClick={() => void card.stampGroup()}>
        {ar ? "ختم هذه البطاقات" : "Stamp these cards"}</Button>}
    </div>
  ) : null;
}

/** A table order with no number (or whose stamp was taken back), still without a stamp. */
export const asksNumber = ({ canStamp, cancelled, stamped, stampedBefore, typing }: OrderCard): boolean => canStamp && !cancelled && !stamped && !stampedBefore && typing;

/** A table order with no number: staff type the guest's WhatsApp number. `onConfirm` is what Enter does before Confirm.
 * `made`: the cashier's Making and Ready tabs, where the order is confirmed already. */
export function LoyaltyNumberForm({ card, cashier, plain, made, onConfirm }: Part & { made?: boolean; onConfirm?: () => void }) {
  const { ar, isConfirmed, undone, guestPhone, setGuestPhone, stamping, typed } = card;
  const say = worded(cashier);
  const after = made || isConfirmed;
  return asksNumber(card) ? (
    <form data-help="tour.order.number" className={plain ? "grid gap-1.5" : "grid gap-1.5 rounded-md border p-3"} onSubmit={(event) => { event.preventDefault(); if (after) void card.stamp(); else onConfirm?.(); }}>
      <label htmlFor="stamp-guest-phone" className="text-sm font-medium">{ar ? "بطاقة الولاء: رقم واتساب العميل" : say("Loyalty card: guest's WhatsApp number")}</label>
      <p className="text-xs text-muted-foreground">{undone ? (ar ? "تم إلغاء الختم، والطلب ما زال مؤكدًا. اكتب الرقم الصحيح لو أردت الختم." : "The stamp was taken back and the order is still confirmed. Type the right number to stamp it.")
        : after ? (ar ? "اسأل العميل عن رقمه على واتساب، ثم اختم." : say("Ask the guest for their WhatsApp number, then stamp their card."))
        : (ar ? "اسأل العميل عن رقمه على واتساب. لو كتبته قبل التأكيد، يضيف التأكيد الختم." : say("Ask the guest for their WhatsApp number. Type it before you confirm, and Confirm adds the stamp."))}</p>
      <input id="stamp-guest-phone" type="tel" inputMode="tel" autoComplete="off" dir="ltr" maxLength={20} value={guestPhone}
        onChange={(event) => setGuestPhone(event.target.value)} placeholder="01xxxxxxxxx"
        className="h-11 rounded-md border bg-background px-3 text-base tabular-nums" />
      {after && <Button type="submit" size="sm" variant="secondary" className="justify-self-start" disabled={stamping || !typed}>{ar ? "ختم بطاقة الولاء" : "Stamp loyalty card"}</Button>}
    </form>
  ) : null;
}

/** What Confirm's stamp did: the count with Undo and the WhatsApp message, or that there was none. On the cashier's open order it is one
 * quiet row; `share` false: another WhatsApp button is on screen. */
export function StampResult({ card, cashier, share = true }: Omit<Part, "plain"> & { share?: boolean }) {
  const { ar, order, confirmed, already, stamped, undone, cancelled, group, groupDone, hasSteps, stamping, typed } = card;
  if (!order || cancelled) return null;
  // the number the stamp went to: the one staff typed, else the order's own
  const sharePhone = typed || order.phone || "";
  const undo = hasSteps && stamped?.eventId;
  const message = (compact: boolean) => stamped && sharePhone && share ? <ShareCard ar={ar} phone={sharePhone} card={{ ...stamped.card, firstName: stamped.card.firstName ?? (order.name || null) }}
    reward={stamped.reward} place={stamped.place} link={stamped.link} freeLink={stamped.freeLink} quiet compact={compact} /> : null;
  return (<>
    {confirmed && !already && !stamped && !undone && <p role="status" className="rounded-md bg-muted p-2 text-sm">{groupDone ? `${ar ? "تم تأكيد الطلب." : "The order is confirmed."} ${onlyGroupText(groupDone, ar)}`
      : ar ? "تم تأكيد الطلب، بدون ختم." : "The order is confirmed, with no stamp."}</p>}
    {stamped && cashier && (
      <div className="flex flex-wrap items-center gap-2" aria-live="polite" data-testid="stamp-result" data-help="tour.order.stamped">
        <p className="min-w-0 flex-auto text-sm text-muted-foreground">{stampedText(stamped.card, ar)}{groupText(groupDone, group, ar)}</p>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {message(true)}
          {undo && <Button type="button" size="touch" variant="secondary" disabled={stamping} onClick={() => void card.undo()}>{ar ? "إلغاء الختم" : "Undo stamp"}</Button>}
        </div>
      </div>
    )}
    {stamped && !cashier && (
      <div className="grid gap-2" aria-live="polite">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{stampedText(stamped.card, ar)}{groupText(groupDone, group, ar)}</p>
          {undo && <Button type="button" size="sm" variant="outline" disabled={stamping} onClick={() => void card.undo()}>{ar ? "إلغاء الختم" : "Undo stamp"}</Button>}
        </div>
        {message(false)}
      </div>
    )}
  </>);
}

/** Why there is no stamp, and what can still be done about it. */
export function StampRetry({ card, cashier }: Part) {
  const { ar, again, offerStamp, stamped, typing, cancelled, stampError, confirmMin, stamping } = card;
  const say = worded(cashier);
  return (<>
    {(again || offerStamp) && !stamped && !typing && !cancelled && (
      <Button type="button" size="sm" variant="secondary" className="justify-self-start" disabled={stamping} onClick={() => void card.stamp()}>{ar ? "ختم بطاقة الولاء" : "Stamp loyalty card"}</Button>
    )}
    {stampError && <p role="alert" className="text-sm text-destructive">{say(stampProblem(stampError.code, ar, stampError.at))}</p>}
    {confirmMin && !stamped && (
      <Button type="button" size="sm" variant="secondary" className="justify-self-start" disabled={stamping} onClick={() => void card.stamp(true)}>
        {ar ? "الفاتورة وصلت للحد الأدنى، اختم" : "The bill reached the minimum, stamp"}</Button>)}
  </>);
}

// The gift on an order, said the same on the cashier's open order and the owner's order page: its name with the new total (and
// the old one, where this copy of the order still has it), or that it went back or was already used and the old total stands.
import type { PagerOrder } from "../screens/pager-order";
import type { GiftOnOrder } from "./store";
import { amount, giftWords } from "./words";

export function GiftSummary({ ar, gift, order, off, western }: { /** screens/order-money.ts orderMoney. */ western?: boolean; ar: boolean; gift: GiftOnOrder; /** The order as read with the gift (store.ts giftedOrder). */ order: PagerOrder | null | undefined; /** The order is cancelled. */ off?: boolean }) {
  const t = giftWords(ar), currency = gift.currency || order?.prices?.currency || "";
  const on = (gift.state === "held" || gift.state === "used") && !off;
  if (!on) {
    // a cancelled order shows its own old total already
    const total = gift.state === "back" || gift.state === "lost" ? amount(gift.totalMinor, currency, ar, western) : "";
    if (!total) return null;
    return <p role="status" data-testid="gift-gone" className="rounded-md bg-amber-100 p-2 text-sm font-semibold text-amber-950">{gift.state === "lost" ? t.lost(total) : t.back(total)}</p>;
  }
  const was = order?.gifted && order.prices ? amount(order.prices.total + order.gifted.off, currency, ar, western) : "";
  return (
    <div role="status" data-testid="gift-on-order" className="grid gap-0.5 rounded-md bg-emerald-100 p-2 text-emerald-950">
      <p className="text-sm font-semibold break-words">{t.onOrder((ar ? gift.ar : gift.en) || gift.en)}</p>
      <p className="text-base font-bold tabular-nums">{t.total(amount(gift.totalMinor, currency, ar, western), was)}</p>
    </div>
  );
}

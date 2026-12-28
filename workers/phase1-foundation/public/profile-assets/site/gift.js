/* A loyalty gift in the guest's cart: what it takes off and what the page says when it could not be used. The same steps as the server's
   domain/gift-pricing.ts, to the minor unit (tests/unit/gift-pricing.test.ts), around the cart's own amounts (cart-order.js). gift: { deal | ids and priceMinor, alone,
   maxMinor, name }, the answer of /api/loyalty/card with this page's item ids. Loaded only for a guest with a gift that works in the cart. Pure, no DOM; excludes
   the code it is sent with and drawing it (cart.js). Exposes window.SiteGift. */
(() => {
  const gross = (lines) => lines.reduce((sum, line) => sum + Math.round(line.priceMinor * line.qty), 0);

  // The units the gift uses, cheapest first, and what they cost with it; undefined when the cart does not have them.
  const used = (lines, { ids, priceMinor, deal }) => {
    const pool = lines.flatMap((line) => Array(line.qty).fill(line)).sort((a, b) => a.priceMinor - b.priceMinor);
    if (ids) {
      const units = ids.map((id) => pool.find((unit) => unit.productId === id));
      return units.every(Boolean) ? { units, off: (cost) => cost - priceMinor } : undefined;
    }
    const { productIds = [], freeIds, buy = 0, get = 1, pct = 100 } = deal, of = (list) => pool.filter((unit) => list.includes(unit.productId));
    const got = of(freeIds || productIds), paid = freeIds ? of(productIds) : got.slice(get);
    const free = got.slice(0, get), bought = buy ? paid.slice(-buy) : [];
    return free.length && bought.length >= buy ? { units: [...free, ...bought], off: () => Math.round(free.reduce((sum, unit) => sum + unit.priceMinor, 0) * pct / 100) } : undefined;
  };

  // cart-order.js amounts with the gift first among the deals (kind "gift"); without it when it does not lower the total.
  const amounts = (lines, charges, mode, gift, now = new Date()) => {
    const run = (list, offers) => SiteCartOrder.amounts(list, offers ? charges : { ...charges, deals: [] }, mode, now);
    const without = run(lines, true), { deal, alone, maxMinor: cap = Infinity } = gift || {};
    if (!gift || deal?.modes && !deal.modes.includes(mode) || deal?.minSubtotalMinor > gross(lines)) return without;
    const base = alone ? run(lines, false) : without, extra = (priceMinor) => ({ productId: '', priceMinor, qty: 1 });
    const fee = base.deals.find((one) => one.kind === 'free_delivery')?.minor || 0;
    let result, minor;
    if (deal?.kind === 'free_delivery') {
      minor = mode === 'delivery' && !fee ? base.deliveryFeeMinor : 0;
      result = { ...base, hint: 0, totalMinor: base.totalMinor - minor };
    } else if (deal?.kind === 'order_off') {
      minor = Math.min(base.subtotalMinor, deal.pct ? Math.round(base.subtotalMinor * deal.pct / 100) : deal.amountMinor, cap);
      const again = run([...lines, extra(base.subtotalMinor - gross(lines) - minor)], false);
      result = { ...again, totalMinor: again.totalMinor - fee, deals: base.deals };
    } else {
      const use = used(lines, gift);
      if (!use) return without;
      let cost = 0;
      const rest = lines.flatMap((line) => {
        const qty = line.qty - use.units.filter((unit) => unit === line).length;
        cost += Math.round(line.priceMinor * line.qty) - Math.round(line.priceMinor * qty);
        return qty ? [{ ...line, qty }] : [];
      });
      minor = Math.min(use.off(cost), cost, cap);
      if (minor > 0) result = run([...rest, extra(cost - minor)], !alone);
    }
    return minor > 0 && result.totalMinor < without.totalMinor
      ? { ...result, deals: [{ id: 'loyalty-gift', kind: 'gift', name: gift.name, minor }, ...result.deals], saved: without.totalMinor - result.totalMinor } : without;
  };

  // Why a gift is not on the order (domain/loyalty-gift-order.ts GiftMissed), in the page's language.
  const WHY = {
    used: ['Your gift was already used, so this order is at its normal price.', 'هديتك استُخدمت من قبل، فهذا الطلب بسعره العادي.'],
    held: ['Your gift is in another order now. If that order is cancelled, you get it back.', 'هديتك في طلب آخر الآن. إذا أُلغي ذلك الطلب تعود إليك.'],
    off: ['Gifts are paused here now. Yours stays saved.', 'الهدايا متوقفة هنا الآن. هديتك تبقى محفوظة.'],
    words: ['Show your gift code to the cashier. It does not work in the cart here.', 'اعرض كود هديتك على الكاشير. لا تعمل من السلة هنا.'],
    cart: ['Nothing in your cart uses your gift. It stays saved.', 'لا يوجد في سلتك ما تُستخدم عليه هديتك. تبقى محفوظة لك.'],
    invalid: ['This gift no longer works.', 'هذه الهدية لم تعد صالحة.'],
  };
  const why = (reason, language) => (WHY[reason] || WHY.invalid)[language === 'ar' ? 1 : 0];

  globalThis.SiteGift = Object.freeze({ amounts, why });
})();

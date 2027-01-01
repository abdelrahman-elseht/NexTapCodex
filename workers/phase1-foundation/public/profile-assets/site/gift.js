/* A loyalty gift in the guest's cart: what it takes off and what the page says when it could not be used. The same steps as the server's
   domain/gift-pricing.ts, to the minor unit (tests/unit/gift-pricing.test.ts), around the cart's own amounts (cart-order.js). gift: { deal | ids and priceMinor, alone,
   maxMinor, name }, the answer of /api/loyalty/card with this page's item ids. Loaded only for a guest with a gift that works in the cart. Pure, no DOM; excludes
   the code it is sent with and drawing it (cart.js), and several people's gifts on one order (friend-gifts.js, on `parts`). Exposes window.SiteGift. */
(() => {
  // own: how many of a line's units are this phone's, in a shared cart; absent: all. The gift works on those only.
  const all = (line) => line.qty, mine = (line) => line.own ?? line.qty;
  const cost = (line, units) => Math.round(line.priceMinor * line.qty) - Math.round(line.priceMinor * (line.qty - units));
  const worth = (lines, units = mine, of = cost) => lines.reduce((sum, line) => sum + of(line, units(line)), 0);

  // This phone's part of the subtotal the offers leave, as the split of the bill counts it (cart-split.js shares).
  const ownPart = (lines, deals, of) => {
    let whole = worth(lines, all), own = worth(lines, mine, of);
    for (const { kind, minor, productIds = [], freeIds = [] } of deals) {
      if (kind === 'free_delivery') continue;
      const about = lines.filter((line) => [...productIds, ...freeIds].includes(line.productId));
      own -= kind === 'buy_get' ? minor * worth(about, mine, of) / worth(about, all) : minor * own / whole;
      whole -= minor;
    }
    return Math.max(0, Math.min(whole, Math.floor(own + 1e-6)));
  };

  // The units the gift uses, cheapest first, and what they cost with it; undefined when the cart does not have them.
  const used = (lines, { ids, priceMinor, deal }) => {
    const pool = lines.flatMap((line) => Array(mine(line)).fill(line)).sort((a, b) => a.priceMinor - b.priceMinor);
    if (ids) {
      const units = ids.map((id) => pool.find((unit) => unit.productId === id));
      return units.every(Boolean) ? { units, off: (cost) => cost - priceMinor } : undefined;
    }
    const { productIds = [], freeIds, buy = 0, get = 1, pct = 100 } = deal, of = (list) => pool.filter((unit) => list.includes(unit.productId));
    const got = of(freeIds || productIds), paid = freeIds ? of(productIds) : got.slice(get);
    const free = got.slice(0, get), bought = buy ? paid.slice(-buy) : [];
    return free.length && bought.length >= buy ? { units: [...free, ...bought], off: () => Math.round(free.reduce((sum, unit) => sum + unit.priceMinor, 0) * pct / 100) } : undefined;
  };

  // The lines without the gift's units, and what those came to.
  const takeUnits = (lines, units) => {
    let gross = 0;
    const rest = lines.flatMap((line) => {
      const taken = units.filter((unit) => unit === line).length, qty = line.qty - taken;
      gross += cost(line, taken);
      return qty ? [{ ...line, qty }] : [];
    });
    return { rest, gross };
  };

  const extra = (priceMinor) => ({ productId: '', priceMinor, qty: 1 }), feeOff = (sums) => sums.deals.find((one) => one.kind === 'free_delivery')?.minor || 0;
  const runOf = (charges, mode, now) => (list, offers) => SiteCartOrder.amounts(list, offers ? charges : { ...charges, deals: [] }, mode, now);
  // Money off what the offers leave (base); then service and tax again.
  const moneyOff = (lines, base, off, run) => {
    const again = run([...lines, extra(base.subtotalMinor - worth(lines, all) - off)], false);
    return { ...again, totalMinor: again.totalMinor - feeOff(base), deals: base.deals };
  };

  // cart-order.js amounts with the gift first among the deals (kind "gift"); without it when it does not lower the total.
  const amounts = (lines, charges, mode, gift, now = new Date()) => {
    const run = runOf(charges, mode, now), without = run(lines, true), gross = worth(lines), { deal, alone, maxMinor: cap = Infinity } = gift || {};
    if (!gift || deal?.modes && !deal.modes.includes(mode) || deal?.minSubtotalMinor > gross) return without;
    const base = alone ? run(lines, false) : without, own = ownPart(lines, base.deals);
    let result, minor;
    if (deal?.kind === 'free_delivery') {
      minor = mode === 'delivery' && !feeOff(base) ? base.deliveryFeeMinor : 0;
      if (gross < worth(lines, all)) minor = Math.min(own, Math.floor(minor * own / (base.subtotalMinor || 1)));
      result = { ...base, hint: 0, totalMinor: base.totalMinor - minor };
    } else if (deal?.kind === 'order_off') {
      minor = Math.min(own, deal.pct ? Math.round(own * deal.pct / 100) : deal.amountMinor, cap);
      result = moneyOff(lines, base, minor, run);
    } else {
      const use = used(lines, gift);
      if (!use) return without;
      const { rest, gross: taken } = takeUnits(lines, use.units);
      minor = Math.min(use.off(taken), taken, cap);
      if (minor > 0) result = run([...rest, extra(taken - minor)], !alone);
      if (base.subtotalMinor - result?.subtotalMinor > own) result = moneyOff(lines, base, minor = Math.min(minor, own), run);
    }
    return minor > 0 && result.totalMinor < without.totalMinor
      ? { ...result, deals: [{ id: 'loyalty-gift', kind: 'gift', name: gift.name, minor }, ...result.deals], saved: without.totalMinor - result.totalMinor } : without;
  };

  // Why a gift is not on the order (domain/loyalty-gift-order.ts GiftMissed; own: the cart itself, gift-line.js), in the page's language.
  const WHY = {
    used: ['Your gift was already used, so this order is at its normal price.', 'هديتك استُخدمت من قبل، فهذا الطلب بسعره العادي.'],
    held: ['Your gift is in another order now. If that order is cancelled, you get it back.', 'هديتك في طلب آخر الآن. إذا أُلغي ذلك الطلب تعود إليك.'],
    off: ['Gifts are paused here now. Yours stays saved.', 'الهدايا متوقفة هنا الآن. هديتك تبقى محفوظة.'],
    words: ['Show your gift code to the cashier. It does not work in the cart here.', 'اعرض كود هديتك على الكاشير. لا تعمل من السلة هنا.'],
    cart: ['Nothing in your cart uses your gift. It stays saved.', 'لا يوجد في سلتك ما تُستخدم عليه هديتك. تبقى محفوظة لك.'],
    own: ['Your gift works on your own items only. Add yours to use it.', 'هديتك تعمل على أصنافك أنت فقط. أضف صنفًا لك لاستخدامها.'],
    invalid: ['This gift no longer works.', 'هذه الهدية لم تعد صالحة.'],
  };
  const why = (reason, language) => (WHY[reason] || WHY.invalid)[language === 'ar' ? 1 : 0];

  globalThis.SiteGift = Object.freeze({ amounts, why, parts: { worth, ownPart, used, takeUnits, moneyOff, feeOff, runOf } });
})();

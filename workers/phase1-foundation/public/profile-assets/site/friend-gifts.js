/* Friends' loyalty gifts in a shared cart, on the phone that sends the order: each one works on its own person's items, beside this phone's
   own gift. Loaded by cart.js (Cart.gift) once a friend's code brought a gift (group-cart.js keeps its one-time code with that friend's items,
   and it goes with them when the order is sent), after gift.js and gift-line.js; never for an order of one person.
   amounts is the same formula as the server's withGifts (domain/gift-pricing.ts), to the minor unit (tests/unit/gift-pricing.test.ts). What a
   gift gives is asked once from /api/loyalty/card with its code; until that answer comes the order carries the code all the same, and the
   server's price, if it is another, is shown for a yes (409). A gift that is not used gets one line on the bill: whose, and why.
   Excludes one person's gift (gift.js), whose the items are (cart-split.js) and this phone's own gift line (gift-line.js). Exposes
   window.SiteFriendGifts: amounts; price, the cart's sums with every gift; gone, the server's no. */
(() => {
  const { worth, ownPart, used, takeUnits, moneyOff, feeOff, runOf } = SiteGift.parts, total = list => list.reduce((sum, n) => sum + n, 0);
  const shareOf = (line, units) => Math.round(line.priceMinor * line.qty) * units / line.qty;

  // What one person's gift takes off beside another's (the server's takes); base: the cart with its offers.
  const takes = (lines, gift, mode, base) => {
    const { deal, alone, maxMinor = Infinity } = gift, gross = worth(lines, undefined, shareOf), part = ownPart(lines, base.deals, shareOf);
    if (!part || deal?.modes && !deal.modes.includes(mode) || deal?.minSubtotalMinor > gross) return 0;
    const ofFee = fee => fee * part / (base.subtotalMinor || 1), offered = feeOff(base), on = alone ? gross : part;
    let off;
    if (deal?.kind === 'free_delivery') off = mode === 'delivery' && (alone || !offered) ? ofFee(base.deliveryFeeMinor) : 0;
    else if (deal?.kind === 'order_off') off = Math.min(on, deal.pct ? Math.round(on * deal.pct / 100) : deal.amountMinor);
    else {
      const use = used(lines, gift), full = use ? takeUnits(lines, use.units).gross : 0;
      off = use ? Math.min(use.off(full), full) * on / gross : 0;
    }
    return Math.max(0, Math.min(part, Math.floor(Math.min(off, maxMinor) - (alone ? gross - part + ofFee(offered) : 0) + 1e-6)));
  };

  // people: { gift, own (units of each line), who (a friend's id) }. Each gift is a deal of kind "gift" with its who; fee: off the delivery fee.
  const amounts = (lines, charges, mode, people, now = new Date()) => {
    const of = ({ own }) => own ? lines.map((line, at) => ({ ...line, own: own[at] })) : lines, run = runOf(charges, mode, now), without = run(lines, true);
    const minors = people.length > 1 ? people.map(one => takes(of(one), one.gift, mode, without)) : [1];
    if (minors.filter(Boolean).length > 1) {
      const gifts = people.flatMap(({ gift, who }, at) => minors[at] ? [{ id: who ? 'friend-gift' : 'loyalty-gift', kind: 'gift', name: gift.name, minor: minors[at], who, fee: gift.deal?.kind === 'free_delivery' }] : []);
      const ofFee = total(gifts.map(one => one.fee ? one.minor : 0)), sums = moneyOff(lines, without, total(minors) - ofFee, run);
      return { ...sums, totalMinor: sums.totalMinor - ofFee, deals: [...gifts, ...without.deals], saved: gifts.find(one => !one.who)?.minor };
    }
    const one = people[minors.findIndex(Boolean)];
    if (!one) return without;
    const sums = SiteGift.amounts(of(one), charges, mode, one.gift, now), [first] = sums.deals;
    return one.who && first?.id === 'loyalty-gift' ? { ...sums, deals: [{ ...first, id: 'friend-gift', who: one.who }, ...sums.deals.slice(1)] } : sums;
  };

  const ar = document.documentElement.lang === 'ar', slug = globalThis.__nextapSiteData.publicPageSlug;
  const w = ar ? { row: n => `هدية ${n}: `, mine: 'هديتك: ', WHY: {
    used: n => `هدية ${n} استُخدمت من قبل.`, held: n => `هدية ${n} في طلب آخر الآن.`, off: n => `الهدايا متوقفة هنا الآن. هدية ${n} تبقى محفوظة.`, words: n => `هدية ${n} لا تعمل من السلة. كودها يُعرض على الكاشير.`,
    cart: n => `هدية ${n} لا تُستخدم على هذا الطلب. تبقى محفوظة.`, wa: n => `هدية ${n} لا تعمل مع طلب واتساب. تبقى محفوظة.`, invalid: n => `هدية ${n} لم تعد صالحة.` } }
    : { row: n => `${n}'s gift: `, mine: 'Your gift: ', WHY: {
      used: n => `${n}'s gift was already used.`, held: n => `${n}'s gift is in another order now.`, off: n => `Gifts are paused here now. ${n}'s gift stays saved.`, words: n => `${n}'s gift does not work in the cart. Its code is for the cashier.`,
      cart: n => `${n}'s gift is not used on this order. It stays saved.`, wa: n => `${n}'s gift does not work on WhatsApp orders. It stays saved.`, invalid: n => `${n}'s gift no longer works.` } };

  // What is known of each friend's gift, by the friend's own code they showed: { at, gift, why }; a newer one from that friend is asked again.
  const known = new Map(), AGAIN = 15e3;
  const ask = (key, code) => {
    const has = known.get(key);
    if (has?.gift || has?.why || Date.now() - has?.at < AGAIN) return has;
    known.set(key, { at: Date.now() });
    fetch(`/api/loyalty/card/${slug}`, { method: 'POST', body: JSON.stringify({ code, gift: 1 }) }).then(async reply => {
      if (!reply.ok && reply.status !== 404) return;
      const card = await reply.json(), why = card.state === 'off' ? 'off' : card.state !== 'card' ? 'invalid' : !card.code ? 'used' : card.held ? 'held' : card.gift ? '' : 'words';
      known.set(key, why ? { why } : { gift: { ...card.gift, name: (ar && card.rewardAr) || card.rewardEn || card.rewardAr || '' } });
      Cart.sync();
    }).catch(() => {});
    return known.get(key);
  };

  let friends = [];   // as last priced: { who, key, code, name, gift, own, why }
  // mine: this phone's own gift when it is chosen, { gift, own, code }; chat: an order that goes by WhatsApp has no Confirm that could use a gift
  const price = (lines, charges, mode, at, mine, chat) => {
    const codes = new Set([mine?.code]);   // one code twice is one gift
    friends = SiteSplit.people().filter(({ gift }) => gift && !codes.has(gift) && codes.add(gift)).map(({ id, name, gift: code, t }) => {
      const key = id + t, { gift, why } = ask(key, code), isolated = `\u2068${name}\u2069`;
      return { who: id, key, code, name: isolated, own: SiteSplit.own(lines, id), why: chat ? 'wa' : why, gift: gift && { ...gift, name: w.row(isolated) + gift.name } };
    });
    const ready = friends.filter(one => one.gift && !one.why), sums = amounts(lines, charges, mode, [...(mine ? [ready.length ? { ...mine, gift: { ...mine.gift, name: mine.gift.name.replace(/^[^:]*: /, w.mine) } } : mine] : []), ...ready], at);
    for (const one of ready) if (!sums.deals.some(deal => deal.who === one.who)) one.why = 'cart';
    draw();
    return sums;
  };
  // list: the server's { at, why }, by the place in the order's friendGifts
  const gone = (list, { friendGifts }) => {
    for (const { at, why } of list) { const one = friends.find(({ code }) => code === friendGifts[at]?.code); if (one) known.set(one.key, { why }); }
  };

  // under the gift's own line, above the fees: the cart's order is .gl's (gift-line.js)
  const host = Object.assign(document.createElement('div'), { className: 'gl' });
  const draw = () => {
    const place = document.getElementById('cart-summary'), off = friends.filter(one => one.why);
    if (!off.length) return host.remove();
    Cart.roll(host, `<p role="status">${off.map(one => `<b>${SiteEscape.html((w.WHY[one.why] || w.WHY.invalid)(one.name))}</b>`).join('')}</p>`);
    if (host.parentNode !== place) place.prepend(host);
  };
  const { gifts } = SiteSplit;   // the order carries a friend's gift unless it is known that it cannot be used
  SiteSplit.gifts = () => gifts(SiteSplit.people().filter(({ id }) => friends.some(one => one.who === id && !one.why)));
  window.SiteFriendGifts = { amounts, price, gone };
  window.Cart?.sync();
})();

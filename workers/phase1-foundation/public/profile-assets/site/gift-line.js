/* The loyalty gift's one line in the guest's cart (owner, Dec 28): "Your gift is ready" with Use it now, then the gift on the bill and what it
   saves. Under Share cart with friends while the cart has items, and in the stamps card while it is empty. Loaded by cart.js (Cart.gift),
   with gift.js, only on a phone whose count (stamps.js, 'nextap:stamps:<slug>') has a ready gift that works in the cart; nobody else downloads it.
   Use it now keeps the choice ('nextap:use:<slug>', the gift's own code), so it holds through a reload and is another choice for the next gift.
   With one item to give that has no choices, that tap also puts it in the cart. Nothing is used by it: the server holds the gift when the order
   is sent and staff's Confirm uses it. An order this phone sent with the gift has it until the café answers. The server's no
   comes back as SiteGiftLine(reason), and the gift goes off with why.
   In a shared cart a friend's phone sends its gift with its items (share, drawn by group-cart.js), and on the phone that orders friend-gifts.js
   prices every gift.
   Excludes the price (gift.js, the same steps as the server) and what became of the gift after the order (order-ready.js). Exposes
   window.SiteGiftLine: draws again; amounts, the cart's sums with the gift; body, what the order carries of it; share. */
(() => {
  const data = globalThis.__nextapSiteData, slug = data.publicPageSlug, esc = SiteEscape.html, ar = document.documentElement.lang === 'ar';
  const w = ar
    ? { row: 'هدية: ', ready: 'هديتك جاهزة', use: 'استخدمها الآن', off: 'ليس الآن', on: 'هديتك في الفاتورة', save: m => `وفّرت ${m}`, held: 'هديتك في الطلب الذي أرسلته', next: 'هديتك ستُضاف إلى طلبك', menu: 'افتح المنيو', add: 'أضفها',
      need: n => `أضف ${n} لاستخدام هديتك`, or: ' أو ', and: ' و', any: 'صنفًا تعمل عليه', more: m => `أضف بقيمة ${m} لاستخدام هديتك`, best: 'عروضك الآن أوفر. هديتك تبقى محفوظة لك.', mode: 'هديتك لا تعمل مع طريقة الاستلام هذه. تبقى محفوظة لك.', wa: 'اعرض كود هديتك على الكاشير. لا تعمل مع طلب واتساب.',
      goes: 'هديتك ستُستخدم على أصنافك أنت.', no: 'ليس هذه المرة', stays: 'هديتك تبقى محفوظة لك.', yes: 'استخدمها', full: 'أصنافك كثيرة على هذا الكود، فلم تُضف هديتك. تبقى محفوظة لك.' }
    : { row: 'Gift: ', ready: 'Your gift is ready', use: 'Use it now', off: 'Not now', on: 'Your gift is on the bill', save: m => `You save ${m}`, held: 'Your gift is in the order you sent', next: 'Your gift goes on your next order', menu: 'Open the menu', add: 'Add it',
      need: n => `Add ${n} to use your gift`, or: ' or ', and: ' and ', any: 'an item it works on', more: m => `Add ${m} more to use your gift`, best: 'Your offers save more now. Your gift stays saved.', mode: "Your gift doesn't work with this order type. It stays saved.", wa: "Show your gift code to the cashier. It doesn't work on WhatsApp orders.",
      goes: 'Your gift will be used on your own items.', no: 'Not this time', stays: 'Your gift stays saved.', yes: 'Use it', full: 'Your items fill this code, so your gift is not in it. It stays saved.' };
  const KEY = kept => `nextap:${kept}:${slug}`;
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const put = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ } };
  const money = minor => `${(minor / 100).toFixed(2)}${ar ? '\u00a0' : ' '}${CURRENCY}`;
  const name = card => (ar && card.rewardAr) || card.rewardEn || card.rewardAr || '';

  /** The gift this phone can use: { code, card, held }, or nothing. */
  const mine = () => {
    const { code, card } = read(KEY('stamps')) || {};
    return code && card?.gift && card.rewardsReady ? { code, card,
      held: card.held || ['sent', 'made'].some(list => [].concat(read(KEY(list)) || []).some(o => !o.off && o.body?.gift === code)) } : undefined;
  };
  // an order that only goes by WhatsApp has no Confirm that could use a gift
  const byChat = mode => (mode === 'dine_in' ? !slug && !data.waiter : !slug || !!data.settings.booking || !!data.settings.remote?.wa);

  let now = { lines: [], mode: 'dine_in' }, why = '', asked;   // now: the cart as it was last priced (theirs: the gift would work on a friend's item); why: the server's no, until the next choice
  const chosen = g => g && read(KEY('use')) === g.code;
  const amounts = (lines, charges, mode, at) => {
    const g = mine(), on = chosen(g) && !g.held && !byChat(mode) && g.card.gift !== 1 && globalThis.SiteGift;
    // a shared cart: the gift works on this phone's own items only, and waits for cart-split.js, which knows them
    const own = window.SiteSplit ? SiteSplit.own(lines) : read(`nextap:group:${data.catalog.pageId}`)?.from && [], gift = on && { ...g.card.gift, name: w.row + name(g.card) };
    const price = list => (gift ? SiteGift.amounts(list, charges, mode, gift, at) : SiteCartOrder.amounts(list, charges, mode, at));
    const has = sums => sums.deals.some(d => d.id === 'loyalty-gift'), list = own ? lines.map((line, i) => ({ ...line, own: own[i] || 0 })) : lines, sums = window.SiteFriendGifts ? SiteFriendGifts.price(lines, charges, mode, at, gift && { gift, own, code: g.code }, byChat(mode)) : price(list);
    now = { lines: list, mode, used: has(sums) && g.code, saved: sums.saved, theirs: own && !has(sums) && has(price(lines)) };
    draw();
    return sums;
  };

  // the items the gift gives and the cart does not have: any one of them, or (a combo) every one
  const missing = ({ ids, deal = {} }) => {
    const list = ids || (deal.kind === 'buy_get' ? deal.freeIds || deal.productIds : []), has = id => now.lines.some(line => line.productId === id && line.own !== 0);
    return !ids && list.some(has) ? [] : list.filter(id => !has(id)).map(id => PRODUCTS.find(p => p.id === id)).filter(p => p && !p.soldOut);
  };
  const simple = g => { const list = missing(g); return list.length && (g.ids || list.length === 1 && !g.deal.buy) && list.every(p => !p.options?.length && !window.SiteCartTimes?.off(p.id)) ? list : undefined; };
  // what the line says, and its one button
  const said = g => {
    if (why) return [why];
    if (g.held) return [w.held];
    const { gift } = g.card, { deal = {} } = gift, sum = now.lines.reduce((all, line) => all + Math.round(line.priceMinor * (line.own ?? line.qty)), 0), list = missing(gift), next = simple(gift) ? [w.add, 'add'] : [w.menu, 'menu'];
    if (byChat(now.mode)) return [w.wa];
    if (!chosen(g)) return [w.ready, w.use, 'on'];
    if (now.used) return [w.on, w.off, 'off', w.save(money(now.saved))];
    if (deal.modes && !deal.modes.includes(now.mode)) return [w.mode];
    if (!now.lines.length) return [w.next, w.menu, 'menu'];
    if (now.theirs) return [SiteGift.why('own', ar && 'ar'), ...next];
    if (deal.minSubtotalMinor > sum) return [w.more(money(deal.minSubtotalMinor - sum)), w.menu, 'menu'];
    if (list.length) return [w.need(gift.ids ? list.map(p => p.name).join(w.and) : list.length < 3 && !deal.buy ? list.map(p => p.name).join(w.or) : w.any), ...next];
    return [w.best];
  };

  const host = document.createElement('div');
  host.className = 'gl';
  let html = '';
  const draw = () => {
    const g = mine(), full = now.lines.length, place = full ? document.querySelector('#cart-summary .cart-sum-lines') : document.querySelector('#cart-stamps section');
    if (g?.card.gift === 1) { if (asked !== g.code) { asked = g.code; globalThis.SiteStamps?.({}); } return; }   // a gift just won: what it does here is read once
    if (!full) why = '';   // its order went
    if (!(g || why) || !place) return host.remove();
    const [text, word, act, more = why || g.held ? '' : name(g.card)] = said(g);
    const next = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11h16v9H4zM3 7.500h18V11H3zM12 7.500V20M12 7.500C9 7.500 7 6 7.600 4.500S11 4 12 7.500c1-3.500 3.800-4.500 4.400-3S15 7.500 12 7.500z"/></svg><p role="status"><b>${esc(text)}</b>${more ? `<span dir="auto">${Cart.rolled(more)}</span>` : ''}</p>${act ? `<button class="cart-act" type="button" data-gl="${esc(act)}">${esc(word)}</button>` : ''}`;
    if (next !== html) Cart.roll(host, html = next);
    host.classList.toggle('is-on', !!now.used);
    if (full ? host.nextSibling !== place : host.parentNode !== place) { if (full) place.before(host); else place.append(host); }
    // in an order: its code opens nothing at the counter either
    if (!full) for (const el of place.querySelectorAll('.cart-code, .cart-line + .cart-desc')) el.hidden = !!g.held;
  };
  // what the item window's Add would keep, at the menu's price; no choices to make
  const add = list => {
    const KEPT = `nextap:cart:${data.catalog.pageId}`, lines = SiteCartOrder.fromStored(read(KEPT), Date.now()) || [];
    put(KEPT, SiteCartOrder.toStored([...lines, ...list.map(p => ({ productId: p.id, name: p.name, qty: 1, options: [], priceMinor: Math.round(p.price * 100) }))], Date.now()));
    Cart.sync();
  };
  host.addEventListener('click', event => {
    const act = event.target.closest('[data-gl]')?.dataset.gl, g = mine();
    if (!act || !g) return;
    const empty = !now.lines.length;
    window.siteTap?.();
    if (act === 'on' || act === 'off') { put(KEY('use'), act === 'on' ? g.code : ''); Cart.sync(); }
    const list = (act === 'on' && !now.used || act === 'add') && simple(g.card.gift);
    if (list) add(list); else if (act === 'menu' || act === 'on' && empty) document.querySelector('.tab[data-index="1"]').click();
  });
  document.head.append(Object.assign(document.createElement('style'), { textContent: `.gl{order:3;display:flex;align-items:center;gap:10px;min-height:46px;padding:8px 0;border-bottom:1px dotted rgb(0 0 0/.33)}
.gl svg{flex:none;width:20px;height:20px;fill:none;stroke:var(--primary);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.gl p{flex:1;min-width:0;margin:0;display:grid}.gl b{color:var(--primary);font:600 var(--fs-body)/1.3 'Open Sans',Tajawal,sans-serif}
.gl span{color:var(--small-txt);font:400 var(--fs-small)/1.4 'Open Sans',Tajawal,sans-serif}.gl button{position:relative}.gl button::before{content:"";position:absolute;inset:-9px}.gl.is-on svg{fill:var(--accent)}#cart-stamps .gl{border:0}` }));

  // reason: the server's (domain/loyalty-gift-order.ts GiftMissed)
  let was, kept;   // kept: the gift this phone keeps out of its code for a friend's cart
  // for group-cart.js, as this phone's items go to a friend's: the gift's code, unless it is kept or there is no room (full); its line goes after `slot`
  const share = (turn, full, slot) => {
    const g = mine();
    if (!g || g.held) return {};
    if (turn) kept = kept !== g.code && g.code;
    const on = kept !== g.code;
    slot?.insertAdjacentHTML('afterend', `<p class="pay-note" role="status">${esc(on ? full ? w.full : w.goes : w.stays)}</p>${on && full ? '' : `<button class="cart-act" type="button" data-gc="gift" style="border:0;height:44px;margin:0">${esc(on ? w.no : w.yes)}</button>`}`);
    return { code: on && !full ? g.code : '' };
  };
  // gone: the friends' gifts that order (body) could not use
  globalThis.SiteGiftLine = Object.assign((reason, gone, body) => {
    if (gone) window.SiteFriendGifts?.gone(gone, body);
    if (reason) { why = SiteGift.why(reason, ar ? 'ar' : 'en'); put(KEY('use'), ''); return globalThis.SiteStamps?.({}); }
    // the kept card changed (stamps.js calls after each read): priced again when that changes the cart, else only drawn
    const g = mine(), is = JSON.stringify([g, chosen(g), !globalThis.SiteGift]);
    if (is === was) return draw();
    if (was && g && g.code !== JSON.parse(was)[0]?.code) why = '';
    was = is;
    Cart.sync();
  }, { amounts, share, body: () => (now.used ? { gift: now.used, own: window.SiteSplit?.own() } : undefined) });
  // gift.js comes beside this file, before or after it
  const start = (tries = 50) => (globalThis.SiteGift || !tries ? SiteGiftLine() : setTimeout(start, 100, tries - 1));
  start();
})();

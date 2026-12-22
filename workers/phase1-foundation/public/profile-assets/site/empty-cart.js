/* What a returning guest sees under the empty cart (owner, Dec 22), all from this phone and the page's own menu, with no request
   for data. Loaded by cart.js (lazy-loader.js's window.SiteEmptyCart) only when the cart is empty and this phone keeps a last
   order or a stamp count, so a new guest never downloads it.
   Order again: the last order ('nextap:last:<pageId>', written by cart.js as an order goes, in the saved cart's format) with one
   button that puts it back in the cart at the menu's prices of now. Nothing is ordered by that tap. An item that is sold out or
   gone, or whose choice is, or that now asks for a choice the guest never made, is left out and named in a note. Not shown while
   an order waits for staff (sent-order.js's cards), so the same order is not sent twice by mistake.
   Stamps: how many are left to the free item, with dots like a paper card, or that the reward is ready, from the count phone.js
   keeps ('nextap:stamps:<slug>'); nothing with loyalty off or no count yet. phone.js calls SiteEmptyCart after it reads a new one.
   Excludes the empty cart's own card (cart.js) and reading the count (phone.js). Exposes window.SiteEmptyCart. */
(() => {
  const data = globalThis.__nextapSiteData;
  const ar = document.documentElement.lang === 'ar';
  const esc = SiteEscape.html;
  const CART_KEY = `nextap:cart:${data.catalog.pageId}`, LAST_KEY = `nextap:last:${data.catalog.pageId}`;
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  // Arabic counts: 1 ختم, 2 ختمان, 3 to 10 أختام, from 11 ختمًا (the owner's target is 2 to 20)
  const w = ar
    ? { again: 'اطلب مرة أخرى', out: 'بدون (نفد أو تغيّر)', ready: 'هديتك جاهزة', stamps: 'الأختام: {n} من {of}',
      left: (n, r) => `باقي لك ${n === 1 ? 'ختم واحد' : n === 2 ? 'ختمان' : n < 11 ? `${n} أختام` : `${n} ختمًا`} للحصول على ${r || 'هديتك'}` }
    : { again: 'Order again', out: 'Left out (sold out or changed)', ready: 'Your free item is ready', stamps: 'Stamps: {n} of {of}',
      // "A free coffee" reads "for a free coffee"; a name such as "BLT" stays as written (domain/loyalty-page-line.ts lowerFirst)
      left: (n, r) => `${n} more ${n === 1 ? 'stamp' : 'stamps'} for ${r ? r.replace(/^[A-Z](?=[a-z]*(\s|$))/, c => c.toLowerCase()) : 'your free item'}` };

  // The last order against the menu of now: add, the lines that can go in the cart (at today's prices), and out, the rest.
  // A bundle offer's id is its place in the offers list, so another offer may stand there now: its name must match too.
  const split = (saved, products) => {
    const add = [], out = [];
    for (const line of SiteCartOrder.fromStored(saved, saved?.updatedAt) || []) {
      const item = SiteCartOrder.itemFromLine(line, products), product = products.find(p => p.id === line.productId);
      const ok = product && !product.soldOut && (product.name === line.name || !/^__bundle/.test(product.id))
        && item.options.every(o => product.options.some(g => g.label === o.name && g.choices.some(c => c.label === o.value && !c.soldOut)))
        && product.options.every(g => !g.required || item.options.some(o => o.name === g.label));
      if (ok) add.push({ ...item, priceMinor: Math.round(product.price * 100) }); else out.push(item);
    }
    return { add, out };
  };

  const againHTML = ({ add, out }) => {
    // each item keeps its own reading direction, so an English name on an Arabic page does not pull the next count to its side
    const names = items => items.map(it => `<bdi>${esc(it.qty)} × ${esc(it.name)}${it.options.length ? ` (${esc(it.options.map(o => o.value).join(SiteCopy.t(', ')))})` : ''}</bdi>`).join(SiteCopy.t(', '));
    return add.length ? '<section class="cart-card cart-empty"><p class="cart-card-title">' + w.again + '</p><p class="cart-desc">' + names(add) + '</p>'
      + (out.length ? '<p class="cart-desc">' + w.out + ': ' + names(out) + '</p>' : '')
      + '<button class="cart-group cart-again" type="button">' + SiteCopy.t('Add to cart') + '</button></section>' : '';
  };

  const stampsHTML = card => {
    if (!data.loyalty || card?.state !== 'card' || !(card.stampsNeeded > 0)) return '';
    const { stamps, stampsNeeded: of, rewardsReady } = card, left = Math.max(0, of - stamps), reward = (ar ? card.rewardAr || card.rewardEn : card.rewardEn || card.rewardAr) || '';
    const title = rewardsReady > 0 ? w.ready + (reward && ': ' + reward) : w.left(left, reward);
    const dot = 'width:16px;height:16px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--primary)';
    // a ready reward with nothing toward the next one shows no row of empty dots
    return '<section class="cart-card cart-empty"><p class="cart-card-title">' + esc(title) + '</p>'
      + (stamps > 0 || !(rewardsReady > 0) ? '<div aria-hidden="true" style="display:flex;flex-wrap:wrap;gap:var(--space-15)">'
        + `<i style="${esc(dot)};background:var(--primary)"></i>`.repeat(stamps) + `<i style="${esc(dot)}"></i>`.repeat(left) + '</div>'
        + '<p class="cart-desc">' + esc(SiteCopy.t(w.stamps, { n: stamps, of })) + '</p>' : '') + '</section>';
  };

  // One host after the empty cart's own card; cart.js drops it with the list it rebuilds, and the next paint puts it back.
  const host = document.createElement('div');
  host.style.display = 'contents';
  let shown = '', watched;
  // PRODUCTS is catalog.js's list, which menu-refresh.js keeps current; cart.js paints again after each such change
  const last = () => split(read(LAST_KEY), PRODUCTS);
  const paint = () => {
    const list = document.getElementById('cart-items');
    if (!list?.querySelector('[data-browse]')) return;
    // a waiting order's card comes or goes beside the list: Order again hides or shows with it
    if (!watched) (watched = new MutationObserver(paint)).observe(list.parentNode, { childList: true });
    const waiting = [].concat(read(`nextap:sent:${data.publicPageSlug}`) || []).some(o => Date.now() - o.at < 36e5);
    const html = (waiting ? '' : againHTML(last())) + stampsHTML(read(`nextap:stamps:${data.publicPageSlug}`)?.card);
    if (html !== shown) host.innerHTML = shown = html;
    if (host.parentNode !== list) list.append(host);
  };
  host.addEventListener('click', e => {
    if (!e.target.closest('.cart-again')) return;
    const { add } = last();
    if (!add.length) return paint();
    try { localStorage.setItem(CART_KEY, JSON.stringify(SiteCartOrder.toStored(add, Date.now()))); } catch { return; }
    window.siteTap?.();
    Cart.sync();   // cart.js reads the saved cart, as it does after a friend's items join it
  });
  globalThis.SiteEmptyCart = Object.assign(paint, { split, againHTML, stampsHTML });   // the parts are for tests
})();

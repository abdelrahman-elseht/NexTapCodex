/* What a returning guest sees under the empty cart (owner, Dec 22), all from this phone and the page's own menu, with no request
   for data. Loaded by cart.js (lazy-loader.js's window.SiteEmptyCart) only when the cart is empty and this phone keeps a last
   order, so a new guest never downloads it.
   Order again: the last order ('nextap:last:<pageId>', written by cart.js as an order goes, in the saved cart's format) with one
   button that puts it back in the cart at the menu's prices of now. Nothing is ordered by that tap. An item that is sold out or
   gone, or whose choice is, or that now asks for a choice the guest never made, is left out and named in a note. Not shown while
   an order waits for staff (sent-order.js's cards), so the same order is not sent twice by mistake.
   Excludes the empty cart's own card (cart.js) and the stamps left (stamps.js, whose card comes after this one). Exposes
   window.SiteEmptyCart. */
(() => {
  const data = globalThis.__nextapSiteData;
  const ar = document.documentElement.lang === 'ar';
  const esc = SiteEscape.html;
  const CART_KEY = `nextap:cart:${data.catalog.pageId}`, LAST_KEY = `nextap:last:${data.catalog.pageId}`;
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const w = ar
    ? { again: 'اطلب مرة أخرى', out: 'بدون (نفد أو تغيّر)' }
    : { again: 'Order again', out: 'Left out (sold out or changed)' };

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
    const html = waiting ? '' : againHTML(last());
    if (html !== shown) host.innerHTML = shown = html;
    if (host.parentNode !== list) list.insertBefore(host, document.getElementById('cart-stamps'));
  };
  host.addEventListener('click', e => {
    if (!e.target.closest('.cart-again')) return;
    const { add } = last();
    if (!add.length) return paint();
    try { localStorage.setItem(CART_KEY, JSON.stringify(SiteCartOrder.toStored(add, Date.now()))); } catch { return; }
    window.siteTap?.();
    Cart.sync();   // cart.js reads the saved cart, as it does after a friend's items join it
  });
  globalThis.SiteEmptyCart = Object.assign(paint, { split, againHTML });   // the parts are for tests
})();

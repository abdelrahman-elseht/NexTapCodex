/* What a returning guest sees under the empty cart (owner, Dec 22), all from this phone and the page's own menu, with no request
   for data. Loaded by cart.js (lazy-loader.js's window.SiteEmptyCart) only when the cart is empty and this phone keeps a last
   order, so a new guest never downloads it.
   Order again: the last order ('nextap:last:<pageId>', written by cart.js as an order goes, in the saved cart's format) with one
   button that puts it back in the cart at the menu's prices of now. Nothing is ordered by that tap. An item that is sold out or
   gone, or whose choice is, or that now asks for a choice the guest never made, is left out and named in a note. Not shown while
   an order's card is on the page (site.css), so the same order is not sent twice by mistake. Under it, until it was answered once, the
   café's Google review.
   Excludes the empty cart's own card (cart.js) and the stamps left (stamps.js, whose card comes after the bill). Exposes
   window.SiteEmptyCart. */
(() => {
  const data = globalThis.__nextapSiteData;
  const esc = SiteEscape.html;
  const LAST_KEY = `nextap:last:${data.catalog.pageId}`, ASKED = `nextap:asked:${data.publicPageSlug}`;
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  // The last order against the menu of now: add, the lines that can go in the cart (at today's prices), and out, the rest.
  // A bundle offer's id is its place in the offers list, so another offer may stand there now: its name must match too.
  const split = (saved, products) => {
    const add = [], out = [];
    for (const line of SiteCartOrder.fromStored(saved, saved?.updatedAt) || []) {
      const item = SiteCartOrder.itemFromLine(line, products), product = products.find(p => p.id === line.productId);
      const ok = product && !product.soldOut && !globalThis.SiteCartTimes?.off(item) && (product.name === line.name || !/^__bundle/.test(product.id))
        && item.options.every(o => SiteCartOrder.isNote(o) || product.options.some(g => g.label === o.name && g.choices.some(c => c.label === o.value && !c.soldOut)))
        && product.options.every(g => !g.required || item.options.some(o => o.name === g.label));
      if (ok) add.push({ ...item, priceMinor: Math.round(product.price * 100) }); else out.push(item);
    }
    return { add, out };
  };

  const againHTML = ({ add, out, total = '' }) => {
    // each item keeps its own reading direction, so an English name on an Arabic page does not pull the next count to its side
    const names = items => items.map(it => `<bdi>${esc(it.qty)} × ${esc(it.name)}</bdi>`).join(SiteCopy.t(', '));
    // asked for once: order-card.js keeps the answer (a tap on it, or No, thanks)
    const google = !read(ASKED) && document.querySelector('[href="#site-icon-google"]')?.closest('a')?.href;
    return add.length ? `<section><div class="bill-head"><p class="bill-shop">${SiteCopy.t('Your last order')}</p><b dir="auto">${esc(total)}</b></div>
      <div class="last-row"><span class="last-pile">${add.slice(0, 3).map(it => it.photo && `<img src="${esc(it.photo)}" alt="">`).join('')}</span><p class="cart-desc">${names(add)}</p></div>
      ${out.length ? `<p class="cart-desc">${SiteCopy.t('Sold out or changed')}: ${names(out)}</p>` : ''}<button class="cart-confirm cart-again" type="button">${SiteCopy.t('Order it again')}</button>
      ${google ? `<div class="last-row"><p class="cart-desc">${SiteCopy.t('How was it?')}</p><a class="cart-act" href="${esc(google)}" target="_blank" rel="noopener">${SiteCopy.t('Review us on Google')}</a></div>` : ''}</section>` : '';
  };

  // One host after the empty cart's own card; cart.js drops it with the list it rebuilds, and the next paint puts it back.
  const host = document.createElement('div');
  let shown;
  // PRODUCTS is catalog.js's list, which menu-refresh.js keeps current; cart.js paints again after each such change
  const last = (kept = read(LAST_KEY)) => ({ ...split(kept, PRODUCTS), total: kept?.total });
  const paint = () => {
    const list = document.getElementById('cart-items');
    if (!list?.querySelector('[data-browse]')) return;
    const html = againHTML(last());
    list.classList.toggle('is-again', !!html);
    if (html !== shown) host.innerHTML = shown = html;
    if (host.parentNode !== list) list.prepend(host);
  };
  host.addEventListener('click', e => {
    if (e.target.closest('a')) { localStorage.setItem(ASKED, 1); return setTimeout(paint, 600); }
    if (!e.target.closest('.cart-again')) return;
    const { add } = last();
    if (!add.length) return paint();
    try { localStorage.setItem(LAST_KEY.replace('last', 'cart'), JSON.stringify(SiteCartOrder.toStored(add, Date.now()))); } catch { return; }
    window.siteTap?.();
    Cart.sync();   // cart.js reads the saved cart, as it does after a friend's items join it
  });
  globalThis.SiteEmptyCart = Object.assign(paint, { split, againHTML });   // the parts are for tests
})();

/* Menu refresh (lazy: catalog-data.js loads it on the first tap of an item or the cart tab of a published page). A guest who keeps
   the page open sees price and sold-out changes without reloading. The check is the page's own version file (b/<slug>/v, a
   static file the CDN answers: no Worker, no database); only when it differs is the page fetched again, and its data patched into
   catalog.js's PRODUCTS in place, so cards, an open item window and the cart repaint from the same objects. At most one check a
   minute; triggers are an item or the cart tab being tapped, and the tab becoming visible again; phone.js also asks for one at a
   WhatsApp Confirm, whatever the minute (window.SiteMenuCheck). Excludes the version file
   (domain/public-static-version.ts) and the data mapping (catalog-data.js). */
(() => {
  const path = location.pathname.replace(/\/$/, '');
  let last = 0, busy, known = globalThis.__nextapSiteData.v;
  const sig = (p) => JSON.stringify([p.price, p.soldOut, p.was, p.badge, p.stickerLabel, p.options.map((group) => group.choices.map((choice) => [choice.soldOut, choice.price]))]);

  // Patches each product from the fresh mapping; a product (or bundle offer) the page no longer lists reads as sold out, and so
  // does a bundle offer whose place now holds another title (its id is that place): the cart must not take the other's price.
  const patch = ({ OFFERS, PRODUCTS: fresh }) => {
    const byId = new Map;
    fresh.forEach((p) => byId.set(p.id, p));
    OFFERS.forEach((o) => byId.set(o.cartProductId + o.title, { price: o.priceMinor / 100, was: o.was, soldOut: o.soldOut, options: o.options }));
    return PRODUCTS.filter((p) => {
      const before = sig(p), now = byId.get(p.id) || byId.get(p.id + p.name);
      if (!now) p.soldOut = true;
      else {
        'price was badge stickerLabel soldOut'.split(' ').forEach((key) => { if (now[key] === undefined) delete p[key]; else p[key] = now[key]; });
        p.options.forEach((group, i) => group.choices.map((choice, j) => {
          const next = now.options[i]?.choices[j];
          if (next?.id === choice.id) Object.assign(choice, { soldOut: next.soldOut, price: next.price });
        }));
      }
      return before !== sig(p);
    });
  };

  // "Sold out" after the name of each cart line whose item is sold out, plain again once it is back (cart.js keeps the line
  // out of the total and of the order sent). Run after each update and whenever cart.js rebuilds its list.
  const mark = () => document.querySelectorAll('.cart-name').forEach((name) => {
    const sold = ` · ${SiteCopy.t('Sold out')}`, was = name.textContent, base = was.replace(sold, '');
    const text = PRODUCTS.find((p) => p.name === base)?.soldOut ? base + sold : base;
    if (was !== text) name.textContent = text;
  });

  // At most one a minute, unless `now` (phone.js, at a WhatsApp Confirm). One at a time: a second caller gets the one on its way.
  const check = globalThis.SiteMenuCheck = (now) => busy ||= (Date.now() - last > 6e4 || now) && (async () => {
    last = Date.now();
    try {
      const version = await fetch(path + '/v');
      if (!version.ok || (await version.text()).trim() === known) return;
      // no-cache: a page loaded under a minute ago would else answer from the browser's own copy, with the old prices
      const next = JSON.parse((await (await fetch(path, { cache: 'no-cache' })).text()).match(/id="nextap-site-data">([^<]*)</)[1]);
      if (next.v === known) return;
      known = next.v;
      const changed = patch(SiteCatalogData.map(next, Date.now()));
      if (!changed[0]) return;
      changed.forEach((p) => {
        const old = p.node, card = old && productCard(p);
        if (!old) return;
        card.querySelector('.product-photo').replaceWith(old.querySelector('.product-photo'));
        old.replaceChildren(...card.childNodes);
        old.setAttribute('aria-label', card.getAttribute('aria-label'));
        old.classList.toggle('is-sold-out', Boolean(p.soldOut));
      });
      if (current && itemSheet.open) {
        sheetPrice.firstElementChild.firstChild.data = current.price.toFixed(2) + ' ';
        syncOptionGroups();
        updatePrice();
      }
      window.Cart?.sync();
      mark();
      const note = Object.assign(document.createElement('p'), { className: 'add-note', textContent: SiteCopy.t('Menu updated') });
      note.setAttribute('role', 'status');
      document.getElementById(itemSheet.open ? 'add-cart' : 'cart-items')?.before(note);
      setTimeout(() => note.remove(), 6e3);
    } catch { /* offline or a missing file: the page stays as it is until the next check */ } finally { busy = 0; }
  })();

  document.addEventListener('click', (event) => event.target.closest?.('[data-md-trigger], .tab[data-index="2"]') && check());
  document.addEventListener('visibilitychange', () => document.hidden || check());
  const list = document.getElementById('cart-items');
  if (list) new MutationObserver(mark).observe(list, { childList: true });
  check();
  mark();
})();

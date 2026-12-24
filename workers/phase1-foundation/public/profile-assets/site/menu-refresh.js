/* Menu refresh (lazy: catalog-data.js loads it on the first tap of an item or the cart tab of a published page). A guest who keeps
   the page open sees price and sold-out changes without reloading. The check is the page's own version file (b/<slug>/v, a
   static file the CDN answers: no Worker, no database); only when it differs is the page fetched again, and its data patched into
   catalog.js's PRODUCTS in place, so cards, an open item window and the cart repaint from the same objects. At most one check a
   minute; triggers are an item or the cart tab being tapped, and the tab becoming visible again; phone.js also asks for one as a
   WhatsApp receipt opens, whatever the minute (window.SiteMenuCheck). Only the file's first line is the version; the second
   is the running "Stop orders", handed with the server's clock to order-times.js (window.SiteVersion). Excludes the version
   file (domain/public-static-version.ts), the data mapping (catalog-data.js) and what a stop does (order-times.js). */
(() => {
  const path = location.pathname.replace(/\/$/, '');
  let known = globalThis.__nextapSiteData.v, last = 0, busy;
  const sig = (p) => JSON.stringify([p.price, p.soldOut, p.was, p.badge, p.stickerLabel, p.options.map((group) => group.choices.map((choice) => [choice.soldOut, choice.price]))]);

  // Patches each product from the fresh mapping; a product (or bundle offer) the page no longer lists reads as sold out, and so
  // does a bundle offer whose place now holds another title (its id is that place): the cart must not take the other's price.
  const patch = ({ PRODUCTS: fresh, OFFERS }) => {
    const byId = new Map(fresh.map((p) => [p.id, p]));
    OFFERS.forEach((o) => byId.set(o.cartProductId + o.title, { price: o.priceMinor / 100, was: o.was, soldOut: o.soldOut, options: o.options }));
    return PRODUCTS.filter((p) => {
      const before = sig(p), now = byId.get(p.id) || byId.get(p.id + p.name);
      if (!now) p.soldOut = true;
      else {
        'price was badge stickerLabel soldOut'.split(' ').forEach((key) => { if (now[key] === undefined) delete p[key]; else p[key] = now[key]; });
        p.options.forEach((group, i) => group.choices.forEach((choice, j) => {
          const next = now.options?.[i]?.choices[j];
          if (next?.id === choice.id) Object.assign(choice, { soldOut: next.soldOut, price: next.price });
        }));
      }
      return sig(p) !== before;
    });
  };

  // "Sold out" after the name of each cart line whose item is sold out, plain again once it is back (cart.js keeps the line
  // out of the total and of the order sent). Run after each update and whenever cart.js rebuilds its list.
  const mark = () => document.querySelectorAll('.cart-name').forEach((name) => {
    const sold = ` · ${SiteCopy.t('Sold out')}`, base = name.textContent.replace(sold, '');
    const text = PRODUCTS.find((p) => p.name === base)?.soldOut ? base + sold : base;
    if (name.textContent !== text) name.textContent = text;
  });

  const tell = () => globalThis.SiteOrderTimes?.();   // order-times.js, once it is in

  async function check() {
    if (busy || Date.now() - last < 6e4) return;
    busy = true;
    last = Date.now();
    try {
      const version = await fetch(`${path}/v`);
      if (!version.ok) return;
      // the first line is the menu version, the second the running "Stop orders"
      const [token, stops] = (await version.text()).trim().split('\n');
      // for order-times.js: the stops, and the answer's clock beside this phone's
      globalThis.SiteVersion = [stops, version.headers, Date.now()];
      tell();
      if (token === known) return;
      // no-cache: a page loaded under a minute ago would else answer from the browser's own copy, with the old prices
      const page = /id="nextap-site-data">([^<]*)</.exec(await (await fetch(path, { cache: 'no-cache' })).text());
      const next = page && JSON.parse(page[1]);
      if (!next || next.v === known) return;
      known = next.v;
      globalThis.SiteNext = next;   // order times published meanwhile
      tell();
      const changed = patch(SiteCatalogData.map(next, Date.now()));
      if (!changed.length) return;
      changed.forEach((p) => {
        const old = p.node, card = old && productCard(p);
        if (!card) return;
        card.querySelector('.product-photo').replaceWith(old.querySelector('.product-photo'));
        old.replaceChildren(...card.childNodes);
        old.setAttribute('aria-label', card.getAttribute('aria-label'));
        old.classList.toggle('is-sold-out', !!p.soldOut);
      });
      if (current && itemSheet.open) {
        sheetPrice.firstElementChild.firstChild.data = `${current.price.toFixed(2)} `;
        syncOptionGroups();
        updatePrice();
      }
      window.Cart?.sync();
      mark();
      const note = Object.assign(document.createElement('p'), { className: 'add-note', textContent: SiteCopy.t('Menu updated') });
      note.setAttribute('role', 'status');
      document.getElementById(itemSheet.open ? 'add-cart' : 'cart-items')?.before(note);
      setTimeout(() => note.remove(), 6e3);
    } catch { /* offline or a missing file: the page stays as it is until the next check */ } finally { busy = false; }
  }

  // phone.js, as a WhatsApp receipt opens: check at once, whatever the minute (order-times.js, soon: within the minute rule)
  globalThis.SiteMenuCheck = (soon) => { if (!soon) last = 0; check(); };
  document.addEventListener('click', (event) => { if (event.target.closest?.('[data-md-trigger], .tab[data-index="2"]')) check(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  const list = document.getElementById('cart-items');
  if (list) new MutationObserver(mark).observe(list, { childList: true });
  mark();
  check();
})();

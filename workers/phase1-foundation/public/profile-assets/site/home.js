/* The Home page's own small moments; nothing here runs while the page scrolls, and nothing loads for them:
   - the small header with the name and the open line, which comes down once the big name has gone up;
   - a returning guest's last order, first in the light block (.home-do), from this phone alone: what cart.js keeps as an order goes
     ('nextap:last:<pageId>') and the stamps on their card ('nextap:stamps:<slug>', stamps.js). Its button opens the cart and presses the
     same "Order it again" there (empty-cart.js), which puts it back at today's prices; nothing is ordered by that tap. Not shown while
     something is in the cart or an order is on its way;
   - the pen around today's opening hours, drawn when it comes into view (open-status.js puts it on the right day);
   - the taps to a section (data-to) and to the menu (data-open-menu).
   Excludes the rows that move (carousel.js) and the look (site.css). The owner's preview does not load this file. */
(() => {
  const page = document.getElementById('page-home');
  if (!page) return;
  const cap = page.querySelector('.home-cap'), name = page.querySelector('.site-hero-name'), hours = document.getElementById('home-opening-hours');
  const tab = (index) => document.querySelector(`.tab[data-index="${index}"]`);

  if (cap && name) {
    new IntersectionObserver(([entry]) => cap.classList.toggle('is-on', !entry.isIntersecting && entry.boundingClientRect.top < 0), { root: page }).observe(name);
  }
  if (hours) {
    hours.classList.add('pen-waits');
    new IntersectionObserver((entries, seen) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      hours.classList.replace('pen-waits', 'is-seen');
    }, { root: page, rootMargin: '0px 0px -30% 0px' }).observe(hours.querySelector('.hours-row') || hours);
  }

  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const place = page.querySelector('.home-do');
  const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? '' });
  let card = null;
  function lastOrder() {
    // the page's own data is read here only on a phone that keeps an order from somewhere, and cart.js then finds it read
    let kept = false;
    try { kept = Object.keys(localStorage).some((key) => key.startsWith('nextap:last:')); } catch { /* storage is optional */ }
    if (!kept) return;
    const data = globalThis.__nextapSiteData ??= JSON.parse(document.getElementById('nextap-site-data').textContent);
    const id = data.catalog?.pageId, slug = data.publicPageSlug;
    const last = id && read(`nextap:last:${id}`), lines = Array.isArray(last?.lines) ? last.lines : [];
    const show = lines.length && !read(`nextap:cart:${id}`)?.lines?.length && ![].concat(read(`nextap:sent:${slug}`) || []).length;
    card?.remove();
    card = null;
    if (!show) return;
    card = make('section', 'last-order');
    const words = make('div', ''), names = make('b', '');
    lines.forEach((line, at) => {
      if (at) names.append(document.documentElement.lang === 'ar' ? '، ' : ', ');
      names.append(make('bdi', '', line.quantity > 1 ? `${line.quantity} × ${line.name}` : line.name));
    });
    words.append(make('span', '', place.dataset.last), names);
    const stamps = read(`nextap:stamps:${slug}`)?.card, of = stamps?.stampsNeeded;
    if (stamps?.state === 'card' && of > 0 && of <= 12) {
      const row = make('div', 'last-stamps');
      for (let at = 0; at < of; at += 1) row.append(make('i', at < stamps.stamps ? 'is-in' : ''));
      row.append(make('span', '', place.dataset.stampWords.replace('{n}', stamps.stamps).replace('{of}', of)));
      words.append(row);
    }
    const again = make('button', '', place.dataset.again);
    again.type = 'button';
    again.addEventListener('click', () => {
      tab(2)?.click();
      let tries = 0;
      const press = () => { const there = document.querySelector('#page-cart .cart-again'); if (there) there.click(); else if (tries++ < 60) setTimeout(press, 100); };
      press();
    });
    card.append(words, again);
    place.prepend(card);
  }
  if (place?.dataset.last) {
    lastOrder();
    // an order that went, or items added on another tab, change it: looked at again as Home comes back
    new MutationObserver(() => { if (tab(0)?.hasAttribute('aria-current')) lastOrder(); }).observe(document.querySelector('.tabbar') || place, { subtree: true, attributeFilter: ['aria-current'] });
  }

  page.addEventListener('click', (event) => {
    if (event.target.closest('[data-open-menu]')) { tab(1)?.click(); return; }
    const to = event.target.closest('[data-to]')?.dataset.to;
    if (to) document.getElementById(`home-${to}`)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
})();

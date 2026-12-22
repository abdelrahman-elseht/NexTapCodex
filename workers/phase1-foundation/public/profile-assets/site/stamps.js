/* The guest's stamp count on this phone ('nextap:stamps:<slug>'), and what a new stamp shows (owner, Dec 22). Loaded by cart.js
   (lazy-loader.js's window.SiteStamps) only on a phone that keeps a count or a card token, and by sent-order.js when staff
   confirm an order with a stamp. Other guests never download it.
   The count comes from the order's own status answer, which carries it after every stamp (sent-order.js calls
   SiteStamps(reply, when the order was sent)), so it costs no request. It is read from the server (POST /api/loyalty/card/<slug>)
   only while the cart is open: once a day; after an order, 5 minutes after the last read and at most three times, for a stamp
   the page did not hear of; and at most once an hour while a free item shows as ready, so "ready" goes once it was used.
   Under the empty cart: how many stamps are left with dots like a paper card, or the ready reward and how to claim it.
   A new stamp plays its film once: at once for an order sent on this visit, otherwise when the guest next opens the cart (kept as
   `news` until then). show() is the one place that starts it: stamp-card.js (every new stamp) is downloaded only then, and
   last-stamp.js (the chest, with the free item's one-time code) only when the stamp completed the card. Excludes the films
   themselves, the count line at checkout (phone.js) and Order again (empty-cart.js). Exposes window.SiteStamps (load hook, and parts for tests). */
(() => {
  if (globalThis.SiteStamps?.due) return;   // asked for twice while it loaded (cart.js and sent-order.js): one copy runs
  const data = globalThis.__nextapSiteData;
  const slug = data.publicPageSlug, ar = document.documentElement.lang === 'ar', esc = SiteEscape.html;
  const KEY = `nextap:stamps:${slug}`, CARD_KEY = `nextap:card:${slug}`;
  const MIN = 6e4;
  // Arabic counts: 1 ختم, 2 ختمان, 3 to 10 أختام, from 11 ختمًا (the owner's target is 2 to 20)
  const w = ar
    ? { gift: 'هدية', ready: 'هديتك جاهزة', stamps: 'الأختام: {n} من {of}', claim: 'قل رقمك للكاشير لتحصل عليها', code: 'اعرض الكود',
      left: (n, r) => `باقي لك ${n === 1 ? 'ختم واحد' : n === 2 ? 'ختمان' : n < 11 ? `${n} أختام` : `${n} ختمًا`} للحصول على ${r || 'هديتك'}` }
    : { gift: 'Your free item', ready: 'Your free item is ready', stamps: 'Stamps: {n} of {of}', claim: 'Tell the cashier your number to get it', code: 'Show my code',
      // "A free coffee" reads "for a free coffee"; a name such as "BLT" stays as written (domain/loyalty-page-line.ts lowerFirst)
      left: (n, r) => `${n} more ${n === 1 ? 'stamp' : 'stamps'} for ${r ? r.replace(/^[A-Z](?=[a-z]*(\s|$))/, c => c.toLowerCase()) : 'your free item'}` };
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const write = kept => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* storage is optional */ } };
  const token = () => { try { return localStorage.getItem(CARD_KEY) || ''; } catch { return ''; } };
  const rewardOf = card => (ar ? card.rewardAr || card.rewardEn : card.rewardEn || card.rewardAr) || '';
  const isCard = card => card?.state === 'card' && card.stampsNeeded > 0;
  // every stamp on the card, those in ready free items included: it goes up with a stamp and down with a free item given
  const total = card => card.rewardsReady * card.stampsNeeded + card.stamps;

  // whether the count is read again on this cart visit
  const due = (kept, current, now) => !kept || kept.t !== current.slice(-8)
    || !(now - kept.at < (kept.d > 0 ? 5 * MIN : kept.card?.rewardsReady > 0 ? 60 * MIN : 1440 * MIN));
  // What a count says is new since the one kept (was): { added, won }, or nothing. A phone that kept no card yet has news only
  // when the card has its first stamp, or when the count came with the order's own confirm (`own`). `old`: news not shown yet.
  const newsOf = (was, card, old, own) => {
    if (!isCard(card)) return undefined;
    const added = isCard(was) ? total(card) - total(was) : own || total(card) === 1 ? 1 : 0;
    if (added <= 0) return added ? undefined : old;   // a free item was given: what waited is no longer true
    return { added: added + (old?.added || 0), won: Boolean(own?.won || old?.won || (isCard(was) && card.rewardsReady > was.rewardsReady)) };
  };

  const cardHTML = kept => {
    const card = kept?.card;
    if (!data.loyalty || !isCard(card)) return '';
    const { stamps, stampsNeeded: of, rewardsReady } = card, left = Math.max(0, of - stamps), reward = rewardOf(card), ready = rewardsReady > 0;
    const dot = 'width:16px;height:16px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--primary)';
    // a ready reward with nothing toward the next one shows no row of empty dots
    return '<section class="cart-card cart-empty"><p class="cart-card-title">' + esc(ready ? w.ready + (reward && ': ' + reward) : w.left(left, reward)) + '</p>'
      + (ready ? '<p class="cart-desc">' + w.claim + '</p>' : '')
      + (ready && kept.code ? '<button class="cart-group cart-code" type="button">' + w.code + '</button>' : '')
      + (stamps > 0 || !ready ? '<div aria-hidden="true" style="display:flex;flex-wrap:wrap;gap:var(--space-15)">'
        + `<i style="${esc(dot)};background:var(--primary)"></i>`.repeat(stamps) + `<i style="${esc(dot)}"></i>`.repeat(left) + '</div>'
        + '<p class="cart-desc">' + esc(SiteCopy.t(w.stamps, { n: stamps, of })) + '</p>' : '') + '</section>';
  };
  // One host after the empty cart's own card and Order again (empty-cart.js puts itself before it); cart.js drops it with the
  // list it rebuilds, and the list's change puts it back.
  const host = document.createElement('div');
  host.id = 'cart-stamps';
  host.style.display = 'contents';
  let shown = '';
  const list = document.getElementById('cart-items');
  const paint = () => {
    globalThis.SitePhone?.showCount?.();
    if (!list?.querySelector('[data-browse]')) return;
    const html = cardHTML(read());
    if (html !== shown) host.innerHTML = shown = html;
    if (host.parentNode !== list) list.append(host);
  };

  // a file of this folder by its hashed name (the page's list), once; a dropped download is tried again on the next call
  const load = name => new Promise((resolve, reject) => {
    const path = `/profile-assets/site/${name}.js`, map = JSON.parse(document.getElementById('nextap-asset-map')?.textContent || '{}');
    document.body.append(Object.assign(document.createElement('script'), { src: map[path] || path, onload: resolve, onerror: reject }));
  });
  // The page is in view and its intro is over (lazy-loader.js: html[data-intro] is 'off' or missing), so nothing covers the film.
  const inView = () => new Promise(resolve => {
    const look = () => {
      if (document.visibilityState === 'hidden' || (document.documentElement.dataset.intro || 'off') !== 'off') return;
      document.removeEventListener('visibilitychange', look); removeEventListener('nextap:intro', look);
      resolve();
    };
    document.addEventListener('visibilitychange', look); addEventListener('nextap:intro', look);
    look();
  });
  let showing = false;
  // still: open on the last picture, for a guest who asks to see the code again
  const show = still => {
    const kept = read();
    if (showing || !isCard(kept?.card) || !(still || kept.news)) return;
    showing = true;
    // the news goes only once the file is in: a dropped download shows it on the next cart visit
    Promise.all([globalThis.StampCard || load('stamp-card'), inView()]).then(() => {
      const now = read(), { card, news } = now, won = still || news.won, goal = card.stampsNeeded, stamps = won ? goal : card.stamps;
      write({ ...now, news: undefined });
      return new Promise(onClose => StampCard.play({ lang: ar ? 'ar' : 'en', stamps, goal, added: Math.min(news?.added || 1, stamps), reward: rewardOf(card) || w.gift, qr: won && now.code || '', still,
        name: data.settings?.business?.name || '', logo: document.querySelector('img.site-hero-logo'), chest: () => load('last-stamp'), onClose }));
    }).catch(() => {}).finally(() => { showing = false; });
  };

  // shell.js lifts inert off the page it shows
  const cart = document.getElementById('page-cart');
  const isOpen = () => Boolean(cart) && !cart.inert;
  let reading = false;
  const refresh = () => {
    const current = token(), kept = read();
    if (reading || !current || !due(kept, current, Date.now())) return;
    reading = true;
    fetch(`/api/loyalty/card/${encodeURIComponent(slug)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: current }) })
      .then(response => {
        if (response.status === 404) { try { localStorage.removeItem(CARD_KEY); localStorage.removeItem(KEY); } catch { /* storage is optional */ } }
        return response.ok ? response.json() : null;
      })
      .then(card => {
        if (card) {
          // read again: an order's own answer may have come in meanwhile
          const was = read(), moved = JSON.stringify(was?.card) !== JSON.stringify(card);
          // after an order, a count that has not moved yet leaves one read fewer; one that moved is up to date for the day
          write({ at: Date.now(), t: current.slice(-8), card, d: moved || !(was?.d > 0) ? 0 : was.d - 1, news: newsOf(was?.card, card, was?.news),
            code: card.rewardsReady > 0 ? was?.code : undefined });
        }
        paint(); show();
      })
      .catch(() => {}).finally(() => { reading = false; });
  };
  const opened = () => { if (isOpen()) { show(); refresh(); } };
  if (cart) new MutationObserver(opened).observe(cart, { attributes: true, attributeFilter: ['inert'] });
  if (list) new MutationObserver(paint).observe(list, { childList: true });
  host.addEventListener('click', e => { if (e.target.closest('.cart-code')) show(true); });

  // reply: a confirmed order's status answer, { card, won?, code? }, and sentAt when the guest sent it. The kept count takes it
  // over; the same count seen before (read from the server first, or another tab) is no news again.
  const take = (reply, sentAt) => {
    const kept = read(), { card } = reply;
    write({ at: Date.now(), t: token().slice(-8), card, d: 0, news: newsOf(kept?.card, card, kept?.news, reply), code: reply.code || (card.rewardsReady > 0 ? kept?.code : undefined) });
    paint();
    if (isOpen() || sentAt >= performance.timeOrigin) show();
  };
  globalThis.SiteStamps = Object.assign((reply, sentAt) => { if (reply) take(reply, sentAt); else { paint(); opened(); } }, { due, newsOf, cardHTML });
})();

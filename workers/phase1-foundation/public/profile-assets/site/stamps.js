/* The guest's stamp count on this phone ('nextap:stamps:<slug>'), and what a new stamp shows (owner, Dec 22). Loaded by cart.js
   (lazy-loader.js's window.SiteStamps) only on a phone that keeps a count or a card token, and by sent-order.js when staff
   confirm an order with a stamp. Other guests never download it.
   The count comes from the order's own status answer, which carries it after every stamp (sent-order.js calls
   SiteStamps(reply, when the order was sent)), so it costs no request. It is read from the server (POST /api/loyalty/card/<slug>)
   only while the cart is open: once a day; after an order, 5 minutes after the last read and at most three times, for a stamp
   the page did not hear of; and while a free item shows as ready, once each time the guest comes back to the page, so "ready"
   goes once it was used or staff undid the stamp. The read says whether the one-time code still works. Show my code asks
   first too, so nobody walks to the cashier with a dead code; offline, or after 4 s, it shows the code it has.
   A code on screen closes when a read, or an order's answer, says it no longer works.
   SiteStamps({}) (an answer with no card) reads it at once: for a page told that a stamp was taken back.
   Under the empty cart: how many stamps are left, with the card's places drawn as the film's stamps, or the ready reward and how to claim it.
   A new stamp plays its film once: at once for an order sent on this visit, otherwise when the guest next opens the cart (kept as
   `news` until then). show() is the one place that starts it: stamp-card.js (every new stamp) is downloaded only then, and
   last-stamp.js (the chest, with the free item's one-time code) only when the stamp completed the card.
   stamp-sound.js (their soft sounds) comes beside the film. Excludes the films
   themselves, the count line at checkout (phone.js) and Order again (empty-cart.js). Exposes window.SiteStamps (load hook, and parts for tests). */
(() => {
  if (globalThis.SiteStamps?.due) return;   // asked for twice while it loaded (cart.js and sent-order.js): one copy runs
  const data = globalThis.__nextapSiteData;
  const slug = data.publicPageSlug, { lang, dataset } = document.documentElement, ar = lang === 'ar', esc = SiteEscape.html;
  // the English page sets its fonts on its texts, not on the body, where the film would look
  const font = ar ? '' : 'Poppins,sans-serif';
  const KEY = `nextap:stamps:${slug}`, CARD_KEY = `nextap:card:${slug}`;
  // Arabic counts: 1 ختم, 2 ختمان, 3 to 10 أختام, from 11 ختمًا (the owner's target is 2 to 20)
  const w = ar
    ? { gift: 'هدية', ready: 'هديتك جاهزة', claim: 'اعرض الكود للكاشير لتحصل عليها', code: 'اعرض الكود', mine: 'أختامك',
      left: (n, r) => `باقي لك ${n === 1 ? 'ختم واحد' : n === 2 ? 'ختمان' : n < 11 ? `${n} أختام` : `${n} ختمًا`} للحصول على ${r || 'هديتك'}` }
    : { gift: 'Your free item', ready: 'Your free item is ready', claim: 'Show your code to the cashier to get it', code: 'Show my code', mine: 'Your stamps',
      // "A free coffee" reads "for a free coffee"; a name such as "BLT" stays as written (domain/loyalty-page-line.ts lowerFirst)
      left: (n, r) => `${n} more ${n === 1 ? 'stamp' : 'stamps'} for ${r ? r.replace(/^[A-Z](?=[a-z]*(\s|$))/, c => c.toLowerCase()) : 'your free item'}` };
  // storage is optional: a phone without it reads as one that keeps nothing. An emptied key counts as gone everywhere.
  const quiet = run => { try { return run(); } catch { /* none */ } };
  const read = () => quiet(() => JSON.parse(localStorage.getItem(KEY)));
  const put = (key, value) => quiet(() => localStorage.setItem(key, value));
  const write = kept => put(KEY, JSON.stringify(kept));
  const token = () => quiet(() => localStorage.getItem(CARD_KEY)) || '';
  const rewardOf = card => ar && card.rewardAr || card.rewardEn || card.rewardAr || '';
  const isCard = card => card?.state === 'card' && card.stampsNeeded;
  // every stamp on the card, those in ready free items included: it goes up with a stamp and down with a free item given
  const total = card => card.rewardsReady * card.stampsNeeded + card.stamps;

  // when the guest last came to the page: opened it, or back from another app or the lock screen
  let seen = performance.timeOrigin;
  // whether the count is read again on this cart visit. A kept count without `at` is always read again.
  const due = (kept, current, now) => {
    return kept?.t !== current.slice(-8) || !(kept.at >= (kept.card?.rewardsReady ? seen : now - (kept.d > 0 ? 5 : 1440) * 6e4));
  };
  // What a count says is new since the one kept (was): { added, won }, or nothing. A phone that kept no card yet has news only
  // when the card has its first stamp, or when the count came with the order's own confirm (`own`). `old`: news not shown yet.
  const newsOf = (kept, card, own) => {
    const was = kept?.card, old = kept?.news;
    if (!isCard(card)) return undefined;
    const added = isCard(was) ? total(card) - total(was) : own || total(card) === 1 ? 1 : 0;
    if (added <= 0) return added ? undefined : old;   // a free item was given: what waited is no longer true
    return { added: added + (old?.added || 0), won: !!(own?.won || old?.won || (isCard(was) && card.rewardsReady > was.rewardsReady)) };
  };

  // The places, drawn as the film draws them (stamp-card.js seal and chestMark): a stamp is a gold seal, its scalloped edge a ring
  // of dots, round enamel in the café's primary with the N; then the next place in a thicker ring, the others, and the chest last.
  const N = 'M28 4C30 2 31 2 33 2S40 4 40 9V24C40 27 36 31 32 31S27 30 25 28L14 17M13 28C12 30 10 30 8 30S1 27 1 24V9C1 5 4 1 10 1Q14 1 15 4L27 15';
  const mix = (colour, share, other) => `color-mix(in srgb,var(--${colour}) ${share}%,${other})`;
  const stops = list => list.map((colour, i) => `<stop offset="${esc([0, .34, .5, .65, .82, 1][i])}" style="stop-color:${esc(colour)}"/>`).join('');
  const circle = (r, style, more = '') => `<circle cx="20" cy="20" r="${esc(r)}" style="${esc(style)}" ${more}/>`;
  const places = (n, of) => {
    const gold = (share, other) => mix('accent', share, other), edge = `fill:none;stroke:${gold(55, '#000')}`, foil = 'url(#nxst-foil)';
    // the empty places' gold turns toward the primary when the accent is pale, so they are still seen on the card (stamp-card.js palette)
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    const light = [.3, .59, .11].reduce((sum, k, i) => sum + k * parseInt(accent.substr(2 * i + 1, 2), 16) / 255, 0);
    const line = mix('primary', Math.max(0, light * 192 - 132) || 0, gold(80, '#000'));
    const ring = width => circle(17, `fill:${gold(12, 'transparent')};stroke:${line}`, ` stroke-width="${width}"`);
    const stamp = circle(17, `fill:${foil};stroke:${foil}`, ' stroke-width="6" stroke-linecap="round" stroke-dasharray="0 3.815"') + circle(17, edge, ' stroke-width=".5"')
      + circle(14.8, `${edge};fill:url(#nxst-enamel)`, ' stroke-width=".5"')
      + `<path d="${esc(N)}" transform="translate(11.4 13.3) scale(.417)" style="fill:none;stroke:${esc(foil)}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
    const chest = ring(1.3) + `<path d="M-5.4-.6V4.6H5.4V-.6ZM-5.4-.6C-5.4-5.8 5.4-5.8 5.4-.6" transform="translate(20 20) scale(1.7)" style="fill:none;stroke:${esc(line)}" stroke-linejoin="round"/>` + circle(2.2, `fill:${line}`);
    return '<svg width="0" height="0" style="position:absolute"><linearGradient id="nxst-foil" x2="1" y2="1">'
      + stops([gold(55, '#000'), gold(55, '#fff'), 'var(--accent)', gold(30, '#fff'), gold(86, '#000'), gold(55, '#fff')])
      + '</linearGradient><radialGradient id="nxst-enamel" cx=".38" cy=".32" r=".75">'
      + `<stop style="stop-color:${esc(mix('primary', 84, '#fff'))}"/><stop offset=".45" style="stop-color:var(--primary)"/><stop offset="1" style="stop-color:${esc(mix('primary', 38, '#000'))}"/></radialGradient></svg>`
      + Array.from({ length: of }, (_, i) => '<svg viewBox="0 0 40 40" width="100%">' + (i < n ? stamp : i === of - 1 ? chest : ring(i === n ? 2.2 : 1.3)) + '</svg>').join('');
  };

  const cardHTML = kept => {
    const card = kept?.card;
    if (!data.loyalty || !isCard(card)) return '';
    const { stamps, stampsNeeded: of, rewardsReady: ready } = card, left = of - stamps, reward = rewardOf(card);
    // up to 6 places in one row, 7 to 10 in rows of 5, more in rows of 7; on a narrow phone they only get smaller
    const row = `grid-template-columns:repeat(${of < 7 ? of : of < 11 ? 5 : 7},minmax(0,${of < 7 ? 46 : 44}px))`;
    const title = text => '<p class="cart-card-title">' + esc(text) + '</p>';
    // a ready gift first, its code a real button, then the card it does not touch: the stamps toward the next one (owner, Dec 29).
    // A browser without the code is not told to show one; the hidden line stays, as the reward is styled by following it.
    // gift-line.js hides the code and the claim line (.cart-line + .cart-desc) while the gift is in an order
    return '<section class="cart-card">'
      + (ready ? '<div class="cart-line">' + title(w.ready) + '</div><p class="cart-desc"' + (kept.code ? '' : ' hidden') + '>' + w.claim + '</p>' + (reward && '<p dir="auto">' + esc(reward) + '</p>')
        + (kept.code ? '<button class="cart-confirm cart-code" type="button">' + w.code + '</button>' : '') : '')
      + '<div class="cart-line">' + title(ready ? w.mine : w.left(left, reward)) + `<p class="cart-desc" dir="auto">${esc(stamps + (ar ? ' من ' : ' of ') + of)}</p></div>`
      + `<div aria-hidden="true" style="${esc(row)}">` + places(stamps, of) + '</div></section>';
  };
  // One host after the bill, there while the cart is empty
  const host = document.createElement('div');
  host.id = 'cart-stamps';
  // film: the one on screen or on its way; with close only when it shows the one-time code
  let shown = '', film;
  const list = document.getElementById('cart-items');
  const paint = () => {
    globalThis.SitePhone?.showCount?.();
    globalThis.Cart?.gift();   // a gift that works in the cart (the read below says what it does here) has its line on the bill (gift-line.js)
    if (!read()?.code) film?.close?.();   // used or undone while the guest had it open
    if (!list?.querySelector('[data-browse]')) return host.remove();
    const html = cardHTML(read());
    if (html !== shown) host.innerHTML = shown = html;
    if (!host.isConnected) list.parentNode.after(host);
  };

  // a file of this folder by its hashed name (the page's list), once; a dropped download is tried again on the next call
  const load = name => new Promise((resolve, reject) => {
    const path = `/profile-assets/site/${name}.js`;
    document.body.append(Object.assign(document.createElement('script'), { src: JSON.parse(document.getElementById('nextap-asset-map')?.textContent || '{}')[path] || path, onload: resolve, onerror: reject }));
  });
  // The page is in view and its intro is over (lazy-loader.js: html[data-intro] is 'off' or missing), so nothing covers the film,
  // no receipt is open, and no other film has the stage (window.SiteStage: the order pager printing, or a receipt on its way to the bin).
  // Nor while the pager's print of a confirmed order is still to come on the open cart (pager-show.js holds its paper, .is-held): the
  // receipt goes to the bin, the order's paper prints, then the stamp (owner, Dec 24). That wait ends after 12 looks (5 s), print or not.
  const inView = () => new Promise(resolve => {
    let patience = 12;
    const look = () => document.hidden || (dataset.intro || 'off') !== 'off' || performance.now() < globalThis.SiteStage || document.querySelector('.cf-overlay')
      || (isOpen() && document.querySelector('.pg-card .is-held') && patience-- > 0) ? setTimeout(look, 400) : resolve();
    look();
  });
  // the English page sets its fonts on its texts, not on the body, where the film would look
  // still: open on the last picture, for a guest who asks to see the code again
  const show = still => {
    const kept = read();
    if (film || !isCard(kept?.card) || !(still ? kept.code : kept.news)) return;
    film = true;
    // the news goes only once the file is in: a dropped download shows it on the next cart visit
    // the file first, the look after it: a slow download must not start the film over another one
    (globalThis.StampCard ? Promise.resolve() : load('stamp-card')).then(inView).then(() => {
      const now = read(), { card, news } = now, won = still || news.won, goal = card.stampsNeeded, stamps = won ? goal : card.stamps, qr = won && now.code || '';
      write({ ...now, news: undefined });
      return new Promise(onClose => {
        const playing = StampCard.play({ lang, stamps, goal, added: news?.added, reward: rewardOf(card) || w.gift, qr, still,
          name: data.settings?.business?.name || '', logo: document.querySelector('img.site-hero-logo'), chest: () => load('last-stamp'), font, onClose });
        if (qr) film = playing;
      });
    }).catch(() => {}).then(() => { film = 0; });
    // the sounds are asked for after the film, and it never waits for them: it is the same without them
    if (!(still || globalThis.SiteStampSound)) load('stamp-sound').catch(() => {});
  };

  // shell.js lifts inert off the page it shows
  const cart = document.getElementById('page-cart');
  const isOpen = () => cart && !cart.inert;
  // reads the count when it is due (or now), and what the phone's code is still worth; settles once it is painted, or failed
  let reading;
  const refresh = async now => {
    const current = token(), kept = read(), code = kept?.code;
    if ((current || code) && (now || due(kept, current, Date.now()))) return reading ||= fetch(`/api/loyalty/card/${slug}`, { method: 'POST', body: JSON.stringify({ token: current, code, gift: 1 }) })
      .then(response => {
        if (response.status === 404) { put(CARD_KEY, ''); put(KEY, ''); }
        return response.ok && response.json();
      })
      .then(reply => {
        if (reply) {
          // read again: an order's own answer, with a newer code, may have come in meanwhile
          const { code: works, ...card } = reply, was = read(), same = JSON.stringify(was?.card) === JSON.stringify(card);
          // after an order, a count that has not moved yet leaves one read fewer; one that moved is up to date for the day
          write({ at: Date.now(), t: current.slice(-8), card, d: same && was.d > 0 ? was.d - 1 : 0, news: was?.back ? undefined : newsOf(was, card), code: works || was?.code !== code ? was?.code : undefined });
        }
      })
      .catch(() => {}).then(() => { reading = 0; paint(); });
  };
  // the read comes first, so no film celebrates a free item that is gone
  const opened = () => { if (isOpen() || film?.close) refresh().then(() => show()); };
  if (cart) new MutationObserver(opened).observe(cart, { attributes: true, attributeFilter: ['inert'] });
  if (list) new MutationObserver(paint).observe(list, { childList: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { seen = Date.now(); opened(); } });
  host.addEventListener('click', e => {
    const button = e.target.closest('.cart-code');
    if (!button) return;
    button.disabled = true;
    Promise.race([refresh(true), new Promise(resolve => setTimeout(resolve, 4e3))]).then(() => { button.disabled = false; show(true); });
  });

  // reply: a confirmed order's status answer, { card, won?, code? }, and sentAt when the guest sent it. The kept count takes it
  // over; the same count seen before (read from the server first, or another tab) is no news again.
  const take = (reply, sentAt) => {
    if (!reply) return paint(), opened();
    const kept = read(), { card } = reply;
    if (!card) return refresh(true);
    write({ at: Date.now(), t: token().slice(-8), card, d: 0, news: newsOf(kept, card, reply), code: reply.code || (card.rewardsReady ? kept?.code : undefined) });
    paint();
    if (isOpen() || sentAt >= performance.timeOrigin) show();
  };
  globalThis.SiteStamps = Object.assign(take, { due, places });
})();

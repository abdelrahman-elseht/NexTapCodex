/* What a group order (group-cart.js) shows after a friend's code was read. Loaded by group-cart.js, never by a guest who orders alone:
   on the phone that scans, fly(): the added items fly to the cart tab (owner, Dec 13 and 14);
   on the friend's own phone, wait(): it hears that its stamp was given and shows its stamp card and film, as after an order of its own
   (owner, Dec 27). The owner chose a stamp for each friend and this friend gave a number: once their code was on screen, this phone
   keeps the code's id (up to the last 3, an hour) with the group's own key, so cart.js brings it back after a reload, and holds one
   connection (GET /api/pager/<slug>/friend) while the page is on screen. With the ids goes what only this phone has, which its friend id
   is the hash of (group-cart.js): a phone that scanned the code hears nothing. The answer is what a phone gets for its own order
   (domain/loyalty-friend-news.ts): the card after the stamp, a full card's one-time code, and a view-only token.
   stamps.js keeps both and plays the film; without that file the window with the code says the stamp is in, and the next visit asks again.
   With no connection to be had it tries twice, then again when the guest comes back. Exposes globalThis.SiteGroupAfter { fly, wait }. */
(() => {
  if (globalThis.SiteGroupAfter) return;
  const data = globalThis.__nextapSiteData, slug = data?.publicPageSlug, { lang, dataset } = document.documentElement;
  const said = lang === 'ar' ? 'حصلت على ختمك. لمعرفة عدد أختامك، اسأل الكاشير.' : 'You got your stamp. To know how many you have, ask the cashier.';
  const HOUR = 36e5;
  const PING = 75e3;   // answered without waking the server; one not answered means the network dropped the connection without a word
  const OPENS = 5;     // connections each time the page is shown; 2 when none was ever answered
  const KEY = `nextap:group:${data?.catalog?.pageId}`, STAMPS = `nextap:stamps:${slug}`;
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const write = (key, value) => { try { if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key); } catch { /* storage is optional */ } };

  // the wait, { at, ids }, in the group's record (group-cart.js: { at, ids, members, from }, 6 hours). A record that held only the
  // wait goes with it, so nothing of this loads on the next visit
  let waiting = read(KEY)?.wait;
  const due = () => waiting && Date.now() - waiting.at < HOUR;
  const keep = wait => {
    waiting = wait;
    const kept = read(KEY), group = kept && Date.now() - kept.at < 6 * HOUR && Array.isArray(kept.members) ? kept : { at: Date.now(), ids: [], members: [] };
    write(KEY, wait || group.ids.length || group.members.length ? { ...group, wait } : null);
  };

  let ws, ping, seen = 0, opens = 0, heard = false, own, used, told = false;
  // an iPhone freezes a hidden page: its connection closes at once, and opens again when the guest comes back
  const frozen = /iP(?:hone|ad|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  const stop = () => { clearInterval(ping); const old = ws; ws = null; try { old?.close(); } catch { /* closed */ } };
  const connect = () => {
    if (waiting && !due()) keep();
    if (told || ws || !waiting || document.hidden || !window.WebSocket || opens >= (heard ? OPENS : 2)) return;
    opens += 1;
    seen = Date.now();
    let mine;
    try { mine = ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/pager/${encodeURIComponent(slug)}/friend`, [...waiting.ids, own]); } catch { return; }
    ping = setInterval(() => {
      if (document.hidden) return;
      if (!due() || Date.now() - seen > PING * 1.5) { stop(); connect(); } else if (mine.readyState === 1) mine.send('ping');
    }, PING);
    mine.onmessage = event => {
      seen = Date.now();
      heard = true;
      if (event.data !== 'pong' && !told) stamped(event.data);
    };
    mine.onclose = () => { if (ws === mine) { stop(); setTimeout(connect, 2e3 * opens); } };
  };
  const again = () => { stop(); opens = 0; connect(); };

  // Nothing covers the news and it covers nothing: the page is on screen, its intro is over, no film or print has the stage (stamps.js),
  // and the group window is closed or still shows this phone's own code (not the camera, nor an order's code)
  const busy = () => { const box = document.querySelector('.gc[open]'); return box && !box.querySelector('[data-gc="given"]'); };
  const clear = () => new Promise(resolve => {
    const look = () => document.hidden || busy() || (dataset.intro || 'off') !== 'off' || performance.now() < globalThis.SiteStage || document.querySelector('.cf-overlay') ? setTimeout(look, 400) : resolve();
    look();
  });
  const stamped = async data => {
    told = true;
    stop();
    const { cardToken, ...reply } = JSON.parse(data);
    await clear();
    told = false;
    // this token is for looking only: it never takes the place of one that can set a gift PIN (marked nextap:view when it cannot)
    let mine = cardToken;
    try {
      const at = `nextap:card:${slug}`, view = `nextap:view:${slug}`, has = localStorage.getItem(at);
      if (has && has !== localStorage.getItem(view)) mine = has; else { localStorage.setItem(at, cardToken); localStorage.setItem(view, cardToken); }
    } catch { /* the film alone */ }
    // a count kept for another number says nothing of this one
    if (read(STAMPS)?.t !== mine.slice(-8)) write(STAMPS);
    await window.SiteStamps?.(reply, Date.now());
    if (!window.SiteStamps?.due) {
      const line = document.querySelector('.gc[open] .pay-note');
      if (line) line.textContent = said;
      return;
    }
    document.querySelector('.gc[open] [data-gc="close"]')?.click();
    // read once more within minutes, should staff take the stamp back (stamps.js)
    const kept = read(STAMPS);
    if (kept) write(STAMPS, { ...kept, d: 1 });
    keep();
    used();
  };

  // id: the code that was on screen, none to go on with the one kept. me: this phone's own (group-cart.js 'nextap:friend'). done(): the
  // code is used up
  const wait = (id, me, done) => {
    if (!slug || !me) return;
    own = me.slice(-32);
    used = done;
    if (id) {
      keep({ at: Date.now(), ids: [id, ...(due() ? waiting.ids : []).filter(one => one !== id)].slice(0, 3) });
      // the kept count is read again within minutes, as after this phone's own order (stamps.js), should no word come
      const kept = read(STAMPS);
      if (kept) write(STAMPS, { ...kept, d: 3 });
      again();
    } else connect();
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return opens = 0, connect();
    // this phone's own order cleared the group's record meanwhile (group-cart.js done)
    if (due() && !read(KEY)?.wait) keep(waiting);
    if (frozen) stop();
  });
  addEventListener('pageshow', connect);
  addEventListener('online', again);

  // The added items' photos, up to four a beat apart, from the camera or the status line to the cart tab, whose badge pops as the last
  // one lands (the add-to-cart flight: catalog.js, .cart-fly in site.css); Android buzzes twice. iPhone Safari has no vibrate and ticks
  // only on a real tap on a switch (catalog.js siteTap), which a scan is not, so an iPhone gets the green tick and the flight.
  const fly = (from, host, photos) => {
    navigator.vibrate?.([18, 60, 28]);
    const to = document.querySelector('.tab[data-index="2"]')?.getBoundingClientRect();
    if (!from || !to?.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = from.getBoundingClientRect(), x = a.left + a.width / 2 - 22, y = a.top + a.height / 2 - 22;
    photos.forEach((photo, i) => {
      if (!photo) return;
      const ghost = document.createElement('div');
      ghost.className = 'cart-fly';
      ghost.ariaHidden = 'true';
      ghost.style.cssText = `left:${x}px;top:${y}px;background-image:url("${String(photo).replace(/['"()\\\s]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))}");animation-delay:${i * 110}ms;animation-fill-mode:both;--fly-dx:${to.left + to.width / 2 - 22 - x}px;--fly-dy:${to.top + to.height / 2 - 22 - y}px`;
      ghost.onanimationend = () => {
        ghost.remove();
        const b = document.querySelector('.cart-badge');
        if (b && i === photos.length - 1) { b.classList.remove('is-pop'); b.offsetWidth; b.classList.add('is-pop'); }
      };
      host.append(ghost);
    });
  };
  globalThis.SiteGroupAfter = Object.freeze({ fly, wait });
})();

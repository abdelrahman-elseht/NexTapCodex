/* What a group order (group-cart.js) shows after a friend's code was read. Loaded by group-cart.js, never by a guest who orders alone:
   on the phone that scans, fly(): the added items fly to the cart tab (owner, Dec 13 and 14);
   on the friend's own phone, wait(): it hears that its stamp was given and says so (owner, Dec 27). The owner chose a stamp for each
   friend and this friend gave a number: once their code was on screen, this phone keeps the code's id (up to the last 3, an hour) with
   the group's own key, so cart.js brings it back after a reload, and holds one connection (GET /api/pager/<slug>/friend) while the
   page is on screen. The server sends one word, "stamped" (order-book-friend-sockets.ts): a typed number proves nothing, so no count,
   name or number comes with it. A phone that keeps its own stamp card reads its own count, as after any order, and plays the film
   (stamps.js); any other phone says the stamp is in, and that the cashier knows the count.
   With no connection to be had it tries twice, then again when the guest comes back. Exposes globalThis.SiteGroupAfter { fly, wait }. */
(() => {
  if (globalThis.SiteGroupAfter) return;
  const data = globalThis.__nextapSiteData, slug = data?.publicPageSlug, { lang, dataset } = document.documentElement;
  const w = lang === 'ar'
    ? { title: 'حصلت على ختمك', ask: 'لمعرفة عدد أختامك، اسأل الكاشير.', cart: 'افتح سلتك لترى أختامك.' }
    : { title: 'You got your stamp', ask: 'To know how many you have, ask the cashier.', cart: 'Open your cart to see your stamps.' };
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

  let ws, ping, seen = 0, opens = 0, heard = false, show, told = false;
  // an iPhone freezes a hidden page: its connection closes at once, and opens again when the guest comes back
  const frozen = /iP(?:hone|ad|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  const stop = () => { clearInterval(ping); const old = ws; ws = null; try { old?.close(); } catch { /* closed */ } };
  const connect = () => {
    if (waiting && !due()) keep();
    if (told || ws || !waiting || document.hidden || !window.WebSocket || opens >= (heard ? OPENS : 2)) return;
    opens += 1;
    seen = Date.now();
    let mine;
    try { mine = ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/pager/${encodeURIComponent(slug)}/friend`, waiting.ids); } catch { return; }
    ping = setInterval(() => {
      if (document.hidden) return;
      if (!due() || Date.now() - seen > PING * 1.5) { stop(); connect(); } else if (mine.readyState === 1) mine.send('ping');
    }, PING);
    mine.onmessage = event => {
      seen = Date.now();
      heard = true;
      if (event.data === 'stamped' && !told) stamped();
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
  // the stamp as stamps.js draws it: a gold seal, its scalloped edge a ring of dots, the café's colour and the N
  const seal = `<svg viewBox="0 0 40 40" width="96" height="96" aria-hidden="true" style="display:block;margin:14px auto 0"><g fill="none" stroke="var(--accent,#c9a24b)" stroke-linecap="round" stroke-linejoin="round">
<circle cx="20" cy="20" r="17" stroke-width="6" stroke-dasharray="0 3.815" style="fill:var(--accent,#c9a24b)"/><circle cx="20" cy="20" r="14.8" stroke-width=".5" style="fill:var(--primary,#3d0a1c);stroke:color-mix(in srgb,var(--accent,#c9a24b) 55%,#000)"/>
<path d="M28 4C30 2 31 2 33 2S40 4 40 9V24C40 27 36 31 32 31S27 30 25 28L14 17M13 28C12 30 10 30 8 30S1 27 1 24V9C1 5 4 1 10 1Q14 1 15 4L27 15" transform="translate(11.4 13.3) scale(.417)" stroke-width="3"/></g></svg>`;
  const stamped = async () => {
    told = true;
    stop();
    // this phone's own card, read from the server with its own token
    let own = false;
    try { if (localStorage.getItem(`nextap:card:${slug}`)) { await window.SiteStamps?.({}); own = !!read(STAMPS)?.news; } } catch { /* it asks the cashier */ }
    await clear();
    told = false;
    keep();
    const cart = document.getElementById('page-cart');
    if (own && cart && !cart.inert) {
      show();
      document.querySelector('.gc[open] [data-gc="close"]')?.click();
      return window.SiteStamps();
    }
    const line = own ? w.cart : w.ask;
    show(`${seal}<p class="pay-note" role="status">${line}</p>`, w.title);
    navigator.vibrate?.(60);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) document.querySelector('.gc[open] svg')?.animate([{ transform: 'scale(1.7)', opacity: 0 }, { transform: 'scale(.92)', opacity: 1, offset: 0.7 }, { transform: 'none' }], { duration: 420, delay: 160, fill: 'backwards', easing: 'cubic-bezier(.3, 0, .3, 1)' });
  };

  // id: the code that was on screen, none to go on with the one kept. open(html, title) shows it in the group window; open() alone
  // only says that the code is used up
  const wait = (id, open) => {
    if (!slug) return;
    show = open;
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

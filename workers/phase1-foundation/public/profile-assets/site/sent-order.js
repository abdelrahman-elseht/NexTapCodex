/* Orders the server saved (table orders, or delivery and pickup orders as the guest leaves for WhatsApp), kept on this
   phone until staff confirm them (owner-approved 2026-12-12). cart.js adds each one to 'nextap:sent:<slug>' (a list of
   { id, at, body }: the order id, when it was sent, and the request body) as the cart empties, and loads this file then,
   or on a later visit while one is kept. Every kept order shows as its own locked card on the cart page (owner, Dec 13: a
   second order must not hide a first one staff have not confirmed): "Sent, waiting for the restaurant". Each asks the
   server a few times (20 s, 1, 2, 4 and 6 minutes after sending), when the guest comes back to the page and on a tap of
   Check, never on a loop: POST /api/pager/<slug>/status. order-ready.js, loaded just before this file, keeps a live connection in
   place of those checks (watch) and takes a confirmed order over until it is ready (take); without it this file does all it says here.
   A confirmed order's answer also carries the guest's stamp count when
   staff's Confirm gave a stamp, handed to stamps.js (window.SiteStamps). Confirmed (any staff phone) shows "Confirmed" and clears that
   order; cancelled or unknown clears it too. Ignored (staff marked it not accepted) says so, with the restaurant's WhatsApp
   and call buttons in case it was a mistake, and leaves this phone (owner, 2026-12-14). A table order has an Order code button (the QR a waiter scans; it carries
   this order's id, so it never adds the order twice), drawn ahead in idle time by group-cart.js. With no confirm after
   5 minutes it says so. Every card has the restaurant's WhatsApp (the order written out) with a round call button when
   the page has them (owner, Dec 13; no Send again: each tap was a new order and a second ring for staff, owner Dec 13). Cancel order (a second tap
   cancels; owner, Dec 13), for the first 10 minutes, closes a waiting order: POST /api/pager/<slug>/cancel, which
   cancels only while no staff phone confirmed it, removes its stamp claims, rings staff a notice, and makes the order
   code refuse it at the waiter's scan. After 10 minutes, or when the server keeps the order, the card says it is too late
   to cancel here and offers Remove from my screen (a second tap), which only drops the card from this phone and sends
   nothing (owner, Dec 13). An unconfirmed order leaves this phone after 1 hour. Buttons are NexTap's own (.so-*,
   site.css). Exposes window.SiteSentOrder (load hook). */
(() => {
  const data = globalThis.__nextapSiteData;
  const slug = data?.publicPageSlug;
  const esc = globalThis.SiteEscape?.html;
  const key = `nextap:sent:${slug}`;
  const ar = document.documentElement.lang === 'ar';
  // Cancel shows for the first 10 minutes (the server's guestCancelWindowMs); later, staff may already have made it.
  // An order not confirmed in an hour leaves this phone (owner, Dec 13); the server keeps its own record.
  const MIN = 6e4, LATE = 5 * MIN, DROP = 10 * MIN, KEEP = 36e5;
  const w = ar
    ? { title: 'طلبك', sent: t => `أُرسل الساعة ${t}`, wait: 'تم الإرسال، في انتظار تأكيد المطعم', late: 'لم يتم التأكيد بعد. يمكنك مراسلة المطعم أو الاتصال به.', ok: 'تم تأكيد طلبك', check: 'تحقق من الحالة', code: 'كود الطلب', call: 'اتصل بالمطعم', wa: 'واتساب', ask: (t, x) => `مرحبًا، أرسلت هذا الطلب الساعة ${t} ولم يتم تأكيده بعد:\n${x}`, drop: 'إلغاء الطلب', dropSure: 'اضغط مرة أخرى للإلغاء', dropped: 'تم إلغاء الطلب', dropFail: 'لم يُلغَ. حاول مرة أخرى.', noDrop: 'لا يمكن الإلغاء الآن. من فضلك اسأل النادل.', tooLate: 'فات وقت الإلغاء من هنا. من فضلك اسأل النادل.', hide: 'إزالة من شاشتي', hideSure: 'اضغط مرة أخرى للإزالة. الطلب لن يُلغى.', ignored: 'لم يقبل المطعم الطلب. لو هذا خطأ، اتصل بالمطعم أو راسله.' }
    : { title: 'Your order', sent: t => `Sent at ${t}`, wait: 'Sent, waiting for the restaurant to confirm', late: 'Not confirmed yet. You can message or call the restaurant.', ok: 'Your order is confirmed', check: 'Check status', code: 'Order code', call: 'Call the restaurant', wa: 'WhatsApp', ask: (t, x) => `Hi, I sent this order at ${t} and it is not confirmed yet:\n${x}`, drop: 'Cancel order', dropSure: 'Tap again to cancel', dropped: 'Order cancelled', dropFail: 'Not cancelled. Try again.', noDrop: "Can't cancel now. Please ask a waiter.", tooLate: 'Too late to cancel here. Please ask a waiter.', hide: 'Remove from my screen', hideSure: 'Tap again to remove. The order is not cancelled.', ignored: 'Not accepted by the restaurant. If this is a mistake, call or message them.' };
  // every order kept, oldest first; an older page kept one order as a single object. Orders past 1 hour drop off.
  const list = () => { try { return [].concat(JSON.parse(localStorage.getItem(key) || '[]')).filter(o => usable(o, Date.now())); } catch { return []; } };
  const save = orders => { try { orders.length ? localStorage.setItem(key, JSON.stringify(orders)) : localStorage.removeItem(key); } catch { /* storage is optional */ } };
  // a kept order is usable when it has an id, a time within the hour and lines to show
  const usable = (order, now) => Boolean(order && /^[0-9a-f-]{36}$/.test(order.id) && now - order.at >= 0 && now - order.at < KEEP && Array.isArray(order.body?.items));
  // when the next automatic check is due, ms from now; null after the last one (6 minutes)
  const nextCheck = (at, now) => { return [20e3, MIN, 2 * MIN, 4 * MIN, 6 * MIN].map(t => at + t - now).find(t => t > 0) ?? null; };
  globalThis.SiteSentOrder = Object.assign(() => mount(), { usable, nextCheck });
  // the order code a waiter scans: its id is this order's, so scanning an order that arrived sends nothing twice
  const codeOf = o => ({ ...o.body, idempotencyKey: o.id, at: o.at });   // at: when it was sent, for the waiter page's offer times
  const dineIn = o => !o.body.mode || o.body.mode === 'dine_in';

  // one card per kept order, each with its own checks
  let cards = [];
  const card = (id, at) => {
    const c = { id, at, last: 0 }, host = document.createElement('section');
    // stuck: the server said it keeps this order, so only Remove from my screen is left
    let timer = 0, busy = false, armed = '', done = false, stuck = false;
    const order = () => list().find(o => o.id === c.id);
    const post = (path, body) => fetch(`/api/pager/${encodeURIComponent(slug)}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const paint = (state, note = '') => {
      const o = order();
      if (!o) return;
      const time = new Date(o.at).toLocaleTimeString(ar ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
      // ignored: staff did not accept it, so only the restaurant's WhatsApp and call are left
      const ignored = state === 'ignored';
      const late = state !== 'ok' && Date.now() - o.at >= LATE;
      const canDrop = !stuck && !ignored && Date.now() - o.at < DROP;
      const tel = document.querySelector('a[href^="tel:"]')?.getAttribute('href');
      // every card: the restaurant's WhatsApp (the cart's own destination rule), with this order written out, and a round
      // call button (owner, Dec 13: on every order card, not only late ones)
      const lines = o.body.items.map(i => `${i.quantity} × ${i.name}${i.options?.length ? ` (${i.options.join(', ')})` : ''}`);
      const wa = /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(data.settings?.whatsapp || '') && (globalThis.profileCartRouting?.whatsappHandoffUrl(data.settings.whatsapp, w.ask(time, `${o.body.tableNumber ? `#${o.body.tableNumber}\n` : ''}${lines.join('\n')}`)) ?? data.settings.whatsapp);
      const items = lines.map(l => `<p class="pay-note">${esc(l)}</p>`).join('');
      host.innerHTML = `<p class="cart-card-title">${esc(w.title)}${o.body.tableNumber ? ` · ${esc(o.body.tableNumber)}` : ''}</p>
        <p class="pay-note">${esc(w.sent(time))}</p>${items}
        <p class="cart-status" role="status">${esc(state === 'ok' ? w.ok : ignored ? w.ignored : note || (late ? w.late : w.wait))}</p>
        ${state === 'ok' ? '' : `${canDrop || ignored ? '' : `<p class="pay-note">${esc(stuck ? w.noDrop : w.tooLate)}</p>`}<div class="so-actions">
          ${dineIn(o) && !ignored ? `<button class="so-btn" type="button" data-sent="code"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm8-2h3v3h-3zm5 0h3v3h-3zm-5 5h3v3h-3zm5 0h3v3h-3z"/></svg><span>${esc(w.code)}</span></button>` : ''}
          ${ignored ? '' : `<button class="so-btn so-alt" type="button" data-sent="check">${esc(w.check)}</button>`}
          ${wa ? `<div class="so-reach"><a class="so-btn so-alt" href="${esc(wa)}" target="_blank" rel="noopener"><svg width="20" height="20" aria-hidden="true"><use href="#site-icon-whatsapp"/></svg><span>${esc(w.wa)}</span></a>${tel ? `<a class="so-btn so-alt so-round" href="${esc(tel)}" aria-label="${esc(w.call)}"><svg width="20" height="20" aria-hidden="true"><use href="#site-icon-call"/></svg></a>` : ''}</div>`
            : tel ? `<a class="so-btn so-alt so-wide" href="${esc(tel)}">${esc(w.call)}</a>` : ''}
          ${ignored ? '' : canDrop ? `<button class="so-btn so-alt so-drop" type="button" data-sent="drop">${esc(armed === 'drop' ? w.dropSure : w.drop)}</button>`
            : `<button class="so-btn so-alt so-drop" type="button" data-sent="hide">${esc(armed === 'hide' ? w.hideSure : w.hide)}</button>`}
        </div>`}`;
      // the order code is drawn ahead (in idle time, group-cart.js), so its first opening only plays the animation
      // (only through a page that knows 'ready': an older one would open the window, owner Dec 13)
      if (state !== 'ok' && !ignored && dineIn(o) && window.SiteWaiterCode?.ahead) window.SiteWaiterCode(codeOf(o), 'ready');
    };
    // this card and its order go; the others stay
    const forget = () => save(list().filter(o => o.id !== c.id));
    const close = () => { forget(); clearTimeout(timer); host.remove(); cards = cards.filter(x => x !== c); };
    const answer = (status, reply) => {
      if (status === 404 || window.SiteOrderReady?.take(order(), reply)) return close();
      if (reply.state === 'cancelled') { done = true; forget(); clearTimeout(timer); host.querySelector('.so-actions')?.remove(); host.querySelector('.cart-status').textContent = w.dropped; setTimeout(close, 3000); return; }
      // confirmed, with the stamp still being written: ask once more in a moment for the count
      if (reply.soon) { paint('ok'); return setTimeout(c.check, 4e3); }
      if (reply.card) window.SiteStamps?.(reply, c.at);
      if (reply.state === 'confirmed') { paint('ok'); forget(); clearTimeout(timer); done = true; setTimeout(close, 4000); return; }
      // not accepted: the card says so until the page is left, and the order leaves this phone
      if (reply.state === 'ignored') { paint('ignored'); forget(); clearTimeout(timer); done = true; return; }
      paint('wait');
    };
    const schedule = () => {
      const o = order();
      if (done || !o) return;
      clearTimeout(timer);
      const wait = nextCheck(o.at, Date.now());
      if (wait != null) timer = setTimeout(c.check, wait);
      // the late note appears at 5 minutes, and Cancel goes at 10, even if no check is due then
      else { const edge = [LATE, DROP].map(t => o.at + t).find(t => t > Date.now()); if (edge) timer = setTimeout(() => paint('wait'), edge - Date.now()); }
    };
    c.check = () => {
      if (busy || done || !order()) return;
      busy = true; c.last = Date.now();
      post('/status', { orderId: c.id }).then(r => r.json().catch(() => ({})).then(reply => answer(r.status, reply)), () => paint('wait')).finally(() => { busy = false; schedule(); });
    };
    // the server cancels only a waiting order in its first 10 minutes; a confirmed one answers 409 with its state, shown
    // as usual, an ignored one shows as not accepted, and one it will not cancel (too old) says to ask a waiter
    const drop = () => {
      if (busy || done) return;
      busy = true;
      post('/cancel', { orderId: c.id }).then(r => r.json().catch(() => ({})).then(reply => (reply.state === 'waiting' ? (stuck = true, armed = '', paint('wait')) : reply.state ? answer(r.status, reply) : r.status === 404 ? close() : paint('wait', w.dropFail))), () => paint('wait', w.dropFail))
        .finally(() => { busy = false; schedule(); });
    };
    host.className = 'cart-card';
    host.addEventListener('click', e => {
      const action = e.target.closest('[data-sent]')?.dataset.sent;
      if (action === 'check') c.check();
      // Cancel and Remove need a second tap, so a stray touch never cancels or hides an order. Remove only drops this
      // phone's card: nothing is sent, and the order still stands with the restaurant
      if (action === 'drop' || action === 'hide') { if (armed === action) { armed = ''; action === 'drop' ? drop() : close(); } else { armed = action; paint('wait'); } }
      if (action === 'code') { const o = order(); if (o) window.SiteWaiterCode?.(codeOf(o)); }
    });
    document.getElementById('cart-items')?.before(host);
    cards.push(c);
    paint('wait');
    window.SiteOrderReady?.watch(c, answer, schedule);
    c.check();
  };

  // a card for each kept order that has none yet (the page opening, or a new order sent)
  function mount() {
    if (!slug || !esc) return;
    const orders = list();
    save(orders);
    for (const o of orders) if (!cards.some(c => c.id === o.id)) card(o.id, o.at);
  }
  // back on the page (another app, the lock screen): each order asks again, at most every 15 seconds
  const back = () => { if (document.visibilityState === 'visible') for (const c of cards) if (Date.now() - c.last > 15e3) c.check(); };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', back);
})();

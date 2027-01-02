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
   this order's id, so it never adds the order twice), the main one only when the order rang no phone, drawn ahead in idle time by group-cart.js. With no confirm after
   5 minutes it says so. Every card has the restaurant's WhatsApp (the order written out) with a round call button when
   the page has them (owner, Dec 13; no Send again: each tap was a new order and a second ring for staff, owner Dec 13). Cancel order (a second tap
   cancels; owner, Dec 13), for the first 10 minutes, closes a waiting order: POST /api/pager/<slug>/cancel, which
   cancels only while no staff phone confirmed it, removes its stamp claims, rings staff a notice, and makes the order
   code refuse it at the waiter's scan. After 10 minutes, or when the server keeps the order, the card says it is too late
   to cancel here and offers Remove from my screen (a second tap), which only drops the card from this phone and sends
   nothing (owner, Dec 13). An unconfirmed order leaves this phone after 1 hour. Buttons are NexTap's own (.so-*,
   site.css). Exposes window.SiteSentOrder (load hook).
   It also owns "Notify me when it's ready" (the last section): the words, the permission question, the push subscription and what may be
   said of it, for sent and confirmed orders alike. Exposes window.SiteOrderNotify { of, tip }.
   Tidier card (owner, Dec 22: too crowded, buttons too large): the state on top with the time and a round Check beside it, each item with
   the photo the page already has, three of them and the rest one tap away when there are five or more, one main button with the round
   WhatsApp and call beside it, and Cancel as a quiet line. Nothing it could do before is gone. */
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
    ? { table: 'طاولة', title: 'طلبك', sent: t => `أُرسل الساعة ${t}`, wait: 'في انتظار تأكيد المطعم', late: 'لم يتم التأكيد بعد. يمكنك مراسلة المطعم أو الاتصال به.', tell: 'من فضلك أخبر النادل أيضًا.', ok: 'تم تأكيد طلبك', code: 'كود الطلب', drop: 'إلغاء الطلب', dropSure: 'اضغط مرة أخرى للإلغاء', dropped: 'تم إلغاء الطلب', dropFail: 'لم يُلغَ. حاول مرة أخرى.', noDrop: 'لا يمكن الإلغاء الآن. من فضلك اسأل النادل.', tooLate: 'فات وقت الإلغاء من هنا. من فضلك اسأل النادل.', hide: 'إزالة من شاشتي', hideSure: 'اضغط مرة أخرى للإزالة. الطلب لن يُلغى.', ignored: 'لم يقبل المطعم الطلب. لو هذا خطأ، اتصل بالمطعم أو راسله.' }
    : { table: 'Table', title: 'Your order', sent: t => `Sent at ${t}`, wait: 'Waiting for the restaurant to confirm', late: 'Not confirmed yet. You can message or call the restaurant.', tell: 'Please tell your waiter too.', ok: 'Your order is confirmed', code: 'Order code', drop: 'Cancel order', dropSure: 'Tap again to cancel', dropped: 'Order cancelled', dropFail: 'Not cancelled. Try again.', noDrop: "Can't cancel now. Please ask a waiter.", tooLate: 'Too late to cancel here. Please ask a waiter.', hide: 'Remove from my screen', hideSure: 'Tap again to remove. The order is not cancelled.', ignored: 'Not accepted by the restaurant. If this is a mistake, call or message them.' };
  // every order kept, oldest first; an older page kept one order as a single object. Orders past 1 hour drop off.
  const list = () => { try { return [].concat(JSON.parse(localStorage.getItem(key) || '[]')).filter(o => usable(o, Date.now())); } catch { return []; } };
  const save = orders => { try { orders.length ? localStorage.setItem(key, JSON.stringify(orders)) : localStorage.removeItem(key); } catch { /* storage is optional */ } };
  // a kept order is usable when it has an id, a time within the hour and lines to show
  const usable = (order, now) => Boolean(order && /^[0-9a-f-]{36}$/.test(order.id) && now - order.at >= 0 && now - order.at < KEEP && Array.isArray(order.body?.items));
  // when the next automatic check is due, ms from now; null after the last one (6 minutes)
  const nextCheck = (at, now) => { return [20e3, MIN, 2 * MIN, 4 * MIN, 6 * MIN].map(t => at + t - now).find(t => t > 0) ?? null; };
  globalThis.SiteSentOrder = Object.assign(() => mount(), { usable, nextCheck, paint: () => cards.forEach(c => c.paint()) });
  // the order code a waiter scans: its id is this order's, so scanning an order that arrived sends nothing twice
  const codeOf = o => ({ ...o.body, idempotencyKey: o.id, at: o.at });   // at: when it was sent, for the waiter page's offer times
  // a phone rang: nobody has to scan it, and its window says so
  const has = ar ? ['كود الطلب', 'طلبك وصل إلى المقهى. لا تحتاج هذا الكود إلا إذا طلبه النادل.'] : ['Order code', 'The café already has your order. You only need this code if your waiter asks for it.'];
  const dineIn = o => !o.body.mode || o.body.mode === 'dine_in';

  // one card per kept order, each with its own checks
  let cards = [];
  const post = (path, body) => fetch(`/api/pager/${encodeURIComponent(slug)}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const card = (id, at) => {
    const c = { id, at, last: 0 }, host = document.createElement('section');
    // stuck: the server said it keeps this order, so only Remove from my screen is left
    let timer = 0, busy = false, armed = '', done = false, stuck = false, was = '', all = false;
    const order = () => list().find(o => o.id === c.id);
    const paint = (state, note = '') => {
      const o = order();
      if (!o) return;
      const time = new Date(o.at).toLocaleTimeString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
      const ignored = state === 'ignored';
      const late = state !== 'ok' && Date.now() - o.at >= LATE;
      const canDrop = !stuck && !ignored && Date.now() - o.at < DROP;
      // order-card.js, loaded just before, draws the card; this plain one is what a guest gets without it
      const html = window.SiteOrderCard?.sent(o, { state, late, canDrop, all, note }) ?? `<p class="cart-card-title">${esc(w.title)}${o.body.tableNumber ? ` · ${esc(w.table)} ${esc(o.body.tableNumber)}` : ''} · ${esc(w.sent(time))}</p>
        <p class="cart-status" role="status">${esc(state === 'ok' ? w.ok : ignored ? w.ignored : note || (o.unrung && dineIn(o) ? w.tell : late ? w.late : w.wait))}</p>
        <p class="pay-note">${o.body.items.map(i => `<bdi>${esc(i.quantity)} × ${esc(i.name)}</bdi>`).join(ar ? '، ' : ', ')}</p>
        ${state === 'ok' || ignored ? '' : `${canDrop ? '' : `<p class="pay-note">${esc(stuck ? w.noDrop : w.tooLate)}</p>`}<div class="so-actions">${dineIn(o) ? `<button class="so-btn${o.unrung ? '' : ' so-alt'}" type="button" data-sent="code">${esc(w.code)}</button>` : ''}
          <button class="so-btn so-alt" type="button" data-sent="${canDrop ? 'drop' : 'hide'}">${esc(canDrop ? armed === 'drop' ? w.dropSure : w.drop : armed === 'hide' ? w.hideSure : w.hide)}</button></div>`}`;
      const gift = o.giftLine && !ignored ? `<p class="pay-note">${esc(o.giftLine)}</p>` : '';   // staff put the gift on (pin-ask.js)
      host.dataset.order = o.id;
      if (html + gift !== was) { const focus = host.contains(document.activeElement) && document.activeElement.dataset.sent; host.innerHTML = was = html + gift; if (focus) host.querySelector(`[data-sent="${focus}"]`)?.focus({ preventScroll: true }); }   // unchanged: no photo is drawn again
      // the order code is drawn ahead (in idle time, group-cart.js), so its first opening only plays the animation
      // (only through a page that knows 'ready': an older one would open the window, owner Dec 13)
      if (state !== 'ok' && !ignored && dineIn(o) && window.SiteWaiterCode?.ahead) window.SiteWaiterCode(codeOf(o), 'ready');
    };
    // this card and its order go; the others stay
    const forget = () => save(list().filter(o => o.id !== c.id));
    const close = () => { forget(); clearTimeout(timer); host.remove(); cards = cards.filter(x => x !== c); };
    const answer = (status, reply) => {
      // this order's receipt, if the guest still has it open, says so and closes by itself (receipt.js)
      if (reply.state === 'confirmed') document.getElementById(c.id)?.confirm?.();
      if (status === 404 || window.SiteOrderReady?.take(order(), reply)) return close();
      if (reply.state === 'cancelled' && window.SiteOrderCard) { const o = order(); close(); return SiteOrderCard.cancelled(o); }
      if (reply.state === 'cancelled') { done = true; forget(); clearTimeout(timer); host.querySelectorAll('.so-actions,.so-quiet,.so-check').forEach(e => e.remove()); host.querySelector('.cart-status').textContent = w.dropped; setTimeout(close, 3000); return; }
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
      post('/status', { orderId: c.id }).then(r => r.json().catch(() => ({})).then(reply => { window.SiteOrderReady?.news?.(c.id, reply); answer(r.status, reply); }), () => paint('wait')).finally(() => { busy = false; schedule(); });
    };
    // the server cancels only a waiting order in its first 10 minutes; a confirmed one answers 409 with its state, shown
    // as usual, an ignored one shows as not accepted, and one it will not cancel (too old) says to ask a waiter
    const drop = () => {
      if (busy || done) return;
      busy = true;
      post('/cancel', { orderId: c.id }).then(r => r.json().catch(() => ({})).then(reply => (reply.state === 'cancelled' && window.SiteOrderReady?.news?.(c.id, reply), reply.state === 'waiting' ? (stuck = true, armed = '', paint('wait')) : reply.state ? answer(r.status, reply) : r.status === 404 ? close() : paint('wait', w.dropFail))), () => paint('wait', w.dropFail))
        .finally(() => { busy = false; schedule(); });
    };
    host.className = 'cart-card so-card';
    host.addEventListener('click', e => {
      const action = e.target.closest('[data-sent]')?.dataset.sent;
      if (action === 'check') c.check();
      if (action === 'more') { const go = window.SiteSections?.(); all = !all; paint('wait'); go?.(); }
      // Cancel and Remove need a second tap, so a stray touch never cancels or hides an order. Remove only drops this
      // phone's card: nothing is sent, and the order still stands with the restaurant
      if (action === 'drop' || action === 'hide') { if (armed === action) { armed = ''; action === 'drop' ? drop() : close(); } else { armed = action; paint('wait'); } }
      if (action === 'code') { const o = order(); if (o) window.SiteWaiterCode?.({ ...codeOf(o), say: o.unrung ? undefined : has }); }
    });
    host.dataset.order = c.id;
    document.getElementById('cart-orders')?.append(host);
    c.paint = () => done || paint('wait');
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
    for (const o of orders) if (!cards.some(c => c.id === o.id)) { tries = 0; card(o.id, o.at); }
  }
  // back on the page (another app, the lock screen): each order asks again, at most every 15 seconds
  const back = () => { if (document.visibilityState === 'visible') for (const c of cards) if (Date.now() - c.last > 15e3) c.check(); };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', back);

  // --- "Notify me when it's ready" (owner, Dec 30), once for all of this phone's orders (order-ready.js's `pending`). order-card.js asks
  // of(id) what to offer and say; the buttons carry data-notify. "Notified" is said only of an order the server answered saved for.
  if (!slug || !esc) return;
  const N = ar
    ? { notify: ['أشعرني عندما يجهز طلبي', 'أشعرني'], ring: ['رن لي عندما يجهز', 'رن لي'], again: 'اسمعها مرة أخرى',
      saved: 'سيصلك إشعار حتى لو أغلقت الصفحة. وهذه الرنة إذا كانت الصفحة مفتوحة.', keep: 'اترك هذه الصفحة مفتوحة، وسترن عندما يجهز طلبك.',
      blocked: 'الإشعارات محظورة لهذا الموقع. اسمح بها من إعدادات الموقع في المتصفح، أو اترك الصفحة مفتوحة وسترن.' }
    : { notify: ["Notify me when it's ready", 'Notify me'], ring: ["Ring me when it's ready", 'Ring me'], again: 'Play it again',
      saved: "You'll get a notification, even with this page closed. This is the ring if it's open.", keep: 'Keep this page open and it rings when your order is ready.',
      blocked: "Notifications are blocked for this site. Allow them in the browser's site settings, or keep this page open and it rings." };
  const PUSHED = `nextap:pushed:${slug}`;
  const pushed = () => { try { return [].concat(JSON.parse(localStorage.getItem(PUSHED)) || []); } catch { return []; } };
  const remember = ids => { try { localStorage.setItem(PUSHED, JSON.stringify(ids.slice(-10))); } catch { /* storage is optional */ } };
  // not Safari outside the Home Screen
  const can = () => Boolean(navigator.serviceWorker && window.PushManager && window.Notification);
  const allowed = () => (can() ? Notification.permission : '');
  // a subscription ends with its permission, so what was saved for it is forgotten
  const lapsed = () => { if (allowed() !== 'granted' && pushed().length) remember([]); };
  let asked = false, busy = false, tries = 0, tip;
  const of = id => {
    const allow = allowed(), saved = allow === 'granted' && pushed().includes(id);
    return {
      ring: !saved && (allow === 'default' || (!asked && allow !== 'granted')) && (can() ? N.notify : N.ring),
      line: asked || allow === 'granted' ? (saved ? N.saved : allow === 'denied' ? N.blocked : N.keep) : '',
      again: N.again,
    };
  };
  const pending = () => window.SiteOrderReady?.pending() || [];
  const unsaved = () => pending().filter(id => !pushed().includes(id));
  // a failure is tried again 2, 4, 8 and 16 s later, then when the guest comes back, taps again or sends another order
  const subscribe = async () => {
    if (busy || tries > 3 || allowed() !== 'granted' || !unsaved()[0]) return;
    busy = true;
    try {
      // no worker in 10 s: undefined, so the next line fails
      const worker = await Promise.race([navigator.serviceWorker.ready, new Promise(resolve => setTimeout(resolve, 1e4))]);
      let sub = await worker.pushManager.getSubscription();
      const answer = await fetch('/api/pager/push-key');
      if (!answer.ok) throw 0;
      const key = await answer.arrayBuffer();
      // made with a key the server no longer has: its push service would refuse every push, so it is made again, for every order
      if (sub && String(new Uint8Array(sub.options?.applicationServerKey)) !== String(new Uint8Array(key))) { await sub.unsubscribe(); sub = null; remember([]); }
      sub ||= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      let refused = false;
      for (const id of unsaved()) {
        const saved = await post('/notify', { orderId: id, sub: sub.toJSON(), path: location.pathname, lang: ar ? 'ar' : 'en' });
        if (saved.ok) remember([...pushed(), id]); else refused = true;
      }
      if (refused) throw 0;
      busy = !pushed().length; tries = 0;   // a storage that keeps nothing: not asked over and over
    } catch { setTimeout(() => { busy = false; subscribe(); }, 2e3 * 2 ** tries++); }
    all();
  };
  // the line under the plain cards (order-card.js hides it and says it on its own); notifications allowed earlier: nothing to tap
  const paintTip = () => {
    const ids = pending();
    if (!ids[0]) return tip?.remove();
    const n = of(unsaved()[0] || ids[0]);
    tip ||= Object.assign(document.createElement('section'), { className: 'cart-card or-tip' });
    const html = `<p class="pay-note">${esc(n.line || N.keep)}</p>${n.ring ? `<button class="so-btn" type="button" data-notify="ring">${esc(n.ring[0])}</button>` : ''}${n.line ? `<button class="so-btn so-alt" type="button" data-notify="again">${esc(n.again)}</button>` : ''}`;
    if (tip.innerHTML !== html) tip.innerHTML = html;
    if (!tip.isConnected) document.getElementById('cart-orders')?.append(tip);
    subscribe();
  };
  const all = () => { window.SiteOrderReady?.paint(); globalThis.SiteSentOrder.paint(); paintTip(); };
  const play = () => window.SiteOrderReady?.play();
  const ask = () => {
    asked = true; tries = 0;
    // the browser asks only inside the tap; the ring is heard once the question is answered, either way
    const answered = () => { play(); all(); };
    if (allowed() === 'default') Notification.requestPermission().then(answered, answered); else play();
    all();
  };
  document.addEventListener('click', e => { const act = e.target?.closest?.('[data-notify]')?.dataset.notify; if (act) act === 'ring' ? ask() : play(); }, true);
  // back on the page, or the network is: tried again, and the permission may have changed in the browser's settings
  const retry = () => { if (document.visibilityState === 'visible') { tries = 0; lapsed(); all(); } };
  document.addEventListener('visibilitychange', retry);
  for (const type of ['pageshow', 'online']) addEventListener(type, retry);
  globalThis.SiteOrderNotify = { of, tip: paintTip };
  lapsed();
  if (window.SiteOrderReady) all();
})();

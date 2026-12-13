/* Orders the server saved (table orders, or delivery and pickup orders as the guest leaves for WhatsApp), kept on this
   phone until staff confirm them (owner-approved 2026-12-12). cart.js adds each one to 'nextap:sent:<slug>' (a list of
   { id, at, body }: the order id, when it was sent, and the request body) as the cart empties, and loads this file then,
   or on a later visit while one is kept. Every kept order shows as its own locked card on the cart page (owner, Dec 13: a
   second order must not hide a first one staff have not confirmed): "Sent, waiting for the restaurant". Each asks the
   server a few times (20 s, 1, 2, 4 and 6 minutes after sending), when the guest comes back to the page and on a tap of
   Check, never on a loop: POST /api/pager/<slug>/status. Confirmed (any staff phone) shows "Confirmed" and clears that
   order; cancelled or unknown clears it too. A table order has an Order code button (the QR a waiter scans; it carries
   this order's id, so it never adds the order twice), drawn ahead in idle time by group-cart.js. With no confirm after
   5 minutes it offers Send again (a second tap sends) and the restaurant's number when the page has one. "Waiter took
   my order" was removed (owner, Dec 13: unclear; the order code does that job, and its cancel would undo an order the
   waiter scanned). Buttons are NexTap's own (.so-*, site.css). Exposes window.SiteSentOrder (load hook). */
(() => {
  const data = globalThis.__nextapSiteData;
  const slug = data?.publicPageSlug;
  const esc = globalThis.SiteEscape?.html;
  const key = `nextap:sent:${slug}`;
  const ar = document.documentElement.lang === 'ar';
  const MIN = 6e4, LATE = 5 * MIN, KEEP = 3 * 36e5;
  const w = ar
    ? { title: 'طلبك', sent: t => `أُرسل الساعة ${t}`, wait: 'تم الإرسال، في انتظار تأكيد المطعم', late: 'لم يتم التأكيد بعد. يمكنك إرساله مرة أخرى أو الاتصال بالمطعم.', ok: 'تم تأكيد طلبك', check: 'تحقق من الحالة', again: 'أرسل مرة أخرى', sure: 'اضغط مرة أخرى للإرسال', code: 'كود الطلب', call: 'اتصل بالمطعم', fail: 'لم يُرسل. حاول مرة أخرى.' }
    : { title: 'Your order', sent: t => `Sent at ${t}`, wait: 'Sent, waiting for the restaurant to confirm', late: 'Not confirmed yet. You can send it again or call the restaurant.', ok: 'Your order is confirmed', check: 'Check status', again: 'Send again', sure: 'Tap again to send', code: 'Order code', call: 'Call the restaurant', fail: 'Not sent. Try again.' };
  // every order kept, oldest first; an older page kept one order as a single object. Orders past 3 hours drop off.
  const list = () => { try { return [].concat(JSON.parse(localStorage.getItem(key) || '[]')).filter(o => usable(o, Date.now())); } catch { return []; } };
  const save = orders => { try { orders.length ? localStorage.setItem(key, JSON.stringify(orders)) : localStorage.removeItem(key); } catch { /* storage is optional */ } };
  // a kept order is usable when it has an id, a time within 3 hours and lines to show
  const usable = (order, now) => Boolean(order && /^[0-9a-f-]{36}$/.test(order.id) && now - order.at >= 0 && now - order.at < KEEP && Array.isArray(order.body?.items));
  // when the next automatic check is due, ms from now; null after the last one (6 minutes)
  const nextCheck = (at, now) => { const due = [20e3, MIN, 2 * MIN, 4 * MIN, 6 * MIN].map(t => at + t).find(t => t > now); return due ? due - now : null; };
  globalThis.SiteSentOrder = Object.assign(() => mount(), { usable, nextCheck });
  // the order code a waiter scans: its id is this order's, so scanning an order that arrived sends nothing twice
  const codeOf = o => ({ ...o.body, idempotencyKey: o.id });
  const dineIn = o => !o.body.mode || o.body.mode === 'dine_in';

  // one card per kept order, each with its own checks; c.id follows a resend's new id
  const cards = [];
  const card = id => {
    const c = { id, last: 0 }, host = document.createElement('section');
    let timer = 0, busy = false, armed = false, done = false;
    const order = () => list().find(o => o.id === c.id);
    const keep = next => save(list().map(o => (o.id === c.id ? next : o)));
    const post = (path, body) => fetch(`/api/pager/${encodeURIComponent(slug)}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const paint = (state, note = '') => {
      const o = order();
      if (!o) return;
      const time = new Date(o.at).toLocaleTimeString(ar ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
      const late = state !== 'ok' && Date.now() - o.at >= LATE;
      const tel = document.querySelector('a[href^="tel:"]')?.getAttribute('href');
      const items = o.body.items.map(i => `<p class="pay-note">${esc(String(i.quantity))} × ${esc(i.name)}${i.options?.length ? ` (${esc(i.options.join(', '))})` : ''}</p>`).join('');
      host.innerHTML = `<p class="cart-card-title">${esc(w.title)}${o.body.tableNumber ? ` · ${esc(o.body.tableNumber)}` : ''}</p>
        <p class="pay-note">${esc(w.sent(time))}</p>${items}
        <p class="cart-status" role="status">${esc(state === 'ok' ? w.ok : note || (late ? w.late : w.wait))}</p>
        ${state === 'ok' ? '' : `<div class="so-actions">
          ${late ? `<button class="so-btn so-wide" type="button" data-sent="again">${esc(armed ? w.sure : w.again)}</button>` : ''}
          ${dineIn(o) ? `<button class="so-btn" type="button" data-sent="code"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm8-2h3v3h-3zm5 0h3v3h-3zm-5 5h3v3h-3zm5 0h3v3h-3z"/></svg><span>${esc(w.code)}</span></button>` : ''}
          <button class="so-btn so-alt" type="button" data-sent="check">${esc(w.check)}</button>
          ${late && tel ? `<a class="so-btn so-alt so-wide" href="${esc(tel)}">${esc(w.call)}</a>` : ''}
        </div>`}`;
      // the order code is drawn ahead (in idle time, group-cart.js), so its first opening only plays the animation
      if (state !== 'ok' && dineIn(o)) window.SiteWaiterCode?.(codeOf(o), 'ready');
    };
    // this card and its order go; the others stay
    const forget = () => save(list().filter(o => o.id !== c.id));
    const close = () => { forget(); clearTimeout(timer); host.remove(); cards.splice(cards.indexOf(c), 1); };
    const answer = (status, reply) => {
      if (status === 404 || reply.state === 'cancelled') return close();
      if (reply.state === 'confirmed') { paint('ok'); forget(); clearTimeout(timer); done = true; setTimeout(close, 4000); return; }
      paint('wait');
    };
    const schedule = () => {
      const o = order();
      if (done || !o) return;
      clearTimeout(timer);
      const wait = nextCheck(o.at, Date.now());
      if (wait != null) timer = setTimeout(c.check, wait);
      // the late note appears at 5 minutes even if no check is due then
      else if (Date.now() - o.at < LATE) timer = setTimeout(() => paint('wait'), o.at + LATE - Date.now());
    };
    c.check = () => {
      if (busy || done || !order()) return;
      busy = true; c.last = Date.now();
      post('/status', { orderId: c.id }).then(r => r.json().catch(() => ({})).then(reply => answer(r.status, reply)), () => paint('wait')).finally(() => { busy = false; schedule(); });
    };
    const resend = () => {
      const o = order();
      if (!o || busy) return;
      busy = true;
      post('', { ...o.body, idempotencyKey: crypto.randomUUID() })
        .then(r => r.json().catch(() => ({})).then(reply => {
          if (r.status === 202 && reply.orderId) { keep({ ...o, id: reply.orderId, at: Date.now() }); c.id = reply.orderId; paint('wait'); return; }
          paint('wait', r.status === 429 && reply.message ? (globalThis.SiteCopy?.t(reply.message, reply) ?? reply.message) : w.fail);
        }), () => paint('wait', w.fail))
        .finally(() => { busy = false; schedule(); });
    };
    host.className = 'cart-card';
    host.addEventListener('click', e => {
      const action = e.target.closest('[data-sent]')?.dataset.sent;
      if (action === 'check') c.check();
      // Send again needs a second tap, so a stray touch never sends the order twice
      if (action === 'again') { if (armed) { armed = false; resend(); } else { armed = true; paint('wait'); } }
      if (action === 'code') { const o = order(); if (o) window.SiteWaiterCode?.(codeOf(o)); }
    });
    document.getElementById('cart-items')?.before(host);
    cards.push(c);
    paint('wait');
    c.check();
  };

  // a card for each kept order that has none yet (the page opening, or a new order sent)
  function mount() {
    if (!slug || !esc) return;
    const orders = list();
    save(orders);
    for (const o of orders) if (!cards.some(c => c.id === o.id)) card(o.id);
  }
  // back on the page (another app, the lock screen): each order asks again, at most every 15 seconds
  const back = () => { if (document.visibilityState === 'visible') for (const c of cards) if (Date.now() - c.last > 15e3) c.check(); };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', back);
})();

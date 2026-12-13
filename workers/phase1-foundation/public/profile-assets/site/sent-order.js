/* An order the server saved (a table order, or a delivery or pickup order as the guest leaves for WhatsApp), kept on this phone until staff confirm it (owner-approved 2026-12-12). cart.js stores it
   under 'nextap:sent:<slug>' ({ id, at, body }: the order id, when it was sent, and the request body) as the cart empties,
   and loads this file then, or on a later visit while one is kept. The order shows locked on the cart page: "Sent, waiting
   for the restaurant". It asks the server a few times (20 s, 1, 2, 4 and 6 minutes after sending), when the guest comes back
   to the page and on a tap of Check, never on a loop: POST /api/pager/<slug>/status. Confirmed (any staff phone) shows
   "Confirmed" and clears it; "Waiter took my order" (optional) cancels it. With no confirm after 5 minutes it offers Send
   again (a second tap sends) and the restaurant's number when the page has one. Exposes window.SiteSentOrder (load hook). */
(() => {
  const data = globalThis.__nextapSiteData;
  const slug = data?.publicPageSlug;
  const esc = globalThis.SiteEscape?.html;
  const key = `nextap:sent:${slug}`;
  const ar = document.documentElement.lang === 'ar';
  const MIN = 6e4, LATE = 5 * MIN, KEEP = 3 * 36e5;
  const w = ar
    ? { title: 'طلبك', sent: t => `أُرسل الساعة ${t}`, wait: 'تم الإرسال، في انتظار تأكيد المطعم', late: 'لم يتم التأكيد بعد. يمكنك إرساله مرة أخرى أو الاتصال بالمطعم.', ok: 'تم تأكيد طلبك', check: 'تحقق', again: 'أرسل مرة أخرى', sure: 'اضغط مرة أخرى للإرسال', waiter: 'النادل أخذ طلبي', code: 'اعرض كود الطلب', call: 'اتصل بالمطعم', fail: 'لم يُرسل. حاول مرة أخرى.' }
    : { title: 'Your order', sent: t => `Sent at ${t}`, wait: 'Sent, waiting for the restaurant to confirm', late: 'Not confirmed yet. You can send it again or call the restaurant.', ok: 'Your order is confirmed', check: 'Check', again: 'Send again', sure: 'Tap again to send', waiter: 'Waiter took my order', code: 'Show order code', call: 'Call the restaurant', fail: 'Not sent. Try again.' };
  const read = () => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const drop = () => { try { localStorage.removeItem(key); } catch { /* storage is optional */ } };
  const keep = order => { try { localStorage.setItem(key, JSON.stringify(order)); } catch { /* storage is optional */ } };
  // a kept order is usable when it has an id, a time within 3 hours and lines to show
  const usable = (order, now) => Boolean(order && /^[0-9a-f-]{36}$/.test(order.id) && now - order.at >= 0 && now - order.at < KEEP && Array.isArray(order.body?.items));
  // when the next automatic check is due, ms from now; null after the last one (6 minutes)
  const nextCheck = (at, now) => { const due = [20e3, MIN, 2 * MIN, 4 * MIN, 6 * MIN].map(t => at + t).find(t => t > now); return due ? due - now : null; };
  globalThis.SiteSentOrder = Object.assign(() => mount(), { usable, nextCheck });

  const api = path => fetch(`/api/pager/${encodeURIComponent(slug)}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId: read()?.id }) })
    .then(r => r.json().then(reply => ({ status: r.status, reply }), () => ({ status: r.status, reply: {} })));
  let host = null, timer = 0, busy = false, armed = false, lastCheck = 0;

  const paint = (state, note = '') => {
    const order = read();
    if (!order || !host) return;
    const time = new Date(order.at).toLocaleTimeString(ar ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
    const late = state !== 'ok' && Date.now() - order.at >= LATE;
    const tel = document.querySelector('a[href^="tel:"]')?.getAttribute('href');
    const items = order.body.items.map(i => `<p class="pay-note">${esc(String(i.quantity))} × ${esc(i.name)}${i.options?.length ? ` (${esc(i.options.join(', '))})` : ''}</p>`).join('');
    host.innerHTML = `<p class="cart-card-title">${esc(w.title)}${order.body.tableNumber ? ` · ${esc(order.body.tableNumber)}` : ''}</p>
      <p class="pay-note">${esc(w.sent(time))}</p>${items}
      <p class="cart-status" role="status">${esc(state === 'ok' ? w.ok : note || (late ? w.late : w.wait))}</p>
      ${state === 'ok' ? '' : `<div class="cf-actions">
        <button class="cf-ghost" type="button" data-sent="check">${esc(w.check)}</button>
        ${late ? `<button class="cf-done" type="button" data-sent="again">${esc(armed ? w.sure : w.again)}</button>` : ''}
      </div>
      ${late && tel ? `<a class="cf-ghost" href="${esc(tel)}">${esc(w.call)}</a>` : ''}
      ${order.body.mode && order.body.mode !== 'dine_in' ? '' : `<button class="cf-ghost" type="button" data-sent="code">${esc(w.code)}</button><button class="cf-ghost" type="button" data-sent="waiter">${esc(w.waiter)}</button>`}`}`;
  };

  const close = () => { drop(); clearTimeout(timer); host?.remove(); host = null; };
  const answer = ({ status, reply }) => {
    if (status === 404 || reply.state === 'cancelled') return close();
    if (reply.state === 'confirmed') { paint('ok'); drop(); clearTimeout(timer); setTimeout(() => { host?.remove(); host = null; }, 4000); return; }
    paint('wait');
  };
  const check = () => {
    if (busy || !read()) return;
    busy = true; lastCheck = Date.now();
    api('status').then(answer, () => paint('wait')).finally(() => { busy = false; schedule(); });
  };
  const schedule = () => {
    clearTimeout(timer);
    const order = read();
    const wait = order && nextCheck(order.at, Date.now());
    if (wait != null) timer = setTimeout(check, wait);
    // the late note appears at 5 minutes even if no check is due then
    else if (order && Date.now() - order.at < LATE) timer = setTimeout(() => paint('wait'), order.at + LATE - Date.now());
  };
  const resend = () => {
    const order = read();
    if (!order || busy) return;
    busy = true;
    fetch(`/api/pager/${encodeURIComponent(slug)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...order.body, idempotencyKey: crypto.randomUUID() }) })
      .then(r => r.json().catch(() => ({})).then(reply => {
        if (r.status === 202 && reply.orderId) { keep({ ...order, id: reply.orderId, at: Date.now() }); paint('wait'); return; }
        paint('wait', r.status === 429 && reply.message ? (globalThis.SiteCopy?.t(reply.message, reply) ?? reply.message) : w.fail);
      }), () => paint('wait', w.fail))
      .finally(() => { busy = false; schedule(); });
  };

  function mount() {
    if (!slug || !esc) return;
    if (!usable(read(), Date.now())) { drop(); return; }
    if (!host) {
      host = document.createElement('section');
      host.className = 'cart-card';
      host.id = 'sent-order';
      document.getElementById('cart-items')?.before(host);
      host.addEventListener('click', e => {
        const action = e.target.closest('[data-sent]')?.dataset.sent;
        if (action === 'check') check();
        if (action === 'waiter' && !busy) { busy = true; api('cancel').then(answer, () => paint('wait', w.fail)).finally(() => { busy = false; }); }
        // Send again needs a second tap, so a stray touch never sends the order twice
        if (action === 'again') { if (armed) { armed = false; resend(); } else { armed = true; paint('wait'); } }
        // the order code a waiter scans: its id is this order's, so scanning an order that arrived sends nothing twice
        if (action === 'code') { const order = read(); if (order) window.SiteWaiterCode?.({ ...order.body, idempotencyKey: order.id }); }
      });
    }
    paint('wait');
    check();
  }
  // back on the page (another app, the lock screen): ask again, at most every 15 seconds
  const back = () => { if (host && document.visibilityState === 'visible' && Date.now() - lastCheck > 15e3) check(); };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', back);
})();

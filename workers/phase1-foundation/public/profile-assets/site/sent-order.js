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
   site.css). Exposes window.SiteSentOrder (load hook).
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
    ? { table: 'طاولة', title: 'طلبك', more: n => `و${n > 10 ? `${n} صنفًا آخر` : n === 2 ? 'صنفان آخران' : `${n} أصناف أخرى`}`, less: 'عرض أقل', sent: t => `أُرسل الساعة ${t}`, wait: 'في انتظار تأكيد المطعم', late: 'لم يتم التأكيد بعد. يمكنك مراسلة المطعم أو الاتصال به.', tell: 'من فضلك أخبر النادل أيضًا.', ok: 'تم تأكيد طلبك', check: 'تحقق من الحالة', code: 'كود الطلب', call: 'اتصل بالمطعم', wa: 'واتساب', ask: (t, x) => `مرحبًا، أرسلت هذا الطلب الساعة ${t} ولم يتم تأكيده بعد:\n${x}`, drop: 'إلغاء الطلب', dropSure: 'اضغط مرة أخرى للإلغاء', dropped: 'تم إلغاء الطلب', dropFail: 'لم يُلغَ. حاول مرة أخرى.', noDrop: 'لا يمكن الإلغاء الآن. من فضلك اسأل النادل.', tooLate: 'فات وقت الإلغاء من هنا. من فضلك اسأل النادل.', hide: 'إزالة من شاشتي', hideSure: 'اضغط مرة أخرى للإزالة. الطلب لن يُلغى.', ignored: 'لم يقبل المطعم الطلب. لو هذا خطأ، اتصل بالمطعم أو راسله.' }
    : { table: 'Table', title: 'Your order', more: n => `${n} more items`, less: 'Show less', sent: t => `Sent at ${t}`, wait: 'Waiting for the restaurant to confirm', late: 'Not confirmed yet. You can message or call the restaurant.', tell: 'Please tell your waiter too.', ok: 'Your order is confirmed', check: 'Check status', code: 'Order code', call: 'Call the restaurant', wa: 'WhatsApp', ask: (t, x) => `Hi, I sent this order at ${t} and it is not confirmed yet:\n${x}`, drop: 'Cancel order', dropSure: 'Tap again to cancel', dropped: 'Order cancelled', dropFail: 'Not cancelled. Try again.', noDrop: "Can't cancel now. Please ask a waiter.", tooLate: 'Too late to cancel here. Please ask a waiter.', hide: 'Remove from my screen', hideSure: 'Tap again to remove. The order is not cancelled.', ignored: 'Not accepted by the restaurant. If this is a mistake, call or message them.' };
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

  const dress = () => { if (document.getElementById('so-look')) return; document.body.append(Object.assign(document.createElement('style'), { id: 'so-look', textContent: LOOK })); };
  const LOOK = `.so-card{gap:var(--space-3)}.so-top{display:flex;align-items:center;justify-content:space-between;gap:var(--space-2);margin-bottom:calc(-1*var(--space-1))}.so-card .cart-card-title{font:600 var(--fs-title)/1.3 Poppins,Tajawal,sans-serif}
.so-check{flex:none;width:44px;height:44px;margin:-6px;margin-inline-start:0;border:0;border-radius:var(--radius-pill);background:none;color:var(--primary);display:grid;place-items:center;cursor:pointer}
.so-state{display:flex;align-items:center;gap:var(--space-2);font:600 var(--fs-body)/1.4 'Open Sans',Tajawal,sans-serif;color:var(--primary)}.so-state.is-wait::before{content:"";flex:none;width:8px;height:8px;border-radius:50%;background:var(--accent)}
.so-items{list-style:none;margin:0;padding:var(--space-3) 0 0;border-top:1px solid var(--secondary);display:grid;gap:var(--space-2)}.so-items li{display:flex;align-items:center;gap:var(--space-3)}
.so-photo{flex:none;width:44px;height:44px;border-radius:var(--radius-inner);overflow:hidden;background:var(--secondary)}.so-photo img{display:block;width:100%;height:100%;object-fit:cover}
.so-name{flex:1;min-width:0;font:400 var(--fs-body)/1.35 'Open Sans',Tajawal,sans-serif;color:var(--black);overflow-wrap:anywhere}.so-name small{display:block;font-size:var(--fs-small);color:var(--small-txt)}.so-items b{flex:none;min-width:24px;text-align:end;font:600 var(--fs-body)/1 Poppins,sans-serif;color:var(--primary)}
.so-more,.so-quiet{border:0;background:none;color:var(--primary);font:600 var(--fs-body)/1.3 'Open Sans',Tajawal,sans-serif;cursor:pointer}.so-more{display:flex;align-items:center;gap:var(--space-3);min-height:44px;margin-top:calc(-1*var(--space-1));padding:0;text-align:start;text-decoration:underline;text-underline-offset:4px;text-decoration-color:var(--accent)}
.so-pile{display:flex}.so-pile .so-photo{width:34px;height:34px;box-shadow:0 0 0 2px var(--white)}.so-pile .so-photo+.so-photo{margin-inline-start:-16px}
.so-row.so-actions{display:flex;margin-top:0}.so-row>:first-child{flex:1}.so-row .so-btn{height:44px}.so-row .so-round{flex:none;width:44px}
.so-quiet{min-height:44px;margin:calc(-1*var(--space-2)) 0;font-weight:400}.so-quiet.is-sure{font-weight:600;text-decoration:underline;text-underline-offset:4px}
.or-tip.cart-card{flex-direction:row;align-items:center;gap:var(--space-3);padding:10px var(--space-4);background:none;box-shadow:inset 0 0 0 1px var(--white)}.or-tip .pay-note{flex:1}.or-tip .so-btn{flex:none;height:40px;font-size:var(--fs-small);background:none;color:var(--primary);box-shadow:inset 0 0 0 1.5px var(--primary)}`;
  // one card per kept order, each with its own checks
  let cards = [];
  const card = (id, at) => {
    const c = { id, at, last: 0 }, host = document.createElement('section');
    // stuck: the server said it keeps this order, so only Remove from my screen is left
    let timer = 0, busy = false, armed = '', done = false, stuck = false, was = '', all = false;
    const order = () => list().find(o => o.id === c.id);
    const post = (path, body) => fetch(`/api/pager/${encodeURIComponent(slug)}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const paint = (state, note = '') => {
      const o = order();
      if (!o) return;
      const time = new Date(o.at).toLocaleTimeString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
      // ignored: staff did not accept it, so only the restaurant's WhatsApp and call are left
      const ignored = state === 'ignored';
      const late = state !== 'ok' && Date.now() - o.at >= LATE;
      const canDrop = !stuck && !ignored && Date.now() - o.at < DROP;
      const tel = document.querySelector('a[href^="tel:"]')?.getAttribute('href');
      // every card: the restaurant's WhatsApp (the cart's own destination rule), with this order written out, and a round
      // call button (owner, Dec 13: on every order card, not only late ones)
      const lines = o.body.items.map(i => `${i.quantity} × ${i.name}${i.options?.length ? ` (${i.options.join(', ')})` : ''}`);
      const wa = /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(data.settings?.whatsapp || '') && (globalThis.profileCartRouting?.whatsappHandoffUrl(data.settings.whatsapp, w.ask(time, `${o.body.tableNumber ? `#${o.body.tableNumber}\n` : ''}${lines.join('\n')}`)) ?? data.settings.whatsapp);
      // five or more: three, and the others one tap away
      const rows = o.body.items, few = rows.length < 5 || all, code = dineIn(o) && !ignored;
      const photo = i => { const a = data.catalog?.products?.find(p => p.id === i.id)?.imageAssetId; return `<span class="so-photo">${a ? `<img src="${esc(data.media?.[a] ?? `/media/${encodeURIComponent(a)}.avif`)}" alt="" decoding="async">` : ''}</span>`; };
      const icon = (name, words) => `<svg width="20" height="20" aria-hidden="true"><use href="#site-icon-${esc(name)}"/></svg>${words ? `<span>${esc(words)}</span>` : ''}`;
      const reach = (href, name, words, wide, blank) => `<a class="so-btn${wide ? '' : ' so-alt so-round'}" href="${esc(href)}"${blank ? ' target="_blank" rel="noopener"' : ''}${wide ? '' : ` aria-label="${esc(words)}"`}>${icon(name, wide && words)}</a>`;
      const html = `<div class="so-top"><div><p class="cart-card-title">${esc(w.title)}${o.body.tableNumber ? ` · ${esc(w.table)} ${esc(o.body.tableNumber)}` : ''}</p>
          <p class="pay-note">${esc(w.sent(time))}</p></div>${state === 'ok' || ignored ? '' : `<button class="so-check" type="button" data-sent="check" aria-label="${esc(w.check)}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9m0-5v5h-5"/></svg></button>`}</div>
        <p class="cart-status so-state${state === 'wait' && !note && !late ? ' is-wait' : ''}" role="status">${esc(state === 'ok' ? w.ok : ignored ? w.ignored : note || (o.unrung && dineIn(o) ? w.tell : late ? w.late : w.wait))}</p>
        <ul class="so-items">${(few ? rows : rows.slice(0, 3)).map(i => `<li>${photo(i)}<span class="so-name">${esc(i.name)}${i.options?.length ? `<small>${esc(i.options.join(ar ? '، ' : ', '))}</small>` : ''}</span><b dir="ltr">${esc(i.quantity)}×</b></li>`).join('')}</ul>
        ${rows.length < 5 ? '' : `<button class="so-more text-link" type="button" data-sent="more" aria-expanded="${esc(all)}">${all ? '' : `<span class="so-pile">${rows.slice(3, 6).map(photo).join('')}</span>`}<span>${esc(all ? w.less : w.more(rows.length - 3))}</span></button>`}
        ${state === 'ok' ? '' : `${canDrop || ignored ? '' : `<p class="pay-note">${esc(stuck ? w.noDrop : w.tooLate)}</p>`}<div class="so-actions so-row">
          ${code ? `<button class="so-btn" type="button" data-sent="code"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm8-2h3v3h-3zm5 0h3v3h-3zm-5 5h3v3h-3zm5 0h3v3h-3z"/></svg><span>${esc(w.code)}</span></button>` : ''}${wa ? reach(wa, 'whatsapp', w.wa, !code, 1) : ''}${tel ? reach(tel, 'call', w.call, !code && !wa) : ''}
        </div>${ignored ? '' : `<button class="so-quiet text-link${armed ? ' is-sure' : ''}" type="button" data-sent="${canDrop ? 'drop' : 'hide'}">${esc(canDrop ? armed === 'drop' ? w.dropSure : w.drop : armed === 'hide' ? w.hideSure : w.hide)}</button>`}`}`;
      if (html !== was) { const focus = host.contains(document.activeElement) && document.activeElement.dataset.sent; host.innerHTML = was = html; if (focus) host.querySelector(`[data-sent="${focus}"]`)?.focus({ preventScroll: true }); }   // unchanged: no photo is drawn again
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
    host.className = 'cart-card so-card';
    dress();
    host.addEventListener('click', e => {
      const action = e.target.closest('[data-sent]')?.dataset.sent;
      if (action === 'check') c.check();
      if (action === 'more') { const go = window.SiteSections?.(); all = !all; paint('wait'); go?.(); }
      // Cancel and Remove need a second tap, so a stray touch never cancels or hides an order. Remove only drops this
      // phone's card: nothing is sent, and the order still stands with the restaurant
      if (action === 'drop' || action === 'hide') { if (armed === action) { armed = ''; action === 'drop' ? drop() : close(); } else { armed = action; paint('wait'); } }
      if (action === 'code') { const o = order(); if (o) window.SiteWaiterCode?.(codeOf(o)); }
    });
    document.getElementById('cart-orders')?.append(host);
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

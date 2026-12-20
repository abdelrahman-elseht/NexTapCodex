/* Orders the server saved (table orders, or delivery and pickup orders as the guest leaves for WhatsApp), kept on this
   phone until staff confirm them (owner-approved 2026-12-12). cart.js adds each one to 'nextap:sent:<slug>' (a list of
   { id, at, body }: the order id, when it was sent, and the request body) as the cart empties, and loads this file then,
   or on a later visit while one is kept. Every kept order shows as its own locked card on the cart page (owner, Dec 13: a
   second order must not hide a first one staff have not confirmed): "Sent, waiting for the restaurant". Each asks the
   server a few times (20 s, 1, 2, 4 and 6 minutes after sending), when the guest comes back to the page and on a tap of
   Check, never on a loop: POST /api/pager/<slug>/status. Confirmed (any staff phone) shows "Confirmed" and clears that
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
   The guest's pager (owner, Dec 20): a confirmed order no longer leaves the card. It reads "Being prepared" with a countdown
   (the order's longest item preparation time plus the owner's buffer, from the confirm, on the server's clock; red and
   negative once it runs out) until staff tap Ready, when the card turns green, rings, vibrates (Android) and stays 20
   minutes. While the page is open it keeps one WebSocket to the page's order book (/api/pager/<slug>/live), which sends
   every change at once (confirm, ready, cancel, the stamp), so the timed checks above run only when that connection
   cannot be made. The screen stays on while the order is made (Wake Lock). Where the browser has Web Push (Android, and
   desktops; not iPhone Safari outside the home screen), "Notify me when it's ready" (or, once allowed, nothing to tap)
   sends the subscription on the same connection, and the page's service worker (sw.js) shows the notification. The stamp
   the confirm gave shows on the card ("Stamped: 3 of 8"); when a free item is ready, the one-time reward code shows as a
   QR for the cashier, who checks the guest's last 3 digits (owner, Dec 20). */
(() => {
  const data = globalThis.__nextapSiteData;
  const slug = data?.publicPageSlug;
  const esc = globalThis.SiteEscape?.html;
  const key = `nextap:sent:${slug}`;
  const ar = document.documentElement.lang === 'ar';
  // Cancel shows for the first 10 minutes (the server's guestCancelWindowMs); later, staff may already have made it.
  // An order not confirmed in an hour leaves this phone (owner, Dec 13); the server keeps its own record.
  const MIN = 6e4, LATE = 5 * MIN, DROP = 10 * MIN, KEEP = 36e5;
  // a confirmed order stays until it is ready, at most 4 hours; a ready one 20 minutes
  const KEEP_MADE = 4 * KEEP, KEEP_READY = 20 * MIN;
  const w = ar
    ? { title: 'طلبك', sent: t => `أُرسل الساعة ${t}`, wait: 'تم الإرسال، في انتظار تأكيد المطعم', late: 'لم يتم التأكيد بعد. يمكنك مراسلة المطعم أو الاتصال به.', ok: 'تم تأكيد طلبك', check: 'تحقق من الحالة', code: 'كود الطلب', call: 'اتصل بالمطعم', wa: 'واتساب', ask: (t, x) => `مرحبًا، أرسلت هذا الطلب الساعة ${t} ولم يتم تأكيده بعد:\n${x}`, drop: 'إلغاء الطلب', dropSure: 'اضغط مرة أخرى للإلغاء', dropped: 'تم إلغاء الطلب', dropFail: 'لم يُلغَ. حاول مرة أخرى.', noDrop: 'لا يمكن الإلغاء الآن. من فضلك اسأل النادل.', tooLate: 'فات وقت الإلغاء من هنا. من فضلك اسأل النادل.', hide: 'إزالة من شاشتي', hideSure: 'اضغط مرة أخرى للإزالة. الطلب لن يُلغى.', ignored: 'لم يقبل المطعم الطلب. لو هذا خطأ، اتصل بالمطعم أو راسله.',
      prep: 'تم تأكيد طلبك، ويتم تحضيره الآن', readyIn: 'جاهز خلال', overdue: 'تأخر قليلًا عن الوقت المتوقع', ready: 'طلبك جاهز', readyNote: 'تفضل باستلامه من المطعم.',
      notify: 'أبلغني عند التجهيز', notifyOn: 'سنرسل لك إشعارًا عند التجهيز.', keepOpen: 'اترك هذه الصفحة مفتوحة، وسننبهك عند التجهيز.',
      staffCancelled: 'ألغى المطعم هذا الطلب. لو هذا خطأ، اتصل بالمطعم أو راسله.', gotIt: 'تم، شكرًا',
      stamped: (n, of) => `تمت إضافة ختم: ${n} من ${of}`, left: (n, r) => `باقي ${n} على ${r}`, unstamped: 'أُلغي الختم لأن الطلب أُلغي.',
      reward: r => `مبروك! ${r} جاهز لك`, rewardShow: 'اعرض هذا الكود على الكاشير. سيطلب منك آخر 3 أرقام من رقمك.' }
    : { title: 'Your order', sent: t => `Sent at ${t}`, wait: 'Sent, waiting for the restaurant to confirm', late: 'Not confirmed yet. You can message or call the restaurant.', ok: 'Your order is confirmed', check: 'Check status', code: 'Order code', call: 'Call the restaurant', wa: 'WhatsApp', ask: (t, x) => `Hi, I sent this order at ${t} and it is not confirmed yet:\n${x}`, drop: 'Cancel order', dropSure: 'Tap again to cancel', dropped: 'Order cancelled', dropFail: 'Not cancelled. Try again.', noDrop: "Can't cancel now. Please ask a waiter.", tooLate: 'Too late to cancel here. Please ask a waiter.', hide: 'Remove from my screen', hideSure: 'Tap again to remove. The order is not cancelled.', ignored: 'Not accepted by the restaurant. If this is a mistake, call or message them.',
      prep: 'Confirmed and being prepared', readyIn: 'Ready in', overdue: 'Taking a little longer than expected', ready: 'Your order is ready', readyNote: 'Please pick it up from the restaurant.',
      notify: "Notify me when it's ready", notifyOn: "We'll send you a notification when it's ready.", keepOpen: "Keep this page open and we'll ring when it's ready.",
      staffCancelled: 'The restaurant cancelled this order. If this is a mistake, call or message them.', gotIt: 'Got it, thanks',
      stamped: (n, of) => `Stamped: ${n} of ${of}`, left: (n, r) => `${n} more for ${r}`, unstamped: 'The stamp was taken back because the order was cancelled.',
      reward: r => `Congratulations! ${r} is ready for you`, rewardShow: 'Show this code to the cashier. They will ask for the last 3 digits of your number.' };
  // every order kept, oldest first; an older page kept one order as a single object. Orders past 1 hour drop off.
  const list = () => { try { return [].concat(JSON.parse(localStorage.getItem(key) || '[]')).filter(o => usable(o, Date.now())); } catch { return []; } };
  const save = orders => { try { orders.length ? localStorage.setItem(key, JSON.stringify(orders)) : localStorage.removeItem(key); } catch { /* storage is optional */ } };
  // a kept order is usable when it has an id, a time within the hour and lines to show
  const usable = (order, now) => Boolean(order && /^[0-9a-f-]{36}$/.test(order.id) && now - order.at >= 0 && Array.isArray(order.body?.items)
    && (order.ready ? now - order.ready < KEEP_READY : now - order.at < (order.made ? KEEP_MADE : KEEP)));
  // merges `patch` into one kept order (what the pager learned: made, ready, the countdown, the number, the stamp)
  const update = (id, patch) => save(list().map(o => (o.id === id ? { ...o, ...patch } : o)));
  // when the next automatic check is due, ms from now; null after the last one (6 minutes)
  const nextCheck = (at, now) => { const due = [20e3, MIN, 2 * MIN, 4 * MIN, 6 * MIN].map(t => at + t).find(t => t > now); return due ? due - now : null; };
  globalThis.SiteSentOrder = Object.assign(() => mount(), { usable, nextCheck });
  // the order code a waiter scans: its id is this order's, so scanning an order that arrived sends nothing twice
  const codeOf = o => ({ ...o.body, idempotencyKey: o.id, at: o.at });   // at: when it was sent, for the waiter page's offer times
  const dineIn = o => !o.body.mode || o.body.mode === 'dine_in';

  // --- the guest's pager: sound, vibration, screen on, Web Push, the reward QR (owner, Dec 20) ---
  const nav = globalThis.navigator || {};
  const pushKey = () => { try { return localStorage.getItem('nextap:push-key') || ''; } catch { return ''; } };
  // Web Push here: Android and desktop browsers; iPhone Safari only from the home screen (no PushManager otherwise)
  const canPush = () => 'serviceWorker' in nav && 'PushManager' in window && 'Notification' in window && Notification.permission !== 'denied' && Boolean(pushKey());
  const keyBytes = b64 => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - b64.length % 4) % 4)), ch => ch.charCodeAt(0));
  const subscription = async ask => {
    if (!canPush() || (!ask && Notification.permission !== 'granted')) return null;
    if (ask && (await Notification.requestPermission()) !== 'granted') return null;
    const reg = await Promise.race([nav.serviceWorker.ready, new Promise(r => setTimeout(r, 4000))]);
    if (!reg?.pushManager) return null;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(pushKey()) });
    return { ...sub.toJSON(), path: location.pathname };
  };
  // one short tune, built in memory (no sound file); the page's first tap after it loads (or the send itself) unlocks it
  let audio = null;
  const unlock = () => { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch { /* no sound */ } };
  ['pointerdown', 'keydown'].forEach(type => addEventListener(type, unlock, { once: true, capture: true }));
  unlock();
  const ring = () => {
    try { nav.vibrate?.([300, 150, 300, 150, 600]); } catch { /* no vibration (iPhone) */ }
    if (!audio) return;
    const start = audio.currentTime + 0.05;
    for (let i = 0; i < 6; i += 1) {
      const tone = audio.createOscillator(), gain = audio.createGain();
      tone.frequency.value = i % 2 ? 1320 : 880;
      gain.gain.setValueAtTime(0.0001, start + i * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.35, start + i * 0.22 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.22 + 0.2);
      tone.connect(gain).connect(audio.destination);
      tone.start(start + i * 0.22); tone.stop(start + i * 0.22 + 0.21);
    }
  };
  // the screen stays on while an order is being made (asked again whenever the page is shown); let go once it is ready
  let wake = null, wantWake = false;
  const keepAwake = on => {
    wantWake = on;
    if (!on) { wake?.release?.().catch(() => {}); wake = null; return; }
    if (wake || document.visibilityState !== 'visible' || !nav.wakeLock) return;
    nav.wakeLock.request('screen').then(lock => { wake = lock; lock.addEventListener('release', () => { wake = null; }); }, () => {});
  };
  const baseTitle = document.title;
  // the gold QR the free-item page draws, for the one-time reward code (loaded once, only when a free item is ready)
  let qrScript = null;
  const qrReady = () => (qrScript ||= new Promise(resolve => {
    if (globalThis.GoldQrSwarm) return resolve(true);
    const script = Object.assign(document.createElement('script'), { src: '/profile-assets/site/assets/vendor/gold-qr-swarm.js', async: true });
    script.onload = () => resolve(true); script.onerror = () => { qrScript = null; resolve(false); };
    document.head.append(script);
  }));
  const clock = ms => { const s = Math.round(Math.abs(ms) / 1000); return `${ms < 0 ? '-' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  // one card per kept order, each with its own checks and live connection
  const cards = [];
  const card = id => {
    const c = { id, last: 0 }, host = document.createElement('section');
    // stuck: the server said it keeps this order, so only Remove from my screen is left
    let timer = 0, busy = false, armed = '', done = false, stuck = false;
    // the pager: the last view, the server clock's offset, the live connection, its failed tries, the countdown's tick
    let state = 'wait', offset = 0, ws = null, fails = 0, tick = 0, pinger = 0, cardAsked = false, wantPush = false, note = '';
    const order = () => list().find(o => o.id === c.id);
    const post = (path, body) => fetch(`/api/pager/${encodeURIComponent(slug)}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const stampHTML = o => {
      const s = o.stamp;
      if (!s) return '';
      const reward = (ar ? s.rewardAr : s.rewardEn) || '';
      const toward = `<p class="pay-note so-stamp">${esc(w.stamped(s.stamps, s.stampsNeeded))}${s.rewardsReady ? '' : ` · ${esc(w.left(Math.max(0, s.stampsNeeded - s.stamps), reward))}`}</p>`;
      return toward + (s.rewardCode ? `<div class="so-reward"><p class="cart-card-title">${esc(w.reward(reward))}</p><div class="so-qr" data-label="${esc(reward)}"></div>
        <p class="pay-note">${esc(w.rewardShow)}</p></div>` : '');
    };
    const paint = (st = state, extra = '') => {
      const o = order();
      if (!o) return;
      state = st;
      const time = new Date(o.at).toLocaleTimeString(ar ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
      const ignored = st === 'ignored', made = st === 'prep' || st === 'ready', staffGone = st === 'staffcancel';
      const late = st === 'wait' && Date.now() - o.at >= LATE;
      const canDrop = !stuck && st === 'wait' && Date.now() - o.at < DROP;
      const tel = document.querySelector('a[href^="tel:"]')?.getAttribute('href');
      const lines = o.body.items.map(i => `${i.quantity} × ${i.name}${i.options?.length ? ` (${i.options.join(', ')})` : ''}`);
      const wa = /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(data.settings?.whatsapp || '') && (globalThis.profileCartRouting?.whatsappHandoffUrl(data.settings.whatsapp, w.ask(time, `${o.body.tableNumber ? `#${o.body.tableNumber}\n` : ''}${lines.join('\n')}`)) ?? data.settings.whatsapp);
      const items = lines.map(l => `<p class="pay-note">${esc(l)}</p>`).join('');
      const status = st === 'ok' ? w.ok : ignored ? w.ignored : staffGone ? w.staffCancelled : st === 'ready' ? w.ready : st === 'prep' ? w.prep : extra || (late ? w.late : w.wait);
      const counting = st === 'prep' && o.readyIn && o.made;
      const push = (st === 'wait' || st === 'prep') && canPush() && !o.push && Notification.permission === 'default';
      const hint = st === 'prep' && !o.push && !canPush() ? `<p class="pay-note">${esc(w.keepOpen)}</p>` : o.push && st !== 'ready' ? `<p class="pay-note">${esc(w.notifyOn)}</p>` : '';
      host.className = `cart-card${st === 'ready' ? ' so-ready' : made ? ' so-prep' : ''}`;
      host.innerHTML = `<p class="cart-card-title">${esc(w.title)}${o.no ? ` #${esc(String(o.no))}` : ''}${o.body.tableNumber ? ` · ${esc(o.body.tableNumber)}` : ''}</p>
        <p class="pay-note">${esc(w.sent(time))}</p>${st === 'ready' ? '' : items}
        <p class="cart-status${st === 'ready' ? ' so-big' : ''}" role="status">${esc(status)}</p>
        ${st === 'ready' ? `<p class="pay-note">${esc(w.readyNote)}</p>` : ''}
        ${counting ? `<p class="so-clock" aria-live="off"><span>${esc(w.readyIn)}</span> <b></b></p>` : ''}
        ${note ? `<p class="pay-note">${esc(note)}</p>` : ''}${hint}${made ? stampHTML(o) : ''}
        ${st === 'ok' ? '' : `${canDrop || ignored || made || staffGone ? '' : `<p class="pay-note">${esc(stuck ? w.noDrop : w.tooLate)}</p>`}<div class="so-actions">
          ${push ? `<button class="so-btn so-wide" type="button" data-sent="push">${esc(w.notify)}</button>` : ''}
          ${st === 'wait' && dineIn(o) ? `<button class="so-btn" type="button" data-sent="code"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M3 3h8v8H3zm2 2v4h4V5zm8-2h8v8h-8zm2 2v4h4V5zM3 13h8v8H3zm2 2v4h4v-4zm8-2h3v3h-3zm5 0h3v3h-3zm-5 5h3v3h-3zm5 0h3v3h-3z"/></svg><span>${esc(w.code)}</span></button>` : ''}
          ${st === 'wait' ? `<button class="so-btn so-alt" type="button" data-sent="check">${esc(w.check)}</button>` : ''}
          ${st === 'ready' ? '' : wa ? `<div class="so-reach"><a class="so-btn so-alt" href="${esc(wa)}" target="_blank" rel="noopener"><svg width="20" height="20" aria-hidden="true"><use href="#site-icon-whatsapp"/></svg><span>${esc(w.wa)}</span></a>${tel ? `<a class="so-btn so-alt so-round" href="${esc(tel)}" aria-label="${esc(w.call)}"><svg width="20" height="20" aria-hidden="true"><use href="#site-icon-call"/></svg></a>` : ''}</div>`
            : tel ? `<a class="so-btn so-alt so-wide" href="${esc(tel)}">${esc(w.call)}</a>` : ''}
          ${st === 'ready' ? `<button class="so-btn so-wide" type="button" data-sent="gone">${esc(w.gotIt)}</button>`
            : ignored || staffGone ? '' : canDrop ? `<button class="so-btn so-alt so-drop" type="button" data-sent="drop">${esc(armed === 'drop' ? w.dropSure : w.drop)}</button>`
            : `<button class="so-btn so-alt so-drop" type="button" data-sent="hide">${esc(armed === 'hide' ? w.hideSure : w.hide)}</button>`}
        </div>`}`;
      if (st === 'wait' && dineIn(o) && window.SiteWaiterCode?.ahead) window.SiteWaiterCode(codeOf(o), 'ready');
      const qrBox = host.querySelector('.so-qr');
      if (qrBox && o.stamp?.rewardCode) qrReady().then(okQr => {
        if (!okQr || !qrBox.isConnected || qrBox.firstChild) return;
        const canvas = document.createElement('canvas'); qrBox.append(canvas);
        const qr = globalThis.GoldQrSwarm.mountGoldQrSwarm(canvas, { value: o.stamp.rewardCode, size: 200, showLogo: true, shown: false, paper: '#ffffff', labels: { label: qrBox.dataset.label } });
        canvas.width = canvas.height = Math.round(200 * Math.max(1, devicePixelRatio || 1));
        requestAnimationFrame(() => qr?.update({ shown: true }));
      });
      paintClock();
    };
    // the countdown from the confirm, on the server's clock; red and negative once it runs out
    const paintClock = () => {
      clearInterval(tick);
      const o = order(), out = host.querySelector('.so-clock');
      if (!o || !out || state !== 'prep') return;
      const show = () => {
        const left = o.made + o.readyIn * MIN - (Date.now() + offset);
        out.querySelector('b').textContent = clock(left);
        out.classList.toggle('so-late', left < 0);
        out.querySelector('span').textContent = left < 0 ? w.overdue : w.readyIn;
      };
      show();
      if (document.visibilityState === 'visible') tick = setInterval(show, 1000);
    };
    // this card and its order go; the others stay
    const forget = () => save(list().filter(o => o.id !== c.id));
    const stopLive = () => { clearInterval(pinger); clearInterval(tick); if (ws) { ws.onclose = null; try { ws.close(1000); } catch { /* closed */ } ws = null; } };
    const close = () => { forget(); clearTimeout(timer); stopLive(); host.remove(); cards.splice(cards.indexOf(c), 1); if (!cards.some(x => x.making)) keepAwake(false); };
    // the order's view (the live connection, or a status check): what the card shows
    const answer = (status, reply) => {
      if (status === 404) return close();
      if (typeof reply.now === 'number') offset = reply.now - Date.now();
      const o = order();
      if (!o) return;
      const known = { ...(reply.orderNo ? { no: reply.orderNo } : {}), ...(reply.readyInMinutes ? { readyIn: reply.readyInMinutes } : {}) };
      if (reply.state === 'cancelled') {
        done = true; stopLive(); clearTimeout(timer); c.making = false;
        if (reply.staffCancelled) { update(c.id, { stamp: null }); paint('staffcancel'); forget(); return; }
        forget(); host.querySelector('.so-actions')?.remove(); host.querySelector('.cart-status').textContent = w.dropped; setTimeout(close, 3000); return;
      }
      if (reply.state === 'ignored') { paint('ignored'); forget(); clearTimeout(timer); stopLive(); done = true; return; }
      if (reply.state === 'confirmed' || reply.state === 'ready') {
        clearTimeout(timer);
        update(c.id, { ...known, made: reply.confirmedAt || o.made || Date.now(), ...(reply.state === 'ready' ? { ready: reply.readyAt || Date.now() } : {}) });
        if (reply.state === 'ready') {
          const first = !o.rang;
          c.making = false;
          if (first) { update(c.id, { rang: 1 }); ring(); document.title = `● ${w.ready} · ${baseTitle}`; }
          paint('ready');
          setTimeout(() => { if (!cards.some(x => x.making)) keepAwake(false); }, 60e3);
          setTimeout(close, Math.max(0, (reply.readyAt || Date.now()) + KEEP_READY - (Date.now() + offset)));
          return;
        }
        c.making = true; keepAwake(true);
        paint('prep');
        // a stamp this page missed (not connected when it was given): one read of the card, with this order
        if (reply.stamped && !order()?.stamp && !cardAsked) loadCard();
        if (!ws) schedule();
        return;
      }
      if (Object.keys(known).length) update(c.id, known);
      c.making = true; keepAwake(true);
      paint('wait');
    };
    const loadCard = () => {
      cardAsked = true;
      let token = '';
      // phone.js keeps the card token as plain text
      try { token = localStorage.getItem(`nextap:card:${slug}`) || ''; } catch { token = ''; }
      if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return;
      fetch(`/api/loyalty/card/${encodeURIComponent(slug)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, orderId: c.id }) })
        .then(r => r.json()).then(card => {
          if (card.state !== 'card') return;
          update(c.id, { stamp: { stamps: card.stamps, stampsNeeded: card.stampsNeeded, rewardsReady: card.rewardsReady, rewardEn: card.rewardEn, rewardAr: card.rewardAr, rewardCode: card.rewardCode || null } });
          paint();
        }, () => {});
    };
    // the live connection (order-book-object.ts): every change of the order, at once; while it is open the timed checks rest
    const connect = () => {
      if (done || ws || !('WebSocket' in window) || document.visibilityState !== 'visible' || fails > 3) return false;
      try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/pager/${encodeURIComponent(slug)}/live?order=${c.id}`); } catch { ws = null; return false; }
      ws.onopen = () => {
        fails = 0; clearTimeout(timer);
        clearInterval(pinger); pinger = setInterval(() => { try { ws?.send('ping'); } catch { /* reconnects */ } }, 45e3);
        if (wantPush) sendPush(false);
      };
      ws.onmessage = event => {
        let msg; try { msg = JSON.parse(event.data); } catch { return; }
        c.last = Date.now();
        if (msg.type === 'state') answer(200, msg);
        else if (msg.type === 'stamp') { update(c.id, { stamp: { stamps: msg.stamps, stampsNeeded: msg.stampsNeeded, rewardsReady: msg.rewardsReady, rewardEn: msg.rewardEn, rewardAr: msg.rewardAr, rewardCode: msg.rewardCode || null } }); note = ''; paint(); }
        else if (msg.type === 'unstamped') { update(c.id, { stamp: null }); note = w.unstamped; paint(); }
        else if (msg.type === 'push' && msg.ok) { update(c.id, { push: 1 }); paint(); }
      };
      ws.onclose = () => {
        clearInterval(pinger); ws = null;
        if (done) return;
        fails += 1;
        // shown again later (the phone was locked, the network dropped): connect again, or fall back to the timed checks
        if (document.visibilityState === 'visible' && fails <= 3) setTimeout(connect, 1500 * fails); else schedule();
      };
      return true;
    };
    const sendPush = async ask => {
      wantPush = true;
      let sub = null;
      try { sub = await subscription(ask); } catch { sub = null; }
      if (!sub) { wantPush = false; paint(); return; }
      if (ws?.readyState === 1) { ws.send(JSON.stringify({ type: 'push', sub })); wantPush = false; }
      else connect();
    };
    const schedule = () => {
      const o = order();
      if (done || !o || ws) return;
      clearTimeout(timer);
      // a confirmed order with no live connection: a check each minute while the page is shown, for at most 45 minutes
      if (state === 'prep') { if (Date.now() - (o.made || o.at) < 45 * MIN && document.visibilityState === 'visible') timer = setTimeout(c.check, MIN); return; }
      const wait = nextCheck(o.at, Date.now());
      if (wait != null) timer = setTimeout(c.check, wait);
      // the late note appears at 5 minutes, and Cancel goes at 10, even if no check is due then
      else { const edge = [LATE, DROP].map(t => o.at + t).find(t => t > Date.now()); if (edge) timer = setTimeout(() => paint('wait'), edge - Date.now()); }
    };
    c.check = () => {
      if (busy || done || !order()) return;
      busy = true; c.last = Date.now();
      post('/status', { orderId: c.id, v: 2 }).then(r => r.json().catch(() => ({})).then(reply => answer(r.status, reply)), () => paint()).finally(() => { busy = false; schedule(); });
    };
    // shown again: the live connection again (or one check), and the countdown and the screen lock again
    c.back = () => {
      if (done) return;
      if (wantWake) keepAwake(true);
      if (document.title !== baseTitle && state !== 'ready') document.title = baseTitle;
      paintClock();
      if (!ws && !connect() && Date.now() - c.last > 15e3) c.check();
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
      unlock();
      if (action === 'check') c.check();
      if (action === 'push') sendPush(true);
      if (action === 'gone') { document.title = baseTitle; close(); }
      // Cancel and Remove need a second tap, so a stray touch never cancels or hides an order. Remove only drops this
      // phone's card: nothing is sent, and the order still stands with the restaurant
      if (action === 'drop' || action === 'hide') { if (armed === action) { armed = ''; action === 'drop' ? drop() : close(); } else { armed = action; paint(); } }
      if (action === 'code') { const o = order(); if (o) window.SiteWaiterCode?.(codeOf(o)); }
    });
    document.getElementById('cart-items')?.before(host);
    cards.push(c);
    const kept = order();
    c.making = !kept?.ready;
    paint(kept?.ready ? 'ready' : kept?.made ? 'prep' : 'wait');
    // allowed before (another order): the subscription goes on this order's connection with nothing to tap
    if (canPush() && Notification.permission === 'granted' && !kept?.push && !kept?.ready) wantPush = true;
    if (!connect()) c.check();
  };

  // a card for each kept order that has none yet (the page opening, or a new order sent)
  function mount() {
    if (!slug || !esc) return;
    const orders = list();
    save(orders);
    for (const o of orders) if (!cards.some(c => c.id === o.id)) card(o.id);
  }
  // back on the page (another app, the lock screen): each order connects or asks again, at most every 15 seconds
  const back = () => { if (document.visibilityState === 'visible') for (const c of cards) c.back(); };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', back);
  // the page's service worker got the ready push while the page is open: the card asks at once
  nav.serviceWorker?.addEventListener('message', event => {
    if (event.data?.type === 'nextap-ready') for (const c of cards) if (c.id === event.data.o) c.check();
  });
})();

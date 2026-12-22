/* From the restaurant's confirm to "Your order is ready" (owner, Dec 20 and 22). Loaded with sent-order.js, so only a phone that sent an
   order downloads it. Every word a guest reads here is in W and every timing just under it, so both are changed in one place; the
   notification's words are the server's (domain/guest-pager.ts).
   A confirmed order leaves sent-order.js's card for one here (take), kept in 'nextap:made:<slug>': "Confirmed, being prepared" with the
   minutes left when the order's items have a time. When staff tap Ready the phone rings and vibrates again and again and the card
   comes to the front of the page, wherever the guest is, until they tap "I got it" (owner, Dec 22: the same words whether a waiter
   brings it or they collect it). The tap stays on this phone and sends nothing. A guest who comes back to the page sees it at once.
   Hearing of it: while the page is on screen one WebSocket per order (GET /api/pager/<slug>/live), opened in place of the status checks
   and never beside them, brings every change as the status answer would. It opens again when the guest comes back. When it cannot
   be had, sent-order.js's own checks go on, and a confirmed order asks once a minute. "Ring me" asks for the phone's
   notifications where the browser has them (not Safari outside the Home Screen) and lets the page play its sound.
   Staff may cancel a confirmed order: the card says so. When its stamp went back, then or by Undo, the count this phone keeps goes
   down with it, and the free item it made and its code go, with no request. Loaded by cart.js. Exposes globalThis.SiteOrderReady { take, watch }. */
(() => {
  if (globalThis.SiteOrderReady) return;
  const data = globalThis.__nextapSiteData, slug = data?.publicPageSlug, esc = globalThis.SiteEscape?.html;
  if (!slug || !esc) return;
  const ar = document.documentElement.lang === 'ar';
  const W = ar
    ? { title: 'طلبك', making: 'تم تأكيد طلبك، ويتم تحضيره الآن', about: n => `جاهز خلال ${n === 1 ? 'دقيقة' : n === 2 ? 'دقيقتين' : `${n} ${n < 11 ? 'دقائق' : 'دقيقة'}`} تقريبًا`, soon: 'اقترب طلبك من الجاهزية',
      ready: 'طلبك جاهز', where: 'في الطريق إليك، أو في انتظارك عند الكاشير.', got: 'استلمت',
      ring: 'رن لي عندما يجهز', open: 'اترك هذه الصفحة مفتوحة، وسترن عندما يجهز طلبك.', push: 'سيصلك إشعار عندما يجهز طلبك، حتى لو أغلقت الصفحة.',
      off: 'ألغى المطعم هذا الطلب. لو هذا خطأ، اتصل بالمطعم أو راسله.', call: 'اتصل بالمطعم', wa: 'واتساب', ok: 'حسنًا' }
    : { title: 'Your order', making: 'Confirmed, being prepared', about: n => `Ready in about ${n} min`, soon: 'Almost ready',
      ready: 'Your order is ready', where: "It's on its way to you, or waiting at the counter.", got: 'I got it',
      ring: "Ring me when it's ready", open: "Keep this page open and it rings when your order is ready.", push: "You'll get a notification when it's ready, even with this page closed.",
      off: 'The restaurant cancelled this order. If this is a mistake, call or message them.', call: 'Call the restaurant', wa: 'WhatsApp', ok: 'OK' };
  const MIN = 6e4;
  const LIVE = true;               // false: no live connection at all, only the timed checks
  const PING = 75e3;               // while the page is on screen; the server counts it as looked at for 95 s (order-book-object.ts)
  const SETTLE = 8e3;              // an order just sent waits this long: a guest who leaves at once costs no connection
  const OPENS = 5;                 // connections one order opens each time the page is shown, then checks
  const CHECKS = 45;               // checks of a confirmed order, a minute apart, where no connection can be had
  const RING_EVERY = 4e3, RING_FOR = 2 * MIN, RING_AGAIN = 2e4;   // again: the guest comes back to a card not tapped yet
  const READY_KEEP = 20 * MIN;     // the ready card leaves by itself
  const MADE_KEEP = 120 * MIN;     // staff never tapped Ready
  const GOT_AFTER = 10 * MIN;      // with no countdown, when "I got it" shows on an order not marked ready

  const KEY = `nextap:made:${slug}`, STAMPS = `nextap:stamps:${slug}`, PUSHED = `nextap:pushed:${slug}`;
  const nav = navigator, visible = () => document.visibilityState === 'visible';
  // an iPhone freezes a hidden page, so it closes its connection at once and staff read that the page is closed; an Android rings on
  const frozen = /iP(?:hone|ad|od)/.test(nav.userAgent) || (nav.maxTouchPoints > 1 && /Mac/.test(nav.userAgent));
  const frozenNow = () => !visible() && frozen;
  const read = (key, none) => { try { return JSON.parse(localStorage.getItem(key)) ?? none; } catch { return none; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ } };
  // the confirmed orders this phone keeps: { id, at, body } as sent, made and ready (times on this phone's clock), in (minutes), stamp
  // (every stamp on the card after its own, once shown), off (staff cancelled it)
  const fresh = o => o.ready ? Date.now() - o.ready < READY_KEEP : Date.now() - o.made < MADE_KEEP;
  let orders = [].concat(read(KEY, [])).filter(o => o?.id && fresh(o));
  const save = () => { try { orders.length ? write(KEY, orders) : localStorage.removeItem(KEY); } catch { /* storage is optional */ } };
  const total = c => c.rewardsReady * c.stampsNeeded + c.stamps;   // as stamps.js counts
  const post = (path, body) => fetch(`/api/pager/${encodeURIComponent(slug)}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  // --- the live connections, one per order waiting for something; hear(reply) gets each status, hear(null) when there is none ---
  const lines = new Map();
  const stop = line => { clearInterval(line.ping); clearTimeout(line.later); line.later = 0; const { ws } = line; line.ws = null; try { ws?.close(); } catch { /* closed */ } };
  const none = line => { line.none = true; line.hear(null); };
  const connect = line => {
    clearTimeout(line.later); line.later = 0; line.none = false;
    // two that never answered: this network or server has none
    if (!LIVE || !window.WebSocket || line.opens >= (line.heard ? OPENS : 2)) return none(line);
    line.opens += 1; line.seen = Date.now();
    let ws;
    try { ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/pager/${encodeURIComponent(slug)}/live`, line.id); } catch { return none(line); }
    line.ws = ws;
    line.ping = setInterval(() => {
      if (!visible()) return;
      // the last ping was never answered: the network dropped it without a word
      if (Date.now() - line.seen > PING * 1.5) { stop(line); connect(line); } else if (ws.readyState === 1) ws.send('ping');
    }, PING);
    ws.onmessage = event => { line.seen = Date.now(); if (line.ws !== ws || event.data === 'pong') return; line.heard = true; line.hear(JSON.parse(event.data)); };
    ws.onclose = () => {
      if (line.ws !== ws) return;
      stop(line);
      // shown: again in a moment, a little later each time; hidden: when the guest comes back
      if (visible()) setTimeout(() => { if (lines.get(line.id) === line && !line.ws) connect(line); }, 2e3 * line.opens);
    };
  };
  // a connection that heard no pong for a whole ping is not counted on; one about to open is
  const live = id => { const line = lines.get(id); return Boolean(line?.later || (line?.ws && Date.now() - line.seen < PING + 2e4)); };
  const listen = (id, hear, at = 0) => {
    const line = lines.get(id);
    if (line) { line.hear = hear; if (line.none) hear(null); } else { const added = { id, hear, opens: 0 }; lines.set(id, added);
      const settle = at + SETTLE - Date.now();
      if (settle > 0 && settle <= SETTLE) added.later = setTimeout(() => { added.later = 0; if (!frozenNow()) connect(added); }, settle); else connect(added);
    }
    paintTip();
  };
  const unwatch = id => { const line = lines.get(id); lines.delete(id); if (line) stop(line); paintTip(); };

  // sent-order.js's card c: while its connection is good its own checks only paint it again (the late note, the end of Cancel)
  const watch = (c, answer, schedule) => {
    const ask = c.check;
    c.check = () => { if (!live(c.id) && !frozenNow()) return ask(); answer(200, { state: 'waiting' }); schedule(); };
    listen(c.id, reply => {
      if (!reply) return c.check();
      answer(200, reply);
      if (reply.state !== 'waiting' && !cards.has(c.id)) unwatch(c.id);
    }, c.at);
  };
  // an order that left this phone (cancelled, removed) needs no connection
  const tidy = () => { const sent = [].concat(read(`nextap:sent:${slug}`, [])).map(o => o.id); for (const id of [...lines.keys()]) if (!cards.has(id) && !sent.includes(id)) unwatch(id); };

  // --- the ring: a short tune made in memory. A browser lets a page play only after a tap on it ---
  let audio, ringing = 0, until = 0, asked = false;
  const unlock = () => { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume(); } catch { /* no sound here */ } };
  for (const type of ['touchend', 'click']) document.addEventListener(type, unlock, { capture: true, passive: true });
  const tune = () => {
    nav.vibrate?.([300, 150, 300, 150, 600]);   // iPhone has none
    if (audio?.state !== 'running') return;
    // a guest who asked for the ring hears it with the iPhone's silent switch on too (Safari 17's audio session; others have none)
    if (asked && nav.audioSession) nav.audioSession.type = 'playback';
    for (let i = 0; i < 6; i += 1) {
      const at = audio.currentTime + 0.05 + i * 0.22, tone = audio.createOscillator(), gain = audio.createGain();
      tone.frequency.value = i % 2 ? 1320 : 880;
      gain.gain.setValueAtTime(1e-4, at);
      gain.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(1e-4, at + 0.2);
      tone.connect(gain).connect(audio.destination);
      tone.start(at); tone.stop(at + 0.21);
    }
  };
  const pageTitle = document.title;
  const hush = () => { clearInterval(ringing); ringing = 0; nav.vibrate?.(0); if (nav.audioSession) nav.audioSession.type = 'auto'; };
  const ring = span => {
    until = Date.now() + span;
    if (ringing) return;
    tune();
    ringing = setInterval(() => { if (Date.now() < until) { tune(); front(); } else hush(); }, RING_EVERY);
  };

  // --- the screen stays on while an order is being made, so the page can ring ---
  let wake;
  const awake = () => {
    const want = visible() && orders.some(o => !o.ready && !o.off);
    if (!want) { wake?.release?.().catch(() => {}); wake = null; } else if (!wake) {
      wake = nav.wakeLock ? {} : null;
      nav.wakeLock?.request('screen').then(lock => { wake = lock; lock.addEventListener('release', () => { wake = null; }); awake(); }, () => { wake = null; });
    }
  };

  // --- "Ring me when it's ready", once for all of this phone's orders ---
  const canPush = () => Boolean(nav.serviceWorker && window.PushManager && window.Notification && Notification.permission !== 'denied');
  const tip = document.createElement('section');
  tip.className = 'cart-card';
  const paintTip = () => {
    if (!lines.size) return tip.remove();
    const pushed = read(PUSHED, []), all = [...lines.keys()].every(id => pushed.includes(id));
    const html = all ? `<p class="pay-note">${esc(W.push)}</p>`
      : `<p class="pay-note">${esc(W.open)}</p>${asked ? '' : `<button class="so-btn" type="button">${esc(W.ring)}</button>`}`;
    if (tip.innerHTML !== html) tip.innerHTML = html;
    if (!tip.isConnected) document.getElementById('cart-items')?.before(tip);
    // notifications were allowed on an earlier visit: this order gets one too, with nothing to tap
    if (!all && canPush() && Notification.permission === 'granted') subscribe();
  };
  let busy;
  const subscribe = async () => {
    if (busy) return;
    busy = true;
    try {
      const worker = await Promise.race([nav.serviceWorker.ready, new Promise(resolve => setTimeout(resolve, 4e3))]);
      const has = await worker?.pushManager.getSubscription();
      const sub = has || await worker?.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: await (await fetch('/api/pager/push-key')).arrayBuffer() });
      for (const id of sub ? [...lines.keys()] : []) {
        if (read(PUSHED, []).includes(id)) continue;
        const saved = await post('/notify', { orderId: id, sub: sub.toJSON(), path: location.pathname, lang: ar ? 'ar' : 'en' });
        if (saved.ok) write(PUSHED, [...read(PUSHED, []), id].slice(-10));
      }
      paintTip();
    } catch { /* the page still rings while it is open; asked again on the next visit */ }
    // `busy` stays set after a failure, so a page that cannot subscribe does not try in a loop
    busy = [...lines.keys()].some(id => !read(PUSHED, []).includes(id));
  };
  tip.addEventListener('click', event => {
    if (!event.target.closest('button')) return;
    asked = true; busy = false;
    unlock();
    Promise.resolve(audio?.resume?.()).then(() => { tune(); setTimeout(() => { if (!ringing) hush(); }, 2e3); }, () => {});   // heard now, so the guest knows the sound is on
    paintTip();
    if (canPush()) Notification.requestPermission().then(answer => { if (answer === 'granted') subscribe(); });
  });

  // --- one card per confirmed order ---
  const cards = new Map();
  // a ready (or cancelled) order's card is over the whole page, and inside a window that is open there, or it could not be tapped
  const front = () => {
    for (const { host, get } of cards.values()) {
      const over = get()?.ready || get()?.off, home = document.querySelector('dialog[open]') || document.body;
      if (over && host.parentNode !== home) home.append(host);
    }
  };
  document.addEventListener('close', () => setTimeout(front), true);
  const style = document.createElement('style');
  style.textContent = '.or-top{position:fixed;inset-inline:16px;top:calc(12px + env(safe-area-inset-top));z-index:80;max-width:480px;margin:0 auto;box-shadow:0 12px 40px rgb(0 0 0/.35)}'
    + '.or-ready{background:#0f6b3f}.or-ready p{color:#fff}.or-ready .or-big{font-size:24px;font-weight:700}.or-ready .so-btn{background:#fff;color:#0f6b3f}';
  document.head.append(style);

  const card = id => {
    const host = document.createElement('section');
    let timer, poll, checks = 0;
    const get = () => orders.find(o => o.id === id);
    const set = patch => { Object.assign(get(), patch); save(); };
    const end = () => {
      clearTimeout(timer); clearTimeout(poll); unwatch(id);
      orders = orders.filter(o => o.id !== id); save();
      host.remove(); cards.delete(id); awake();
      if (!orders.some(o => o.ready)) { hush(); document.title = pageTitle; }
    };
    const paint = () => {
      const o = get();
      if (!o) return;
      if (!fresh(o)) return end();
      clearTimeout(timer);
      const table = o.body.tableNumber, over = o.ready || o.off, left = (o.in ? o.in * MIN : GOT_AFTER) - (Date.now() - o.made);
      const tel = document.querySelector('a[href^="tel:"]')?.getAttribute('href'), wa = data.settings?.whatsapp;
      host.className = `cart-card${over ? ' or-top' : ''}${o.ready ? ' or-ready' : ''}`;
      host.innerHTML = `<p class="cart-card-title">${esc(W.title)}${table ? ` · ${esc(table)}` : ''}</p>
        <p class="${esc(o.ready ? 'cart-card-title or-big' : 'cart-status')}" role="${esc(over ? 'alert' : 'status')}">${esc(o.ready ? W.ready : o.off ? W.off : W.making)}</p>
        ${o.ready ? (o.body.mode === 'delivery' ? '' : `<p class="pay-note">${esc(W.where)}</p>`)
          : `${o.in && !o.off ? `<p class="cart-card-title">${esc(left > 0 ? W.about(Math.ceil(left / MIN)) : W.soon)}</p>` : ''}
            <p class="pay-note">${o.body.items.map(i => `<bdi>${esc(i.quantity)} × ${esc(i.name)}</bdi>`).join(ar ? '، ' : ', ')}</p>`}
        <div class="so-actions">${o.off && tel ? `<a class="so-btn so-alt" href="${esc(tel)}">${esc(W.call)}</a>` : ''}${o.off && /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(wa || '') ? `<a class="so-btn so-alt" href="${esc(wa)}" target="_blank" rel="noopener">${esc(W.wa)}</a>` : ''}
          ${over || left <= 0 ? `<button class="so-btn so-wide${esc(over ? '' : ' so-alt')}" type="button" data-got>${esc(o.off ? W.ok : W.got)}</button>` : ''}</div>`;
      if (over) front(); else if (!host.isConnected) document.getElementById('cart-items')?.before(host);
      // the minutes left, and the card's own end; a hidden page paints when it is shown
      if (visible()) timer = setTimeout(paint, 3e4);
    };
    // the order's stamp was taken back: one off the count, unless it was read again since
    const unstamp = () => {
      let { stamp } = get();
      const kept = read(STAMPS), c = kept?.card, n = c?.stampsNeeded;
      set({ stamp: 0 });
      if (!stamp || !c || total(c) !== stamp) return;
      if (stamp-- % n === 0) write(STAMPS, { ...kept, code: undefined });   // it made a free item: that code no longer works
      window.SiteStamps?.({ card: { ...c, rewardsReady: stamp / n | 0, stamps: stamp % n } }, 0);
    };
    const check = () => post('/status', { orderId: id }).then(async r => (r.status === 404 ? end() : r.ok && tell(await r.json())), () => {});
    const tell = reply => {
      const o = get();
      if (!o) return;
      if (!reply) {
        // no live connection: a check now and then each minute while the page is on screen
        clearTimeout(poll);
        if (o.ready || o.off || live(id) || !visible() || checks++ >= CHECKS) return;
        poll = setTimeout(() => tell(null), MIN);
        return check();
      }
      if (reply.state === 'cancelled') {
        // its stamp goes back a moment later (held until then)
        if (!reply.held) { unstamp(); unwatch(id); }
        if (o.off) return;
        set({ off: 1 }); awake();
        nav.vibrate?.(400);
        return paint();
      }
      if (reply.state !== 'confirmed') return end();
      const now = Date.now(), first = reply.ready != null && !o.ready;
      if (!o.ready) set({ made: now - (reply.made || 0), in: reply.in || 0 });
      if (reply.card) { if (!o.stamp) { set({ stamp: total(reply.card) }); window.SiteStamps?.(reply, o.at); } }
      else if (reply.soon) { if (!live(id)) setTimeout(check, 4e3); }   // the stamp is being written
      else if (!reply.held) unstamp();
      if (first) { set({ ready: now - reply.ready }); if (!fresh(o)) return end(); unwatch(id); document.title = `● ${W.ready}`; ring(RING_FOR); }
      awake();
      paint();
    };
    host.addEventListener('click', event => { if (event.target.closest('[data-got]')) end(); });
    cards.set(id, { host, get, paint });
    const o = get();
    if (o.ready || o.off) return paint(), { tell };
    if (o.made) paint();
    listen(id, tell);
    return { tell };
  };

  // sent-order.js hands an order over: true when it was confirmed, or cancelled by staff after they confirmed it
  const take = (order, reply) => {
    if (!order || !(reply.state === 'confirmed' || reply.by)) return false;
    if (cards.has(order.id)) return true;
    orders.push({ ...order, made: Date.now() - (reply.made || 0) });
    card(order.id).tell(reply);
    return true;
  };
  // back on the page (another app, the lock screen): a connection that heard nothing for a while is opened again
  let shown = Date.now();
  const back = () => {
    awake();
    if (frozenNow()) for (const line of lines.values()) stop(line);
    if (!visible() || Date.now() - shown < 500) return;
    shown = Date.now();
    for (const line of [...lines.values()]) { line.opens = 0; if (!line.ws || Date.now() - line.seen > 3e4) { stop(line); connect(line); } }
    for (const { paint } of [...cards.values()]) paint();
    if (orders.some(o => o.ready) && !ringing) ring(RING_AGAIN);
  };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', back);
  // the network is back: whatever was open before is not
  addEventListener('online', () => { for (const line of [...lines.values()]) if (visible()) { stop(line); line.opens = 0; connect(line); } });
  const list = document.getElementById('cart-items');
  if (list) new MutationObserver(tidy).observe(list.parentNode, { childList: true });
  globalThis.SiteOrderReady = { take, watch };
  save();
  for (const o of [...orders]) card(o.id);
  awake();
})();

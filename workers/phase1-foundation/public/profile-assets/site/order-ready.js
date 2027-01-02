/* From the restaurant's confirm to "Your order is ready" (owner, Dec 20 and 22). Loaded with sent-order.js, so only a phone that sent an
   order downloads it. The words of its plain cards are in W and every timing just under it, so both are changed in one place; "Notify me"
   and its lines are sent-order.js's, the notification's words the server's (domain/guest-pager.ts).
   A confirmed order leaves sent-order.js's card for one here (take), kept in 'nextap:made:<slug>': "Confirmed, being prepared" with the
   minutes left when the order's items have a time. When staff tap Ready the phone rings and vibrates again and again and the card
   comes to the front of the page, wherever the guest is, until they tap "I got it" (owner, Dec 22: the same button whether a waiter
   brings it or they collect it). The button is there before Ready too, for staff who forget it. Undo stays for five seconds.
   The card leaves only by that tap (or OK on a cancel), or two hours after Ready with nothing recorded. A guest who comes back sees it at once.
   The tap records "received", a state of its own after ready. It is kept in 'nextap:got:<slug>' from the tap (Undo takes it out)
   until the café's order book answers, and sent once the five seconds are over: "got <id>" over a connection the page already has open,
   else one request. No answer: again on the next visit, back on the page or back online, for a day; a page that goes sends it with a
   request that outlives it. The same list tells this phone's other tabs to drop their card without ringing. Cancel wins: the card says so.
   Hearing of it: while the page is on screen one WebSocket per order (GET /api/pager/<slug>/live), opened in place of the status checks
   and never beside them, brings every change as the status answer would. It opens again when the guest comes back. When it cannot
   be had, sent-order.js's own checks go on, and a confirmed order asks once a minute.
   A ready order nobody has seen takes the page to the cart page by itself, once, so its ready look is watched there (owner, Dec 30); a
   tapped notification does it whenever it is tapped (public/sw.js sends the open page a word). It waits for an open window, the intro and
   pager-show.js, and a tap of the guest's on the page in that moment stops it.
   Staff may cancel a confirmed order: the card says so. When its stamp went back, then or by Undo, the count this phone keeps goes
   down with it, and the free item it made and its code go, with no request. The connection stays while the phone rings, so a cancel or
   an Undo just after Ready is heard too. How it all looks and moves is pager-show.js (window.SitePagerShow), a file of its own; order-card.js, loaded
   just before this file, writes what a card says and offers; the plain card here is what a guest gets without it. Loaded by cart.js. Exposes globalThis.SiteOrderReady { take, watch, paint,
   end, ask, returned, pending, play, news, find, save }. */
(() => {
  if (globalThis.SiteOrderReady) return;
  const data = globalThis.__nextapSiteData, slug = data?.publicPageSlug, esc = globalThis.SiteEscape?.html;
  if (!slug || !esc) return;
  const ar = document.documentElement.lang === 'ar';
  const W = ar
    ? { title: 'طلبك', making: 'تم تأكيد طلبك، ويتم تحضيره الآن',
      ready: 'طلبك جاهز', got: 'استلمت', bye: 'بالهنا والشفا', undo: 'رجوع',
      off: 'ألغى المطعم هذا الطلب. لو هذا خطأ، اتصل بالمطعم أو راسله.', ok: 'حسنًا' }
    : { title: 'Your order', making: 'Confirmed, being prepared',
      ready: 'Your order is ready', got: 'I got it', bye: 'Enjoy!', undo: 'Undo',
      off: 'The restaurant cancelled this order. If this is a mistake, call or message them.', ok: 'OK' };
  const MIN = 6e4;
  const PING = 75e3;               // while the page is on screen; the server counts it as looked at for 95 s (order-book-object.ts)
  const SETTLE = 8e3;              // an order just sent waits this long: a guest who leaves at once costs no connection
  const OPENS = 5;                 // connections one order opens each time the page is shown, then checks
  const CHECKS = 45;               // checks of a confirmed order, a minute apart, where no connection can be had
  const LIVE = true;               // false: no live connection at all, only the timed checks
  const UNDO = 5e3;                // after "I got it": a stray tap can be taken back, and only then is the order over
  const RING_EVERY = 4e3, RING_FOR = 2 * MIN, RING_AGAIN = 2e4;   // again: the guest comes back to a card not tapped yet
  const KEEP = 120 * MIN;          // a card nobody tapped, from Ready (or the confirm): then it goes, and nothing is recorded
  const SPARE = 20 * MIN;          // the connection, after the ringing: kept, never opened again, at most this long after Ready
  const TRY = 1440 * MIN;          // an unanswered "I got it" is sent again for a day: the order's row lives two (guardRetentionMs)

  const KEY = `nextap:made:${slug}`, STAMPS = `nextap:stamps:${slug}`, GOT = `nextap:got:${slug}`;
  const nav = navigator, visible = () => document.visibilityState === 'visible';
  // an iPhone freezes a hidden page, so it closes its connection at once and staff read that the page is closed; an Android rings on
  const frozen = /iP(?:hone|ad|od)/.test(nav.userAgent) || (nav.maxTouchPoints > 1 && /Mac/.test(nav.userAgent));
  const frozenNow = () => !visible() && frozen;
  const read = (key, none) => { try { return JSON.parse(localStorage.getItem(key)) ?? none; } catch { return none; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ } };
  // the confirmed orders this phone keeps: { id, at, body } as sent, made and ready (times on this phone's clock), in (minutes), stamp
  // (every stamp on the card after its own, once shown), off (staff cancelled it), got (when "I got it" was tapped), shown (the page went to it)
  const fresh = o => Date.now() - (o.ready || Math.max(o.made, o.due || 0)) < KEEP;
  // booked for much later (due, start: when staff begin): no connection is kept for it, the page asks once each time it opens
  const far = id => { const o = orders.find(o => o.id === id); return o?.booked && o.start - Date.now() > 60 * MIN; };
  // the taps, apart from the cards so no tab writes over one: the order as tapped, over (its Undo time ended), ok (answered)
  const taps = () => [].concat(read(GOT, [])).filter(o => Date.now() - o?.got < TRY);
  const put = (id, tap) => { const rest = taps().filter(o => o.id !== id); write(GOT, (tap ? [...rest, tap] : rest).slice(-10)); };
  const done = o => o.over || Date.now() - o.got >= UNDO;
  const gone = id => taps().some(o => o.id === id && done(o));
  let orders = [].concat(read(KEY, [])).filter(o => o?.id && !o.got && fresh(o) && !taps().some(t => t.id === o.id));
  // while a tap waits for its answer the list stays, empty or not, so cart.js loads this file on the next visit
  const save = () => { try { orders.length || taps().some(o => !o.ok) ? write(KEY, orders) : localStorage.removeItem(KEY); } catch { /* storage is optional */ } };
  const total = c => c.rewardsReady * c.stampsNeeded + c.stamps;   // as stamps.js counts
  const post = (path, body) => fetch(`/api/pager/${encodeURIComponent(slug)}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true });

  // the kept count takes `more` with no film, and is painted again; a phone that keeps none takes only a whole card
  const retake = more => { const kept = read(STAMPS); if (kept || more.card) write(STAMPS, { ...kept, ...more, news: undefined }); window.SiteStamps?.(); };
  // the count and code after a gift came back: kept as they are, with no film for a gift won before
  const returned = ({ card, code }) => { if (card) retake({ card, code }); };

  // a cashier's request for a gift, or the gift staff put on: pin-ask.js, fetched for the first one and then told every answer
  let asking;
  const news = (id, reply) => {
    // a kept gift comes off only on an answer that says so (lost, back, or the order is over), never because `applied` is missing: an
    // error or an older answer lacks it too. The order is read now: this answer may take its card off the phone
    const had = !reply?.applied && (/^(lost|back)$/.test(reply?.gift) || /^(cancelled|ignored)$/.test(reply?.state))
      && [...orders, ...[].concat(read(`nextap:sent:${slug}`, []))].find(o => o.id === id && o.gifted !== undefined);
    if (!(asking || reply?.giftAsk || reply?.applied || had)) return;
    asking ||= new Promise((resolve, reject) => {
      const path = '/profile-assets/site/pin-ask.js';
      document.body.append(Object.assign(document.createElement('script'), { src: JSON.parse(document.getElementById('nextap-asset-map')?.textContent || '{}')[path] || path, onload: resolve, onerror: () => reject((asking = 0)) }));
    });
    asking.then(() => window.SitePinAsk(id, reply, had), () => {});
  };

  // --- the live connections, one per order waiting for something; hear(reply) gets each status, hear(null) when there is none ---
  const lines = new Map();
  const stop = line => { clearInterval(line.ping); clearTimeout(line.later); line.later = 0; const { ws } = line; line.ws = null; try { ws?.close(); } catch { /* closed */ } };
  const none = line => { line.none = true; line.hear(null); };
  const connect = line => {
    if (line.spare || far(line.id)) return;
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
    ws.onmessage = event => {
      line.seen = Date.now();
      if (event.data === 'pong') return;
      const reply = JSON.parse(event.data);
      // the answer to "got", also on a connection that only waited for it
      if (reply.got) { if (lines.get(line.id) !== line) stop(line); return heard(reply); }
      if (line.ws !== ws) return;
      line.heard = true; news(line.id, reply); line.hear(reply); flush();
    };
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
      const settle = Math.min(SETTLE, at + SETTLE - Date.now());
      if (settle > 0) added.later = setTimeout(() => { added.later = 0; if (!frozenNow()) connect(added); }, settle); else connect(added);
    }
    paintTip();
  };
  const unwatch = id => { const line = lines.get(id); lines.delete(id); if (line) stop(line); paintTip(); };
  // the ringing is over: the connection stays for the tap and a cancel (a ping is a twentieth of a request), but is never opened again
  const spare = id => { const line = lines.get(id); if (line) { line.spare = true; setTimeout(unwatch, SPARE - RING_FOR, id); } };

  // --- "got": over a connection the page has open (the order's own, else another's: the server takes only this phone's order), else
  // one request. One at a time for an order; a connection that does not answer is given up for the request ---
  const sending = new Map();
  const request = id => {
    sending.set(id, 0);
    // only an answer that says so ends a tap: no refusal status (no café, too many asks, a server that fails) does
    post('/got', { orderId: id }).then(async r => { if (r.ok) heard(await r.json()); }).catch(() => {}).finally(() => sending.delete(id));
  };
  const send = (id, leaving) => {
    const wait = sending.get(id);   // 0: a request is out; a number: a connection's answer is awaited, which a leaving page cannot do
    if (wait === 0 || (wait && !leaving)) return;
    clearTimeout(wait);
    const own = lines.get(id), line = !leaving && nav.onLine !== false && [own, ...lines.values()].find(l => l?.ws?.readyState === 1);
    if (!line) return request(id);
    // the order's own connection now only waits for the answer
    if (line === own) { lines.delete(id); clearInterval(line.ping); }
    line.ws.send(`got ${id}`);
    sending.set(id, setTimeout(() => { if (line === own) stop(line); request(id); }, 10e3));
  };
  // every tap past its Undo and not answered
  const flush = leaving => { for (const o of taps()) if (!o.ok && done(o)) send(o.id, leaving); };
  // staff cancelled it first: the tap is forgotten and the card says cancelled, as for any cancel
  const cancelled = (order, reply) => {
    put(order.id);
    orders.push({ ...order, got: 0, ready: 0, off: 1, made: Date.now() });
    save();
    news(order.id, reply);
    card(order.id).tell(reply);
  };
  const heard = reply => {
    const tap = taps().find(o => o.id === reply.got);
    clearTimeout(sending.get(reply.got)); sending.delete(reply.got);
    if (!tap || tap.ok || reply.later) return;
    if (reply.state) return cancelled(tap, reply);
    put(tap.id, { ...tap, ok: 1 }); save();
  };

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
  let ringing = 0, until = 0, asked = false;
  /* This file alone wakes the page's sound, in the first tap after the load and after each return (back): paper-sound.js and stamp-sound.js only
     open it. An iPhone can say 'running' and stay silent, its clock even standing still (WebKit 291892, 276016, 263627): suspend, then resume, and
     a soundless sample, but never under a sound that is playing (a standing clock plays none). The minutes' tick does not count: it goes on
     after the gap, the same clock. A swipe's touchend is no tap. */
  let stale = 1, mark;
  const unlock = () => {
    try {
      const audio = window.SiteAudio ||= new (window.AudioContext || window.webkitAudioContext)();
      const on = () => audio.resume().catch(() => {});
      if (stale && nav.userActivation?.isActive !== false && (!ringing && !window.SitePaperSound?.on() || audio.currentTime === mark)) {
        stale = 0;
        audio.suspend().then(on, on);
        const s = audio.createBufferSource(); s.buffer = audio.createBuffer(1, 1, 24e3); s.connect(audio.destination); s.start();
      }
      on();   // in the tap itself, not after the suspend
    } catch { /* no sound here */ }
  };
  for (const type of ['touchend', 'click']) document.addEventListener(type, unlock, { capture: true, passive: true });
  const look = (host, o) => window.SitePagerShow?.(host, o);
  const tune = () => {
    nav.vibrate?.([300, 150, 300, 150, 600]);   // iPhone has none
    const audio = window.SiteAudio;   // paper-sound.js plays through it too
    // a guest who asked for the ring hears it with the iPhone's silent switch on too (Safari 17's audio session; others have none)
    if (asked && nav.audioSession) nav.audioSession.type = 'playback';
    if (look() || audio?.state !== 'running') return;   // pager-show.js plays the café's own tune; this one is for before it is here
    for (let i = 0; i < 6; i += 1) {
      const at = audio.currentTime + 0.05 + i * 0.22, tone = audio.createOscillator(), gain = audio.createGain();
      tone.frequency.value = i % 2 ? 1320 : 880;
      gain.gain.setValueAtTime(1e-4, at);
      gain.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(1e-4, at + 0.2);
      tone.connect(gain).connect(audio.destination);
      tone.start(at); tone.stop(at + 0.2);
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

  // the ring, heard once for about 2 s, so the guest knows it ("Notify me" and "Play it again", sent-order.js)
  const play = () => {
    asked = true;
    Promise.resolve(window.SiteAudio?.resume()).then(() => { tune(); setTimeout(() => { if (!ringing) hush(); }, 2e3); }, () => {});
  };
  const making = () => [...lines.keys()].filter(id => !cards.get(id)?.get()?.ready);
  const paintTip = () => globalThis.SiteOrderNotify?.tip();

  // --- to the cart page by itself, for a ready order not seen yet; asked: a notification was tapped ---
  let going = 0, tapped = 0;
  // a window, the receipt, the stamp's film, the intro or a slide between pages
  const covered = () => document.querySelector('dialog[open],.cf-overlay') || window.__pageSlide || ['wait', 'on', 'run'].includes(document.documentElement.dataset.intro)
    || document.elementFromPoint?.(innerWidth / 2, innerHeight / 2)?.shadowRoot;
  // a tap on the page itself: one inside a window, or the one that closes it, is not the guest going elsewhere
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => { if (!covered()) tapped = Date.now(); }, { capture: true, passive: true });
  const go = asked => {
    clearTimeout(going);
    const since = Date.now();
    let waits = 0;
    const step = () => {
      going = 0;
      const due = orders.filter(o => o.ready && !o.got && (asked || !o.shown));
      if (!due[0] || !visible()) return;
      if (document.getElementById('page-cart')?.inert && tapped <= since) {
        // pager-show.js is waited for (10 s at most), so the paper is there to open when the page is
        if (covered() || (!window.SitePagerShow && waits++ < 20)) { going = setTimeout(step, 500); return; }
        document.querySelector('.tab[data-index="2"]')?.click();
      }
      for (const o of due) o.shown = 1;
      save();
    };
    going = setTimeout(step, 600);
  };
  nav.serviceWorker?.addEventListener?.('message', e => { if (e.data?.type === 'nextap-order') go(true); });

  // --- one card per confirmed order ---
  const cards = new Map();
  // a ready (or cancelled) order's card is over the whole page, and inside a window that is open there, or it could not be tapped
  const above = o => (o?.off && document.getElementById('page-cart')?.inert) || (o?.ready && !window.SitePagerShow);   // with its look here, a ready order stays in its place on the cart page
  const front = () => {
    for (const { host, get } of cards.values()) {
      const over = above(get()), home = document.querySelector('dialog[open]') || document.body;
      if (over && host.parentNode !== home) home.append(host);
    }
  };
  document.addEventListener('close', () => setTimeout(front), true);
  const style = document.createElement('style');
  style.textContent = '.or-top{position:fixed;inset:16px 16px auto;z-index:80;box-shadow:0 0 40px}.or-say:lang(en){font-family:Open Sans,sans-serif}';
  document.head.append(style);

  const got = (n, words, main) => `<button class="so-btn${main ? '' : ' so-alt'}" type="button" data-got="${esc(n)}">${esc(words)}</button>`;
  const calm = () => { if (!orders.some(o => o.ready && !o.got)) { hush(); document.title = pageTitle; } };
  const card = id => {
    const host = document.createElement('section');
    let timer, poll, was, bye, checks = 0;
    const get = () => orders.find(o => o.id === id);
    const set = patch => { Object.assign(get(), patch); save(); };
    const end = () => {
      look(host, 0);
      clearTimeout(timer); clearTimeout(poll); unwatch(id);
      orders = orders.filter(o => o.id !== id); save();
      host.remove(); cards.delete(id); awake(); calm();
    };
    // the Undo time is over: so is the card, and the tap is sent (`leaving`: the page goes, and flush sends it)
    const over = leaving => {
      const o = get();
      if (o) { put(id, { ...o, over: 1 }); if (!leaving) send(id); }
      end();
      if (o) window.SiteOrderCard?.thank(o);
    };
    const paint = () => {
      const o = get();
      if (!o) return;
      if (!fresh(o)) return end();
      clearTimeout(timer);
      const table = o.body.tableNumber, over = above(o), bright = o.ready || o.off;
      host.className = `cart-card${over ? ' or-top' : ''}`;
      const html = window.SiteOrderCard?.made(o) ?? `<p class="cart-card-title">${esc(W.title)}${table ? ` · ${esc(table)}` : ''}</p>
        <p class="cart-status or-say" role="${bright ? 'alert' : 'status'}">${esc(o.ready && !o.got ? W.ready : o.off ? W.off : o.got ? W.bye : W.making)}</p>
        <div class="so-actions">
          ${o.got ? got(0, W.undo) : got(1, o.off ? W.ok : W.got, bright)}</div>`;
      const gift = o.giftLine ? `<p class="pay-note">${esc(o.giftLine)}</p>` : '';   // staff put the gift on (pin-ask.js)
      host.dataset.order = id;
      if (html + gift !== was) host.innerHTML = was = html + gift;   // unchanged: nothing is read out again, and nothing in it starts over
      const place = document.getElementById('cart-orders');
      if (over) front(); else if (host.parentNode !== place) place?.append(host);
      look(host, o);
      if (!going && o.ready && !o.got && !o.shown) go();
      // a booked order's time came near while the page stayed open
      const line = lines.get(id);
      if (o.booked && line && !line.ws && !line.later && !far(id) && visible()) connect(line);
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
    const check = () => post('/status', { orderId: id }).then(async r => { if (r.status === 404) return end(); if (r.ok) { const reply = await r.json(); news(id, reply); tell(reply); } }, () => {});
    const tell = reply => {
      const o = get();
      if (!o) return;
      // tapped: only a cancel still speaks, and it wins
      if (o.got) { if (reply?.state === 'cancelled') { clearTimeout(bye); end(); cancelled(o, reply); } return; }
      if (gone(id)) return end();
      if (!reply) {
        // no live connection: a check now and then each minute while the page is on screen
        clearTimeout(poll);
        if (o.ready || o.off || live(id) || !visible() || checks++ >= CHECKS) return;
        poll = setTimeout(() => tell(null), MIN);
        return check();
      }
      if (reply.state === 'cancelled') {
        // its stamp goes back a moment later (held until then)
        // a gift it used comes back a moment later still, with the count and a new code (until then the order says "used")
        if (reply.card) returned(reply);
        // a gift staff put on is not in the order as sent, and comes back with no count in the answer: it is read again
        if (!reply.held && (reply.card || (!o.body.gift && reply.gift !== 'used') || reply.gift === 'lost')) {
          // gift back with no count in the answer: without its time the count is read again, now or when the cart opens
          // (stamps.js), and `back` says the gift it finds is not a new one
          if (!reply.card) reply.gift === 'back' ? retake({ at: 0, back: 1 }) : unstamp();
          unwatch(id);
        }
        if (o.off) return;
        // a receipt still open (the order code window was over it at the confirm) goes now, so it never says "Confirmed"
        document.getElementById(id)?.querySelector('.cf-dock button')?.click();
        set({ off: 1, ready: 0, made: Date.now() }); awake(); calm();
        nav.vibrate?.(400);
        return paint();
      }
      if (reply.state !== 'confirmed') return end();
      const now = Date.now(), first = reply.ready != null && !o.ready;
      if (!o.ready) set({ made: now - (reply.made || 0), in: reply.in || 0, due: reply.due, start: reply.start, booked: reply.booked });
      if (far(id) && lines.get(id)?.ws) stop(lines.get(id));
      if (reply.card) { if (!o.stamp) { set({ stamp: total(reply.card) }); window.SiteStamps?.(reply, o.at); } }
      else if (reply.soon) { if (!live(id)) setTimeout(check, 4e3); }   // the stamp is being written
      else if (!reply.held) unstamp();
      // a gift on it (theirs: a friend's) was given elsewhere first: the bill is what staff charge
      if (reply.total && o.owed !== reply.total) set({ lost: 1, owed: reply.total, theirs: reply.gift !== 'lost', bill: { ...o.bill, total: (o.bill?.total || '').replace(/[\d.,]*\d/, (reply.total / 100).toFixed(2)), ...window.SiteOrderCard?.lost(o, reply.total) } });
      if (first) { set({ ready: now - reply.ready }); if (!fresh(o)) return end(); setTimeout(spare, RING_FOR, id); paintTip(); document.title = `● ${window.SiteOrderCard?.say(get()) || W.ready}`; ring(o.body.mode === 'delivery' ? 1 : RING_FOR); }   // on its way: heard once
      awake();
      paint();
    };
    // "I got it", there from the start as staff may forget Ready: at once, with UNDO to take it back
    host.addEventListener('click', event => {
      const n = event.target.closest('[data-got]')?.dataset.got;
      const o = get();
      if (!n || !o) return;   // the card ended as the button was pressed
      if (o.off) return end();
      clearTimeout(bye); set({ got: +n && Date.now() }); put(id, +n ? get() : null); paint();
      if (+n) { calm(); bye = setTimeout(over, UNDO); } else check();
    });
    host.dataset.order = id;
    cards.set(id, { host, get, paint, end, over, check });
    const o = get();
    if (o.ready || o.off) return paint(), { tell };
    if (o.made) paint();
    if (far(id)) check();
    listen(id, tell);
    return { tell };
  };

  // sent-order.js hands an order over: true when it was confirmed, or cancelled by staff after they confirmed it
  const take = (order, reply) => {
    if (!order || !(reply.state === 'confirmed' || reply.by)) return false;
    if (cards.has(order.id) || gone(order.id)) return true;
    orders.push({ ...order, made: Date.now() - (reply.made || 0) });
    card(order.id).tell(reply);
    return true;
  };
  // tapped in another tab: the card goes, and its ring with it
  const drop = () => cards.forEach((c, id) => gone(id) && c.end());
  addEventListener('storage', e => { if (e.key === GOT) drop(); });
  // the page closes or reloads: a tap still in its Undo time counts, and everything unanswered goes with it
  addEventListener('pagehide', () => { cards.forEach(c => c.get().got && c.over(1)); flush(1); });
  // a ready order has no connection, or it may be over: with a free item on this phone, ask once, or a cashier's request is never heard
  const unheard = () => { if (/"rewardsReady":[1-9]/.test(JSON.stringify(read(STAMPS)))) for (const [id, c] of cards) { const o = c.get(); if (o.ready && !o.got && !o.off && !live(id)) c.check(); } };
  // back on the page (another app, the lock screen): a connection that heard nothing for a while is opened again
  let shown = Date.now();
  const back = event => {
    stale = 1; mark = window.SiteAudio?.currentTime;
    awake();
    if (frozenNow()) lines.forEach(stop);
    if (!visible()) return flush(1);   // the last moment a phone may give the page
    if (Date.now() - shown < 500) return;
    shown = Date.now();
    drop();   // a frozen page missed the other tab's word
    setTimeout(flush, 3e3);   // after the connections below, to go over one
    for (const line of [...lines.values()]) { line.opens = 0; if (!line.ws || (!line.spare && Date.now() - line.seen > 3e4)) { stop(line); connect(line); if (far(line.id)) cards.get(line.id)?.check(); } }
    for (const { paint } of [...cards.values()]) paint();
    if (!(event?.type === 'pageshow' && !event.persisted)) unheard();   // the load's own pageshow: asked below
    if (orders.some(o => o.ready) && !ringing) ring(RING_AGAIN);
  };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', back);
  // the network is back: whatever was open before is not
  addEventListener('online', () => { for (const line of [...lines.values()]) if (visible()) { stop(line); line.opens = 0; connect(line); } setTimeout(flush, 3e3); });
  const list = document.getElementById('cart-orders');
  if (list) new MutationObserver(tidy).observe(list, { childList: true });
  globalThis.SiteOrderReady = { news, find: id => orders.find(o => o.id === id), save, take, watch, paint: () => cards.forEach(c => c.paint()), end: id => cards.get(id)?.end(), ask: id => cards.get(id)?.check(), returned, pending: making, play };
  save();
  for (const o of [...orders]) card(o.id);
  if (visible()) unheard();
  awake();
  setTimeout(flush, SETTLE + 2e3);   // the last visit's taps: by then a connection this visit opens can carry them
})();

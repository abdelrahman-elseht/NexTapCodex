/* When a guest's order can be sent: the one rule for the guest page, the Worker and the owner app. A classic script on
   the page, and a side-effect import elsewhere (typed: src/domain/order-rule.ts). open-status.js must run first: its
   state() is the only hours logic. The rule (SiteOrderRule) touches no DOM; the guest page's behaviour follows it.

   SiteOrderRule(plan, stops, mode, nowMs, pickupWall) -> { ok, why, state, from, last }

   plan: null or undefined (every type always open), or { on: 1, tz, m, o? }
     tz  the cafe's time zone (IANA)
     m   { dine_in?, delivery?, pickup? }, each { w, x, own? } with w and x as in open-status.js (buffers, own hours and
         closed days already worked out; x the most specific first). own: 1 marks a type with its own times, which a live
         "open" schedule does not open. A type missing from m is always open (a live "closed" schedule still closes it).
     o   the live open or closed schedule, [open 0 or 1, end in ms since epoch, end as cafe time "YYYY-MM-DDTHH:MM"];
         ignored from its end on.
   stops: null, or { dine_in?, delivery?, pickup? }, each { from, until } in ms since epoch, until null for no end. In
     force from `from` up to, not including, `until`. A stop counts only on a page with a plan.
   mode: 'dine_in', 'delivery' or 'pickup'. nowMs: ms since epoch.
   pickupWall: the pickup time, cafe time "YYYY-MM-DDTHH:MM" (the cart's picker value); used only for pickup.

   ok     the order can be sent now.
   why    null when ok, else 'stopped', 'hours' (closed now) or 'pickup' (closed at the pickup time).
   state  { open, at, wd } as open-status.js words() takes it (at: minutes from the start of the cafe's today, or null):
          open now     { open: true, at: closing }
          just closed  ok with open false: the 5 minutes' grace; at is the next opening
          'hours'      { open: false, at: next opening }
          'stopped'    { open: true, at: when the stop ends } if the type is open then; else { open: false, at: its next
                       opening }; at null for a stop with no end
          pickup (not stopped), and no plan: { open: true, at: null }
   from   when not ok, ms at which orders are taken again; null if not known, and for 'pickup'.
   last   when ok, the ms from which orders are refused (closing plus the grace); null if no closing is in sight, and
          for pickup.

   Order: stop, then the live schedule, then the type's windows. Pickup is judged by its pickup time (the closing minute
   counts, no grace), and with no time (a booking) is accepted; a stop blocks it either way.
   Tested in tests/unit/site-order-rule.test.ts.

   Guest page (the second block; catalog-data.js loads this file beside menu-refresh.js on the first tap of an item or the
   cart tab of a page whose data has settings.times). When the chosen type cannot be sent, a line in the bill's stub says why, when it
   opens and which types are open, and the button offers a time to book (delivery and pickup) or says closed or paused; a closed type's
   button is dimmed. A refusal the server left there is hidden once the type can be sent again or another is chosen. Nothing else in the
   cart changes: not its lines, its fields or an open receipt. It judges by what menu-refresh.js leaves: SiteVersion [stops line, the
   version file answer's headers, when it was read] and SiteNext (the page read again after a publish). The clock is corrected by that
   answer's Date, when it has a readable one (a cached answer's Date is current too). Nothing is blocked before the version file was read
   once, or on any error. cart.js owns the button: this file writes over its text, and cart.js writes its own again. An order the server
   refuses all the same is answered by cart.js.
   Tested in tests/unit/site-order-times.test.ts. */
(function () {
  'use strict';
  const MINUTE = 60000, DAY = 1440 * MINUTE, GRACE = 5 * MINUTE;
  const ALWAYS = { open: true, at: null };

  globalThis.SiteOrderRule = function (plan, stops, mode, nowMs, pickupWall) {
    const result = (ok, why, state, from = null, last = null) => ({ ok, why, state, from, last });
    if (!plan) return result(true, null, ALWAYS);
    const { state, localNow } = globalThis.SiteOpenStatus;
    // The cafe's clock written as UTC milliseconds: all the hours arithmetic below is on that clock.
    const wall = (ms) => { const n = localNow(ms, plan.tz); return Date.UTC(n.y, n.m - 1, n.d, 0, n.min); };
    const now = wall(nowMs), today = now - (now % DAY);
    const type = plan.m[mode];
    // Still read for the grace after its end; from its end on, openAt's times are past it.
    const live = plan.o && nowMs - GRACE < plan.o[1] ? plan.o : null;
    const liveEnd = live ? Date.parse(`${live[2]}Z`) : 0;
    // { open, at } at the cafe time t, at being the closing or next opening on the same clock: the windows alone, then
    // with the live schedule over them.
    const windows = (t) => {
      if (!type) return ALWAYS;
      const s = state({ tz: 'UTC', w: type.w, x: type.x }, t);
      return { open: s.open, at: s.at === null ? null : t - (t % DAY) + s.at * MINUTE };
    };
    const openAt = (t) => {
      if (!(t < liveEnd) || (live[0] && type?.own)) return windows(t);
      const after = windows(liveEnd);
      return live[0] ? { open: true, at: after.open ? after.at : liveEnd } : { open: false, at: after.open ? liveEnd : after.at };
    };
    const say = ({ open, at }) => ({ open, at: at === null ? null : (at - today) / MINUTE, wd: new Date(now).getUTCDay() });
    // A time on the cafe's clock back to ms since epoch, across a daylight saving change too.
    const instant = (t) => {
      if (t === null) return null;
      const guess = nowMs - (nowMs % MINUTE) + t - now;
      return guess + t - wall(guess);
    };

    const stop = stops?.[mode];
    if (stop && stop.from <= nowMs && (stop.until === null || nowMs < stop.until)) {
      if (stop.until === null) return result(false, 'stopped', say({ open: false, at: null }));
      const end = wall(stop.until), then = openAt(end);
      return result(false, 'stopped', say(then.open ? { open: true, at: end } : then), then.open ? stop.until : instant(then.at));
    }
    if (mode === 'pickup') {
      const t = Date.parse(`${pickupWall}Z`);
      // No time (NaN) is a booking request.
      const ok = Number.isNaN(t) || openAt(t).open || openAt(t - MINUTE).open;
      return result(ok, ok ? null : 'pickup', ALWAYS);
    }
    const current = openAt(now);
    if (current.open) return result(true, null, say(current), null, current.at === null ? null : instant(current.at) + GRACE);
    const before = openAt(wall(nowMs - GRACE));
    if (before.open) return result(true, null, say(current), null, instant(before.at) + GRACE);
    return result(false, 'hours', say(current), instant(current.at));
  };
})();

(function () {
  'use strict';
  const data = globalThis.__nextapSiteData;
  const doc = globalThis.document;
  const summary = doc?.getElementById('cart-summary');
  if (!summary || !data?.settings.times) return;
  const receive = doc.getElementById('cart-receive');
  const details = doc.getElementById('cart-details');
  const ar = doc.documentElement.lang === 'ar';
  const t = (en, arabic) => (ar ? arabic : en);
  const names = {
    dine_in: t('Table orders', 'الطلب داخل المكان'),
    delivery: t('Delivery', 'التوصيل'),
    pickup: data.settings.booking ? t('Booking', 'الحجز') : t('Pickup', 'الاستلام'),
  };
  const line = Object.assign(doc.createElement('p'), { className: 'cart-desc' });
  line.setAttribute('role', 'status');
  // why: what keeps the chosen type from being sent ('' for nothing); book: it can still be booked for later; had: that type's button
  let why = '', book, paused, had, shown, skew = 0;

  // why a type cannot be sent, in open-status.js's words for the time
  const reason = (id, result) => {
    if (result.ok) return '';
    const name = names[id], many = id === 'dine_in';
    if (result.why === 'pickup') return name + t(' is closed at that time. Choose another time.', ' مغلق في هذا الوقت. اختر وقتًا آخر.');
    const state = result.state;
    const { detail } = globalThis.SiteOpenStatus.words(state, doc.documentElement.lang);
    const is = many ? ' are' : ' is';
    if (state.open) return name + t(`${is} paused `, ' متوقف مؤقتًا ') + detail;   // only a stop: until its end
    if (state.at === null) {
      return name + (result.why === 'stopped' ? t(`${is} paused for now`, ' متوقف مؤقتًا') : t(`${is} closed now`, ' مغلق الآن'));
    }
    return `${name} ${many ? detail.replace('opens', 'open') : detail}`;
  };

  function judge() {
    const chosen = receive.querySelector('[aria-pressed="true"]');
    if (!chosen) return;
    const [line2, headers, at] = globalThis.SiteVersion || [];
    const date = Date.parse(headers?.get('date'));
    if (date) skew = date - at;   // Cloudflare sends the current Date on a cached file too (with its Age)
    const now = Date.now() + skew;
    const plan = at && (globalThis.SiteNext || data).settings.times;
    let stops;
    try { stops = JSON.parse(line2); } catch { /* none, or unreadable: no stop */ }
    // A type asked for a chosen time (cart-time.js) is judged at that time, a stop that ends before it left out, and a booking type
    // at none; as soon as possible is judged now, as a table order is.
    const rule = (id, wall) => {
      if (id === 'dine_in' && !globalThis.SitePagerRequest?.endpoint(data)) return { ok: true, state: { open: true } };   // the order only shows a code to a waiter
      const as = wall || id === 'pickup' && data.settings.booking ? 'pickup' : 'dine_in';
      const own = plan && { ...plan, m: plan.m[id] ? { [as]: plan.m[id] } : {} };
      let stop = stops?.[id];
      if (wall && stop?.until && own) { const c = globalThis.SiteOpenStatus.localNow(stop.until, plan.tz); if (new Date(Date.UTC(c.y, c.m - 1, c.d, 0, c.min)).toISOString().slice(0, 16) <= wall) stop = 0; }
      return globalThis.SiteOrderRule(own, stop && { [as]: stop }, as, now, wall);
    };
    const open = [];
    let note = '';
    for (const button of receive.querySelectorAll('.cart-seg')) {
      const { id } = data.settings.orderModes[button.dataset.mode];
      const picked = button === chosen;
      const result = rule(id, picked && details.at);
      const text = reason(id, result);
      button.style.opacity = text ? '.45' : '';
      if (text) button.setAttribute('aria-label', text); else button.removeAttribute('aria-label');
      if (picked) {
        // The server's refusal (domain/order-closed.ts) goes once it is out of date: this type can be sent
        // again, or another one is chosen. It is known by its first words, which no other line there begins with.
        if (why && !text || had && had !== button) {
          const said = summary.querySelector('.cart-status');
          if (/^(Your|Table|طلبك|الطلب)/.test(said?.textContent)) said.hidden = true;
        }
        had = button;
        why = text;
        paused = result.why === 'stopped';
        book = id !== 'dine_in' && data.settings.remote?.days !== 0 && result.from !== null;
        if (text) note = text + (result.why === 'hours' && result.state.at !== null ? t('. Your cart is kept.', '. طلبك محفوظ في السلة.') : '');
        else if (!result.state.open && result.why === null && !details.at) note = t('We just closed. Send your order in the next 5 minutes.', 'أغلقنا الآن. أرسل طلبك خلال 5 دقائق.');
      } else if (!text && result.state.open) open.push(names[id]);
    }
    if (why && open.length) note = note.replace(/\.?$/, '. ') + t('Open now: ', 'متاح الآن: ') + open.join(t(', ', '، '));
    const stub = summary.querySelector('.bill-stub');
    if (stub && !stub.contains(line)) stub.prepend(line);
    if (line.textContent !== note) line.textContent = note;
    line.hidden = !note;
  }

  // Every write is made only when it changes something: the observer below sees it.
  function paint() {
    try { judge(); } catch { why = ''; /* an error never keeps an order from being sent */ }
    const confirm = summary.querySelector('.cart-confirm');
    if (!confirm || confirm.disabled) return;   // a send is under way (or the cart's network wait): left alone
    if (why) {
      const short = book ? t('Book a time', 'احجز لموعد') : paused ? t('Orders are paused', 'الطلب متوقف') : t('Closed now', 'مغلق الآن');
      if (confirm.textContent !== short) confirm.textContent = shown = short;
      if (confirm.getAttribute('aria-disabled') !== `${!book}`) confirm.setAttribute('aria-disabled', !book);
    } else if (shown && confirm.textContent === shown) details.dispatchEvent(new Event('input', { bubbles: true }));   // cart.js gives the button its own words again
  }

  // before cart.js's own listener on the same element
  summary.addEventListener('click', (event) => {
    if (!event.target.closest('.cart-confirm')) return;
    paint();
    if (!why) return;
    event.stopPropagation();
    globalThis.SiteMenuCheck?.(1);   // lifted meanwhile? (at most once a minute)
    if (book) details.querySelector('[data-change="when"]')?.click();   // closed now, open later: the time window
  }, true);
  const watch = new MutationObserver(paint);
  watch.observe(receive, { childList: true, subtree: true, attributeFilter: ['aria-pressed'] });
  watch.observe(summary, { childList: true, subtree: true, attributeFilter: ['aria-disabled', 'hidden', 'disabled'] });
  details.addEventListener('input', paint);
  setInterval(paint, 15000);
  doc.addEventListener('visibilitychange', paint);
  addEventListener('pageshow', paint);
  globalThis.SiteOrderTimes = paint;
  paint();
})();

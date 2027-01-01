/* Menu times in the cart (lazy: cart.js adds it, only on a menu with times, or when the server refuses an order with reason off_time).
   A line outside its time goes grey with why, is left out of the total, and the main button takes it out (one button, and it never
   sends). On delivery and pickup the next time that fits every line is offered: as a link while the order is for now, as the button
   when a picked time is what does not fit. Judged as the server judges (domain/menu-times.ts servedAt): an order for now still takes an
   item for 15 minutes after its end, a picked time has no grace; an extra that is another item follows that item; a meal deal is on only
   while all its items are. The server is the last word: what its 429 names goes grey too, whatever this phone thinks. Sold out wins.
   cart.js calls mark(lines) before it draws, stub(setTime) as it writes the button, fix() when the button is tapped with a grey line,
   and said() with the 429 left on .cart-page.off. One timer waits for the next change. Excludes the rule (menu-times.js), the guest
   menu (menu-times-view.js, window.SiteMenuView), which order times are allowed (cart-time.js, order-times.js) and whether one can be
   sent now: under a stop or closed hours (order-times.js) the foot says nothing of menu times.

   For other scripts (the item window), window.SiteCartTimes. A line is { productId, options: [{ name, value }] }, as the cart's.
     fits(lines, at?, mode?) → whether every line can be ordered at `at` (café time "YYYY-MM-DDTHH:MM", '' for now) in `mode`
       ('dine_in', 'delivery' or 'pickup'); both default to the cart's own.
     next(lines, mode?) → Promise of { at, words, due }, the next allowed order time that fits every line, or null (none, or dine-in).
       (The cart's own button, when a picked time does not fit, offers the fitting time closest to the picked one:
       an order time, a menu time's start, or 15 minutes before its end.)
     choose(time) sets the cart's order time to what next() gave.
     off(idOrLine) → whether it is outside its time for the cart's order (no 15 minutes): for suggestions, which never offer it. A
       line object that is off gets why after its name, for the empty cart's "Sold out or changed" note.
   Tested in tests/unit/site-menu-times-cart.test.ts. */
(() => {
  'use strict';
  if (globalThis.SiteCartTimes) return;
  const data = globalThis.__nextapSiteData, ar = document.documentElement.lang === 'ar', lang = ar ? 'ar' : 'en';
  const MIN = 6e4, DAY = 1440, LATE = 15 * MIN;   // LATE: domain/menu-times.ts MENU_TIME_LATE_MS
  const w = ar
    ? { ended: 'انتهى {n} الساعة {t}', from: '{n} من {t}', not: '{n} غير متاح الآن', at: 'لا يُقدَّم الساعة {t}', until: '{n} يُقدَّم حتى {t}.', starts: '{n} يُقدَّم من {t}.', friend: '{i} لـ\u2068{who}\u2069: {why}.',
      rest: ['احذفه لترسل الباقي.', 'احذفهما لترسل الباقي.', 'احذفها لترسل الباقي.'], take: ['احذفه وأكمل', 'احذفهما وأكمل', 'احذفها وأكمل'], nothing: 'لا يمكن طلب أي صنف هنا الآن.', empty: 'أفرغ السلة وشاهد القائمة', change: 'غيّر إلى {t}', order: 'اطلب {t}' }
    : { ended: '{n} ended at {t}', from: '{n} from {t}', not: '{n} is not served now', at: 'Not served at {t}', until: '{n} is served until {t}.', starts: '{n} is served from {t}.', friend: "\u2068{who}\u2069's {i}: {why}.",
      rest: ['Remove it to send the rest.', 'Remove them to send the rest.', 'Remove them to send the rest.'], take: ['Remove it and continue', 'Remove them and continue', 'Remove them and continue'], nothing: 'Nothing here can be ordered now.', empty: 'Empty cart, see the menu', change: 'Change to {t}', order: 'Order for {t}' };
  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);
  const $ = (selector) => document.querySelector(selector);

  /* ---------- The café's clock ---------- */
  let zone = data.menuTimeZone || 'Africa/Cairo';
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { zone = 'Africa/Cairo'; }
  // the server's clock, once the page read its version file (menu-refresh.js), in place of a phone set wrong
  const now = () => { const [, headers, read] = globalThis.SiteVersion || [], date = Date.parse(headers?.get('date')); return Date.now() + (date ? date - read : 0); };
  // an instant on the café's clock as UTC ms, and back (domain/order-later.ts cafeInstant)
  const wall = (ms) => { const n = SiteOpenStatus.localNow(ms, zone); return Date.UTC(n.y, n.m - 1, n.d, 0, n.min); };
  const instant = (at) => { const guess = at + at - wall(at); return guess + at - wall(guess); };
  const clock = (minute) => SiteOpenStatus.words({ open: true, at: minute % DAY }, lang).detail.replace(/^\S+\s/, '');

  /* ---------- The order the cart is writing ---------- */
  const mode = () => data.settings.orderModes[$('#cart-receive [aria-pressed="true"]')?.dataset.mode ?? 0]?.id || 'dine_in';
  // the chosen time ('' for now); a table order has none
  const picked = (type = mode()) => (type !== 'dine_in' && $('#cart-details')?.at) || '';
  // the moment a line is judged at, as domain/order-refused.ts menuMoment
  const moment = (at) => (at ? { ms: instant(Date.parse(`${at}Z`)), late: false, at } : { ms: now(), late: true, at: '' });

  /* ---------- What a line holds ---------- */
  const view = () => globalThis.SiteMenuView;
  const offers = () => (data.liveOffers ? data.liveOffers.offers : data.catalog.offers) || [];
  const product = (id) => data.catalog.products.find((one) => one.id === id);
  const texts = (value) => (typeof value === 'string' ? [value.trim()] : [value?.en?.trim(), value?.ar?.trim()].filter(Boolean));
  const soldOut = (one) => typeof one.soldOutUntilUtc === 'string' && Date.parse(one.soldOutUntilUtc) > now();
  /** The items whose times a line follows: itself (a meal deal: each of its items), then each picked choice that is another item. */
  function parts(line) {
    const deal = /^__bundle_offer_(\d+)$/.exec(line.productId)?.[1], offer = deal === undefined ? null : offers()[deal];
    const list = (offer ? offer.productIds : [line.productId]).map((id) => ({ id }));
    const groups = (offer || product(line.productId))?.options || [];
    for (const option of line.options || []) {
      for (const group of groups) {
        if (!texts(group.title).includes(option.name)) continue;
        const found = (group.values || []).find((choice) => {
          const linked = choice?.productId && product(choice.productId);
          return linked && !choice.soldOut && !soldOut(linked) && [...texts(linked.title), ...texts(choice.label)].includes(option.value);
        });
        if (found) { list.push({ id: found.productId, choice: option.value }); break; }
      }
    }
    return list;
  }
  // as servedAt: off now, and for an order for now also off 15 minutes (and a millisecond) ago
  const refused = (id, m) => Boolean(view()) && !view().on(id, m.ms) && !(m.late && view().on(id, m.ms - LATE - 1));
  const judge = (line, m) => parts(line).find((part) => refused(part.id, m));

  /* ---------- What the server said ---------- */
  let marks = [];   // its 429's `off` entries, each with the time it was asked about
  const cut = (value, max) => Array.from(String(value).trim()).slice(0, max).join('');
  const matches = (mark, line) => mark.name === cut(line.name, 80) && (!mark.choice || (line.options || []).some((o) => cut(`${o.name}: ${o.value}`, 60) === mark.choice));
  // for an order for now it lasts until the time is next on
  const marked = (line, m) => marks.find((mark) => mark.at === m.at && matches(mark, line) && !(!m.at && mark.next && wall(m.ms) >= Date.parse(`${mark.next}Z`)));

  /* ---------- The words ---------- */
  const times = () => data.catalog.menuTimes || [];
  const nameOf = (id) => { const name = times().find((time) => time.id === id)?.name || {}; return name[lang] || name.en || name.ar || ''; };
  /** The end that passed today, before ms: the café's minute and the time that ran until then. */
  function ended(id, ms) {
    const s = view().state(id, ms), from = ms - (ms % MIN);
    const ends = [...new Set(times().flatMap((time) => time.hours.map((pair) => pair[1])))].filter((end) => end <= s.min).sort((a, b) => b - a);
    for (const end of ends) {
      const at = from - (s.min - end) * MIN;
      const was = view().state(id, at - MIN);
      if (was.on && was.id && !view().on(id, at)) return { t: clock(end), n: nameOf(was.id) };
    }
    return null;
  }
  function lineWords(part, m) {
    if (m.at) return fill(w.at, { t: clock((wall(m.ms) / MIN) % DAY) });
    const end = ended(part.id, m.ms);
    if (end) return fill(w.ended, end);
    const s = view().state(part.id, m.ms), n = nameOf(s.id);
    if (!s.id) return view().label(part.id, m.ms);   // no time of its own comes next: an all day item under a special menu, or one that is over
    if (s.starts === null) return fill(w.not, { n });
    return s.starts < DAY ? fill(w.from, { n, t: clock(s.starts) }) : `${n}: ${view().label(part.id, m.ms)}`;
  }
  // under a picked time: when the thing is served on that day
  function servedWords(line, m) {
    const part = judge(line, m);
    if (!part) return '';
    const end = ended(part.id, m.ms), s = view().state(part.id, m.ms);
    if (end) return fill(w.until, end);
    return s.id && s.starts !== null && s.starts < DAY ? fill(w.starts, { n: nameOf(s.id), t: clock(s.starts) }) : '';
  }
  /** Why a line cannot be ordered at the moment, or ''. */
  function verdict(line, m) {
    const part = judge(line, m);
    if (part) return `${part.choice ? `${part.choice}: ` : ''}${lineWords(part, m)}`;
    const mark = marked(line, m);
    if (!mark) return '';
    return m.at ? fill(w.at, { t: clock((Date.parse(`${m.at}Z`) / MIN) % DAY) }) : fill(w.not, { n: mark.only ? mark.name : mark.time });
  }

  /* ---------- The cart ---------- */
  let items = [], setTime, link, offer, timer = 0, shown = '', cache = {};
  const isSold = (line) => Boolean(line.out) && !line.off;
  const signature = () => { const m = moment(picked()); return items.map((line) => (isSold(line) ? '' : verdict(line, m))).join('|'); };

  // the next moment a line may change: its end and the 15 minutes, its next start, midnight for the words
  function arm() {
    clearTimeout(timer);
    if (!items.length) return;
    const t = now(), at = picked(), later = (from, minutes) => instant(wall(from) + minutes * MIN);
    let due = Infinity;
    for (const line of items) {
      if (isSold(line)) continue;
      for (const part of view() ? parts(line) : []) {
        const s = view().state(part.id, t);
        if (!s.on && s.starts !== null) due = Math.min(due, later(t, s.starts - s.min));
        // for an order for now, 15 minutes after the end: of the run on now, or of the one that ended under 15 minutes ago
        for (const [from, run] of at ? [] : [[t, s], [t - LATE, view().state(part.id, t - LATE)]]) {
          if (run.on && run.ends !== null) due = Math.min(due, later(from, run.ends - run.min) + LATE + 1);
        }
      }
    }
    if (items.some((line) => line.off)) due = Math.min(due, later(t, DAY - (wall(t) / MIN) % DAY));
    if (!at) for (const one of marks) if (one.next && instant(Date.parse(`${one.next}Z`)) > t) due = Math.min(due, instant(Date.parse(`${one.next}Z`)));
    if (due < Infinity) timer = setTimeout(tick, Math.min(864e5, Math.max(1000, due - t + 200)));
  }
  // not while an order is being sent: its answer's lines go by the ones that went
  function tick() {
    clearTimeout(timer);
    if ($('#cart-summary .cart-confirm')?.disabled) { timer = setTimeout(tick, 1000); return; }
    if (signature() !== shown) window.Cart.sync(); else arm();
  }

  function mark(lines) {
    items = lines;
    const m = moment(picked());
    for (const line of items) {
      // what this file greyed last time; a line that cart.js has since marked sold out stays so
      if (line.off) { if (line.out === line.off) line.out = undefined; line.off = undefined; }
      if (line.out) continue;   // sold out wins
      const why = verdict(line, m);
      if (why) line.off = line.out = why;   // out: the cart greys it, leaves it out of the total and of the order
    }
    shown = signature();
    arm();
  }

  /* ---------- The next time that fits ---------- */
  const settings = () => data.settings, days = () => settings().remote?.days ?? 7;
  // c: the café's time, as UTC ms; an item the server named is not offered before the time it gave
  const fitsAt = (lines, c) => lines.every((line) => !judge(line, { ms: instant(c), late: false }) && marks.every((one) => !matches(one, line) || c >= Date.parse(`${one.next}Z`)));
  // SiteCartTime has the hours, the stops and the order times. near: a picked time that does not fit, for the fitting time closest
  // to it; without it, the next one there is
  function search(lines, type, near) {
    const t = SiteCartTime.allowed(type, days() || 7, zone), today = t.wall - (t.wall % (DAY * MIN)), soonest = t.wall + 30 * MIN;
    // the times' own edges: each start, and 15 minutes before each end (owner, Dec 30); one before six is also that day's night
    const edges = times().flatMap((time) => time.hours.flatMap((pair) => [pair[0], (pair[1] + DAY - 15) % DAY]));
    const extra = [...new Set(edges.flatMap((minute) => (minute < 360 ? [minute, minute + DAY] : [minute])))];
    const wanted = near ? Date.parse(`${near}Z`) : 0;
    let best = null, far = Infinity;
    for (let k = 0; k < t.count; k++) {
      const own = extra.map((minute) => today + (k * DAY + minute) * MIN).filter((c) => c >= soonest && t.open(c));
      for (const c of [...new Set([...t.slots(k), ...own])].sort((a, b) => a - b)) {
        if (wanted && c - wanted >= far) return best;
        if (Math.abs(c - wanted) >= far || !fitsAt(lines, c)) continue;
        best = { at: new Date(c).toISOString().slice(0, 16), words: t.words(c), due: Date.now() + c - t.wall };
        if (!wanted) return best;
        far = Math.abs(c - wanted);
      }
    }
    return best;
  }
  const bookable = (type) => type !== 'dine_in' && Boolean(settings().booking === 1 || days() !== 0);
  // cart-time.js as cart.js would add it (by its hashed name), once
  function load() {
    const file = '/profile-assets/site/cart-time.js';
    let script = $('script[src*="/cart-time."]');
    if (!script) {
      const names = JSON.parse(document.getElementById('nextap-asset-map')?.textContent || '{}');
      script = document.body.appendChild(Object.assign(document.createElement('script'), { src: names[file] || file }));
    }
    return new Promise((done) => (window.SiteCartTime ? done() : script.addEventListener('load', done, { once: true })));
  }
  function offered() {
    const type = mode(), at = picked(type);
    if (!bookable(type)) return null;
    if (!window.SiteCartTime) { load().then(() => stub()); return null; }
    const key = JSON.stringify([items.map((line) => [line.key, line.out]), type, at, Math.floor(now() / MIN), marks.length]);
    if (cache.key !== key) cache = { key, time: search(items.filter((line) => !isSold(line)), type, at) };
    return cache.time;
  }
  const small = (words) => (ar ? words : words.replace(/^(Today|Tomorrow|Tonight)/, (day) => day.toLowerCase()));

  // the friend whose row it is (cart-split.js writes each person's name over their lines)
  function friends(off) {
    const out = [];
    let who = '';
    for (const node of $('#cart-items')?.children || []) {
      if (node.classList.contains('cart-from')) who = node.querySelector('[data-pay]')?.dataset.pay ? node.querySelector('bdi').textContent : '';
      else if (who && node.classList.contains('is-out')) {
        const name = node.querySelector('.cart-name')?.textContent, line = off.find((one) => one.name === name);
        if (line) out.push(fill(w.friend, { who, i: name, why: line.off }));
      }
    }
    return out.join(' ');
  }

  // order-times.js says the chosen type cannot be sent now (a stop, or closed hours): it labels that type's button
  const held = () => Boolean($('#cart-receive [aria-pressed="true"]')?.hasAttribute('aria-label'));

  /** The bill's foot, over cart.js's own words. */
  function stub(set) {
    if (set) setTime = set;
    link?.remove();
    const foot = $('#cart-summary'), button = foot?.querySelector('.cart-confirm'), note = foot?.querySelector('.bill-note');
    if (!button || !note) return;
    const off = items.filter((line) => line.off), all = off.length > 0 && off.length === items.length, fees = foot.querySelector('.cart-sum-lines');
    // nothing to pay for: no fees on an empty bill
    if (fees) fees.hidden = all;
    if (all) foot.querySelector('.cart-sum-total flow-number')?.setAttribute('value', 0);
    if (!off.length || items.some(isSold)) return;   // sold out: the cart's own words
    // a stop or closed hours win whole: order-times.js has the button and says why, and nothing here may say otherwise
    if (held()) {
      note.textContent = '';
      note.hidden = true;
      note.classList.remove('is-bad');
      return;
    }
    const at = picked(), time = offered(), n = Math.min(off.length, 3) - 1;
    offer = at ? time : null;
    // one sentence about the picked time only when it holds for every grey line
    const served = new Set(at ? off.map((line) => servedWords(line, moment(at))) : []);
    const word = at && time ? fill(w.change, { t: small(time.words) }) : all ? w.empty : w.take[n];
    const text = friends(off) || (served.size === 1 && [...served][0]) || (all ? w.nothing : w.rest[n]);
    if (note.textContent !== text) note.textContent = text;
    note.hidden = false;
    note.classList.add('is-bad');
    if (button.textContent !== word) button.textContent = word;
    button.setAttribute('aria-disabled', false);
    if (!at && time) {
      link = Object.assign(document.createElement('button'), { type: 'button', className: 'cart-act', textContent: fill(w.order, { t: small(time.words) }) });
      link.style.cssText = 'grid-column:1/-1;justify-self:start;min-height:32px';
      link.addEventListener('click', () => choose(time));
      note.after(link);
    }
  }
  function choose(time) { if (time) setTime?.(time.at, time.words, time.due); }

  /** The main button with a grey line in the cart: true when it was for this file. It never sends. */
  function fix() {
    const sold = items.find(isSold), status = $('#cart-summary .cart-status');
    if (!items.some((line) => line.off)) return false;
    if (sold) { status.textContent = `${SiteCopy.t('Sold out')}: ${sold.name}`; status.hidden = false; return true; }
    if (picked() && offer) { choose(offer); return true; }   // what the button says
    const list = $('#cart-items'), all = items.every((line) => line.off);
    takeOut(list, all);
    return true;
  }
  // each grey line goes as its own Remove takes it (and a friend's share with it), one after the other as the list is drawn again
  function takeOut(list, all) {
    const row = list.querySelector('.cart-item.is-out:not(.is-vanishing)');
    if (!row) { if (all) $('.tab[data-index="1"]').click(); return; }   // "see the menu"
    const gone = new MutationObserver(() => { if (!row.isConnected) { gone.disconnect(); takeOut(list, all); } });
    gone.observe(list, { childList: true });
    list.removeRow(row);
  }

  /** The server's 429 (cart.js and phone.js leave it on .cart-page.off): its lines go grey. True when the grey says it all. */
  function said() {
    const page = $('.cart-page'), reply = page?.off;
    if (!reply?.off) return false;
    page.off = null;
    const at = picked();
    marks = [...marks.filter((one) => one.at !== at), ...reply.off.map((one) => ({ ...one, at }))];
    cache = {};
    window.Cart?.sync();
    // a sold-out line said in the same answer stays in words, and the menu is read again for it
    const also = /^(Sold out|نفد)/.test(reply.message || '');
    if (also) window.SiteMenuCheck?.();
    return !also && items.some((line) => line.off);
  }

  const fits = (lines, at = picked(), type = mode()) => { const m = moment(type === 'dine_in' ? '' : at); return lines.every((line) => !verdict(line, m)); };
  const next = async (lines, type = mode()) => {
    if (!bookable(type)) return null;
    await load();
    return search(lines, type);
  };
  // for suggestions: the menu's own on and off (no 15 minutes), at the cart's picked time or now
  const off = (idOrLine) => {
    const m = { ...moment(picked()), late: false }, line = typeof idOrLine === 'string' ? { productId: idOrLine, options: [] } : idOrLine;
    const why = verdict(line, m);
    // the empty cart names what it leaves out of the last order: with why, after the name
    if (why && line.name) line.name = `${line.name} (${why})`;
    return Boolean(why);
  };

  globalThis.SiteCartTimes = { mark, stub, fix, said, fits, next, choose, off };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && items.length) tick(); });
  // a stop or an opening that order-times.js learns of with the cart drawn: the foot is written again
  const receive = $('#cart-receive');
  let was = held();
  if (receive) {
    new MutationObserver(() => {
      if (held() === was) return;
      was = held();
      if (items.some((line) => line.off)) window.Cart.sync();
    }).observe(receive, { subtree: true, attributeFilter: ['aria-label', 'aria-pressed'] });
  }
  window.Cart?.sync();
  said();
})();

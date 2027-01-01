/* Menu times on the guest menu (lazy: lazy-loader.js adds menu-times.js and this file, before catalog.js, only to a page that has
   menu times). Owns what the guest sees of a time: the grey section, item, chip and door with when it is on again, "Until" under a
   section that is on, items on now first (All, search, Filters, the home offers, and the sections), and the one timer that waits for
   the next change. catalog.js calls start() once, before it draws; this file then wraps catalog.js's own functions and reads its
   lists. A time that ends with the page open greys in place; the new order comes when the guest opens another section.
   Excludes the rule itself (menu-times.js), the cart, and the item window of an off item: at the first item window or turned card that
   is off or has choices this file adds menu-times-window.js, which then follows every syncOptionGroups (also run at each change of time).
   For other scripts, window.SiteMenuView: redraw(all?) (the owner's preview at an hour), state(id, ms?) → { on, ends, starts, id, day, min } of an item or meal deal (ends and
   starts in minutes from the start of the café's day `day`), on(id, ms?), off(product), label(id, ms?) → '' when on, else
   "From 1:00 PM" and such. Tested in tests/unit/site-menu-times-view.test.ts. */
(() => {
  'use strict';
  const DAY = 1440;
  const COPY = {
    en: { until: 'Until {t}', from: 'From {t}', ended: 'Ended at {t}', tomorrow: 'Tomorrow', span: '{d}, {a} to {b}', next: '{name} from {t}', none: 'Not available now', and: ' and ',
      days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], every: ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'], date: 'en-GB' },
    ar: { until: 'حتى {t}', from: 'من {t}', ended: 'انتهى الساعة {t}', tomorrow: 'غدًا', span: '{d}، من {a} إلى {b}', next: '{name} من {t}', none: 'غير متاح الآن', and: ' و',
      days: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'], date: 'ar-EG-u-nu-latn' },
  };
  COPY.ar.every = COPY.ar.days;
  const ALWAYS = { on: true, ends: null, starts: null, id: null };
  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);

  // The page's data, read at the first question: the menu, its times, the café's clock and the page's language.
  let kept = null;
  function menu() {
    if (kept) return kept;
    const data = globalThis.__nextapSiteData, { catalog } = data;
    let zone = data.menuTimeZone || 'Africa/Cairo';
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); } catch { zone = 'Africa/Cairo'; }
    const offers = data.liveOffers ? data.liveOffers.offers : catalog.offers || [];
    return (kept = {
      zone,
      lang: data.language === 'ar' ? 'ar' : 'en',
      times: catalog.menuTimes || [],
      special: (catalog.menuTimes || []).some((time) => time.only),
      categories: catalog.categories,
      products: new Map(catalog.products.map((product) => [product.id, product])),
      // a meal deal's card (catalog-data.js names it by its place) and the items in it
      deals: new Map(offers.map((offer, n) => [offer.item || `__bundle_offer_${n}`, offer.productIds || []])),
    });
  }
  // each answer is kept for its minute: with a special menu every item of the page asks
  let minute = null, answers = null;
  function judge(ids, ms) {
    if (!ids && !menu().special) return ALWAYS;
    const at = Math.floor(ms / 6e4), key = String(ids);
    if (at !== minute) { minute = at; answers = {}; }
    return (answers[key] ||= SiteMenuTimes.state(menu().times, ids, menu().zone, ms));
  }
  // the times an item follows come from all its categories (the page's copies of it each name one), so never from a copy
  const idsOf = (product) => SiteMenuTimes.of(product, menu().categories, menu().times);

  /** An item, or a meal deal (on only while all its items are: it reads as the one that is on again last). */
  function state(id, ms = Date.now()) {
    const { products, deals } = menu(), product = products.get(id);
    if (product) return judge(idsOf(product), ms);
    const members = (deals.get(id) || []).map((member) => state(member, ms));
    const off = members.filter((one) => !one.on);
    if (off.length) return off.reduce((last, one) => ((one.starts ?? Infinity) > (last.starts ?? Infinity) ? one : last));
    return members.filter((one) => one.ends !== null).sort((a, b) => a.ends - b.ends)[0] || ALWAYS;
  }
  /** A section by its category id, or null for one that is served all day. Under a special menu a section is on with any item of it. */
  function section(id, ms = Date.now()) {
    const { categories, special, products } = menu(), category = categories.find((one) => one.id === id);
    if (!category || !(category.times?.length || special)) return null;
    const s = judge(category.times?.length ? category.times : null, ms);
    if (s.on || !s.only) return s;
    return [...products.values()].filter((product) => product.categoryIds?.includes(id)).map((product) => state(product.id, ms)).find((one) => one.on) || s;
  }

  // the clock as the page's open line writes it ("until 5:00 PM" without its first word)
  const clock = (minute) => SiteOpenStatus.words({ open: true, at: minute % DAY }, menu().lang).detail.replace(/^\S+\s/, '');
  const weekday = (day, k) => new Date(Date.parse(day) + k * 864e5).getUTCDay();

  /** When a state that is off is on again. where: 'card', 'section' (heading and door) or 'chip' (the short form). */
  function later(s, where = 'card') {
    const c = COPY[menu().lang], chip = where === 'chip';
    if (s.starts === null) return chip ? '' : c.none;
    const off = Math.floor(s.starts / DAY), at = s.starts % DAY, t = clock(at);
    if (!off) return chip ? t : fill(c.from, { t });
    const time = menu().times.find((one) => one.id === s.id), few = time?.days?.length <= 2, wd = weekday(s.day, off);
    if (where === 'section' && few && off <= 7) {
      const end = time.hours.find((pair) => pair[0] === at)?.[1];
      if (end !== undefined) return fill(c.span, { d: [...time.days].sort().map((day) => c.every[day]).join(c.and), a: t, b: clock(end) });
    }
    if (off === 1) return chip ? c.tomorrow : `${c.tomorrow} ${t}`;
    if (off < 7 || (few && off === 7)) {
      const name = (few ? c.every : c.days)[wd];
      return chip ? name : `${name} ${t}`;
    }
    const date = new Intl.DateTimeFormat(c.date, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(Date.parse(s.day) + off * 864e5);
    return chip ? date : fill(c.from, { t: date });
  }
  /** The line under a section's name: "Until 12:00 PM" while on (none when it does not end), else when it is on again. */
  function line(s) {
    if (!s.on) return later(s, 'section');
    if (s.ends === null || s.id === null) return '';   // all day, though a special menu comes
    const c = COPY[menu().lang], far = s.ends - s.min >= DAY;
    return fill(c.until, { t: `${far ? `${c.days[weekday(s.day, Math.floor(s.ends / DAY))]} ` : ''}${clock(s.ends)}` });
  }
  const shown = (product) => product.visible !== false && product.priceVisible !== false && Number.isSafeInteger(product.priceMinor);
  /** Under All while only all-day items are on and a time still starts today: "Lunch from 1:00 PM". */
  function nextLine(ms = Date.now()) {
    const { products, times, lang } = menu();
    const timed = [...products.values()].filter(shown).map((product) => state(product.id, ms)).filter((s) => s.id);   // all day: no id
    if (timed.some((s) => s.on)) return '';
    const soon = timed.filter((s) => s.starts !== null && s.starts < DAY).sort((a, b) => a.starts - b.starts)[0];
    const name = soon && times.find((time) => time.id === soon.id)?.name;
    return name ? fill(COPY[lang].next, { name: name[lang] || name.en || name.ar, t: clock(soon.starts) }) : '';
  }

  const on = (id, ms) => state(id, ms).on;
  const label = (id, ms) => { const s = state(id, ms); return s.on ? '' : later(s); };

  /* ---------- On the page ---------- */
  const GREY = '#d9d4cf';
  const CSS = `.section.mt-off,.door.mt-off{--tone:${GREY};--on:#57524e}#page-catalog .door.mt-from>.wave{fill:${GREY}}
.mt-line,.mt-when{display:flex;align-items:center;gap:6px}.mt-line svg,.mt-when svg{flex:none;width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.mt-line{position:relative;margin:-4px 16px 14px;font:600 14px/1.3 'Open Sans',sans-serif}.big-word.wraps+.mt-line{margin-top:0}
.door>.mt-line{position:absolute;inset-inline-start:18px;top:105px;margin:0;font-size:13px}.door>.mt-line svg{display:none}.door.is-end>.mt-line{top:127px}.door>b.wraps~.mt-line{top:auto;bottom:8px}
.mt-when{margin-top:4px;color:var(--white);font:400 12.5px/1.2 'Open Sans',sans-serif}.no-photo .mt-when{color:inherit}
.pc.mt-off .product-photo,.door.mt-off img,.sg.mt-off .sg-photo{filter:grayscale(1) brightness(.75)}.pc.mt-off :is(.deal-badge,.deal-kind){filter:grayscale(1)}
.product:not(.no-photo)>.pc.mt-off .product-info{padding-inline-end:0}.pc.mt-off .product-price{color:var(--white)}.no-photo>.pc.mt-off .product-price{color:inherit}.product>.product-add[hidden]{display:none}
.mt-time{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:400 10.5px/1.25 'Open Sans',sans-serif}.chip[aria-pressed="true"] .mt-time{display:none}
#page-catalog .chip.mt-off .chip-photo{filter:grayscale(1);opacity:.65}#page-catalog .chip.mt-off:not([aria-pressed="true"]) .chip-text{-webkit-line-clamp:1}
.chip.mt-off[aria-pressed="true"]>.chip-in,.chip-run.mt-off i{background:${GREY}}`;
  const CLOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>';

  // Writes a small clocked line into host itself (after `after` when given), or takes it out; true when the page changed.
  function write(host, name, text, after) {
    let node = host.querySelector(`:scope > .${name}`);
    if (!text) { node?.remove(); return Boolean(node); }
    if (node?.mtSays === text) return false;
    if (!node) {
      node = Object.assign(document.createElement('p'), { className: name, innerHTML: CLOCK });
      node.append(document.createElement('span'));
      if (after) after.after(node); else host.append(node);
    }
    node.mtSays = text;
    node.lastChild.textContent = text;
    return true;
  }

  // An item's card: grey, its time under the price and no + while off. Sold out wins: that card says only Sold out.
  // All of it stands in the card's own children, which menu-refresh.js moves into the card it keeps.
  function paintCard(card) {
    const pc = card.querySelector('.pc'), add = card.querySelector('.product-add'), info = card.querySelector('.product-info');
    if (!pc || !info) return;
    const text = card.classList.contains('is-sold-out') ? '' : label(card.dataset.mt);
    pc.classList.toggle('mt-off', Boolean(text));
    if (add) add.hidden = Boolean(text);
    if (text) card.querySelector('.count-steps')?.remove();
    write(info, 'mt-when', text);
    pc.mtName ??= pc.getAttribute('aria-label');
    pc.setAttribute('aria-label', text ? `${pc.mtName}, ${text}` : pc.mtName);
  }

  const ended = new Map();   // a section that went off with the page open: "Ended at …" until the menu takes its new order
  const sectionText = (category) => {
    const s = section(category);
    return { off: Boolean(s && !s.on), text: s ? (!s.on && ended.get(category)) || line(s) : '' };
  };
  function paintDoor(door) {
    const { off, text } = sectionText(door.mtChip.category);
    door.classList.toggle('mt-off', off);
    write(door, 'mt-line', text);
  }
  function paintPage(page) {
    if (!page?.mtChip) return;
    const { category } = page.mtChip, { off, text } = sectionText(category);
    page.classList.toggle('mt-off', off);
    if (write(page, 'mt-line', category === null ? nextLine() : text, page.querySelector('.big-word'))) page.spots = null;
    let above = off;
    for (const door of page.querySelectorAll('.door')) {
      paintDoor(door);
      door.classList.toggle('mt-from', above);   // the wave on top of a door is the colour of what stands above it
      above = sectionText(door.mtChip.category).off;
    }
  }
  function paintChips() {
    chipButtons.forEach((button, k) => {
      const s = section(CHIPS[k].category), off = Boolean(s && !s.on);
      button.classList.toggle('mt-off', off);
      const inner = button.firstChild;
      let time = inner.querySelector('.mt-time');
      if (!off) return time?.remove();
      time ||= inner.appendChild(Object.assign(document.createElement('span'), { className: 'mt-time' }));
      time.textContent = later(s, 'chip');
    });
  }

  /* ---------- Order: on now first ---------- */
  const onFirst = (list, isOn) => [...list].sort((a, b) => Number(!isOn(a)) - Number(!isOn(b)));   // stable
  // The sections on now keep the owner's order; the others follow, the next one to come on first.
  function chipOrder(list) {
    const away = (chip) => {
      const s = section(chip.category);
      return !s || s.on ? 0 : s.starts === null ? 1e9 : s.starts - s.min;
    };
    return [...list].sort((a, b) => away(a) - away(b));   // stable
  }
  let chipsAsMade, itemsAsMade, offersAsMade, stale = false;
  const sortItems = () => items.splice(0, items.length, ...onFirst(itemsAsMade, (p) => on(p.id)));

  // The menu takes its new order: the sections that are on first. Each chip button keeps its place in the list (catalog.js's
  // listeners go by it) and takes the content of the chip that now stands there; the pages are built again when next shown.
  function reorder() {
    const next = chipOrder(chipsAsMade), here = CHIPS[chipIndex];
    const contents = chipButtons.map((button) => button.firstChild), from = next.map((chip) => CHIPS.indexOf(chip));
    CHIPS.splice(0, CHIPS.length, ...next);
    from.forEach((was, k) => chipButtons[k].append(contents[was]));
    chipIndex = CHIPS.indexOf(here);
    chipButtons.forEach((button, k) => button.setAttribute('aria-pressed', String(k === chipIndex)));
    ended.clear();
    stale = false;
    pages.clear();
    paintChips();
    for (const row of [homeOffers, offersEl]) row?.append(...onFirst([...row.children].sort((a, b) => a.mtRank - b.mtRank), (card) => on(card.dataset.mt)));
    globalThis.SiteQuick?.chosen();
  }

  /* ---------- The clock ---------- */
  // Nothing is checked again and again: one timer waits for the next start, end or midnight on the café's clock.
  const wasOn = new Map();   // section id: the minute its time ends, while it is on
  let timer = 0, seen = '';
  const wall = (ms) => { const n = SiteOpenStatus.localNow(ms, menu().zone); return Date.UTC(n.y, n.m - 1, n.d) / 6e4 + n.min; };
  function wait() {
    const now = Date.now(), { products, categories, zone } = menu();
    let minutes = DAY - SiteOpenStatus.localNow(now, zone).min;
    for (const s of [...[...products.keys()].map((id) => state(id, now)), ...categories.map((category) => section(category.id, now))]) {
      const change = s && (s.on ? s.ends : s.starts);
      if (change !== null && change !== undefined && change > s.min) minutes = Math.min(minutes, change - s.min);
    }
    let at = now - (now % 6e4) + minutes * 6e4;
    at -= (wall(at) - wall(now) - minutes) * 6e4;   // a clock change on the way
    clearTimeout(timer);
    timer = setTimeout(tick, Math.max(1000, at - now + 200));
  }
  // What is on and off now; a change makes the order stale.
  function look() {
    const c = COPY[menu().lang];
    for (const category of menu().categories) {
      const s = section(category.id);
      if (!s) continue;
      if (s.on) ended.delete(category.id);
      else if (wasOn.has(category.id)) ended.set(category.id, fill(c.ended, { t: clock(wasOn.get(category.id)) }));
      if (s.on && s.id && s.ends !== null) wasOn.set(category.id, s.ends); else wasOn.delete(category.id);
    }
    const now = [...menu().products.keys()].map((id) => Number(on(id))).join('') + menu().categories.map((category) => Number(section(category.id)?.on !== false)).join('');
    if (seen && seen !== now) stale = true;
    seen = now;
  }
  // in place: nothing moves under a finger
  function tick() {
    look();
    PRODUCTS.forEach((product) => product.nodes?.forEach(paintCard));
    new Set([...pages.values(), shownPage]).forEach(paintPage);
    paintChips();
    current && syncOptionGroups();   // an open item window or turned card changes with the clock
    wait();
  }

  let started = false;
  function start() {
    if (started || EDITOR || !menu().times.length) return;
    started = true;
    document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
    look();
    chipsAsMade = [...CHIPS];
    itemsAsMade = [...items];
    offersAsMade = [...OFFERS];
    CHIPS.splice(0, CHIPS.length, ...chipOrder(chipsAsMade));
    sortItems();
    OFFERS.splice(0, OFFERS.length, ...onFirst(offersAsMade, (offer) => on(offer.cartProductId)));

    const wrap = (name, around) => { const own = globalThis[name]; globalThis[name] = around(own); };
    wrap('productCard', (make) => (p, offer) => {
      const card = make(p, offer), id = (p.item || p).id;
      card.dataset.mt = id;
      if (offer) card.mtRank = offersAsMade.findIndex((one) => one.cartProductId === id && one.image === p.photo);
      paintCard(card);
      return card;
    });
    wrap('door', (make) => (i, from, end) => {
      const node = make(i, from, end), chip = CHIPS[i];
      node.mtChip = chip;
      // the door goes to its own category wherever the order has put it since
      node.addEventListener('click', (e) => { e.stopImmediatePropagation(); chooseChip(CHIPS.indexOf(chip)); }, true);
      paintDoor(node);
      return node;
    });
    let chipsPainted = false;
    wrap('pageOf', (make) => (i) => {
      const page = make(i);
      if (!chipsPainted) { chipsPainted = true; paintChips(); }
      if (!page.mtChip) {
        page.mtChip = CHIPS[i];
        page.base = page.list;   // its own order, which only Filters leave
        paintPage(page);
      }
      return page;
    });
    wrap('forAll', (own) => () => { sortItems(); const all = own(); return { ...all, list: onFirst(all.list, (p) => on(p.id)) }; });
    wrap('addCards', (add) => (page, count) => {
      if (page.base && page.list !== page.base) page.menu.left = onFirst(page.menu.left, (p) => on(p.id));
      add(page, count);
    });
    // search: the closest match first, among the items on now before the others
    wrap('showResults', (show) => () => {
      scores.forEach((score, p) => { if (score < 1000 && !on(p.id)) scores.set(p, score + 1000); });
      show();
    });
    wrap('setChip', (set) => (i, between, ms) => {
      runner.classList.toggle('mt-off', chipButtons[i].classList.contains('mt-off'));
      set(i, between, ms);
    });
    // The new order comes as another section is opened: by a tap on its chip, door or name,
    wrap('chooseChip', (choose) => (i, then) => {
      if (!turn && stale && i !== chipIndex) { const chip = CHIPS[i]; reorder(); i = CHIPS.indexOf(chip); }
      choose(i, then);
    });
    // or by a swipe: the finger goes to the neighbour it saw, and the strip re-sorts once that page has landed
    wrap('endTurn', (end) => (t) => {
      end(t);
      if (!stale || !t.going) return;
      Promise.all(chipRuns.map((run) => run.finished)).catch(() => {}).then(() => {
        if (!stale || turn) return;
        reorder();
        const chosen = chipButtons[chipIndex];
        chipsEl.scrollLeft = chosen.offsetLeft - (chipsEl.clientWidth - chosen.offsetWidth) / 2;
      });
    });

    // the item window and the turned card (menu-times-window.js), for an item that is off or has choices
    wrap('syncOptionGroups', (sync) => () => {
      sync();
      window.SiteTimesWindow ? SiteTimesWindow() : current.options[0] || !on(current.id) ? late('menu-times-window') : 0;
    });
    // search rows are drawn a batch at a time
    const results = document.getElementById('search-suggest');
    if (results) new MutationObserver((changes) => changes.forEach((change) => change.addedNodes.forEach((row) => {
      const id = row.querySelector?.('[data-i]')?.dataset.i;
      const text = id && !items.find((p) => p.id === id)?.soldOut ? label(id) : '';
      if (!text) return;
      row.classList.add('mt-off');
      row.querySelector('.sg-price').textContent = text;
    }))).observe(results, { childList: true });

    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
    addEventListener('pageshow', tick);
    wait();
  }

  // For the owner's preview at an hour (editor/menu-times-preview.js): the menu as just opened; true when it took a new order.
  function redraw(all) {
    minute = null;   // another moment stands for now
    look();
    all ||= stale;
    if (all) { sortItems(); reorder(); }
    tick();
    return all;
  }

  globalThis.SiteMenuView = { start, redraw, state, on, off: (product) => !on(product.id), label, section, line, nextLine, later, chipOrder };
})();

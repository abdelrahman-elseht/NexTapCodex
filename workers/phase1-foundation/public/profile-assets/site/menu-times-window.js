/* Menu times in the item window and on a turned card (lazy: menu-times-view.js adds it, only on a menu with times, the first time a window
   or card draws an item that is off or has choices; window.SiteTimesWindow() then runs after every catalog.js syncOptionGroups).
   An item that is off: on a café with delivery or pickup for later the main button is "Choose a time", which opens the cart's time window
   (cart-time.js) on the times that fit the item and its picked choices; the time chosen there becomes the whole order's time (On-site
   turns to pickup, else delivery, said there first) and the item goes in. Dine-in only, no orders for later, or no time that fits: only
   when it is served. A choice that is another item that is off cannot be picked. Sold out wins; editing a cart line stays Update item.
   An item that is on: today's window. Excludes the on/off rule (menu-times.js), which lines fit a time (menu-times-cart.js
   window.SiteCartTimes) and which times are allowed (cart-time.js). Tested in tests/unit/site-menu-times-window.test.ts. */
(() => {
  'use strict';
  if (globalThis.SiteTimesWindow) return;
  const data = globalThis.__nextapSiteData, ar = document.documentElement.lang === 'ar', lang = ar ? 'ar' : 'en';
  const DAY = 1440, MIN = 6e4;
  const w = ar
    ? { choose: 'اختر وقتًا', served: 'يُقدَّم{d} من {a}', to: ' إلى {b}', tomorrow: ' غدًا', on: ' يوم {d}', every: ' يوم {d}', none: 'غير متاح الآن', apart: 'لا يُقدَّم في نفس الوقت', at: 'لا يُقدَّم الساعة {t}', span: 'من {a} إلى {b}', and: ' و', add: 'أضف', switch: 'سيتغيّر طلبك من «{a}» إلى «{b}».' }
    : { choose: 'Choose a time', served: 'Served{d} from {a}', to: ' to {b}', tomorrow: ' tomorrow', on: ' on {d}', every: ' on {d}', none: 'Not available now', apart: 'Not served at the same time', at: 'Not served at {t}', span: '{a} to {b}', and: ' and ', add: 'Add', switch: 'This changes your order from {a} to {b}.' };
  const CSS = `.mt-served{display:flex;justify-content:center;align-items:center;gap:6px;margin:0;color:var(--primary);font:400 var(--fs-body)/1.3 'Open Sans',Tajawal,sans-serif;text-align:center}
.mt-served svg{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}#item-sheet :is(.price-row,.add-cart)[hidden]{display:none}
.sel-row.mt-not .sel-price{display:none}.sel-state.mt-why{white-space:normal;text-align:center}.ct p.ct-switch{color:var(--primary);font-size:13px;font-weight:600;text-align:center}`;
  const CLOCK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/></svg>';
  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);
  const $ = (selector) => document.querySelector(selector);
  const view = () => globalThis.SiteMenuView;
  const clock = (minute) => SiteOpenStatus.words({ open: true, at: minute % DAY }, lang).detail.replace(/^\S+\s/, '');
  const iso = (ms) => new Date(ms).toISOString().slice(0, 16);
  // a line with a small clock before it
  const clocked = (className) => {
    const line = Object.assign(document.createElement('p'), { className, innerHTML: CLOCK });
    line.append(document.createElement('span'));
    return line;
  };

  /* ---------- What the café takes, and what the cart has chosen ---------- */
  const modes = data.settings.orderModes.map((one) => one.id);
  const days = data.settings.remote?.days ?? 7, booking = data.settings.booking === 1, count = days || 7;
  const later = (booking || days !== 0) && modes.some((mode) => mode !== 'dine_in');
  const zone = data.menuTimeZone || 'Africa/Cairo';
  const cartMode = () => modes[$('#cart-receive [aria-pressed="true"]')?.dataset.mode ?? 0] || 'dine_in';
  // an On-site order that takes a time becomes pickup, or delivery where there is no pickup
  const target = () => (cartMode() !== 'dine_in' ? cartMode() : modes.includes('pickup') ? 'pickup' : 'delivery');
  const cartAt = () => (cartMode() !== 'dine_in' && $('#cart-details')?.at) || '';

  /* ---------- The item and its choices ---------- */
  const lineOf = (p, chosen) => ({ productId: p.id, options: chosen.map((choice) => ({ name: choice.group, value: choice.label })) });
  const offers = () => (data.liveOffers ? data.liveOffers.offers : data.catalog.offers) || [];
  /** The other item a choice is (catalog-data.js keeps the groups' and values' order, but not their productId). */
  function linked(p, group, index) {
    const deal = /^__bundle_offer_(\d+)$/.exec(p.id)?.[1];
    const groups = deal !== undefined ? offers()[deal]?.options || []
      : [...(data.catalog.products.find((one) => one.id === p.id)?.options || []), ...offers().filter((one) => one.item === p.id).flatMap((one) => one.options || [])];
    return groups.find((one) => one.id === group.id)?.values[index]?.productId;
  }

  /* ---------- The times that fit ---------- */
  const fitOf = (line, mode) => (at) => SiteCartTimes.fits([line], iso(at), mode);
  const allowed = (line, mode) => SiteCartTime.allowed(mode, count, zone, fitOf(line, mode));
  function first(t) {
    for (let k = 0; k < t.count; k++) { const slot = t.slots(k)[0]; if (slot) return slot; }
    return 0;
  }
  // a time shorter than the half hours between the chips: SiteCartTimes.next knows its edges; kept once it answered
  const edges = new Map();
  /** The café time the window opens on: the cart's own when it fits, else the first that fits; 0 for none (yet). */
  function fitting(p, line, mode) {
    const t = allowed(line, mode), own = Date.parse(`${$('#cart-details')?.at}Z`);
    const good = (at) => at && !t.soon(at) && t.open(at);
    if (good(own)) return own;
    const slot = first(t);
    if (slot) return slot;
    const key = JSON.stringify([line, mode]);
    if (good(edges.get(key))) return edges.get(key);
    if (!edges.has(key)) {
      edges.set(key, 0);
      SiteCartTimes.next([line], mode).then((time) => {
        if (!time) return;
        edges.set(key, Date.parse(`${time.at}Z`));
        if (current === p) syncOptionGroups();
      });
    }
    return 0;
  }
  // cart.js, then menu-times-cart.js and cart-time.js. One that has not arrived is asked for by its name (the browser makes one
  // request of two), since who added it first only waits for it; a failed try is forgotten, so the next one asks again.
  const loaded = () => Boolean(window.SiteCartTimes && window.SiteCartTime);
  const need = (global, name) => new Promise((done, fail) => (window[global] ? done() : late(name, done, fail)));
  let loading = null;
  const ready = () => (loading ||= SiteLazyLoader.ensure('cart')
    .then(() => (window.Cart ? need('SiteCartTimes', 'menu-times-cart') : Promise.reject(new Error('no cart yet'))))
    .then(() => need('SiteCartTime', 'cart-time'))
    .catch((error) => { loading = null; throw error; }));

  /* ---------- The window ---------- */
  /** "Served from 1:00 PM", with the day when it is not today; full: its end too, where there is no button to choose a time. */
  function served(id, full) {
    const now = Date.now(), s = view().state(id, now);
    if (s.starts === null) return w.none;
    const off = Math.floor(s.starts / DAY), run = view().state(id, now - (now % MIN) + (s.starts - s.min) * MIN);
    const time = (data.catalog.menuTimes || []).find((one) => one.id === s.id), date = Date.parse(s.day) + off * 864e5;
    const words = (options, at) => new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { ...options, timeZone: 'UTC' }).format(at);
    let day = '';
    if (off && time?.days?.length <= 2) day = fill(w.every, { d: time.days.map((wd) => `${words({ weekday: 'long' }, Date.UTC(2023, 0, 1 + wd))}${ar ? '' : 's'}`).join(w.and) });
    else if (off === 1) day = w.tomorrow;
    else if (off) day = fill(w.on, { d: words(off < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' }, date) });
    return fill(w.served, { d: day, a: clock(s.starts % DAY) }) + (full && run.on && run.id && run.ends !== null ? fill(w.to, { b: clock(run.ends % DAY) }) : '');
  }

  // each choice that is another item: off with why. True when a picked one had to go (the rows are then drawn again).
  function choices(p, off) {
    const together = off && later, mode = target();
    // an off item's choices wait for the times: nothing a guest picked, or the café preselected, is taken off before
    if (together && !loaded()) return false;
    let dropped = false;
    p.options.forEach((group, i) => group.choices.forEach((choice, j) => {
      const id = linked(p, group, j);
      if (!id || choice.soldOut) return;
      const row = builtGroups.get(p)[i].querySelector('.options').children[j];
      let why = '';
      if (together) {   // off now, and a time is to be chosen: what is served with the item and its other picks at some time
        const others = selectedOptions().filter((one) => (group.selection === 'multi' ? one.id !== choice.id : one.group !== group.label));
        if (first(allowed(lineOf(p, others), mode)) && !first(allowed(lineOf(p, [...others, { group: group.label, label: choice.label }]), mode))) why = w.apart;
      } else if (window.SiteCartTimes ? SiteCartTimes.off(id) : !view().on(id)) {
        const at = cartAt();   // under a picked time the choice follows that time
        why = at ? fill(w.at, { t: clock(Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16))) }) : view().label(id);
      }
      row.classList.toggle('mt-not', Boolean(why));
      let note = row.querySelector('.mt-why');
      if (!why) return note?.remove();
      note ||= row.querySelector('.sel-text').appendChild(Object.assign(document.createElement('span'), { className: 'sel-state mt-why' }));
      note.textContent = why;
      if (selectedFor(group).includes(choice.id)) {
        if (editing) return;   // a cart line's own pick stays, and can be taken off
        sheetState.choices[group.id] = selectedFor(group).filter((one) => one !== choice.id);
        dropped = true;
      }
      row.setAttribute('aria-disabled', 'true');
    }));
    return dropped;
  }

  // the window's height was worked out for another foot; never measured while it is flying open or shut
  function refit() {
    if (!itemSheet.open) return;
    if (itemSheet.matches('.md-opening, .md-closing') || sheetBox.getAnimations?.().length) setTimeout(refit, 60);
    else itemSheet._fit();
  }

  const offNow = () => Boolean(current) && !editing && !current.soldOut && !view().on(current.id);
  let shown = 0;
  function foot(p, off) {
    let line = itemSheet.querySelector('.mt-served');
    // until the cart's files are in, the button stands; fitting() then says whether there is a time
    const book = off && later && (!loaded() || Boolean(fitting(p, lineOf(p, selectedOptions()), target())));
    if (off) {
      if (!line) {
        line = clocked('mt-served');
        addCartBtn.before(line);
      }
      line.lastChild.textContent = served(p.id, !book);
    } else line?.remove();
    const bare = off && !book;
    itemSheet.querySelector('.price-row').hidden = addCartBtn.hidden = bare;
    if (bare) noteBox.hidden = addNote.hidden = true;
    else if (off && !addLabelTimer && !(asked && missingChoice())) addCartBtn.textContent = w.choose;
    const now = bare ? 2 : Number(off);
    if (now !== shown) {
      shown = now;
      fitKept.clear();
      refit();
    }
  }

  function render() {
    const p = current;
    if (!p) return;
    const off = offNow();
    if (later && !loaded() && (off || p.options.some((group) => group.choices.some((_, j) => linked(p, group, j))))) {
      ready().then(() => { if (current === p) syncOptionGroups(); }, () => {});   // not there: the next tap asks again
    }
    if (choices(p, off)) { updatePrice(); syncOptionGroups(); return; }
    foot(p, off);
    // a turned card: quick-add.js measured and priced it before this file ran, or before a choice went off
    const card = $('.card-turn[open] .ct-box');
    if (!card) return;
    card.querySelector('.ct-price flow-number')?.setAttribute('value', Math.round((p.price + optionDelta()) * 100) / 100);
    card.style.height = `${card.lastElementChild.offsetHeight}px`;
  }

  /* ---------- The time window ---------- */
  // cart-time.js paints; this takes what does not fit an item's window: As soon as possible, the café's hours line, days with no time
  function dress(dialog, t, k, at, { p, mode, from, plain }) {
    dialog.querySelector('.ct-g').remove();
    const moment = at || t.slots(k)[0] || t.wall, s = view().state(p.id, Date.now() + moment - t.wall);
    const time = (data.catalog.menuTimes || []).find((one) => one.id === s.id);
    dialog.querySelector('.ct-h')?.remove();
    if (time) {
      const name = time.name[lang] || time.name.en || time.name.ar;
      const few = time.days?.length <= 2 ? `${time.days.map((wd) => `${new Intl.DateTimeFormat(ar ? 'ar' : 'en', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2023, 0, 1 + wd))}${ar ? '' : 's'}`).join(w.and)} ` : '';
      const head = clocked('ct-h');
      head.lastChild.textContent = `${name}: ${few}${time.hours.map(([a, b]) => fill(w.span, { a: clock(a), b: clock(b) })).join(w.and)}`;
      dialog.querySelector('.ct-t').after(head);
    }
    dialog.querySelectorAll('.ct-c.no:not(.on)').forEach((day) => { day.disabled = true; });
    const ok = dialog.querySelector('.ct-ok');
    let label = w.add;
    if (at && !ok.disabled) {
      const words = t.words(at);
      // Arabic: ل joins a word with ال ("لليوم", "للجمعة")
      label = ar ? `أضفه ${words.startsWith('ال') ? `ل${words.slice(1)}` : words}` : `Add for ${words.replace(/^(Today|Tomorrow|Tonight)/, (day) => day.toLowerCase())}`;
    }
    ok.textContent = label;
    if (mode !== from) {
      const segments = SiteCartOrder.segments(data.settings.orderModes, lang), name = (id) => segments.find((one) => one.id === id).label;
      ok.before(Object.assign(document.createElement('p'), { className: 'ct-switch', textContent: fill(w.switch, { a: name(from), b: name(mode) }) }));
    }
    // a typed time the café is open at, but the item is not served at
    const bad = dialog.querySelector('.ct-n b');
    if (bad && !t.soon(at) && plain.open(at)) bad.textContent = fill(w.at, { t: clock(t.minute(at)) });
  }

  let adding = false;
  function add(p, mode, time) {
    if (current !== p) return;
    if (cartMode() !== mode) $(`#cart-receive [data-mode="${modes.indexOf(mode)}"]`).click();
    SiteCartTimes.choose(time);
    adding = true;
    addCartBtn.click();   // catalog.js's own add: the photo flies, the button says it
    adding = false;
  }
  async function pick(p) {
    try { await ready(); } catch { return; }
    if (current !== p || !itemSheet.open) return;
    const mode = target(), from = cartMode(), line = lineOf(p, selectedOptions());
    let at = fitting(p, line, mode);
    if (!at) {
      const next = await SiteCartTimes.next([line], mode);
      at = next ? Date.parse(`${next.at}Z`) : 0;
    }
    if (!at) return syncOptionGroups();
    const info = { p, mode, from, plain: SiteCartTime.allowed(mode, count, zone) };
    $('#cart-details').when = { mode, at: iso(at), booking, days: count, zone, fit: fitOf(line, mode), from: addCartBtn,
      paint: (dialog, t, k, chosen) => dress(dialog, t, k, chosen, info),
      // after the time window has slid away, so the photo is seen on its way to the cart
      set: (chosen, words, due) => setTimeout(() => add(p, mode, { at: chosen, words, due }), 300) };
    SiteCartTime();
  }

  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  // Add to cart asks this first: with the window on an item that is off, the press chooses a time instead
  const ask = askMissing;
  globalThis.askMissing = () => {
    if (ask()) return true;
    if (adding || !itemSheet.open || !offNow()) return false;
    pick(current);
    return true;
  };
  globalThis.SiteTimesWindow = render;
  if (current) syncOptionGroups();
})();

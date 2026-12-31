/* The time window of a delivery or pickup (owner, Dec 28): as soon as possible, or a time the guest chooses, up to the days the owner
   allows. The café's hours stand on top in words; its open half hours are there to tap, a day at a time, and Another time takes any
   minute the café is open: a closed one is answered with the hours and the nearest open times. A booking type (salon, clinic) has "No
   preferred time" in place of as soon as possible, as the business answers with the times it has.
   Loaded by cart.js on the first tap on Change beside When, which leaves what it needs on #cart-details.when: { mode, at, booking, days,
   set(at, words, due), from }. Times are the café's clock, "YYYY-MM-DDTHH:MM". No request: the hours are the page's ordering times (settings.times,
   SiteNext once menu-refresh.js read the page again) or, without them, its opening hours; the rule is order-times.js SiteOrderRule where the
   page has it. The server judges the time again (domain/order-later.ts). Exposes window.SiteCartTime; its pure part (days, slots, nearest)
   is SiteCartTime.of, tested in tests/unit/site-cart-time.test.ts.
   SiteCartTime.allowed(mode, days, zone?) is that part over the page's own hours, also for menu-times-cart.js's next time that fits
   (zone: the café's clock on a page whose hours name none; fit(ms) narrows the times further).
   For an off item's window (menu-times-window.js) `when` may also carry zone, fit and paint(dialog, times, day, at), run after each drawing. */
(() => {
  if (globalThis.SiteCartTime) return;
  const DAY = 1440, NIGHT = 360, MIN = 6e4;   // an evening's times go on past midnight, up to 6 in the morning
  const ar = document.documentElement.lang === 'ar', data = globalThis.__nextapSiteData, esc = SiteEscape.html;
  const w = ar
    ? { title: 'متى تريد الطلب؟', titleB: 'أي موعد يناسبك؟', asap: 'في أقرب وقت', any: 'أي وقت', pick: 'اختر وقتًا', today: 'اليوم', tomorrow: 'غدًا', night: 'الليلة', open: (d, r) => `مفتوح ${d} ${r}`, from: (a, b) => `من ${a} إلى ${b}`, and: ' و', all: 'طوال اليوم', closed: d => `مغلق ${d}`, other: 'وقت آخر', at: t => `نكون مغلقين الساعة ${t}`, past: 'هذا الوقت مضى أو قريب جدًا', near: 'أقرب وقت متاح:', done: 'تم', am: 'ص', pm: 'م', close: 'إغلاق', now: 'مغلق الآن، اختر وقتًا',
      days: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] }
    : { title: 'When do you want it?', titleB: 'Which time suits you?', asap: 'As soon as possible', any: 'Any time', pick: 'Choose a time', today: 'Today', tomorrow: 'Tomorrow', night: 'Tonight', open: (d, r) => `Open ${d} ${r}`, from: (a, b) => `from ${a} to ${b}`, and: ' and ', all: 'all day', closed: d => `Closed ${d}`, other: 'Another time', at: t => `We're closed at ${t}`, past: 'That time has passed or is too soon', near: 'The nearest times are:', done: 'Done', am: 'AM', pm: 'PM', close: 'Close', now: 'Closed now, choose a time',
      days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };
  const iso = ms => new Date(ms).toISOString().slice(0, 16);
  const clock = m => { const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? w.am : w.pm}`; };

  /** Everything the window asks about the hours. today: the café's midnight and now its time, both written as UTC ms; hours: { w, x } or
   *  none (always open); can(ms): the rule's answer at a time; count: how many days. */
  const of = ({ now, hours, can = () => true, count }) => {
    const today = now - now % (DAY * MIN), first = now + 30 * MIN, state = t => globalThis.SiteOpenStatus.state({ tz: 'UTC', ...hours }, t);
    const start = k => (k ? today + (k * DAY + NIGHT) * MIN : now), end = k => today + ((k + 1) * DAY + NIGHT) * MIN;
    const open = t => (!hours || state(t).open || state(t - MIN).open) && can(t);
    // the open stretches of one day, its night included; a stretch already running today starts when it opened
    const ranges = k => {
      const out = [];
      if (!hours) return out;
      for (let t = today + (k * DAY + (k ? NIGHT : 0)) * MIN, n = 0; t < end(k) && n < 12; n++) {
        const s = state(t), base = t - t % (DAY * MIN), at = s.at === null ? end(k) : base + s.at * MIN;
        if (s.open && at > start(k)) out.push([t, Math.min(at, t + DAY * MIN)]);
        t = at;
      }
      return out;
    };
    const slots = k => { const out = []; for (let t = Math.ceil(Math.max(start(k), first) / (30 * MIN)) * 30 * MIN; t < end(k); t += 30 * MIN) if (open(t)) out.push(t); return out; };
    const nearest = t => { const all = []; for (let k = 0; k < count; k++) all.push(...slots(k)); return [...new Set(all)].sort((a, b) => Math.abs(a - t) - Math.abs(b - t)).slice(0, 2).sort((a, b) => a - b); };
    const day = k => { const d = new Date(today + k * DAY * MIN); return k === 0 ? w.today : k === 1 ? w.tomorrow : `${w.days[d.getUTCDay()]} ${d.getUTCDate()}`; };
    const minute = t => (t % (DAY * MIN)) / MIN, of = t => Math.floor((t - today) / (DAY * MIN));
    const words = t => { const k = of(t), m = minute(t); return `${(k === 0 && m >= 1080) || (k === 1 && m < NIGHT && now - today >= NIGHT * MIN) ? w.night : day(k)}${ar ? '، ' : ', '}${clock(m)}`; };
    const small = s => (ar ? s : s[0].toLowerCase() + s.slice(1));
    const said = k => { const list = ranges(k), name = k < 2 ? small(day(k)) : day(k); return !hours ? '' : !list.length ? w.closed(name) : w.open(name, list.map(([a, b]) => (b - a >= DAY * MIN ? w.all : w.from(clock(minute(a)), clock(minute(b))))).join(w.and)); };
    // a typed time of day belongs to the chosen day, or to its night when it is before six
    const typed = (k, m) => today + (k * DAY + m + (m < NIGHT && !(k === 0 && now - today < NIGHT * MIN) ? DAY : 0)) * MIN;
    return { count, day, slots, ranges, nearest, words, said, typed, open, soon: t => t < now + 10 * MIN, minute };
  };

  const css = `.ct{box-sizing:border-box;width:100%;max-width:430px;margin:auto auto 0;padding:20px 16px calc(20px + env(safe-area-inset-bottom));border:0;border-radius:20px 20px 0 0;background:var(--white);color:var(--black);font:400 var(--fs-body)/1.4 'Open Sans',Tajawal,sans-serif;max-height:88vh;overflow:auto}.ct[open]{display:grid;gap:14px}.ct::backdrop{background:rgb(20 4 10/.55)}
.ct p{margin:0}.ct-t{font:600 18px/1.3 Poppins,Tajawal,sans-serif;color:var(--primary)}.ct button{border:0;box-shadow:none;cursor:pointer;font:600 13px/1.2 'Open Sans',Tajawal,sans-serif}
.ct-g{display:flex;padding:4px;border-radius:24px;background:var(--surface-soft)}.ct-g button{flex:1;min-height:40px;border-radius:20px;background:none;color:var(--primary)}
.ct .on{background:var(--primary);color:var(--white)}.ct button:disabled{opacity:.4;cursor:default}
.ct-h{display:flex;gap:8px;align-items:center;font-weight:600;color:var(--primary)}.ct-h svg{flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round}
.ct-d{display:flex;gap:8px;overflow:auto;margin-inline:-16px;padding-inline:16px;scrollbar-width:none}.ct-c{flex:none;height:44px;padding:0 14px;border-radius:22px;background:var(--surface-soft);color:var(--primary);white-space:nowrap}.ct-c.no{opacity:.45}
.ct-s{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-height:212px;overflow:auto;overscroll-behavior:contain}.ct-s.two{grid-template-columns:1fr 1fr}.ct-s .ct-c{padding:0 4px}
.ct-o{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:52px;padding:0 16px;border-radius:12px;background:var(--surface-soft);color:var(--primary);font-weight:600}.ct-o input{min-width:110px;height:40px;border:0;background:none;color:inherit;font:600 16px/1 'Open Sans',Tajawal,sans-serif;text-align:end}
.ct-n b{display:block;color:#9b1c1c;font-weight:600}.ct .ct-ok{height:var(--control-xl);border-radius:999px;background:var(--primary);color:var(--white);font-size:var(--fs-body-lg)}`;
  let dialog, ctx, on, k, at, other, t;
  const still = () => !dialog.animate || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const slide = back => (still() ? Promise.resolve() : dialog.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: back ? 260 : 380, easing: 'cubic-bezier(0.23,1,0.32,1)', direction: back ? 'reverse' : 'normal', fill: 'both' }).finished.catch(() => {}));
  const hide = () => slide(1).then(() => { dialog.close(); dialog.getAnimations?.().forEach(a => a.cancel()); });
  const chip = (what, value, words, cls = '') => `<button class="ct-c${cls}" type="button" data-${what}="${esc(value)}"><bdi>${esc(words)}</bdi></button>`;
  const paint = () => {
    const slots = t.slots(k), soon = other && at && t.soon(at), bad = other && at && (soon || !t.open(at)), focus = dialog.contains(document.activeElement) && document.activeElement.id;
    dialog.innerHTML = `<p class="ct-t" id="ct-t">${esc(ctx.booking ? w.titleB : w.title)}</p>
      <div class="ct-g"><button type="button" data-on="0" aria-pressed="${!on}" class="${on ? '' : 'on'}"${ctx.shut ? ' disabled' : ''}>${esc(ctx.booking ? w.any : w.asap)}</button><button type="button" data-on="1" aria-pressed="${on}" class="${on ? 'on' : ''}">${esc(w.pick)}</button></div>
      ${on ? `${t.said(k) ? `<p class="ct-h"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/></svg><span>${esc(t.said(k))}</span></p>` : ''}
      <div class="ct-d">${Array.from({ length: t.count }, (_, i) => chip('day', i, t.day(i), `${i === k ? ' on' : ''}${t.slots(i).length ? '' : ' no'}`)).join('')}</div>
      ${other || !slots.length ? '' : `<div class="ct-s">${slots.map(s => chip('at', s, clock(t.minute(s)), s === at ? ' on' : '')).join('')}</div>`}
      <label class="ct-o"><span>${esc(w.other)}</span><input id="ct-i" type="time" value="${other && at ? iso(at).slice(11) : ''}"></label>
      ${bad ? `<p class="ct-n" role="alert"><b>${esc(soon ? w.past : w.at(clock(t.minute(at))))}</b>${esc(w.near)}</p><div class="ct-s two">${t.nearest(at).map(s => chip('at', s, t.words(s))).join('')}</div>` : ''}` : ''}
      <button class="ct-ok" type="button" data-ok${on && (!at || bad) ? ' disabled' : ''}>${esc(w.done)}${on && at && !bad ? `<bdi>${esc(': ' + t.words(at))}</bdi>` : ''}</button>`;
    ctx.paint?.(dialog, t, k, at);
    if (focus) document.getElementById(focus)?.focus();
    const days = dialog.querySelector('.ct-d .on'), time = dialog.querySelector('.ct-s .on');
    if (days) days.parentNode.scrollLeft = days.offsetLeft - days.parentNode.offsetLeft - 60;
    if (time) time.parentNode.scrollTop = time.offsetTop - time.parentNode.offsetTop - 60;
  };
  const make = () => {
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    dialog = Object.assign(document.createElement('dialog'), { className: 'ct' });
    dialog.setAttribute('aria-labelledby', 'ct-t');
    dialog.addEventListener('cancel', e => { e.preventDefault(); hide(); });
    dialog.addEventListener('click', e => {
      if (e.target === dialog) { const b = dialog.getBoundingClientRect(); if (e.clientY < b.top) hide(); return; }
      const tap = e.target.closest('button'), d = tap?.dataset;
      if (!d) return;
      if (d.on) { on = d.on === '1'; if (on && !at && !t.slots(k).length) for (let i = 0; i < t.count; i++) if (t.slots(i).length) { k = i; break; } }
      if (d.day) { k = +d.day; at = 0; other = false; }
      if (d.at) { at = +d.at; other = false; const i = Array.from({ length: t.count }, (_, i) => i).find(i => t.slots(i).includes(at)); if (i !== undefined) k = i; }
      if (d.ok === '') { ctx.set(on ? iso(at) : '', on ? t.words(at) : '', on ? Date.now() + at - ctx.wall : 0); return void hide(); }
      paint();
    });
    dialog.addEventListener('change', e => {
      if (e.target.type !== 'time') return;
      const [h, m] = e.target.value.split(':');
      other = !!e.target.value; at = other ? t.typed(k, h * 60 + +m) : 0;
      paint();
    });
    document.body.append(dialog);
  };
  // the allowed times of an order type now: the pure part (of) over the page's hours, stops and order times
  const allowed = (mode, count, cafe, fit) => {
    const [line2, headers, read] = globalThis.SiteVersion || [], date = Date.parse(headers?.get('date')), ms = Date.now() + (date ? date - read : 0);
    const plan = (globalThis.SiteNext || data).settings.times;
    let hero, stops;
    try { hero = JSON.parse(document.querySelector('[data-hours]').dataset.hours); } catch { /* no hours on this page */ }
    try { stops = JSON.parse(line2); } catch { /* no stop */ }
    const zone = plan?.tz || cafe || hero?.tz, own = plan ? plan.m[mode] : hero;
    const wall = at => { const c = zone && globalThis.SiteOpenStatus ? SiteOpenStatus.localNow(at, zone) : null, d = new Date(at); return c ? Date.UTC(c.y, c.m - 1, c.d, 0, c.min) : Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()); };
    const stop = stops?.[mode], now = wall(ms), paused = stop && (stop.until === null ? Infinity : wall(stop.until));
    const rule = globalThis.SiteOrderRule, mine = plan && { ...plan, m: own ? { pickup: own, dine_in: own } : {} };
    const times = of({ now, hours: globalThis.SiteOpenStatus && own && { w: own.w, x: own.x }, count, can: at => !(paused > at) && (!fit || fit(at)) && (!mine || !rule || rule(mine, null, 'pickup', ms, iso(at)).ok) });
    return Object.assign(times, { wall: now, paused, shut: !!(mine && rule && !rule(mine, null, 'dine_in', ms).ok) });
  };
  const open = () => {
    ctx = document.getElementById('cart-details').when;
    t = allowed(ctx.mode, Math.max(1, ctx.days || 7), ctx.zone, ctx.fit);
    ctx.wall = t.wall;
    ctx.shut = !ctx.booking && (t.paused > t.wall || t.shut);
    at = ctx.at ? Date.parse(`${ctx.at}Z`) : 0; on = !!at || ctx.shut; other = false; k = 0;
    for (let i = 0; i < t.count; i++) { const list = t.slots(i); if (at ? list.includes(at) : list.length) { k = i; break; } if (at && i === t.count - 1) other = true; }
    if (other) k = Math.max(0, Math.floor((at - (t.wall - t.wall % (DAY * MIN))) / (DAY * MIN)) - (t.minute(at) < NIGHT ? 1 : 0));
    if (!dialog) make();
    paint();
    dialog.showModal();
    dialog.querySelector('.ct-g .on')?.focus({ preventScroll: true });
    slide();
  };
  globalThis.SiteCartTime = Object.assign(open, { of, allowed });
  // only after a tap on Change: newer browsers give every element a `when` of their own, and menu-times-cart.js loads this file unasked
  if (document.getElementById('cart-details')?.when?.set) open();
})();

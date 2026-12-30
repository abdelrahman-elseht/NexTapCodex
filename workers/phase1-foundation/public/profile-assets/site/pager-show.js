/* A guest's order from Confirm to "I got it", all on its own place on the cart page and drawn on the café's own receipt (owner, Dec 22). This
   file: the orders, their words, the minutes, the time's colours, "I got it" with its Undo, how the page's sections move up after it, and the
   small one over the other pages. The paper is paper.js (window.PagerLook), with receipt.js's own drawing; the ball is crumple.js.
   While an order waits for the café its card is the page's plain one; the paper is made ready out of sight, so Confirm only has to move it.
   One movement at a time: whatever moves says how long (p.free), and nothing else starts before that. At each full minute the ring, its colour
   and the number move together. Words and buttons only fade.
   order-ready.js and sent-order.js own the orders, the sound and the buttons, and work without this. No request, no storage.
   Exposes window.SitePagerShow(host, order): with an order it dresses that card, without one the order is over, with nothing one tune. */
(() => {
  // without paper.js or receipt.js there is no paper to show: the plain cards stay
  if (window.SitePagerShow || !window.PagerLook || !window.SiteReceipt || !window.SiteOrderCard) return;
  const esc = SiteEscape.html;
  const { min, max, round, floor, ceil, abs } = Math, MIN = 6e4, doc = document, root = doc.documentElement, data = window.__nextapSiteData || {};
  const ar = root.lang === 'ar', off = ar ? 1 : -1, still = matchMedia('(prefers-reduced-motion: reduce)');
  const text = v => (v && typeof v === 'object' ? v[ar ? 'ar' : 'en'] || v.en : v) || '', name = text(data.settings?.business?.name);
  const T = ar
    ? { min: n => n === 2 ? 'دقيقتين' : n > 2 && n < 11 ? 'دقائق' : 'دقيقة', over: 'إضافية', items: 'الأصناف', table: 'طاولة', pickup: 'استلام', delivery: 'توصيل', ok: 'مؤكد', done: 'جاهز', open: 'افتح طلبك', yes: 'تم تأكيد طلبك', ready: 'طلبك جاهز',
      make: name ? `طلبك يُحضَّر الآن في ${name}` : 'طلبك يُحضَّر الآن', soon: 'لحظات ويجهز طلبك', got: () => 'بالهنا والشفا',
      late: 'يأخذ طلبك وقتًا أطول قليلًا من المتوقع. سيرن هنا فور أن يجهز.', undo: 'رجوع', net: 'لا يوجد إنترنت الآن. سيتحدث هذا عند عودته.', back: 'استرجع المطعم ختم هذا الطلب.' }
    : { min: () => 'min', over: 'over', items: 'Items', table: 'Table', pickup: 'Pickup', delivery: 'Delivery', ok: 'Confirmed', done: 'Ready', open: 'Open my order', yes: 'Order confirmed', ready: 'Your order is ready',
      make: name ? `${name} is making your order` : 'Your order is being made', soon: 'Any moment now', got: () => 'Enjoy!',
      late: 'Taking a little longer than planned. It rings here the moment it’s ready.', undo: 'Undo', net: 'No internet right now. This updates when it’s back.', back: 'The restaurant took back this order’s stamp.' };

  // ---- the time's colours, on light and on dark ----------------------------------------------------------------------------------------
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const DUE = [[0, '#12b553'], [0.4, '#43b832'], [0.65, '#a2bb18'], [0.85, '#f2a60d'], [1, '#ff7f16']], OVER = [[0, '#ff7f16'], [2, '#f9571f'], [5, '#e2261f'], [10, '#c4141b']];
  const shade = (list, at, lift) => { let i = 1; while (i < list.length - 1 && at > list[i][0]) i++; const [a, p] = list[i - 1], [b, q] = list[i], k = min(1, max(0, (at - a) / (b - a))), c = rgb(p), d = rgb(q); return `rgb(${c.map((v, j) => { const m = v + (d[j] - v) * k; return round(m + (255 - m) * lift); })})`; };
  let styled;
  // the café's own colour for a ring on cream: its accent, or its main colour where the accent is too pale to see there
  const light = h => rgb(h).reduce((s, v, i) => s + [0.2126, 0.7152, 0.0722][i] * (v / 255) ** 2.2, 0.05);
  const style = () => { if (styled) return; const accent = /^#[\da-f]{6}$/i.exec(getComputedStyle(root).getPropertyValue('--accent').trim())?.[0] || '#d7ad58'; root.style.setProperty('--pg-own', light('#f8f4ec') / light(accent) > 1.6 ? 'var(--accent)' : 'var(--primary)'); root.classList.toggle('pg-still', still.matches); root.dataset.pg = look.id; styled = el('style', '', doc.body, CSS + look.css); };

  const el = (tag, cls, to, words) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (words) e.textContent = words; to?.append(e); return e; };
  const move = (e, frames, duration, delay = 0, easing = 'ease') => still.matches ? null : e.animate(frames, { duration, delay, easing, fill: 'backwards' });
  const fade = (e, delay) => move(e, [{ opacity: 0 }, { opacity: 1 }], 420, delay);
  const picture = (src, to, cls) => { const i = el('img', cls); i.alt = ''; i.decoding = 'sync'; i.onerror = () => i.remove(); i.src = src; to.append(i); return i; };
  const logo = to => { const src = doc.querySelector('img.site-hero-logo')?.src; return src ? picture(src, to, 'pg-l') : el('b', 'pg-l', to, name.slice(0, 1)); };
  /** Puts a photo in a place once the phone has it whole, drawn and ready; until then, and if it never comes, what is there stays (the café's logo at first). */
  const photo = (src, to) => { if (!to.firstChild) logo(to); const i = new Image(); i.className = 'pg-p'; i.alt = ''; i.decoding = 'sync'; i.src = src; return (i.decode ? i.decode() : new Promise((ok, no) => { i.onload = ok; i.onerror = no; })).then(() => { to.firstChild.replaceWith(i); return true; }, () => false); };
  // an offer's id (__bundle_offer_n) is no catalog item: its photo is the menu's (catalog.js PRODUCTS), by id and name, as n is a place in the list
  const photoOf = i => { const id = data.catalog?.products?.find(p => p.id === i.id)?.imageAssetId; return id ? data.media?.[id] ?? `/media/${encodeURIComponent(id)}.avif` : typeof PRODUCTS === 'undefined' ? '' : PRODUCTS.find(p => p.id === i.id && p.name.startsWith(i.name))?.photo; }, photos = o => [...new Set((o?.body?.items || []).map(photoOf).filter(Boolean))].slice(0, 6);
  const SWIFT = 'cubic-bezier(.16,1,.3,1)', TURN = 'cubic-bezier(.33,0,.2,1)';   // the page's own: its numbers and sheets, its flip cards

  // ---- the ring, two kinds -------------------------------------------------------------------------------------------------------------
  // at(part): how much is left, 1 to 0. paint(colour): at once. flow(colour, wait): from the leading light round, in 900 ms.
  const NS = 'http://www.w3.org/2000/svg', FLOW = 650, svgOf = (to, cls) => { to.insertAdjacentHTML('beforeend', `<svg class="${esc(cls)}" viewBox="0 0 200 200" aria-hidden="true"></svg>`); return to.lastChild; };
  /** One round line along a closed path that starts at its top; back is the same path the other way round, so that what is left ends at the top. */
  const arc = (to, there, back, len) => {
    const svg = svgOf(to, 'pg-arc'); svg.innerHTML = `<path class="t" d="${esc(there)}"/><path class="a" d="${esc(back)}" stroke-dasharray="${esc(len)} ${esc(len + 9)}"/><path class="y" d="${esc(there)}"/><circle class="h" r="5.5"/>`;
    const [, a, y, h] = svg.children; let part = 1, anim, spot = k => { try { const q = a.getPointAtLength(len * k); return [q.x, q.y]; } catch { return [100, 8]; } };
    const dot = k => { const [x, z] = spot(min(0.9999, k)); return `translate(${x.toFixed(1)}px,${z.toFixed(1)}px)`; };
    const g = {
      len, svg, steps: len * 1.1,
      at: (to, ms) => { const was = part; part = to; a.style.strokeDashoffset = len * (1 - to); h.style.transform = dot(to); if (ms && !still.matches) { a.animate([{ strokeDashoffset: len * (1 - was) }, { strokeDashoffset: len * (1 - to) }], { duration: ms, easing: TURN }); h.animate(Array.from({ length: 13 }, (_, i) => ({ transform: dot(was + (to - was) * i / 12) })), { duration: ms, easing: TURN }); } },
      paint: c => { anim?.cancel(); anim = null; y.style.opacity = 0; a.style.stroke = h.style.stroke = c; svg.classList.remove('is-rest'); },
      flow: (c, wait) => {
        if (still.matches) return g.paint(c); g.paint(a.style.stroke); y.style.stroke = c; y.style.opacity = 1; h.style.stroke = c; const from = len * (1 - part);
        anim = y.animate([{ strokeDasharray: `0 ${from} 0 ${len * 2}` }, { strokeDasharray: `0 ${from} ${len * part} ${len * 2}` }], { duration: FLOW, delay: wait, easing: TURN, fill: 'both' }); const mine = anim; anim.onfinish = () => { if (anim === mine) g.paint(c); };
      },
      rest: kind => { const full = kind === 'ready' || kind === 'way'; g.paint(kind === 'way' ? shade(DUE, 0, 0) : ''); svg.classList.add('is-rest'); g.at(+full, full * 500); },
      glide: () => { y.style.stroke = ''; y.style.opacity = 1; y.style.strokeDasharray = `${len * 0.2} ${len * 0.8}`; y.style.strokeDashoffset = 0; move(y, [{ strokeDashoffset: len }, { strokeDashoffset: 0 }], 2600, 0, 'cubic-bezier(.5,0,.25,1)'); },
      calm: () => { y.style.strokeDasharray = ''; y.style.opacity = 0; },
    };
    return g;
  };
  const circle = r => { const p = dir => `M100 ${100 - r}A${r} ${r} 0 0 ${dir} 100 ${100 + r}A${r} ${r} 0 0 ${dir} 100 ${100 - r}`; return [p(1), p(0), 2 * Math.PI * r]; };
  // ---- the minutes ---------------------------------------------------------------------------------------------------------------------
  /** A number that rolls as the page's prices do: same way, same time, same curve. Only the digit that stays is left in the page after a roll, so a
      number at rest is always whole (Safari can leave the prices' long reel standing between two digits). Every digit is as wide as the next. */
  const rolling = to => {
    const box = el('span', 'pg-r', to); let now = '';
    return (text, up) => {
      if (text === now) return; const was = now, off = up ? 100 : -100; now = text; box.textContent = '';
      [...text].forEach((c, i) => {
        const old = was[i - text.length + was.length], digit = c >= '0' && c <= '9', slot = el('i', digit ? '' : 'is-sign', box), here = el('b', '', slot, c); if (!was || !digit || old === c || still.matches || !shown()) return;
        move(here, [{ transform: `translateY(${off}%)` }, { transform: 'none' }], 650, 0, SWIFT);
        if (old >= '0' && old <= '9') { const gone = el('b', '', slot, old); gone.animate([{ transform: 'none' }, { transform: `translateY(${-off}%)` }], { duration: 650, easing: SWIFT, fill: 'forwards' }); setTimeout(() => gone.remove(), 650); }
      });
    };
  };
  /** Gives an object p (box, dial, ring) its number and set(). kind: wait, busy (no minutes known), count, ready, off. k: the part of the minutes gone. */
  const gauge = p => {
    let roll, unit; p.renew = () => { roll = rolling(p.dial); unit = el('small', '', p.dial); if (p.shown) roll(p.shown); if (p.unit) unit.textContent = p.unit; }; p.renew(); p.box.setAttribute('aria-hidden', 'true');
    Object.assign(p, { kind: '', n: 0, k: 0, all: 0, late: false, free: 0, last: performance.now() - 10e3 });
    const write = (n, late) => {
      const text = late && n > 0 ? `+${n}` : `${n}`; p.box.classList.add('is-num'); p.dial.classList.toggle('is-long', text.length > 2);
      p.shown = text; p.unit = T.min(n); roll(text, late || n > p.was); p.was = n; unit.textContent = p.unit;
    };
    p.set = (kind, k = 0, n = 0, all = 0) => {
      const now = performance.now(), was = p.kind, late = kind === 'count' && k >= 1, other = was !== kind; p.box.dataset.k = kind; p.kind = kind;
      if (kind !== 'count') { p.step = 5e3; if (other) { p.ring.calm(); if (p.rest) p.rest(kind); else p.ring.rest?.(kind); } return; }
      if (other) p.ring.calm(); if (was === 'booked') p.ink?.('');   // the word goes, the minutes take its place
      const turned = other || n !== p.n || late !== p.late || all !== p.all, gone = late ? 1 : 1 - n / all, colour = late ? shade(OVER, n, p.lift || 0) : shade(DUE, gone, p.lift || 0);
      if (turned) {
        const at = was && !still.matches; p.part = late ? 1 : n / all; p.colour = colour;   // the ring shows the number's own minutes, so the two can never differ
        p.ring.at(p.part, at ? FLOW : 0); if (at) { p.ring.flow(colour, 0); p.free = now + FLOW + 50; } else p.ring.paint(colour); write(n, late);
      }
      Object.assign(p, { k, n, all, late }); p.step = p.free > now ? p.free - now + 150 : min(4200, MIN - max(0, (Date.now() - p.from) % MIN) + 60);   // a photo or a dish moves at each look, and the next look is never later than the full minute
    };
    /** Now and then, far from a full minute, the object does its own small thing. */
    p.live = o => {
      const now = performance.now(), s = max(0, Date.now() - o.made) / 1e3 % 60; if (p.kind !== 'count' || !p.alive || o.got || still.matches || now < p.free || now - p.last < 4e3 || s < 2 || s > 56) return;
      p.last = now; p.free = now + p.alive(); p.bake?.();
    };
    return p;
  };
  /** Turns a two-sided coin over: one side narrows to the coin's edge, the other widens from it. Both sides are flat pictures that are there all the
      time, so there is nothing for a phone to hide or draw late half way (Safari dropped a side now and then while it turned in 3D). */
  const flip = (e, back, ms = 750) => {
    const [a, b] = e.children, side = (x, from, to, on, off) => move(x, [{ transform: `scaleX(${from})`, opacity: on }, { transform: `scaleX(${max(from, 0.05) === 1 ? 0.05 : from})`, opacity: on, offset: 0.5 }, { transform: `scaleX(${from === 1 ? 0.05 : from})`, opacity: off, offset: 0.5 }, { transform: `scaleX(${to})`, opacity: off }], ms, 0, TURN);
    e.classList.toggle('is-back', back); side(back ? a : b, 1, 0.05, 1, 0); side(back ? b : a, 0.05, 1, 0, 1);
  };
  const label = o => { const b = o?.body || {}; return b.tableNumber ? `${T.table} ${b.tableNumber}` : T[b.mode] || ''; };
  const kit = { el, move, fade, photo, logo, covered: () => hidden(), photos, photoOf, label, arc, circle, flip, T, ar, off, still, name, doc, SWIFT, TURN, min, max, round };
  const look = window.PagerLook(kit), own = p => { p = gauge(p); p.box.classList.add('pg'); return p; }, make = o => { const p = own(look.make()); p.fill(o); return p; };

  // The line and the buttons under the paper scroll with it and never cover it (owner, Dec 30); their z-index keeps them over it as it prints.
  const CSS = `.pg,.pg *{box-sizing:border-box}.pg{position:relative;flex:none;direction:ltr}.pg svg{display:block}
.pg-arc{position:absolute;inset:0;width:100%;height:100%;overflow:visible;fill:none}.pg-arc path{stroke-width:var(--w,7);stroke-linecap:round}.pg-arc .t{stroke:currentColor;opacity:.13}.pg-arc :is(.a,.y){stroke:var(--pg-own)}.pg-arc .y{stroke-linecap:butt;opacity:0}.pg-arc .h{fill:var(--white);stroke-width:3}.pg-arc.is-rest .h{opacity:0}.is-rest .y{stroke-linecap:round}
.pg-n{display:grid;align-content:center;justify-items:center;opacity:0;transition:opacity .35s;font:600 60px/1 Poppins,Tajawal,sans-serif}.is-num[data-k=count] .pg-n{opacity:1}.pg-r{display:flex;direction:ltr}.pg-r i{position:relative;width:.62em;height:1em;overflow:hidden;font-style:normal}.pg-r .is-sign{width:auto}.pg-r b{display:block;height:1em;line-height:1;font-weight:inherit;text-align:center}.pg-r b+b{position:absolute;inset:0 0 auto}.pg-n small{font:600 .28em/1.3 'Open Sans',Tajawal,sans-serif;white-space:nowrap}
.pg-l{border-radius:50%;object-fit:cover}b.pg-l{display:grid;place-items:center;background:var(--primary);color:var(--white);font:600 20px/1 Poppins,Tajawal,sans-serif}.pg-p{object-fit:cover}
.pg-flip{position:absolute;inset:0}.pg-flip>*{position:absolute;inset:0}.pg-flip>:last-child,.pg-flip.is-back>:first-child{opacity:0}.pg-flip.is-back>:last-child{opacity:1}
.pg-still :is(.pg,.pg *){transition:none!important}
.pg-card.cart-card{position:relative;text-align:center}.pg-card>.pg-hush{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.pg-card>.rp-say{position:relative;z-index:7;display:flex;align-items:center;justify-content:center;height:34px;margin:8px 12px 0;color:var(--primary);font:600 16px/1.2 Poppins,Tajawal,sans-serif;text-wrap:balance}.rp-say.is-long{font-size:12.5px}.rp-say.is-ready{font-size:23px}
.pg-card>.so-actions{position:relative;z-index:6;margin:6px 0 0}
.pg-bar{--control-lg:50px;height:50px;font-size:16px}.pg-card.is-got>:is(.rp-say,.so-actions){visibility:hidden}
.pg-wings{position:absolute;left:0;top:0;width:366px;visibility:hidden;pointer-events:none}
.pg-over{position:absolute;inset:0;z-index:8;pointer-events:none;overflow:hidden}
.pg-bar{position:absolute;z-index:2;display:grid;grid-template-columns:1fr 1fr;align-items:center;border-radius:99px;color:var(--primary);font:600 16px/1 Poppins,Tajawal,sans-serif;pointer-events:auto}.pg-bar::before{content:"";position:absolute;inset:0;border-radius:99px;background:var(--white);box-shadow:0 3px 14px #00000038}
.pg-bar>span{position:relative;padding:0 18px;text-align:start}.pg-bar>button{position:relative;justify-self:end;min-width:76px;height:50px;padding:0 18px;border:0;background:none;color:inherit;font:600 15px/1 'Open Sans',Tajawal,sans-serif;text-decoration:underline;text-underline-offset:4px;cursor:pointer}
.pg-bar>b{position:absolute;inset:0;z-index:1;border-radius:99px;display:grid;place-items:center;background:var(--primary);color:var(--white);font:inherit;clip-path:inset(3px calc(50% - 22px) round 99px);pointer-events:none}.pg-bar>b>*{grid-area:1/1}.pg-bar>b>span{opacity:0}
.pg-bar svg{fill:none;stroke:currentColor;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}.pg-bar b svg{width:24px;height:24px;stroke-dasharray:24 30}.pg-bar>svg{position:absolute;z-index:1;left:50%;top:50%;width:50px;height:50px;transform:translate(-50%,-50%) rotate(-90deg);stroke-width:2.5;color:var(--accent);stroke-dasharray:151 170}
.pg-mini{position:absolute;z-index:9;bottom:calc(var(--navbar-space) + 12px);inset-inline-start:10px;padding:0;border:0;background:none;cursor:pointer}.pg-mini.is-in{position:fixed;bottom:16px}.pg-mini::before{content:"";position:absolute;inset:0 -10px -10px}
.pg-say{position:absolute;bottom:4px;inset-inline-start:38px;height:36px;padding:0 16px;padding-inline-start:24px;border-radius:18px;display:flex;align-items:center;white-space:nowrap;background:var(--primary);color:var(--white);font:600 14px/1 'Open Sans',Tajawal,sans-serif;opacity:0;pointer-events:none;z-index:-1}.pg-mini.is-ready .pg-say{opacity:1;pointer-events:auto}
`;

  // ---- the orders it dresses ---------------------------------------------------------------------------------------------------------
  const orders = new Map(), app = doc.querySelector('.app') || doc.body, cart = doc.getElementById('page-cart'), inCart = () => !cart?.inert, shown = () => doc.visibilityState === 'visible';
  const card = window.SiteOrderCard, way = o => o.ready && o.body.mode === 'delivery';   // on its way: the paper stays whole
  /** What a ring shows for an order: set()'s own arguments. */
  const state = (r, before) => {
    const o = r.o; if (!o) return [r.kind];
    if (o.booked) return ['booked'];
    if (!before && (o.off || o.ready)) return [o.off ? 'off' : way(o) ? 'way' : 'ready'];
    if (!o.in) return ['busy'];
    const gone = max(0, (o.ready && before ? o.ready : Date.now()) - o.made) / MIN;
    return ['count', gone / o.in, gone < o.in ? ceil(o.in - gone) : floor(gone - o.in), o.in];
  };
  let rang = -1e9, timer = 0;
  // something over the page: a window, the receipt, or the stamp's film (its overlay is all in a shadow root)
  const film = () => { const at = doc.elementFromPoint(innerWidth / 2, innerHeight / 2); return at?.tagName === 'DIV' && at.shadowRoot; }, hidden = () => doc.querySelector('dialog[open],.cf-overlay') || film();
  /** Runs film() as soon as the guest can see e: now, or once what covers it is gone (a window can leave by a swipe, Escape or by itself). */
  const whenSeen = (e, film) => { if (!hidden() && !(performance.now() < window.SiteStage)) return film(); setTimeout(() => e.isConnected && whenSeen(e, film), 400); };

  /** Runs film() once the guest is on the cart page, its slide is over and nothing covers it. Until then it is kept, the newest one only. */
  const seen = (r, film) => { r.due = null; if (!inCart()) { r.due = film; return; } const go = () => whenSeen(r.host, () => (inCart() ? film() : seen(r, film))); window.afterSlide ? window.afterSlide(`pager-${r.o.id}`, go) : go(); };

  // the soft tick, once a second: while an order's minutes are counted, on every page of the site and past zero too (owner, Dec 22), under an item's window as well but not under the loyalty film or a receipt, for one order at most; it ends at Ready, at “استلمت” and on a cancel
  const clock = () => { const all = [...orders.values()], one = shown() && !still.matches && !all.some(r => r.o?.ready && !r.got) && !doc.querySelector('.cf-overlay') && !film() && all.find(r => r.o?.in && !r.o.off && (!r.hot || r.due) && !r.got); window.SitePaperSound?.clock(one ? one.o.made : null); };
  // the one timer, only while something that still changes is on screen
  const tick = () => {
    clearTimeout(timer); clock();
    if (!shown()) return;
    const on = [];
    if (inCart()) for (const r of orders.values()) { if (r.due) seen(r, r.due); if (r.ring && r.o && !r.hot && !r.got) { on.push([r.ring, r.o]); talk(r); r.ring.from = r.o.made; r.ring.set(...state(r)); } }
    small(); if (mini) on.push([mini.ring, mini.order.o]);
    for (const [p, o] of on) if (p.kind === 'wait' || p.kind === 'busy') p.ring.glide?.(); else p.live(o || {});
    const next = on.filter(([p]) => /wait|busy|count/.test(p.kind)).map(([p]) => p.step);
    if (next.length) timer = setTimeout(tick, min(...next));
  };
  // the one line over the button: always in the same place, its words only fade
  const talk = r => {
    const { o, host, say } = r, put = (e, v) => { if (e && e.textContent !== v) e.textContent = v; }, over = o.in ? (Date.now() - o.made) / MIN - o.in : -1;
    const now = o.got ? T.got() : card.say(o) || (navigator.onLine === false ? T.net : r.back ? T.back : o.ready ? T.ready : over > 2 ? T.late : over >= 0 ? T.soon : T.make);
    put(host.querySelector('.cart-status'), now); if (say.textContent !== now) { if (say.textContent) fade(say); put(say, now); say.classList.toggle('is-long', now.length > 46); say.classList.toggle('is-ready', !!o.ready && !o.got && !way(o)); }
  };

  // --- moving the page's sections, as the page itself moves them (its answers open and close so: site.css --faq-ease, 420 ms) ---
  const list = doc.getElementById('cart-orders');
  const zoom = () => (app.getBoundingClientRect().width / app.offsetWidth) || 1, faq = getComputedStyle(root).getPropertyValue('--faq-ease').trim(), EASE = faq && window.CSS?.supports?.('transition-timing-function', faq) ? faq : 'cubic-bezier(.65,0,.35,1)';
  const slide = (e, by) => abs(by) > 1 && move(e, [{ transform: `translateY(${round(by)}px)` }, { transform: 'none' }], 420, 0, EASE);
  const others = () => { const all = [...list.children]; for (let n = list; n && n !== cart && n.parentElement; n = n.parentElement) all.push(...n.parentElement.children); return all.filter(e => !e.contains(list)); };
  /** Where every section (and more, a list) stands now. The function it returns moves them, from there, to where they are when it is called. */
  const sections = (more = []) => {
    const all = [...others(), ...more].map(e => [e, e.getBoundingClientRect()]).filter(([, b]) => b.height), z = zoom();
    return () => all.map(([e, a]) => [e, e.isConnected && e.getBoundingClientRect(), a]).forEach(([e, b, a]) => b && b.height && slide(e, (a.top - b.top) / z));
  };
  window.SiteSections = sections;
  const show = r => { const b = r.host.getBoundingClientRect(); if (b.top < 0 || b.top + 520 * zoom() > innerHeight) r.host.scrollIntoView({ block: 'start', behavior: still.matches ? 'auto' : 'smooth' }); };

  // --- a confirmed order's card (order-ready.js writes it again when its words change, so the paper is put back each time) ---
  const dress = r => {
    style(); window.SiteReceipt?.ahead(); const { host } = r; r.ring ||= make(r.o); r.ring.word = () => card.stamp(r.o); r.say ||= el('p', 'rp-say'); r.say.setAttribute('aria-hidden', 'true'); r.ring.fill(r.o);
    host.classList.add('pg-card'); for (const e of host.querySelectorAll('.cart-card-title,.cart-status,.pay-note')) e.classList.add('pg-hush');   // all of it is on the paper; a screen reader still reads it here
    const act = host.querySelector('.so-actions'); if (host.firstChild !== r.ring.box) host.prepend(r.ring.box); if (act?.previousSibling !== r.say) act?.before(r.say); host.classList.toggle('is-got', r.got); r.ring.paint();
  };
  // an order that still waits keeps the page's plain card; its paper is made ready out of sight
  let wings;
  const sent = host => {
    if (orders.has(host) || !host.matches?.('.cart-card') || !host.querySelector('[data-sent]')) return;
    let kept = []; try { kept = [].concat(JSON.parse(localStorage.getItem(`nextap:sent:${data.publicPageSlug}`)) || []); } catch { /* none kept */ }
    const r = { host, kind: 'wait', sent: kept[[...orders.values()].filter(x => !x.o).length] }; orders.set(host, r); filmAhead(r.sent); style(); window.SiteReceipt?.ahead(); wings ||= el('div', 'pg-wings', app); r.ring = make(r.sent); wings.append(r.ring.box); r.ring.paint();
    const look = () => { r.kind = host.querySelector('[data-sent=check]') ? 'wait' : 'off'; small(); }; look(); r.watch = new MutationObserver(look); r.watch.observe(host, { childList: true });
  };
  /** Confirm gives a stamp to an order with a number (loyalty on), and its film would only then be asked for: two or three requests one after the
      other, about 2 s each on a slow phone line. They are fetched here, last in line, while the guest waits; the chest only when this stamp fills the card. */
  const filmAhead = o => {
    if (!data.loyalty || !o?.body?.phone || still.matches) return;
    let map = {}, card; try { map = JSON.parse(doc.getElementById('nextap-asset-map')?.textContent || '{}'); card = JSON.parse(localStorage.getItem(`nextap:stamps:${data.publicPageSlug}`))?.card; } catch { /* no list, no count */ }
    for (const n of ['stamps', 'stamp-card', 'stamp-sound', ...(card?.stamps + 1 >= card?.stampsNeeded ? ['last-stamp'] : [])]) { const href = map[`/profile-assets/site/${n}.js`]; if (href && !doc.head.querySelector(`link[href="${href}"]`)) doc.head.append(Object.assign(doc.createElement('link'), { rel: 'preload', as: 'script', href, fetchPriority: 'low' })); }
  };
  const scan = () => { if (!list) return; for (const host of [...list.children]) sent(host); for (const r of [...orders.values()]) if (!r.o && !r.host.isConnected) { r.watch.disconnect(); r.ring.box.remove(); r.ring.drop?.(); orders.delete(r.host); } tick(); };

  // --- the small one over the other pages ---
  let mini;
  const rank = r => !r.o ? 1e9 : r.o.ready ? -1 : r.o.in ? r.o.made + r.o.in * MIN : 1e8, nearest = () => [...orders.values()].filter(r => r.o ? !r.o.off && !r.o.got : r.kind === 'wait').sort((a, b) => rank(a) - rank(b))[0];
  const small = () => {
    const r = nearest();
    if (!r || inCart()) { mini?.box.remove(); mini = null; return; }
    if (mini && mini.order !== r && mini.order.o?.id !== r.o?.id && !mini.order.sent) { mini.box.remove(); mini = null; }
    if (!mini) {
      style(); const box = el('button', 'pg-mini text-link'), say = el('span', 'pg-say', box), p = own(look.tiny(r.o || r.sent)); box.type = 'button'; box.append(p.box); mini = { box, say, ring: p, order: r };
      box.onclick = () => { box.closest('dialog')?.close(); doc.querySelector('.tab[data-index="2"]')?.click(); };
      app.append(box); move(box, [{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], 320);
    }
    const p = mini.ring, was = p.kind, late = p.late, now = state(r).concat(0, 0, 0).slice(0, 4), ready = now[0] === 'ready'; mini.order = r; p.from = r.o?.made || 0;
    const turn = (was === 'wait' && now[0] !== 'wait') || (was === 'count' && !late && now[1] >= 1); p.set(...now); if (ready !== mini.box.classList.contains('is-ready')) { mini.box.classList.toggle('is-ready', ready); if (ready) { mini.say.textContent = T.ready; fade(mini.say); } } else if (turn) tell(was === 'wait' ? T.yes : T.soon);
    const home = ready && doc.querySelector('dialog[open]') || app; if (mini.box.parentNode !== home) { home.append(mini.box); mini.box.classList.toggle('is-in', home !== app); }   // over a window that is open there
    const words = ready ? `${T.ready}. ${T.open}` : `${T.open}${p.kind === 'count' && p.n && !p.late ? `, ${ar && p.n === 2 ? '' : `${p.n} `}${T.min(p.n)}` : ''}`; if (mini.box.getAttribute('aria-label') !== words) mini.box.setAttribute('aria-label', words);
  };
  // a few words appear beside it for a moment
  const tell = words => { if (!mini) return; const { say } = mini; say.textContent = words; say.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }], 4200); };

  // --- Ready, in the same place ---
  const open = (r, brief) => {
    const p = r.ring, after = brief ? 0 : rang + 850 - performance.now(); if (!p || !r.o || r.got || r.opened) return;
    if (after > 0) { r.hot = 3; talk(r); if (!still.matches) p.beat(); return void setTimeout(() => open(r), after); }   // the ring is heard first, with the paper trembling, then the tear
    show(r); const go = sections([r.say, r.host.querySelector('.so-actions')]), room = p.room(); r.hot = 0; r.opened = 1; p.set('ready'); p.box.style.marginTop = `${room}px`; if (!brief) go(); talk(r);
    p.free = performance.now() + p.ready(brief);
  };

  // --- "I got it": the button becomes a tick where it is, the paper is crumpled at once, the sections behind it move up ---
  const spot = e => { const a = app.getBoundingClientRect(), z = zoom(), b = e.getBoundingClientRect(); return { left: (b.left - a.left) / z, top: (b.top - a.top) / z, w: b.width / z, x: (b.left + b.width / 2 - a.left) / z, y: (b.top + b.height / 2 - a.top) / z }; };
  // its film is not wanted any more: the paper is simply there
  const settle = r => { r.hot = 0; r.ring.held = 0; r.ring.box.classList.remove('is-held'); r.ring.set(...state(r, 1)); };
  const take = r => {
    const { host, ring: p } = r, at = spot(host.querySelector('.so-actions')), low = app.clientHeight - 66; at.top = max(8, min(at.top, low - 58));   // the Undo bar stays on the screen wherever the page is scrolled
    const layer = r.layer = el('div', 'pg-over', app), bar = el('div', 'pg-bar', layer); bar.style.cssText = `left:${at.left}px;top:${at.top}px;width:${at.w}px`; r.due = null; if (r.hot === 1) settle(r);
    const done = el('span', '', bar, T.got()), undo = el('button', 'text-link', bar, T.undo), b = el('b', '', bar); done.setAttribute('role', 'status'); undo.type = 'button'; undo.onclick = () => host.querySelector('[data-got="0"]')?.click();
    if (r.held) undo.focus({ preventScroll: true });
    el('span', '', b, GOT); b.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.6 4.5L19 7.5"/></svg>'); bar.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 58 58"><circle cx="29" cy="29" r="24"/></svg>');
    move(b, [{ clipPath: 'inset(0px calc(0% + 0px) round 99px)' }, { clipPath: 'inset(3px calc(50% - 22px) round 99px)' }], 320, 0, TURN); move(b.firstChild, [{ opacity: 1 }, { opacity: 0 }], 130); move(b.lastChild, [{ strokeDashoffset: 24 }, { strokeDashoffset: 0 }], 240, 200, 'ease-out');
    move(bar.lastChild, [{ strokeDashoffset: 0, opacity: 0 }, { opacity: 1, offset: 0.06 }, { strokeDashoffset: 151, opacity: 1 }], 4500, 400, 'linear'); fade(done, 260); fade(undo, 260);
    if (!still.matches) window.SiteStage = max(window.SiteStage || 0, performance.now() + 4200);   // the stage is taken until the bin, or the broom, has left
    host.classList.add('is-got'); const away = () => { const go = sections(); host.style.display = 'none'; go(); }; const ball = spot(p.paper() || p.box); ball.y = max(150, ball.y); p.crumple(layer, { ...ball, floor: at.top > 330 ? min(low, at.top - 8) : low }, away);   // a paper scrolled away above is gathered where the eye is
  };
  const back = r => {
    const { host, layer } = r; r.layer = null; layer?.querySelector('.pg-bar')?.remove(); 
    if (!still.matches) window.SiteStage = performance.now() + 1200;   // the ball only comes back and opens
    const go = sections(); host.style.display = ''; host.classList.remove('is-got'); go(); r.ring.undo(spot(r.ring.paper() || r.ring.box), () => layer?.remove()); fade(host.querySelector('.so-actions')); if (r.o.ready && !r.opened) seen(r, () => open(r, 1));
    if (r.held) host.querySelector('[data-got="1"]')?.focus({ preventScroll: true });
  };

  const GOT = ar ? 'استلمت' : 'I got it';
  // ---- what order-ready.js calls -------------------------------------------------------------------------------------------------------
  const paint = (host, o) => {
    let r = orders.get(host);
    if (!r) {
      r = { host, o, stamp: o.stamp }; orders.set(host, r); window.SitePaperSound?.();
      // a tapped button that held the focus (a keyboard's or a screen reader's does) hands it to the one that takes its place: take, back
      host.addEventListener('click', e => { if (e.target.dataset.got) r.held = doc.activeElement !== doc.body; }, true);
      // staff just confirmed it: the paper made ready for its sent card is used here
      let ids = []; try { ids = [].concat(JSON.parse(localStorage.getItem(`nextap:sent:${data.publicPageSlug}`)) || []).map(x => x.id); } catch { /* none kept */ }
      const before = [...orders.values()].filter(x => !x.o && x.host.isConnected)[ids.indexOf(o.id)];
      if (before) { const was = before.host.getBoundingClientRect().height; queueMicrotask(() => { const b = host.getBoundingClientRect(), z = zoom(); if (b.height) for (const e of others()) if (e !== host && e.getBoundingClientRect().top > b.top) slide(e, (was - b.height) / z); }); r.ring = before.ring; r.hot = 1; r.ring.held = 1; before.watch.disconnect(); orders.delete(before.host); if (mini?.order === before) mini.order = r; }
    }
    if (r.stamp && !o.stamp) r.back = 1;   // Undo, or a cancel, took this order's stamp back
    r.stamp = o.stamp; r.o = o; const got = !!o.got, asked = got !== !!r.got; r.got = got;
    // cancelled: order-ready.js's own plain card says it, over the page
    if (o.off) { r.ring?.box.remove(); r.ring?.drop?.(); r.say?.remove(); r.ring = r.due = null; host.classList.remove('pg-card'); for (const e of host.querySelectorAll('.pg-hush')) e.classList.remove('pg-hush'); return tick(); }
    // its place is on the cart page, above "Keep this page open"
    const tip = host.previousElementSibling; if (host.parentNode !== list) list?.append(host); if (tip && !orders.has(tip) && tip.firstElementChild?.matches('.pay-note')) tip.before(host);
    dress(r); talk(r); if (r.hot === 1) { r.ring.box.classList.add('is-held'); if (!r.film) { fade(r.say, 380); fade(host.querySelector('.so-actions'), 380); } }
    if (asked) (got ? take : back)(r);
    else if (o.ready && !way(o) && !r.opened && !r.ready && !got) {
      r.ready = 1; const brief = o.shown && Date.now() - o.ready > 15e3 || still.matches; r.ring.kind || r.ring.set(...state(r, 1));
      if (r.hot !== 2) { settle(r); seen(r, () => open(r, brief)); }   // while it is still printing, it opens after that
    } else if (r.hot === 1 && !r.film) {
      // it waits a moment for the minutes (order-ready.js draws its card twice) and for the guest to be there; a stamp's film goes first
      r.film = () => { if (r.hot !== 1 || r.got || !r.ring) return; r.hot = 2; const p = r.ring; p.from = o.made; p.set(...state(r, 1)); show(r); p.box.classList.remove('is-held'); p.free = performance.now() + p.print(() => { if (r.hot === 2) r.hot = 0; if (r.o.ready && !r.opened && !r.got) open(r); else tick(); }); window.SiteStage = p.free; };   // the stage is taken until the print is over
      setTimeout(() => seen(r, r.film), o.stamp ? 1200 : 60);
    }
    tick();
  };
  const over = host => {
    const r = orders.get(host); if (!r) return; orders.delete(host); setTimeout(() => r.ring?.drop?.(), 600);
    if (r.layer) { const { layer } = r, a = still.matches ? null : layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' }); a ? a.onfinish = () => layer.remove() : layer.remove(); }
    if (host.style.display !== 'none' && list?.contains(host)) { const go = sections(); queueMicrotask(go); } tick();
  };
  // rings with each tune, and plays it (true): the marimba, once it is worked out; until then order-ready.js plays its own plain one
  const beat = () => { rang = performance.now(); const heard = window.SiteAudio?.state === 'running' && window.SitePaperSound?.('ring'); window.SitePaperSound?.aside(1.4); if (still.matches) return heard; for (const r of orders.values()) if (r.opened && !r.got && inCart() && r.ring && rang > r.ring.free) r.ring.free = rang + r.ring.beat(); if (mini) move(mini.box, [0, 5, -5, 4, -3, 0].map(v => ({ transform: `rotate(${v}deg)` })), 620, 0, 'ease-in-out'); return heard; };
  window.SitePagerShow = (host, o) => { try { if (!host) return beat(); else if (o) paint(host, o); else over(host); } catch (e) { if (host) { host.classList.remove('pg-card', 'is-got'); host.style.display = ''; for (const x of host.querySelectorAll('.pg-hush')) x.classList.remove('pg-hush'); } setTimeout(() => { throw e; }); } };

  // --- the page around it ---
  if (list) new MutationObserver(scan).observe(list, { childList: true });
  // the stamp's film, or a window, opens over the page: it has sounds of its own, so these stop at once (its film is put into the body)
  new MutationObserver(() => { if (!orders.size) return; if (hidden()) for (const r of orders.values()) if (r.hot === 2) r.ring.rip?.(); clock(); }).observe(doc.body, { childList: true });
  if (cart) new MutationObserver(() => { small(); tick(); }).observe(cart, { attributes: true, attributeFilter: ['inert'] });
  doc.addEventListener('visibilitychange', () => { small(); tick(); });
  for (const type of ['online', 'offline']) addEventListener(type, () => { for (const r of orders.values()) if (r.o && r.ring && !r.got) talk(r); if (type === 'offline') tell(T.net.split('.')[0]); });
  window.SiteOrderReady?.paint?.(); scan();
})();

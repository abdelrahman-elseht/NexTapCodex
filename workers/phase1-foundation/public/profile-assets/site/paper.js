/* The receipt as the order's pager (owner, Dec 22: "the same receipt we have"). The paper, the printer, its pulls and the hand stamp are
   receipt.js's own (window.SiteReceipt.kit), written, drawn and downloaded once. This file puts the ring and the photos on that paper and
   says what happens to it: printed from the top down on Confirm, stamped with the minutes, torn across the top on Ready so the dishes rise
   out of it, crumpled at once on "I got it" (crumple.js draws the ball ahead of time). Also the small one that follows the guest to the other
   pages. Whatever is late or fails is left out: the paper is then simply there, or simply gone. */
window.PagerLook = ({ el, move, fade, photo, covered, logo, photoOf, photos, label, arc, circle, flip, T, ar, still, name, doc, TURN }) => {
  const W = 342, SEAL = 74, GAP = 30, TOP = 14, side = ar ? 1 : -1;
  const kitOf = () => window.SiteReceipt?.kit;
  // the receipt's own lines, kept with the order when it was sent (o.bill); without them, what the order itself says
  const billOf = o => { const b = o.body || {}, items = b.items || []; return { shop: name, when: '', logo: doc.querySelector('img.site-hero-logo')?.src, line: '', items: items.map(i => ({ qty: i.quantity, name: i.name, amt: '' })), sums: [], totalLabel: T.items, total: items.reduce((n, i) => n + i.quantity, 0), ...o.bill, big: label(o), text: '', onCode: 0,
    middle: '<div class="rp-mid"><div class="rp-ring"><div class="pg-flip rp-coin"><div></div><div></div></div></div><div class="rp-seal"><canvas></canvas><div class="pg-n"></div></div></div>' }; };
  /** An uneven torn edge from (0, at) to (long, at), as x,y pairs in px. */
  const jag = (long, at, big = 1) => { let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, out = []; for (let i = 0; i <= long; i += (6 + rnd() * 7) * big) out.push([i, at + ((rnd() - 0.5) * 8 + 5 * Math.sin(i / 37 / big)) * big]); out.push([long, at]); return out; };
  const px = v => `${v.toFixed(1)}px`, poly = list => `polygon(${list.map(p => p.map(px).join(' ')).join(',')})`;
  // the pale fibres along a tear
  const fibre = (to, list) => to.insertAdjacentHTML('beforeend', `<svg class="rp-fibre" aria-hidden="true"><path d="M${SiteEscape.html(list.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L'))}"/></svg>`);
  // where each dish stands above the tear: [across, up, turn]; one row, or two for a big order. Six cards at most, the last one says how many more
  const FAN = [[], [[0, 128, -3]], [[-74, 126, -6], [74, 130, 5]], [[-104, 118, -8], [104, 120, 7], [0, 132, 0]], [[-62, 176, -5], [62, 180, 4], [-72, 86, -3], [72, 84, 5]], [[-62, 178, -4], [62, 176, 5], [-108, 82, -7], [108, 84, 6], [0, 90, 1]], [[-106, 172, -7], [106, 174, 6], [0, 182, 1], [-108, 82, -5], [108, 84, 7], [0, 90, -2]]], SIZE = [0, 176, 164, 142, 134, 124, 122];

  // A card with its photo, not seen until the phone has it. A photo that cannot be had takes its card away (gone: lay the others out
  // again); the last card left shows the café's logo, as an order with no photos does.
  const dish = (cls, up, src, gone) => {
    const t = el('span', cls, up); if (!src) logo(t); else {
      t.style.visibility = 'hidden'; el('i', '', t);
      photo(src, t).then(ok => {
        if (!ok) { if (up.children[1]) return t.remove(), gone(); t.prepend(logo(t)); }
        t.style.visibility = '';
      });
    }
    return t;
  };

  const make = () => {
    const box = el('div', 'rp'), win = el('div', 'rp-win', box);
    let list = [], turn = 0, at = 0, turnable = false, asking, tries = 0, paper, coin, seal, strip, cut = 0, gone, owed, rise = [], items = [];
    const q = s => box.querySelector(s), balls = {};
    // the lines that have a photo; an order with none at all stands as the café's logo
    const dishes = () => { const some = items.filter(photoOf); return some[0] ? some : items; };
    let held; const ball = key => balls[key] ||= SiteBall({ logo: () => q('img.cf-logo'), sheet: win, draw: () => p.picture(key === 'torn' && cut), hide: on => { win.classList.toggle('is-gone', on); if (!on && p.open) p.ready(1); } });   // whole again: the dishes rise out of it
    // the photo for the side that can't be seen, made ready long before it is turned up; one that can't be had is passed over
    const ready = side => { if (asking || !list[1]) return; asking = 1; const next = (turn + 1 + tries) % list.length; photo(list[next], side).then(ok => { asking = 0; if (ok) { at = next; tries = 0; turnable = true; } else tries = (tries + 1) % list.length; }); };
    const p = {
      box, dial: el('div', 'pg-n'), ring: { at() {}, paint() {}, flow() {}, calm() {}, steps: 60 }, lift: 0,
      paper: () => paper,
      fill: from => {
        const K = kitOf(); if (!from || !K) return;
        // drawn while the order waited, and a gift on it was lost since: only its money is written again
        if (paper) {
          if (from.owed === owed) return;
          const now = el('div'); owed = from.owed; now.innerHTML = K.bill(billOf(from));
          for (const s of ['.cf-sums', '.cf-total']) { const e = now.querySelector(s); if (e) q(s)?.replaceWith(e); }
          q('.cf-grain').style.height = '100%';   // a row more: the grain goes as far
          for (const k in balls) { balls[k]?.drop(); balls[k] = null; }
          return p.bake();
        }
        owed = from.owed; K.dress(); win.innerHTML = K.bill(billOf(from)); paper = q('.cf-paper'); q('.cf-content').removeAttribute('tabindex'); list = photos(from); items = from.body?.items || [];
        const [there, back, len] = circle(95); p.ring = arc(q('.rp-ring'), there, back, len); coin = q('.rp-coin'); seal = q('.rp-seal'); p.dial = q('.pg-n');
        const [a, b] = coin.children; logo(a); logo(b); const face = a.firstChild; if (list[0]) { face.style.visibility = 'hidden'; photo(list[0], a).then(() => { face.style.visibility = ''; list.length < 2 ? turnable = true : ready(b); }); }
        p.renew?.(); p.paint();
      },
      // the paper's folds and the stamp's ink, once their pictures are worked out (receipt.js draws them while the page is idle)
      paint: () => {
        const K = kitOf(); if (!paper || p.inked || !box.isConnected) return; if (!K.sheet) return void setTimeout(p.paint, 150);
        const h = q('.cf-content').offsetHeight; p.inked = 1; if (h) { const [a, b] = win.querySelectorAll('.cf-grain'); K.paintPaper(a, W, h); K.paintPaper(b, W, q('.cf-foot').offsetHeight, 130); }
        p.ink(p.word?.() || (p.kind === 'ready' ? T.done : p.kind === 'busy' ? T.ok : '')); tears(); p.bake();
      },
      // no minutes for this order: the stamp says it is confirmed
      ink: word => kitOf()?.paintInk(seal.firstChild, 'sent', word || '', box, word ? 20 : GAP),
      rest: kind => { p.ink(p.word?.() || (kind === 'ready' ? T.done : T.ok)); if (kind !== 'ready') p.ring.rest(kind); },   // Ready: the ring stays as it is, and the stamp says so
      /** Turns the photo in the ring over to the next one. With one photo its other side is the café's logo. */
      alive: () => {
        if (!turnable) { if (list[1] && coin) ready(coin.children[+!coin.classList.contains('is-back')]); return 0; }   // the next photo isn't there yet: this one stays, and it turns later
        const back = !coin.classList.contains('is-back'); turn = at; flip(coin, back, 700); if (list.length > 2) { turnable = false; setTimeout(() => ready(coin.children[+!back]), 800); } return 750;
      },
      /** The printer comes down from above and the paper out of it, from the top down, in the receipt's own pulls; it goes back up, and the hand stamp puts the minutes on. */
      print: done => {
        const K = kitOf(), over = () => { p.held = 0; box.classList.remove('is-bare', 'is-printing'); box.querySelectorAll('.rp-printer,.rp-sky').forEach(e => e.remove()); p.bake(); done(); };
        p.held = 1; if (still.matches || !paper || !K) return over(); box.classList.add('is-bare', 'is-printing');
        p.rip = window.SitePaperSound?.('print');
        try {
          const { play } = K.player(), printer = el('div', 'rp-printer', box); printer.innerHTML = K.FACE.replace(/id="cf-([ls])"/g, 'id="rp-$1"').replace(/#cf-([ls])/g, '#rp-$1').replace('<path fill="url(#rp-s)"', '<path transform="translate(0 78)" fill="url(#rp-s)"');   // the same printer, its cutter below
          play(printer, [{ transform: 'translateY(-170px)', easing: 'cubic-bezier(.2,.9,.3,1)' }, { transform: 'none', offset: 0.2 }, ...Array.from({ length: 15 }, (_, i) => ({ transform: `translateY(${i % 2 ? 0 : -0.8}px)` })), { transform: 'none' }], 1130);
          play(paper, K.feed(K.PULLS.map(([t, y]) => [t, (-y * 103).toFixed(1)]), '%'), 960, 210);
          play(printer, [{ transform: 'none' }, { transform: 'translateY(-190px)' }], 380, 1230, 'cubic-bezier(.5,0,.8,.4)');
          setTimeout(() => {
            box.classList.remove('is-printing'); const sky = el('div', 'rp-sky', win), mark = el('i', 'cf-stamp-row', sky); let x = seal.offsetWidth / 2, y = x; for (let e = seal; e && e !== win; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
            const landed = () => { box.classList.remove('is-bare'); if (p.held && !covered()) p.rip = window.SitePaperSound?.('stamp'); }; mark.style.cssText = `inset:auto;margin:0;left:${x - 50 + 12}px;top:${y - 50 + 260}px`;
            if (!K.seal) { box.classList.remove('is-bare'); fade(seal); return setTimeout(over, 450); }
            K.press(sky, s => s === '.cf-content' ? { scrollTop: 0 } : s === '.cf-window' ? paper : sky.querySelector(s), play, 780, landed); setTimeout(over, 1240 * K.PACE);
          }, 1300 * K.PACE);
        } catch { over(); }
        return 2560 * K.PACE;
      },
      // the balls, one for the whole paper and one for the torn one, worked out while nothing happens; again when the ring has clearly moved on
      bake: () => {
        if (!window.SiteBall || !cut || gone || p.held || !box.isConnected) return; const as = Math.floor(Math.min(p.k || 0, 1) * 3) + (p.open ? 'torn' : ''), next = () => ball('torn').ahead(as);
        if (p.open) { balls.full?.drop(); balls.full = null; next(); } else if (ball('full').ahead(as, next)) next();
      },
      /** The paper as it stands, drawn flat: its own grain, words, ring, photo and ink. torn: nothing above that line. */
      picture: torn => {
        const h = paper.offsetHeight, c = el('canvas'), x = c.getContext('2d'); c.width = W; c.height = h; if (torn) { x.beginPath(); for (const [a, b] of [...jag(W, torn), [W, h], [0, h]]) x.lineTo(a, b); x.clip(); }
        const spot = e => { let a = 0, b = 0, n = e; for (; n && n !== paper; n = n.offsetParent) { a += n.offsetLeft; b += n.offsetTop; } return [a, b, e.offsetWidth, e.offsetHeight]; }, ink = getComputedStyle(paper).color;
        x.fillStyle = '#faf6ec'; x.fillRect(0, 0, W, h); for (const g of paper.querySelectorAll('.cf-grain')) if (g.width) x.drawImage(g, ...spot(g));
        const round = (i, a, b, s) => { if (!i?.naturalWidth) return; const m = Math.min(i.naturalWidth, i.naturalHeight); x.save(); x.beginPath(); x.arc(a + s / 2, b + s / 2, s / 2, 0, 7); x.clip(); x.drawImage(i, (i.naturalWidth - m) / 2, (i.naturalHeight - m) / 2, m, m, a, b, s, s); x.restore(); };
        const [lx, ly, lw] = spot(q('.cf-logo')); round(q('img.cf-logo'), lx, ly, lw);
        x.textBaseline = 'middle'; for (const e of paper.querySelectorAll('.cf-merchant,.cf-meta,.cf-big,.cf-line,.cf-qty,.cf-name,.cf-amt,.cf-sub,dt,dd,.cf-sum span,.cf-sum strong')) { const s = getComputedStyle(e), [a, b, w, t] = spot(e), right = (s.direction === 'rtl') !== (s.textAlign === 'end'); x.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; x.fillStyle = s.color; x.direction = s.direction; x.textAlign = right ? 'right' : 'left'; const lines = [...e.childNodes].map(n => n.textContent.trim()).filter(Boolean); lines.forEach((l, i) => x.fillText(l, right ? a + w : a, b + t * (i + 0.5) / lines.length, w)); }
        x.fillStyle = ink; for (const e of [q('.cf-head'), q('.cf-foot')]) { const [a, b, w, t] = spot(e); x.fillRect(a, e.className === 'cf-foot' ? b : b + t - 1.5, w, 1.5); }
        const [rx, ry, rw] = spot(q('.rp-ring')), r = rw / 2; x.lineWidth = rw * 0.04; x.lineCap = 'round'; const line = (color, k) => { x.strokeStyle = color; x.beginPath(); x.arc(rx + r, ry + r, r * 0.95, -Math.PI / 2 - Math.PI * 2 * k, -Math.PI / 2 + 0.001); x.stroke(); };
        x.globalAlpha = 0.13; line(ink, 1); x.globalAlpha = 1; line(p.colour || ink, p.late ? 1 : Math.max(0.01, p.part ?? 1)); round(coin.children[+coin.classList.contains('is-back')].querySelector('img'), rx + rw * 0.11, ry + rw * 0.11, rw * 0.78);
        const [sx, sy, sw] = spot(seal); x.fillStyle = '#faf6ec'; x.beginPath(); x.arc(sx + sw / 2, sy + sw / 2, sw * 0.49, 0, 7); x.fill(); if (seal.firstChild.width) x.drawImage(seal.firstChild, sx, sy, sw, sw);
        x.fillStyle = ink; x.textAlign = 'center'; x.direction = 'ltr'; x.save(); x.translate(sx + sw / 2, sy + sw / 2); x.rotate(-Math.PI / 18); x.font = `600 ${sw * 0.3}px Poppins,sans-serif`; if (p.kind === 'count') x.fillText(p.shown || '', 0, -sw * 0.06); x.restore();
        return c;
      },
      /** "I got it": the paper is crumpled into a ball at once, on the layer over the page, and thrown away (crumple.js). then(): what is behind may move up. */
      crumple: (over, at, then) => {
        if (p.open) for (const [e] of rise) e.animate([{}, { opacity: 0, transform: 'translateY(120px) scale(.4)' }], { duration: still.matches ? 0 : 200, easing: 'ease-in', fill: 'forwards' });
        p.rip?.(); held = window.SiteBall && ball(p.open ? 'torn' : 'full'); held ? held.crumple(over, at, then) : then();
      },
      /** Taken back: the ball opens into the paper again. at: where the paper's middle is now. */
      undo: (at, end) => { held ? held.undo(at, end) : end(); if (p.open && !win.classList.contains('is-gone')) p.ready(1); setTimeout(p.bake, 1700); },
      /** The order is over: its pictures give their memory back now (a phone allows a page only so much). */
      drop: () => { gone = 1; for (const k in balls) balls[k]?.drop(); for (const c of box.querySelectorAll('canvas')) c.width = c.height = 0; },
      // rings with each tune: a small shake of the paper
      beat: () => { move(win, [0, 1, -1, 0.8, -0.7, 0.5, -0.3, 0].map(v => ({ transform: `rotate(${v}deg)` })), 620, 0, 'ease-in-out'); return 650; },
      /** How much higher the paper's place gets, for the dishes to stand in. */
      room: () => { const n = dishes().length; return n > 3 ? 116 : n ? 62 : 0; },
      /** Torn across the top, then the dishes rise. brief: the guest came back later, or took "I got it" back. The paper is in its lower place already. */
      ready: brief => {
        tears(); if (!strip) return 0; const G = p.room(), first = !p.open, soon = brief || still.matches, set = (list, back) => list.map(([e, frames, ms, delay]) => e.animate(frames, { duration: still.matches ? 0 : ms, delay: still.matches ? 0 : delay, fill: 'both' })); p.open = 1;
        box.classList.add('is-torn'); paper.style.clipPath = poly([...jag(W, cut), [W, paper.offsetHeight], [0, paper.offsetHeight]]); for (const a of rise.flatMap(([e]) => e.getAnimations?.() || [])) a.cancel();
        const at = soon ? 0 : 700; set(rise.map(([e, to], i) => [e, [{ transform: 'translate(0,60px) scale(.9)', opacity: 1, easing: 'cubic-bezier(.2,.75,.25,1)' }, { transform: `${to(-7)}`, opacity: 1, offset: 0.72, easing: 'ease-in-out' }, { transform: to(0), opacity: 1 }], soon ? 420 : 760, at + i * (soon ? 30 : 65)])); const ms = at + 760 + rise.length * 65;
        if (first) setTimeout(p.bake, ms + 150);
        if (soon) { strip.hidden = true; return 460 + rise.length * 30; }
        // the hand starts at the side one reads from: two short pulls, then it gives all the way across; the two pieces lean apart as they part
        strip.hidden = false; p.rip = window.SitePaperSound?.('tear'); const lean = (a, y = 0) => `translateY(${y}px) rotate(${(a * side).toFixed(2)}deg)`, beats = [[0.14, 0.8], [0.22, 1.1], [0.42, 3.2], [0.52, 5]], ease = i => (i % 2 ? 'ease-in' : 'ease-out');
        const pull = (k, y) => [{ transform: lean(0, y), easing: 'ease-out' }, ...beats.map(([offset, a], i) => ({ offset, transform: lean(a * k, y), easing: i === 3 ? 'cubic-bezier(.3,.1,.2,1)' : ease(i) }))];
        move(paper, [...pull(0.32, -G), { transform: lean(0) }], 1180, 0, 'linear');
        move(strip, [...pull(-1, -G), { offset: 0.8, transform: `translate(${-10 * side}px,${-G - 58}px) rotate(${-9 * side}deg)`, opacity: 1, easing: 'ease-in' }, { transform: `translate(${-26 * side}px,${-G - 120}px) rotate(${-14 * side}deg)`, opacity: 0 }], 1180, 0, 'linear').onfinish = () => { strip.hidden = true; };
        return ms;
      },
    };
    // ---- the tear and the dishes, made before they are needed ------------------------------------------------------------------------------
    const tears = () => {
      const head = paper && q('.cf-head'), h = paper?.offsetHeight; if (strip || !h) return; cut = head.offsetTop + head.offsetHeight + 7; const edge = jag(W, cut), far = `${ar ? 0 : 100}% ${cut}px`;
      win.style.setProperty('--cut', px(cut)); strip = el('div', 'cf-paper rp-strip', win); strip.style.cssText = `height:${cut + 11}px;clip-path:${poly([[0, -5], [W, -5], ...[...edge].reverse()])};transform-origin:${far}`; const inner = el('div', 'cf-content', strip), g = el('canvas', 'cf-grain', inner), from = q('.cf-grain');
      if (from.width) { g.width = from.width; g.height = Math.round((cut + 11) * 1.5); g.style.height = px(cut + 11); g.getContext('2d').drawImage(from, 0, 0); } inner.append(head.cloneNode(true)); fibre(strip, edge); strip.hidden = true;
      paper.style.transformOrigin = far; fibre(paper, edge);
      const up = el('div', 'rp-up'); up.style.top = px(cut + TOP); win.prepend(up);
      const lay = () => { const n = up.children.length, size = SIZE[n]; rise = [...up.children].map((t, at) => { const [x, y, a] = FAN[n][at]; t.style.width = t.style.height = px(size); t.style.marginLeft = px(-size / 2); return [t, d => `translate(${x}px,${-y + d}px) rotate(${a}deg)`]; }); };
      dishes().slice(0, 6).forEach((i, at) => { const t = dish('rp-t', up, photoOf(i), () => { lay(); p.open && p.ready(1); }), more = at === 5 && items.length - 5; if (more > 1 || i.quantity > 1) el('b', '', t, more > 1 ? `+${more}` : `${i.quantity}×`); });
      lay();
    };
    return p;
  };

  /** The small one over the other pages: the same torn paper with the ring on it, and the dishes being made standing behind it. */
  const tiny = o => {
    const box = el('div', 'pg-tiny'), up = el('div', 'tn-up', box), sheet = el('div', 'tn-paper', box), [there, back, len] = circle(89), at = el('div', 'tn-ring', sheet), ring = arc(at, there, back, len); sheet.style.clipPath = poly([...jag(44, 3, 0.4), [44, 44], [0, 44]]);
    const list = photos(o), count = () => { up.className = `tn-up n${up.children.length}`; }; (list[0] ? list.slice(0, 3) : ['']).forEach(src => dish('tn-t', up, src, count)); count(); const dial = el('div', 'pg-n', at); logo(at); let turn = 0;
    return { box, ring, dial, lift: 0,
      // one dish steps up a little, and goes back as the next one of the order
      alive: () => { const e = up.children[turn % up.children.length], next = list.length > 3 && list[(turn + 3) % list.length]; turn++; move(e, [{ translate: '0 0' }, { translate: '0 -6px', offset: 0.3 }, { translate: '0 -6px', offset: 0.6 }, { translate: '0 0' }], 1500, 0, 'ease-in-out'); if (next) setTimeout(() => photo(next, e), 1550); return 1600; },
      rest: kind => { box.classList.toggle('is-up', kind === 'ready'); if (kind !== 'ready') ring.rest(kind); } };
  };

  return { id: 'r', make, tiny, css: `.rp{--night:color-mix(in srgb,var(--primary) 38%,#000);--foil:color-mix(in srgb,color-mix(in srgb,var(--accent) 75%,#ffd678) 55%,#fff);--case:color-mix(in srgb,var(--foil) 40%,#fbf7ee);--line:color-mix(in srgb,var(--primary) 24%,transparent);width:366px}:is(.rp,.pg-tiny){--paper:#faf6ec}
.rp :is(p,dl,dd){margin:0}.rp :is(.cf-meta,.cf-sub,dt,.cf-sum span){color:color-mix(in srgb,var(--small-txt) 80%,#000)}[dir=rtl] .rp .cf-paper{direction:rtl}.rp .cf-paper{text-align:start;z-index:2}.rp .cf-content{overflow:visible}
.rp-win{position:relative;padding:${TOP}px 12px 0;direction:ltr}:is(.is-held .cf-paper,.pg-wings) :is(*,canvas),.rp-win.is-gone :is(*,canvas):not(.rp-up,.rp-up *){visibility:hidden!important}.is-held .cf-paper{visibility:hidden}.rp-win::before{content:"";position:absolute;inset:calc(var(--cut,80px) + 30px) 14px 2px;box-shadow:0 2px 14px #0007;opacity:0}.is-torn .rp-win:not(.is-gone)::before{opacity:1;transition:opacity .5s 1.1s}.is-printing .rp-win{clip-path:inset(${TOP}px -40px -60px)}
.rp-printer{position:absolute;left:0;top:${TOP - 78}px;z-index:6;width:366px;height:82px;border-radius:25px;background:var(--case);box-shadow:0 5px 9px -3px rgb(var(--g-base)/.55)}.rp-printer svg.cf-face{position:absolute;inset:0;top:0;overflow:visible}
.rp-mid{position:relative;height:186px;border-bottom:1px dotted var(--line)}.rp-ring{--w:8;position:absolute;top:8px;left:50%;width:156px;height:156px;margin-left:-78px}.rp-coin.pg-flip{inset:11%}.rp-coin>*{border-radius:50%;overflow:hidden;background:var(--white)}.rp-coin>*>*{width:100%;height:100%}:is(.rp,.pg-tiny) .pg-arc .h{fill:var(--paper)}
.rp-seal{position:absolute;left:50%;top:103px;width:${SEAL}px;height:${SEAL}px;margin-left:${(ar ? -56 : 56) - SEAL / 2}px;border-radius:50%;direction:ltr;background:radial-gradient(closest-side,var(--paper) 97%,#0000)}.rp-seal canvas{position:absolute;inset:0;width:100%;height:100%}.is-bare .rp-seal{visibility:hidden}
.rp .pg-n{position:absolute;inset:0;gap:2px;color:var(--primary);font-size:23px;transform:rotate(-10deg)}.rp .pg-n small{font-size:9.5px;line-height:1}
.rp-sky{position:absolute;inset:-260px -12px 0;overflow:hidden;pointer-events:none;z-index:5}.rp-sky .cf-air{inset:0 0 auto}
.rp-fibre{position:absolute;inset:0;width:100%;height:100%;overflow:visible;opacity:0;pointer-events:none}.rp-fibre path{fill:none;stroke:#fff;stroke-width:4}.is-torn .rp-fibre{opacity:1}.rp .rp-strip.cf-paper{position:absolute;inset:${TOP}px 12px auto;z-index:3}
.rp-up{position:absolute;left:50%;width:0;height:0;z-index:1;visibility:hidden}.is-torn .rp-up{visibility:visible}.rp-t{position:absolute;top:0;overflow:hidden;border:5px solid var(--white);border-radius:var(--radius-card);background:var(--secondary);box-shadow:0 3px 9px #0005}.rp-t>:is(.pg-p,.pg-l){position:absolute;inset:0;width:100%;height:100%;border-radius:0;object-fit:cover}.rp-t>b:not(.pg-l){position:absolute;inset:0 0 auto;height:52px;padding:7px 9px;background:linear-gradient(#000b,#0000);color:var(--white);font:600 19px/1 Poppins,sans-serif;text-align:right;text-shadow:0 1px 3px #000a;direction:ltr}
.pg-card.cart-card{gap:0;margin-inline:-4px;padding:0 0 4px;background:none;box-shadow:none;scroll-margin-top:12px}
.pg-tiny{--w:18;position:relative;width:56px;height:73px;color:var(--primary);direction:ltr}.pg-tiny::before{content:"";position:absolute;left:8px;right:8px;bottom:3px;height:34px;border-radius:4px;box-shadow:0 4px 10px 2px #0000004d}.tn-paper{position:absolute;left:6px;bottom:0;width:44px;height:43px;border-radius:0 0 5px 5px;background:var(--paper)}.tn-ring{position:absolute;left:4.5px;top:6px;width:35px;height:35px}.tn-ring>.pg-l{position:absolute;inset:16%;width:68%;height:68%;font-size:13px;transition:opacity .3s}.is-num[data-k=count] .tn-ring>.pg-l{opacity:0}
.tn-ring .pg-n{position:absolute;inset:0;font-size:16px}.tn-ring small{display:none}.tn-ring .is-long{font-size:12.5px}.tn-up{position:absolute;left:0;right:0;top:8px;height:46px;transition:transform .5s cubic-bezier(.2,.75,.25,1)}.tn-t{position:absolute;left:14px;top:0;width:29px;height:33px;overflow:hidden;border:2px solid var(--white);border-radius:5px;background:var(--secondary);box-shadow:0 1px 3px #0005}.tn-t>*{width:100%;height:100%;border-radius:0;object-fit:cover;font-size:13px}
.n2 .tn-t:first-child{left:3px;top:3px;transform:rotate(-9deg)}.n2 .tn-t+.tn-t{left:25px;transform:rotate(8deg)}.n3 .tn-t:first-child{left:-1px;top:7px;transform:rotate(-13deg)}.n3 .tn-t:nth-child(2){left:28px;top:6px;transform:rotate(12deg)}.is-up .tn-up{transform:translateY(-8px)}` };
};

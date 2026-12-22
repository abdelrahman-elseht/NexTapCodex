// The receipt's way out (window.SiteReceiptAway): however it is closed, its paper crumples into a ball and is thrown into a small bin that rushes in from the side.
// receipt.js calls it, and works without it: then the receipt simply closes. The ball, the bin and their film are crumple.js (window.SiteBall)
// and the sounds paper-sound.js, the same ones the order pager uses; this file only draws the receipt's paper for them and clears the
// receipt from the page. The page behind is free from the tap on: nothing here can be touched.
(() => {
  const { min } = Math;

  /** The paper as it stands, drawn flat: its grain, the words in view, the lines and the ink. */
  const picture = paper => {
    const c = document.createElement('canvas'), x = c.getContext('2d'), W = paper.offsetWidth, h = paper.offsetHeight, q = s => paper.querySelector(s);
    const body = q('.cf-content'), foot = q('.cf-foot'), down = body.scrollTop, room = body.offsetHeight, [grain, end] = paper.querySelectorAll('.cf-grain');
    const spot = e => { let a = 0, b = 0, n = e; for (; n && n !== paper; n = n.offsetParent) { a += n.offsetLeft; b += n.offsetTop; } return [a, b - (body.contains(e) ? down : 0), e.offsetWidth, e.offsetHeight]; };
    const ink = getComputedStyle(paper).color; c.width = W; c.height = h; x.fillStyle = '#faf6ec'; x.fillRect(0, 0, W, h); x.textBaseline = 'middle';
    // words as the page breaks them: each piece of text starts a line of its own, and goes on under it when it is too long
    const words = e => {
      const [a, b, w, t] = spot(e); if (b > h || b + t < 0) return; const s = getComputedStyle(e), right = (s.direction === 'rtl') !== (s.textAlign === 'end'), lines = [];
      x.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; x.fillStyle = s.color; x.direction = s.direction; x.textAlign = s.textAlign === 'center' ? 'center' : right ? 'right' : 'left';
      const one = t < 1.8 * (parseFloat(s.lineHeight) || 20);
      for (const n of e.matches('.cf-steps') ? [e] : e.childNodes) { let line = ''; for (const word of n.textContent.trim().split(/\s+/)) { const more = line ? `${line} ${word}` : word; if (line && !one && x.measureText(more).width > w + 1) { lines.push(line); line = word; } else line = more; } if (line) lines.push(line); }
      lines.forEach((l, i) => x.fillText(l, x.textAlign === 'center' ? a + w / 2 : right ? a + w : a, b + t * (i + 0.5) / lines.length));
    };
    const part = (from, to, g, at) => { x.save(); x.beginPath(); x.rect(0, from, W, to); x.clip(); if (g.width) x.drawImage(g, 0, at, W, g.offsetHeight); };
    part(0, room, grain, -down);
    for (const e of body.querySelectorAll('.cf-merchant,.cf-meta,.cf-big,.cf-line,.cf-qty,.cf-name,.cf-amt,.cf-sub,dt,dd,.cf-steps')) words(e);
    const [lx, ly, lw] = spot(q('.cf-logo')), logo = q('img.cf-logo'), r = lw / 2;
    x.fillStyle = ink; const [ha, hb, hw, ht] = spot(q('.cf-head')); x.fillRect(ha, hb + ht - 1.5, hw, 1.5);
    x.globalAlpha = 0.24; for (const e of body.querySelectorAll('.cf-yours,.cf-item')) { const [a, b, w, t] = spot(e); x.fillRect(a, b + t - 1, w, 1); } x.globalAlpha = 1;
    x.beginPath(); x.arc(lx + r, ly + r, r, 0, 7); x.clip(); x.fillRect(lx, ly, lw, lw); if (logo?.naturalWidth && own(logo)) { const m = min(logo.naturalWidth, logo.naturalHeight); x.drawImage(logo, (logo.naturalWidth - m) / 2, (logo.naturalHeight - m) / 2, m, m, lx, ly, lw, lw); }
    x.restore();
    const mark = q('.cf-stamp-row'), stamp = mark.querySelector('canvas'), [mx, my, mw] = spot(mark);
    part(0, room, grain, h); if (stamp.width) { x.globalCompositeOperation = 'multiply'; x.drawImage(stamp, mx, my, mw, mw); } x.restore();
    const [, fb, , ft] = spot(foot); part(fb, ft, end, fb); x.fillStyle = ink; x.fillRect(0, fb, W, 1.5); for (const e of foot.querySelectorAll('.cf-sum span,.cf-sum strong')) words(e);
    const code = q('.nx-code'); if (code) { const [a, b, w, t] = spot(code); x.fillStyle = ink; x.beginPath(); x.arc(a + t / 2, b + t / 2, t / 2, 1.57, 4.72); x.arc(a + w - t / 2, b + t / 2, t / 2, -1.57, 1.58); x.fill(); words(code.querySelector('span')); }
    x.restore(); return c;
  };
  // a picture from another address can be shown but not read back, and would spoil the whole sheet: then only its round is drawn
  const own = i => { try { const x = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d'); x.drawImage(i, 0, 0, 1, 1); x.getImageData(0, 0, 1, 1); return true; } catch { return false; } };

  /** For one open receipt. ready(): its ball is worked out while the receipt is only being read, again when its stamp has changed. go(): off the page; true if it sees to all of it. */
  window.SiteReceiptAway = host => {
    let made, there; const paper = host.querySelector('.cf-paper'), word = () => host.querySelector('.cf-stamp').textContent;
    const ball = () => made ||= window.SiteBall?.({ sheet: paper, draw: () => picture(paper), hide: on => { paper.style.visibility = on ? 'hidden' : ''; }, logo: () => host.querySelector('img.cf-logo') });
    const ready = () => { const as = word(); ball()?.ahead(as, () => { there = as; }); };
    return {
      ready,
      go: () => {
        if (!ball() || !host.isConnected) return false;
        // the stage is taken until the bin has left: the order pager prints, and the stamp's film starts, only then
        window.SiteStage = performance.now() + 7000;
        let x = paper.offsetWidth / 2, y = paper.offsetHeight / 2 - host.scrollTop; for (let n = paper; n && n !== host; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
        const over = document.createElement('div'); over.setAttribute('aria-hidden', 'true');
        over.style.cssText = 'position:absolute;inset:0;z-index:60;overflow:hidden;pointer-events:none;--g-base:0 0 0'; host.after(over);
        // from here on it is no receipt any more, for the page's other files either: no dialog, no link, no countdown
        host.className = 'cf-overlay-off'; host.style.pointerEvents = 'none'; host.setAttribute('aria-hidden', 'true'); for (const k of ['role', 'aria-modal', 'aria-label', 'tabindex']) host.removeAttribute(k);
        host.querySelector('[data-cf-count]')?.removeAttribute('data-cf-count');
        for (const e of host.querySelectorAll('.cf-actions>*')) { const d = document.createElement('div'); d.className = e.className; d.append(...e.childNodes); e.replaceWith(d); }
        const out = (e, ms) => e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' });
        // the receipt itself is gone soon after the tap, the layer over the page once the bin has left (or after 7 s, whatever happens to the film)
        const clean = () => { host.querySelectorAll('canvas').forEach(c => { c.width = 0; }); host.remove(); };
        const end = () => { clearTimeout(late); clean(); over.remove(); made.drop(); window.SiteStage = 0; }, late = setTimeout(end, 7000);
        // the dark goes while the paper is gathered up; the bin stands where the page's own bar at the bottom begins
        const play = () => { try { made.crumple(over, { x, y, floor: over.clientHeight - 66 }, () => setTimeout(clean, 100), end); out(host, 260); } catch { end(); } };
        if (there === word()) { play(); return true; }
        // closed before the ball was ready: the message and the buttons go at the tap, the first of the work follows it. The sound is let in now, by the tap
        for (const s of ['.cf-banner', '.cf-dock']) out(host.querySelector(s), 160);
        window.SitePaperSound?.('crumple')();
        setTimeout(() => { try { ready(); } catch { /* play() says so */ } setTimeout(play); });
        return true;
      },
    };
  };
})();

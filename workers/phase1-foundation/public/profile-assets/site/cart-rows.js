/* How a line of the cart goes: the swipe that opens Delete or deletes it, and the line fading out with dust drifting off it, the order's
   sections with the last one. Loaded by cart.js once the cart is open with something in it, so a guest who only reads the menu never
   downloads it; until it is in, a line taken out simply goes. cart.js owns the cart itself: #cart-items' removeRow(row) asks for a line to go
   and calls back SiteCartRows(row, sections, done), which plays it and then runs done. */
(() => {
  if (window.SiteCartRows) return;
  const itemsEl = document.getElementById('cart-items'), reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  // plum dust drifting off a box: specks at fixed scattered spots (`seed` shifts them, box by box), one every `gap` ms.
  // They sit on the body, so they keep going after the list is rebuilt.
  const scatterDust = (el, count, seed, gap, spread, rise) => {
    const box = el.getBoundingClientRect();
    for (let p = 0; p < count; p++) {
      const dust = document.createElement('span');
      dust.className = 'cart-dust';
      dust.setAttribute('aria-hidden', 'true');
      const fx = ((p * 37 + seed * 11) % 97) / 97, fy = ((p * 71 + seed * 13) % 53) / 53;
      dust.style.left = (box.left + fx * box.width) + 'px';
      dust.style.top = (box.top + fy * box.height) + 'px';
      dust.style.animationDelay = (seed * 90 + p * gap) + 'ms';
      dust.style.setProperty('--dx', ((fx - 0.5) * spread) + 'px');
      dust.style.setProperty('--dy', (-(rise + p)) + 'px');
      dust.addEventListener('animationend', () => dust.remove());
      document.body.appendChild(dust);
    }
  };
  // Vaporize on remove: the row fades, blurs and collapses while dust drifts off it; then it is taken out.
  // Reduced motion removes at once.
  const vaporizeRow = (row, done) => {
    if (reduceMotion.matches) { done(); return; }
    let finished = false;
    const finish = () => { if (!finished) { finished = true; done(); } };
    row.style.height = `${row.offsetHeight}px`;   // a line is as tall as its words: it closes from that height (scatterDust's measuring commits it)
    scatterDust(row, 10, 0, 24, 24, 16);
    row.classList.add('is-vanishing');
    row.addEventListener('transitionend', ev => { if (ev.target === row && ev.propertyName === 'height') finish(); });
    setTimeout(finish, 800);   // fallback if the transition never fires
  };

  // Last item gone: the order sections (receive, details, note, summary) dissolve the same way, then the empty state fades in.
  const vaporizeSections = all => {
    const els = all.filter(el => !el.hidden);
    if (reduceMotion.matches || els.length === 0) return;
    els.forEach((el, s) => {
      el.classList.add('is-vanishing-block');
      if (el.offsetHeight) scatterDust(el, 8, s, 28, 28, 20);
    });
    // paintOrder (run with the last row) hides them; the class is cleared after, so a restored cart shows them normally
    setTimeout(() => els.forEach(el => el.classList.remove('is-vanishing-block')), 600);
  };

  // Swipe a line toward its end (left, or right in Arabic) and Delete shows under it; let go past half the line, a
  // hard pull, and it is deleted (owner, Dec 14). Only that way is taken here, so a pull the other way still moves the
  // pages (shell.js), unless the line is open. Android buzzes once at the point where letting go deletes.
  const SWIPE_OPEN = 84;
  let swipe = null, openRow = null, swallow = false;
  const endSign = () => (document.documentElement.dir === 'rtl' ? 1 : -1);
  const shift = (row, d, ease) => {
    row.classList.toggle('is-easing', !!ease && !reduceMotion.matches);
    row.classList.toggle('is-swiped', d > 0);
    row.style.setProperty('--swipe', endSign() * d + 'px');
    row.style.setProperty('--swipe-d', d + 'px');
  };
  const closeOpen = () => { if (openRow?.isConnected) shift(openRow, 0, true); openRow = null; };
  // a press anywhere else closes an open line; on another line that press does nothing more
  document.addEventListener('pointerdown', e => {
    swallow = false;
    if (openRow && !openRow.contains(e.target)) { swallow = itemsEl.contains(e.target); closeOpen(); }
  }, true);
  itemsEl.addEventListener('pointerdown', e => {
    const row = e.target.closest('.cart-item');
    if (!row || e.button !== 0 || row.classList.contains('is-vanishing')) return;
    swipe = { row, id: e.pointerId, x: e.clientX, y: e.clientY, from: row === openRow ? SWIPE_OPEN : 0, on: false, d: 0 };
  });
  itemsEl.addEventListener('pointermove', e => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const dx = (e.clientX - swipe.x) * endSign(), dy = e.clientY - swipe.y;
    if (!swipe.on) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { swipe = null; return; }   // a scroll
      if (Math.abs(dx) < 8) return;
      if (dx < 0 && !swipe.from) { swipe = null; return; }   // toward the other page
      swipe.on = true;
      swipe.row.setPointerCapture(e.pointerId);
    }
    e.stopPropagation();   // the pages stay put
    const row = swipe.row, width = row.offsetWidth, d = Math.max(0, Math.min(width, swipe.from + dx));
    const past = d > width / 2;
    if (past !== row.classList.contains('is-past')) { row.classList.toggle('is-past', past); if (past) navigator.vibrate?.(12); }
    swipe.d = d;
    shift(row, d, false);
  });
  const endSwipe = e => {
    if (!swipe || e.pointerId !== swipe.id) return;
    const { row, on, d } = swipe;
    swipe = null;
    if (!on) return;
    e.stopPropagation();
    swallow = true;   // the click that ends a swipe opens nothing
    row.classList.remove('is-past');
    if (d > row.offsetWidth / 2) { shift(row, row.offsetWidth, true); setTimeout(() => itemsEl.removeRow(row), reduceMotion.matches ? 0 : 180); }
    else if (d > 40) { shift(row, SWIPE_OPEN, true); openRow = row; }
    else { shift(row, 0, true); if (openRow === row) openRow = null; }
  };
  itemsEl.addEventListener('pointerup', endSwipe);
  itemsEl.addEventListener('pointercancel', endSwipe);
  // a tap on an open line closes it; its Delete deletes it
  itemsEl.addEventListener('click', e => {
    const open = !swallow && openRow && openRow.contains(e.target) && !e.target.closest('.cart-swipe-del');
    if (swallow || open) { e.stopPropagation(); e.preventDefault(); swallow = false; if (open) closeOpen(); }
  }, true);

  window.SiteCartRows = (row, sections, done) => {
    if (row === openRow) openRow = null;
    if (sections.length) vaporizeSections(sections);   // the order sections dissolve together with the last row
    vaporizeRow(row, done);
  };
})();

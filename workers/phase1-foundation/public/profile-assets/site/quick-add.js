/* Quick add (lazy: catalog.js loads it once the menu is on screen and the phone is idle, or at the first touch of a +).
   Owns what the + on a card does, and the small things around it:
   - an item with nothing to choose goes straight in: its photo flies to the cart and the + turns into the count;
   - an item with choices turns its card over, required or not. All its choices are on the back when they fit the screen, else
     the required ones; required choices alone add it with the last one, optional ones wait for Add. What is too tall for
     the screen even so scrolls on the back: the + never opens the item window by itself;
   - the count opens to − and +, and closes by itself;
   - the cart button opens to the count and the total after an add, and goes back to its shape 5 s after the last one;
   - the chosen category's list of names, and the two items a sold-out window offers instead.
   Uses catalog.js's own pieces (startChoices, renderGroups, productCard, move). Excludes the cart's lines (cart.js; a step
   is saved the way group-cart.js does it, then Cart.sync). Every motion is a browser animation of transform, opacity or
   clip-path: nothing runs between them. */
globalThis.SiteQuick = (() => {
  const t = SiteCopy.t, esc = SiteEscape.html;
  const app = document.querySelector('.app'), cartTab = document.querySelector('.tab[data-index="2"]');
  const zoom = () => Number(app.dataset.scale) || 1;
  const money = (n) => `${n.toFixed(2)} <span class="cur">${esc(CURRENCY)}</span>`;
  const flow = (n) => `<flow-number value="${esc(n)}"></flow-number>`;   // a number that goes up or down rolls (flow-number.js)
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const MINUS = icon('M5.500 12h13'), CROSS = icon('M6 6l12 12M18 6L6 18'), CART = icon('M3 4h2l2.200 11.200a2 2 0 0 0 2 1.600h8.700a2 2 0 0 0 1.900-1.400L22 8H6M10 20v.010M18 20v.010');
  const PEOPLE = icon('M9 11.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400M3.500 19c0-3 2.500-5.200 5.500-5.200s5.500 2.200 5.500 5.200M16 14c2.600.200 4.500 2.200 4.500 4.800M17 11.500a2.500 2.500 0 1 0 0-5');
  // the side a pill opens from is its end edge, where the + or the cart stands
  const shut = (px) => `inset(0 ${RTL > 0 ? 0 : `calc(100% - ${px}px)`} 0 ${RTL > 0 ? `calc(100% - ${px}px)` : 0} round 99px)`;
  const OPEN = 'inset(0 0 0 0 round 99px)';

  /* ---------- The cart button opens to the total ---------- */
  const pill = document.createElement('div');
  pill.className = 'cart-total';
  pill.setAttribute('role', 'status');
  pill.hidden = true;
  pill.innerHTML = `<b>${flow(0)}</b><i></i><span>${flow(0)} <span class="cur">${esc(CURRENCY)}</span></span>`;
  const [pillCount, pillIcon, pillSum] = pill.children;
  pillSum.firstChild.format = NF_MONEY;
  document.querySelector('.tabbar')?.append(pill);
  // the tabs' order never mirrors, so the cart is on the right on Arabic pages too
  const PILL_SHUT = 'inset(0 0 0 calc(100% - 46px) round 99px)';
  let pillTimer = 0;
  function closeTotal() {
    clearTimeout(pillTimer);
    if (pill.hidden || pill.closing) return;
    pill.closing = move(pill, { clipPath: [OPEN, PILL_SHUT], opacity: [1, 1, 0] }, 300, GLIDE);
    pill.closing.onfinish = () => { pill.closing.cancel(); pill.closing = null; pill.hidden = true; };
  }
  function total() {
    const count = Number(document.querySelector('#cart-badge flow-number')?.getAttribute('value')) || 0;
    const sum = Number(document.querySelector('#page-cart .cart-sum-total flow-number')?.getAttribute('value')) || 0;
    if (!count || cartTab?.hasAttribute('aria-current')) return closeTotal();
    let friends = false;
    try { friends = Boolean(localStorage.getItem(`nextap:group:${RAW.catalog.pageId}`)); } catch { /* storage is optional */ }
    pillIcon.innerHTML = friends ? PEOPLE : CART;
    pill.setAttribute('aria-label', `${count}, ${fmtPrice(sum)}`);
    const roll = () => { pillCount.firstChild.setAttribute('value', count); pillSum.firstChild.setAttribute('value', sum); };
    const fresh = pill.hidden || pill.closing;
    if (pill.closing) { pill.closing.onfinish = null; pill.closing.cancel(); pill.closing = null; }
    pill.hidden = false;
    if (fresh) { move(pill, { clipPath: [PILL_SHUT, OPEN] }, 420, LAND, { fill: 'none' }); setTimeout(roll, 160); }   // opens on the last total, which then rolls
    else roll();
    clearTimeout(pillTimer);
    pillTimer = setTimeout(closeTotal, 5000);
  }
  if (cartTab) new MutationObserver(() => { if (cartTab.hasAttribute('aria-current')) closeTotal(); }).observe(cartTab, { attributeFilter: ['aria-current'] });

  /* ---------- Into the cart ---------- */
  // the card's photo flies to the cart button, shrinking on the way; then the item is in, and the + is its count
  function drop(p, card, chosen) {
    const land = () => {
      window.siteTap();
      window.Cart.add(lineFor(p, chosen), 1);
      paintCounts();
      total();
      const add = card.querySelector('.product-add');
      if (add) move(add, { scale: [1.5, 1] }, 420, 'cubic-bezier(.34,1.56,.64,1)', { fill: 'none' });
      const badge = document.querySelector('.cart-badge');
      badge.classList.remove('is-pop'); void badge.offsetWidth; badge.classList.add('is-pop');
    };
    const img = card.querySelector('.product-photo'), to = cartTab?.getBoundingClientRect();
    if (!img?.currentSrc || !to?.width || reduceMotion.matches) return Promise.resolve(land());
    const from = card.getBoundingClientRect(), z = zoom(), ghost = document.createElement('div');
    ghost.className = 'card-fly';
    ghost.style.cssText = `left:${from.left / z}px;top:${from.top / z}px;width:${from.width / z}px;height:${from.height / z}px`;
    ghost.style.backgroundImage = `url("${img.currentSrc}")`;
    const x = (to.left + to.width / 2 - from.left - from.width / 2) / z, y = (to.top + to.height / 2 - from.top - from.height / 2) / z;
    (card.closest('dialog') || app).append(ghost);
    return move(ghost, { transform: ['none', `translate(${x * 0.5}px, ${y * 0.5 - 48}px) scale(.5)`, `translate(${x}px, ${y}px) scale(.11)`], opacity: [1, 1, 0.6] }, 620, 'cubic-bezier(.4,0,.2,1)').finished.then(() => { ghost.remove(); land(); }, () => {});
  }

  // − and + on the count: the last kind of this item that went in goes up or down by one
  function step(p, by) {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(CART_KEY)); } catch { return; }
    const at = saved ? saved.lines.map((line) => line.productId).lastIndexOf(p.id) : -1;
    if (at < 0) return;
    const line = saved.lines[at];
    line.quantity = Math.min(99, line.quantity + by);
    if (line.quantity < 1) saved.lines.splice(at, 1);
    localStorage.setItem(CART_KEY, JSON.stringify({ ...saved, updatedAt: Date.now() }));
    window.Cart.sync();
  }
  function stepper(p, card) {
    document.querySelector('.count-steps')?.remove();
    const steps = document.createElement('div');
    steps.className = 'count-steps';
    steps.innerHTML = `<button class="text-link" type="button" aria-label="${esc(t('Decrease quantity'))}">${MINUS}</button><b>${flow(countOf(p))}</b><button class="text-link" type="button" aria-label="${esc(t('Increase quantity'))}">${PLUS}</button>`;
    const [less, count, more] = steps.children;
    let timer = 0;
    const close = () => { if (steps.isConnected) move(steps, { clipPath: [OPEN, shut(48)] }, 220, GLIDE).onfinish = () => steps.remove(); };
    const wait = () => { clearTimeout(timer); timer = setTimeout(close, 2600); };
    const press = (by) => {
      step(p, by);
      window.siteTap();
      paintCounts();
      total();
      const n = countOf(p);
      if (!n) { clearTimeout(timer); return steps.remove(); }
      count.firstChild.setAttribute('value', n);
      wait();
    };
    less.onclick = () => press(-1);
    more.onclick = () => press(1);
    card.append(steps);
    move(steps, { clipPath: [shut(48), OPEN] }, 300, LAND, { fill: 'none' });
    wait();
  }

  /* ---------- The card turns over ---------- */
  // The front is a copy of the card itself and keeps its size, shape and crop: it only travels and turns. The back takes the
  // card's height at the half turn, when neither side shows, and grows from there. One easing, so the two halves meet.
  const box = document.createElement('dialog');
  box.className = 'card-turn';
  box.innerHTML = `<div class="ct-dim"></div><div class="ct-box"><div class="ct-front" inert></div><div class="ct-back"><div class="ct-head"><b dir="auto"></b><span class="ct-price">${flow(0)} <span class="cur">${esc(CURRENCY)}</span></span><button type="button" class="ct-close text-link" aria-label="${esc(t('Close'))}">${CROSS}</button></div><div class="ct-groups"></div><div class="ct-foot"><button type="button" class="ct-more text-link">${esc(t('All details'))}${icon('M9 6l6 6-6 6')}</button><span>${esc(t('Goes to your cart after the last choice.'))}</span><button type="button" class="ct-add"><b>${esc(t('Add'))}</b></button></div></div></div>`;
  app.append(box);
  const [dim, frame] = box.children, [front, back] = frame.children;
  const [head, host, foot] = back.children, [title, price, cross] = head.children, [more, hint, addIt] = foot.children;
  const priceFlow = price.firstChild;
  priceFlow.format = NF_MONEY;
  let open = null;   // the card that is turned: { p, card, runs, go, timer }
  const tall = (on) => { host.classList.toggle('is-tall', on); host.style.maxHeight = ''; };
  const turning = (on) => box.classList.toggle('is-turning', on);
  const priceNow = () => priceFlow.setAttribute('value', Math.round((current.price + optionDelta()) * 100) / 100);

  // What the back holds. All of the item's choices where they fit the screen; else only the required ones, and the rest is one
  // press away in the window. With optional choices on it the guest says when it is done (Add); without, the last choice adds.
  function fill(p, groups, room) {
    const built = builtGroups.get(p), asks = groups.some((group) => !group.required);
    host.replaceChildren(...groups.map((group) => built[p.options.indexOf(group)]));
    addIt.hidden = !asks;
    hint.hidden = asks;
    (asks ? addIt : head).insertBefore(price, asks ? null : cross);
    return groups.length && back.offsetHeight <= room;
  }
  function copyCard(card) {
    const copy = card.cloneNode(true), look = getComputedStyle(card), img = card.querySelector('.product-photo'), add = copy.querySelector('.product-add');
    copy.style.cssText = `position:absolute;inset:0;width:auto;height:auto;margin:0;color:${look.color}`;
    for (const name of ['--tone', '--on', '--deep']) front.style.setProperty(name, look.getPropertyValue(name));
    front.style.background = img ? '' : 'var(--tone)';
    const face = copy.querySelector('.pc'), photo = copy.querySelector('.product-photo'), drifted = img && getComputedStyle(img).transform;
    if (img) Object.assign(photo, { decoding: 'sync' }).style.cssText += `;animation:none;transform:${drifted}`;
    if (img?.naturalWidth && !copy.querySelector('.b-combo')) {
      // photo and shade painted as the copy's own background, in the same place: a rounded clip around moving layers is redrawn on
      // every frame of a turn in Safari (a ribbon needs the clip, so its card keeps it)
      const w = img.offsetWidth, h = img.offsetHeight, k = Math.max(w / img.naturalWidth, h / img.naturalHeight), sw = img.naturalWidth * k, sh = img.naturalHeight * k;
      face.style.cssText = `overflow:visible;background:linear-gradient(transparent, rgb(var(--tint-deep) / .74) 44%, var(--deep) 88%) 0 100% / 100% 66% no-repeat, url("${img.currentSrc}") ${(w - sw) / 2}px ${img.offsetTop + new DOMMatrix(drifted).m42 + (h - sh) / 2}px / ${sw}px ${sh}px no-repeat, var(--deep)`;
      photo.remove();
      copy.querySelector('.pc-shade').remove();
    }
    const button = getComputedStyle(card.querySelector('.product-add'));
    Object.assign(add.style, { background: button.backgroundColor, color: button.color, boxShadow: button.boxShadow });
    front.replaceChildren(copy);
    return add;
  }

  function turnCard(p, card) {
    startChoices(p);
    title.textContent = p.name;
    box.setAttribute('aria-label', p.name);
    const add = copyCard(card);
    box.showModal();
    const H = box.clientHeight, must = p.options.filter((group) => group.required);
    tall(false);
    if (!fill(p, p.options, H - 48) && !fill(p, must, H - 48)) {
      if (!must.length) fill(p, p.options, 0);
      tall(true);
      host.style.maxHeight = `${H - 48 - back.offsetHeight + host.offsetHeight}px`;
      host.scrollTop = 0;
    }
    priceNow();
    // one read of the page: the card, the back's own height, the screen
    const z = zoom(), a = card.getBoundingClientRect(), left = app.getBoundingClientRect().left, h = back.offsetHeight, w = a.width / z, high = a.height / z;
    const middle = a.top / z + high / 2, y = h > H - 184 ? (H - h) / 2 : Math.max(80, Math.min(H - 104 - h, middle - h / 2));
    frame.style.height = `${h}px`;
    front.style.cssText += `;left:${(358 - w) / 2}px;top:${(h - high) / 2}px;width:${w}px;height:${high}px`;
    frame.style.transform = `translate3d(16px,${y}px,0)`;
    card.style.visibility = 'hidden';
    turning(true);
    // each side turns by itself (no shared 3D space, which Safari draws anew on every frame), the back half a turn behind
    const side = (deg, k = 1) => `perspective(1400px) rotateY(${deg}deg) scale(${k})`, half = 90 * RTL, k = high / h;
    const steps = [
      [frame, 'transform', `translate3d(${(a.left - left) / z + w / 2 - 179}px,${middle - h / 2}px,0)`, frame.style.transform],
      [front, 'transform', side(0), side(2 * half)],
      [back, 'transform', side(180, k), side(180 + half, k), side(180 + 2 * half)],
      [dim, 'opacity', 0, 1],
      [add, 'opacity', 1, 0, 0],
      [add, 'scale', 1, 0.6, 0.6],
    ];
    // back: the same steps from their end, as runs of their own (a run played in reverse kept Safari's engine drawing for good)
    const go = (back) => steps.map(([node, name, ...at]) => move(node, { [name]: back ? at.reverse() : at }, 560, GLIDE));
    const runs = go();
    open = { p, card, runs, go };
    // turned: the back lies flat, an ordinary window, until it turns back
    runs[0].onfinish = () => { if (open?.runs === runs) { runs.forEach((run) => run.cancel()); turning(false); } };
    onPick = () => {
      priceNow();
      clearTimeout(open?.timer);
      // the last mark finishes its scribble, then the card turns back and its item goes in
      if (open && addIt.hidden && !missingChoice()) open.timer = setTimeout(put, 720);
    };
  }
  function put() {
    if (!open) return;
    if (askMissing()) return host.querySelector('.is-missing')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const { p, card } = open, chosen = selectedOptions();
    turnBack(() => drop(p, card, chosen));
  }
  function turnBack(then) {
    const was = open;
    if (!was) return;
    open = null;
    onPick = null;
    clearTimeout(was.timer);
    turning(true);
    const at = was.runs[0].currentTime, runs = was.go(true);
    if (at !== null) runs.forEach((run) => { run.currentTime = 560 - at; });   // turned back half way: from there
    was.runs.forEach((run) => run.cancel());
    was.runs = runs;
    was.runs[0].finished.then(() => { was.then = then; tidy(was); box.close(); }, () => {});
  }
  function tidy(was) {
    was.runs.forEach((run) => run.cancel());
    was.card.style.visibility = '';
    turning(false);
    front.replaceChildren();
    was.then?.();
    was.then = null;
  }
  box.addEventListener('close', () => { if (open) { const was = open; open = null; clearTimeout(was.timer); tidy(was); } });   // Escape closes at once
  dim.onclick = cross.onclick = () => turnBack(() => {});
  addIt.onclick = put;
  more.onclick = () => {
    const { p, card } = open || {};
    if (!p) return;
    turnBack(() => {
      opening = () => { onPick = null; renderGroups(p); };   // the window opens on what was already picked here
      card.querySelector('.pc').click();
    });
  };

  function plus(p, card) {
    if (open) return;
    if (countOf(p)) return stepper(p, card);
    if (!p.options.length) return drop(p, card, []);
    turnCard(p, card);
  }

  /* ---------- The names of the category on screen ---------- */
  // The chosen category pressed again opens the list of its items (under All, of the categories). It grows out of the chip
  // like any window (morph-dialog.js), and a name takes the guest to its card.
  const list = document.createElement('dialog');
  list.className = 'md-dialog is-center';
  list.id = 'names-sheet';
  list.innerHTML = `<div class="md-overlay"></div><div class="md-surface pay-sheet names-sheet" data-part="surface"><button class="sheet-close" type="button" aria-label="${esc(t('Close'))}" data-md-close><span class="close-mark" aria-hidden="true"></span></button><p class="pay-title" dir="auto"></p><div class="names-list"></div></div>`;
  app.append(list);
  const chosen = () => setTimeout(() => chipButtons.forEach((chip, i) => {
    chip.toggleAttribute('data-md-trigger', i === chipIndex);
    if (i === chipIndex) chip.setAttribute('aria-controls', list.id); else chip.removeAttribute('aria-controls');
  }));
  function names() {
    const { category, label } = CHIPS[chipIndex];
    list.querySelector('.pay-title').textContent = label;
    list.setAttribute('aria-label', label);
    const row = (name, end, onPick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'name-row text-link';
      b.dataset.mdClose = '';
      b.innerHTML = `<span dir="auto">${esc(name)}</span><b>${end}</b>`;
      b.onclick = () => setTimeout(onPick, reduceMotion.matches ? 0 : 320);
      return b;
    };
    list.querySelector('.names-list').replaceChildren(...(category === null
      ? CHIPS.flatMap((c, i) => c.category === null || !listOf(i).length ? [] : [row(c.label, esc(itemsText(listOf(i).length)), () => chooseChip(i))])
      : listOf(chipIndex).map((p) => row(p.name, p.soldOut ? esc(t('Sold out')) : `${p.was ? `<s>${esc(p.was.toFixed(2))}</s>` : ''}${esc(p.price.toFixed(2))}`, () => showItem(p, (card) => card && move(card, { scale: [1, 1.06, 1] }, 520, 'ease-in-out', { fill: 'none' }))))));
  }
  chosen();

  /* ---------- A sold-out window offers two like it ---------- */
  const instead = document.createElement('div');
  instead.className = 'sheet-near';
  instead.hidden = true;
  optionsHost.before(instead);
  function near(p) {
    sheetBox.classList.toggle('is-sold-out', Boolean(p.soldOut));
    instead.hidden = !p.soldOut;
    if (!p.soldOut) return;
    const like = inSection(p.section || items[0]?.section).filter((q) => q.id !== p.id && !q.soldOut && q.photo && !globalThis.SiteMenuView?.off(q)).slice(0, 2);
    const wall = document.createElement('div');
    wall.className = 'near-row';
    wall.append(...like.map((q) => {
      const b = document.createElement('div');
      b.className = 'near-card';
      b.innerHTML = `<img src="${esc(q.photo)}" alt="" decoding="async"><b dir="auto">${esc(q.name)}</b><span>${money(q.price)}</span>`;
      pressable(b, () => { openSheet(q); sheetBox.scrollTop = 0; itemSheet._fit?.(); });
      return b;
    }));
    instead.replaceChildren(Object.assign(document.createElement('p'), { className: 'near-word', textContent: t('Sold out') }), ...(like.length ? [Object.assign(document.createElement('p'), { textContent: t('Not available now. Close to it:') }), wall] : []));
  }

  return { plus, total, names, chosen, near };
})();

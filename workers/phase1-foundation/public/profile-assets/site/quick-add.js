/* Quick add (lazy: catalog.js loads it once the menu is on screen and the phone is idle, or at the first touch of a +).
   Owns what the + on a card does, and the small things around it:
   - an item with nothing to choose goes straight in: its photo flies to the cart and the + turns into the count;
   - an item with up to two required groups of six choices turns its card over: the back holds only those, and the last
     choice adds it. Anything bigger opens the item window;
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
    pill.innerHTML = `<b>${count}</b>${friends ? PEOPLE : CART}<span>${money(sum)}</span>`;
    const fresh = pill.hidden || pill.closing;
    if (pill.closing) { pill.closing.onfinish = null; pill.closing.cancel(); pill.closing = null; }
    pill.hidden = false;
    if (fresh) move(pill, { clipPath: [PILL_SHUT, OPEN] }, 420, LAND, { fill: 'none' });
    else move(pill.lastElementChild, { translate: ['0 9px', '0 0'], opacity: [0.3, 1] }, 260, LAND, { fill: 'none' });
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

  // After an item with only optional choices: a pill on its card, for a moment, that opens the window on the one just added.
  function offerExtras(p, card) {
    if (!p.options.length || !card.isConnected) return;
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'add-extras', textContent: t('Add extras?') });
    b.onclick = () => {
      b.remove();
      opening = () => startChoices(p, { item: { qty: 1, options: [] }, commit: (_, line, qty) => { step(p, -1); window.Cart.add(line, qty); paintCounts(); total(); } });
      card.querySelector('.pc').click();
    };
    card.append(b);
    move(b, { translate: ['0 16px', '0 0'], opacity: [0, 1] }, 320, LAND, { fill: 'none' });
    setTimeout(() => { if (b.isConnected) move(b, { opacity: [1, 0] }, 240, 'ease-out').onfinish = () => b.remove(); }, 4000);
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
    steps.innerHTML = `<button class="text-link" type="button" aria-label="${esc(t('Decrease quantity'))}">${MINUS}</button><b aria-live="polite">${esc(countOf(p))}</b><button class="text-link" type="button" aria-label="${esc(t('Increase quantity'))}">${PLUS}</button>`;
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
      count.textContent = n;
      move(count, { scale: [1.4, 1] }, 260, LAND, { fill: 'none' });
      wait();
    };
    less.onclick = () => press(-1);
    more.onclick = () => press(1);
    card.append(steps);
    move(steps, { clipPath: [shut(48), OPEN] }, 300, LAND, { fill: 'none' });
    wait();
  }

  /* ---------- The card turns over ---------- */
  const box = document.createElement('dialog');
  box.className = 'card-turn';
  box.innerHTML = `<div class="ct-dim"></div><div class="ct-box"><div class="ct-in"><div class="ct-front"></div><div class="ct-back"><div class="ct-head"><b dir="auto"></b><span class="ct-price"></span><button type="button" class="ct-close text-link" aria-label="${esc(t('Close'))}">${CROSS}</button></div><div class="ct-groups"></div><div class="ct-foot"><button type="button" class="text-link">${esc(t('All choices'))}</button><span>${esc(t('Goes to your cart after the last choice.'))}</span></div></div></div></div>`;
  app.append(box);
  const [dim, frame] = box.children, inner = frame.firstChild, [front, back] = inner.children;
  const [title, price, cross] = back.firstChild.children, host = back.children[1];
  let open = null;   // the card that is turned: { p, card, runs, timer }
  const priceNow = () => { price.innerHTML = money(current.price + optionDelta()); };

  function turnCard(p, card) {
    startChoices(p);
    const built = builtGroups.get(p);
    host.replaceChildren(...p.options.flatMap((group, i) => group.required ? [built[i]] : []));
    title.textContent = p.name;
    box.setAttribute('aria-label', p.name);
    priceNow();
    const src = card.querySelector('.product-photo')?.currentSrc;
    front.style.backgroundImage = src ? `url("${src}")` : '';
    box.showModal();
    // one read of the page: the card, the back's own height, the screen
    const z = zoom(), a = card.getBoundingClientRect(), left = app.getBoundingClientRect().left, h = back.offsetHeight, H = box.clientHeight;
    const y = Math.max(80, Math.min(H - 104 - h, (a.top + a.height / 2) / z - h / 2));
    frame.style.height = `${h}px`;
    card.style.visibility = 'hidden';
    const runs = [
      move(frame, { transform: [`translate3d(${(a.left - left) / z}px,${a.top / z}px,0) scale(${a.width / z / 358},${a.height / z / h})`, `translate3d(16px,${y}px,0) scale(1,1)`] }, 560, GLIDE),
      move(inner, { transform: ['rotateY(0deg)', `rotateY(${180 * RTL}deg)`] }, 560, GLIDE),
      move(dim, { opacity: [0, 1] }, 560, GLIDE),
    ];
    open = { p, card, runs };
    onPick = () => {
      priceNow();
      move(price, { translate: ['0 9px', '0 0'], opacity: [0.3, 1] }, 260, LAND, { fill: 'none' });
      clearTimeout(open?.timer);
      // the last mark finishes its scribble, then the card turns back and its item goes in
      if (open && !missingChoice()) open.timer = setTimeout(() => { const chosen = selectedOptions(); turnBack(() => drop(p, card, chosen)); }, 720);
    };
  }
  function turnBack(then) {
    const was = open;
    if (!was) return;
    open = null;
    onPick = null;
    clearTimeout(was.timer);
    was.runs.forEach((run) => run.reverse());
    was.runs[0].finished.then(() => { was.then = then; tidy(was); box.close(); }, () => {});
  }
  function tidy(was) {
    was.runs.forEach((run) => run.cancel());
    was.card.style.visibility = '';
    was.then?.();
    was.then = null;
  }
  box.addEventListener('close', () => { if (open) { const was = open; open = null; clearTimeout(was.timer); tidy(was); } });   // Escape closes at once
  dim.onclick = cross.onclick = () => turnBack(() => {});
  back.lastChild.firstChild.onclick = () => {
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
    const must = p.options.filter((group) => group.required);
    if (!must.length) return drop(p, card, []).then(() => offerExtras(p, card));
    if (must.length > 2 || must.some((group) => group.choices.length > 6)) return card.querySelector('.pc').click();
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
    const like = items.filter((q) => q.section === (p.section || items[0]?.section) && q !== p && !q.soldOut && q.photo).slice(0, 2);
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

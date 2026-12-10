
  /* =========================================================
     DATA — read from the embedded site data; catalog-data.js maps it to the constants below
     ========================================================= */
  const SITE_DATA = window.SiteCatalogData.embedded();
  const CURRENCY = SITE_DATA.CURRENCY;
  const PREVIEW_COUNT = 2;   // items shown per category before "SEE MORE"
  const PRODUCTS = SITE_DATA.PRODUCTS;
  const SECTIONS = SITE_DATA.SECTIONS;   // categories with products, each with its recommendation title
  const OFFERS = SITE_DATA.OFFERS;
  OFFERS.forEach((offer) => {
    if (!offer.cartProductId) return;
    PRODUCTS.push({ id: offer.cartProductId, name: offer.title, price: offer.priceMinor / 100, desc: offer.detail,
      photo: offer.image, options: [], section: '' });
  });
  const CHIPS = SITE_DATA.CHIPS;         // category: a SECTIONS id, or null for "All"

  /* =========================================================
     COMPONENTS
     ========================================================= */
  const fmtPrice = (n) => `${n.toFixed(2)} ${CURRENCY}`;
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function offerCard(o) {
    const card = el('article', 'offer');
    card.innerHTML = `
      <img class="offer-img" src="${o.image}" alt="" loading="lazy" decoding="async">
      <div class="glass"></div>
      <div class="offer-body glass-variant">
        <div class="offer-title-row">
          <p class="offer-title type-sb">${o.title}</p>
          <p class="offer-price">${o.price}</p>
        </div>
        <div class="offer-detail-row">
          <p class="offer-detail">${o.detail}</p>
          <button class="offer-cta" type="button">${o.cta}</button>
        </div>
      </div>`;
    return card;
  }

  function productCard(p) {
    const card = el('div', 'product');
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `${p.name}, ${fmtPrice(p.price)}`);
    // morphing dialog: this card is the trigger; its photo, name and box map onto the item window
    card.setAttribute('data-md-trigger', '');
    card.setAttribute('aria-controls', 'item-sheet');
    card.dataset.part = 'surface';
    card.innerHTML = `
      ${p.photo ? `<img class="product-photo" data-part="image" src="${p.photo}" alt="" loading="lazy" decoding="async">` : '<div class="product-photo" data-part="image"></div>'}
      <div class="glass"></div>
      <div class="product-info">
        <div class="product-head">
          <p class="product-name" data-part="title">${p.name}</p>
          <p class="product-price">${fmtPrice(p.price)}</p>
        </div>
        <p class="product-desc">${p.desc}</p>
      </div>
      <button class="product-add" type="button" aria-label="${SiteCopy.t('Add {name}', { name: p.name })}">
        <img src="/profile-assets/site/assets/icon-plus.svg" alt="">
      </button>`;
    // the click fills the item window first; the morphing dialog then opens it from this card
    card.addEventListener('click', () => openSheet(p));
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.click(); } });
    return card;
  }

  // One recommendation section: header with SEE MORE, then the category's items
  function sectionView(section) {
    const products = PRODUCTS.filter((p) => p.section === section.id);
    const block = el('section', 'section');
    block.innerHTML = `
      <div class="section-inner">
        <div class="section-head">
          <h2>${section.title}</h2>
          <button class="see-more" type="button" aria-expanded="false">${SiteCopy.t('SEE MORE')}</button>
        </div>
      </div>`;
    const row = el('div', 'section-row');
    products.forEach((p) => {
      p.node = productCard(p);
      row.appendChild(p.node);
    });
    block.querySelector('.section-inner').appendChild(row);
    return { id: section.id, title: section.title, el: block, seeMore: block.querySelector('.see-more'), products };
  }

  /* =========================================================
     STATE + RENDER
     ========================================================= */
  const state = { category: null, query: '', expanded: {} };
  const sectionsEl = document.getElementById('sections');
  const emptyEl = document.getElementById('empty');
  const views = SECTIONS.map(sectionView);
  views.forEach((v) => sectionsEl.appendChild(v.el));
  sectionsEl.appendChild(document.getElementById('empty'));   // the empty message comes after the sections

  function matches(p) {
    const q = state.query;
    return !q || `${p.name} ${p.desc}`.toLowerCase().includes(q);
  }

  /* ---------- Animated show / hide ----------
     A block's height moves from one size to the next and its overflow is clipped while it moves,
     so sections and items slide in and out instead of popping. Same ease and time as the cart's details. */
  const HEIGHT_EASE = 'height 900ms cubic-bezier(0.65, 0, 0.35, 1)';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const sizeTokens = new WeakMap();

  // the height the block has with its inline size cleared (its natural size for the current classes)
  function naturalHeight(node) {
    const t = node.style.transition, h = node.style.height;
    node.style.transition = 'none';
    node.style.height = '';
    const px = node.offsetHeight;
    node.style.height = h;
    node.style.transition = t;
    return px;
  }

  // animates the height from `from` to `to` (px), then runs done
  function sizeTo(node, from, to, done) {
    const token = {};
    sizeTokens.set(node, token);
    if (reduceMotion.matches) {
      node.style.height = '';
      if (done) done();
      return;
    }
    node.style.transition = 'none';
    node.style.height = `${from}px`;
    void node.offsetHeight;                 // commit the starting height
    node.style.transition = HEIGHT_EASE;
    node.style.height = `${to}px`;
    setTimeout(() => {
      if (sizeTokens.get(node) !== token) return;   // a newer move took over
      sizeTokens.delete(node);
      node.style.transition = '';
      node.style.height = '';
      if (done) done();
    }, 920);
  }

  // stops any height move in progress and leaves the block at its plain size
  function settle(node) {
    sizeTokens.delete(node);
    node.style.transition = '';
    node.style.height = '';
  }

  function setLabel(v, isOpen, count) {
    v.seeMore.textContent = SiteCopy.t(isOpen ? 'SEE LESS' : 'SEE MORE');
    v.seeMore.setAttribute('aria-expanded', String(isOpen));
    v.seeMore.hidden = count <= PREVIEW_COUNT;   // nothing more to reveal
  }

  // first two items only, unless the category is expanded
  function setItems(v, visible, isOpen) {
    v.products.forEach((p) => {
      const index = visible.indexOf(p);
      p.node.hidden = index === -1 || (!isOpen && index >= PREVIEW_COUNT);
    });
  }

  const emptyP = emptyEl.querySelector('p');

  // SEE MORE / SEE LESS. The section moves from its current height at once, so a new click always
  // takes over from wherever it is. Opening shows the rest of the items straight away; closing hides them when it has shrunk.
  function expandSection(v) {
    const open = !!state.expanded[v.id];
    const visible = v.products.filter(matches);
    setLabel(v, open, visible.length);
    const from = v.el.offsetHeight;
    v.el.classList.add('is-expanded');
    if (open) {
      setItems(v, visible, true);
      sizeTo(v.el, from, naturalHeight(v.el));
      return;
    }
    v.el.classList.remove('is-expanded');   // the collapsed height is the fixed one from the CSS
    const to = naturalHeight(v.el);
    v.el.classList.add('is-expanded');      // the rows keep their wrapped layout while it closes
    sizeTo(v.el, from, to, () => {
      v.el.classList.remove('is-expanded');
      setItems(v, visible, false);
    });
  }

  // instant update (chips, search); the wipe and SEE MORE handle their own motion
  function render() {
    let shown = 0;
    views.forEach((v) => {
      const inCategory = state.category === null || state.category === v.id;
      const visible = v.products.filter(matches);
      const isOpen = !!state.expanded[v.id];
      const willShow = inCategory && visible.length > 0;
      if (willShow) shown += 1;
      settle(v.el);
      v.el.hidden = !willShow;
      v.el.classList.toggle('is-expanded', isOpen);
      setLabel(v, isOpen, visible.length);
      setItems(v, visible, isOpen);
    });

    const showEmpty = shown === 0;
    if (showEmpty) {
      const chip = CHIPS.find((c) => c.category === state.category);
      emptyP.textContent = state.category
        ? SiteCopy.t('No items in {category} yet.', { category: chip ? chip.label : SiteCopy.t('this category') })
        : SiteCopy.t('Nothing matches your search.');
    }
    settle(emptyEl);
    emptyEl.hidden = !showEmpty;
  }

  /* ---------- Offers ---------- */
  const offersEl = document.getElementById('offers');
  OFFERS.forEach((o) => offersEl.appendChild(offerCard(o)));
  offersEl.addEventListener('click', (event) => {
    const button = event.target.closest('.offer-cta');
    const card = button && button.closest('.offer');
    const offer = card && OFFERS[[...offersEl.children].indexOf(card)];
    if (!offer?.cartProductId || !window.Cart) return;
    window.Cart.add({ key: offer.cartProductId, name: offer.title, desc: offer.detail, price: offer.priceMinor / 100, photo: offer.image }, 1);
    button.textContent = SiteCopy.t('Added {qty} to cart', { qty: 1 });
  });
  document.getElementById('offers-count').textContent = `${SiteCopy.t('{count} AVAILABLE', { count: OFFERS.length })}`;
  if (OFFERS.length === 0) {   // no offers: no heading, and the hero (fixed height for the offers) sizes to its title and search
    document.getElementById('offers').parentNode.style.display = 'none';
    document.getElementById('offers').closest('.hero').style.height = 'auto';
  }

  /* ---------- Category chips ---------- */
  // Arabic (RTL): Chrome counts scrollLeft from the right edge (0 at the start, negative toward the left). The chip math
  // works in physical left offsets, so the scroll value is converted here. Left-to-right pages are unchanged.
  const rtl = document.documentElement.dir === 'rtl';
  const physicalScroll = (el) => (rtl ? el.scrollWidth - el.clientWidth + el.scrollLeft : el.scrollLeft);
  const scrollValue = (el, x) => (rtl ? x - (el.scrollWidth - el.clientWidth) : x);
  const chipsEl = document.getElementById('chips');
  const chipButtons = CHIPS.map((c, i) => {
    const chip = el('button', 'chip');
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(c.category === null));
    chip.innerHTML = `<img class="chip-photo" src="${c.image}" alt="" style="width:${c.size}px;height:${c.size}px"><span class="chip-label"><span class="chip-text">${c.label}</span></span>`;
    chip.addEventListener('click', () => chooseChip(i));
    chipsEl.appendChild(chip);
    return chip;
  });

  // the label of a chip opens (its width grows to the text) only while the chip is selected
  function setLabelOpen(chip, open, instant) {
    const label = chip.querySelector('.chip-label');
    const full = label.querySelector('.chip-text').offsetWidth;
    if (instant) label.style.transition = 'none';
    label.style.width = open ? `${full}px` : '0px';
    if (instant) { void label.offsetWidth; label.style.transition = ''; }
  }

  // the pill covers the photo's right edge and the label; it starts under the photo, so no sliver shows at its left
  const photoOf = (chip) => chip.querySelector('.chip-photo');
  let chipIndex = 0;
  const chipPill = SelectPill.create(chipsEl, chipButtons, {
    inkClass: 'chip-ink',
    radius: 22,
    active: 0,
    pillBox: (chip) => {
      const p = photoOf(chip);
      // RTL: the photo is on the right, so the pill runs from the chip's left edge to the photo's right edge
      if (rtl) return { left: chip.offsetLeft, width: p.offsetLeft + p.offsetWidth };
      return { left: chip.offsetLeft + p.offsetLeft, width: chip.offsetWidth - p.offsetLeft };
    },
    inkHost: (chip) => chip.querySelector('.chip-label'),
    inkHTML: (chip) => chip.querySelector('.chip-text').outerHTML,
    inkBox: (chip, ink) => {
      const p = photoOf(chip);
      // RTL: the label sits left of the photo and grows toward the left, so its box ends at the photo's left edge
      if (rtl) return { left: chip.offsetLeft + p.offsetLeft - chip.querySelector('.chip-label').offsetWidth, width: ink.offsetWidth };
      return { left: chip.offsetLeft + p.offsetLeft + p.offsetWidth, width: ink.offsetWidth };
    },
  });
  const refreshChips = () => {
    chipButtons.forEach((b, j) => setLabelOpen(b, j === chipIndex, true));
    chipPill.place();
  };
  chipButtons.forEach((b, j) => setLabelOpen(b, j === 0, true));
  chipPill.place();
  window.addEventListener('load', refreshChips);
  if (document.fonts) document.fonts.ready.then(refreshChips);

  function chooseChip(i) {
    chipIndex = i;
    state.category = CHIPS[i].category;
    chipButtons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
    chipButtons.forEach((b, j) => setLabelOpen(b, j === i));
    chipPill.move(i);
    keepChipVisible(chipButtons[i]);
    wipe();
  }

  // Category change: the new list comes down from the top and pushes the old one down.
  // The two lists sit one above the other, so nothing overlaps and no space is left empty.
  // The box that holds them moves from the old height to the new one with the navbar's ease.
  // A click on another category mid-way finishes the move quickly first, so nothing jumps.
  const wrapEl = document.getElementById('sections-wrap');
  let shownCat = null;     // the category the list currently shows
  let wipeRef = null;      // the push in progress: { snap, oldH, newH, oldCat, e, raf }
  const wipeEase = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);   // the navbar's ease

  // e: 0 = the old list is in place, 1 = the new list is in place
  function paintWipe(w, e) {
    wrapEl.style.overflow = 'hidden';
    wrapEl.style.height = `${w.oldH + (w.newH - w.oldH) * e}px`;
    sectionsEl.style.transform = `translateY(${(e - 1) * w.newH}px)`;   // the new list, coming down from above
    w.snap.style.transform = `translateY(${e * w.newH}px)`;             // the old list, pushed down
  }

  // ends the push where it is: the new list is shown in full, in the normal flow
  function finishWipe() {
    if (!wipeRef) return;
    cancelAnimationFrame(wipeRef.raf);
    wipeRef.snap.remove();
    sectionsEl.style.transform = '';
    wrapEl.style.height = '';
    wrapEl.style.overflow = '';
    wipeRef = null;
  }

  // moves the push from where it is to `to` (0 = old list, 1 = new list), taking `span` ms for a full move
  function runWipe(to, span, onEnd) {
    const w = wipeRef;
    cancelAnimationFrame(w.raf);
    const from = w.e;
    const t0 = performance.now();
    const dur = Math.max(0.01, Math.abs(to - from)) * span;   // a shorter way takes less time
    const frame = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      w.e = from + (to - from) * wipeEase(p);
      paintWipe(w, w.e);
      if (p < 1) w.raf = requestAnimationFrame(frame);
      else onEnd();
    };
    w.raf = requestAnimationFrame(frame);
  }

  // pushes the list on screen out, and renders the category in state.category in its place
  function startWipe() {
    const oldH = sectionsEl.offsetHeight;
    const snap = sectionsEl.cloneNode(true);
    snap.removeAttribute('id');
    snap.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));   // the frozen copy has no ids
    snap.className = 'wipe-old';
    snap.setAttribute('aria-hidden', 'true');
    snap.inert = true;
    snap.style.height = `${oldH}px`;
    wrapEl.appendChild(snap);
    const oldCat = shownCat;
    render();
    shownCat = state.category;
    const newH = sectionsEl.offsetHeight;
    wipeRef = { snap, oldH, newH, oldCat, e: 0, raf: null };
    paintWipe(wipeRef, 0);
    runWipe(1, 900, finishWipe);
  }

  // called after the chip has set state.category
  function wipe() {
    const newCat = state.category;
    if (reduceMotion.matches) { finishWipe(); render(); shownCat = newCat; return; }
    if (!wipeRef && newCat === shownCat) return;
    if (wipeRef && newCat === wipeRef.oldCat) {
      // back to the category the push started from: it runs in reverse from where it stands
      runWipe(0, 900, () => { render(); shownCat = newCat; finishWipe(); });
      return;
    }
    if (wipeRef) {
      // another category mid-way: finish this move quickly, then start the new one
      runWipe(1, 300, () => { finishWipe(); startWipe(); });
      return;
    }
    startWipe();
  }
  // scroll the chip row (smoothly) only when the chosen chip is cut off at an edge
  function keepChipVisible(chip) {
    const left = chip.offsetLeft, right = left + chip.offsetWidth;
    const view = physicalScroll(chipsEl), width = chipsEl.clientWidth;
    const behavior = reduceMotion.matches ? 'auto' : 'smooth';
    if (left < view + 16) chipsEl.scrollTo({ left: scrollValue(chipsEl, Math.max(0, left - 16)), behavior });
    else if (right > view + width - 16) chipsEl.scrollTo({ left: scrollValue(chipsEl, right - width + 16), behavior });
  }

  /* ---------- SEE MORE / SEE LESS ---------- */
  views.forEach((v) => {
    v.seeMore.addEventListener('click', () => {
      state.expanded[v.id] = !state.expanded[v.id];
      clearTimeout(v.scrollTimer);
      expandSection(v);
      // after SEE LESS has closed, bring the section into view only if it ended up above the screen
      if (!state.expanded[v.id]) {
        v.scrollTimer = setTimeout(() => {
          if (v.el.getBoundingClientRect().top < 0) v.el.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
        }, 950);
      }
    });
  });

  /* ---------- Search ---------- */
  document.getElementById('search').addEventListener('input', (e) => {
    state.query = e.target.value.trim().toLowerCase();
    render(false);
  });

  render(false);

  /* =========================================================
     ITEM WINDOW
     ========================================================= */
  const NF_MONEY = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  const totalEl = document.getElementById('sheet-total');
  totalEl.format = NF_MONEY;
  const photoTrack = document.getElementById('photo-track');
  const photoDots = document.getElementById('photo-dots');
  const sheetName = document.getElementById('sheet-name');
  const sheetDesc = document.getElementById('sheet-desc');
  const sheetPrice = document.getElementById('sheet-price');
  const qtyEl = document.getElementById('qty');
  const addCartBtn = document.getElementById('add-cart');
  const optionsHost = document.getElementById('milk-group').parentNode;
  const priceRow = optionsHost.querySelector('.price-row');
  const sheetDetails = el('div', 'sheet-details');
  sheetDetails.id = 'sheet-details';
  optionsHost.insertBefore(sheetDetails, optionsHost.querySelector('.option-group'));
  optionsHost.querySelectorAll('.option-group').forEach((group) => group.remove());

  let current = null;
  let sheetState = { qty: 1, choices: {} };   // option group id -> selected choice ids
  let addTimer = null;
  const SLIDE_STEP = 334; // 326px slide + 8px gap

  const selectedFor = (group) => sheetState.choices[group.id] || [];
  const selectedOptions = () => current.options.flatMap((group) => group.choices.filter((choice) => selectedFor(group).includes(choice.id)).map((choice) => ({ ...choice, group: group.label })));
  const optionDelta = () => selectedOptions().reduce((sum, choice) => sum + choice.price, 0);

  function paintChoices(row, group) {
    row.innerHTML = '';
    group.choices.forEach((choice) => {
      const selected = selectedFor(group).includes(choice.id);
      const b = el('button', `option${selected ? ' is-jelly' : ''}`);
      b.type = 'button';
      b.dataset.choice = choice.id;
      b.disabled = choice.soldOut || (group.selection === 'multi' && !selected && selectedFor(group).length >= group.max);
      b.setAttribute('role', group.selection === 'multi' ? 'checkbox' : 'radio');
      b.setAttribute('aria-checked', String(selected));
      b.appendChild(document.createTextNode(choice.label));
      if (choice.price) b.appendChild(el('span', '', ` +${choice.price} ${CURRENCY}`));
      if (choice.soldOut) b.appendChild(el('span', '', ` ${SiteCopy.t('Sold out')}`));
      b.addEventListener('click', () => {
        const picked = selectedFor(group);
        sheetState.choices[group.id] = group.selection === 'multi'
          ? (picked.includes(choice.id) ? picked.filter((id) => id !== choice.id) : [...picked, choice.id])
          : [choice.id];
        paintChoices(row, group);
        updatePrice();
        const active = [...row.querySelectorAll('.option')].find((button) => button.dataset.choice === choice.id);
        if (active) { active.focus(); active.classList.add('is-jelly'); }
      });
      b.addEventListener('keydown', (event) => {
        if (group.selection !== 'single' || !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        const enabled = [...row.querySelectorAll('.option:not(:disabled)')];
        const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
        enabled[(enabled.indexOf(b) + step + enabled.length) % enabled.length]?.focus();
      });
      row.appendChild(b);
    });
  }

  function renderGroups(product) {
    optionsHost.querySelectorAll('.option-group').forEach((group) => group.remove());
    product.options.forEach((group) => {
      const wrap = el('div', 'option-group');
      const heading = el('p', 'group-label', group.label);
      if (group.rich) {
        const instruction = group.selection === 'multi' ? SiteCopy.t('Choose up to {max}', { max: group.max }) : SiteCopy.t(group.required ? 'Required' : 'Optional');
        heading.appendChild(el('span', '', instruction));
      }
      wrap.appendChild(heading);
      const row = el('div', 'options');
      row.setAttribute('role', group.selection === 'multi' ? 'group' : 'radiogroup');
      row.setAttribute('aria-label', group.label);
      wrap.appendChild(row);
      optionsHost.insertBefore(wrap, priceRow);
      paintChoices(row, group);
    });
  }

  // the unit price is fixed (set once when the window fills); the counter and the total animate
  function updatePrice() {
    qtyEl.setAttribute('value', String(sheetState.qty));
    totalEl.setAttribute('value', String(Math.round((current.price + optionDelta()) * sheetState.qty * 100) / 100));
  }

  function updateDots() {
    const index = Math.round(Math.abs(photoTrack.scrollLeft) / SLIDE_STEP);   // RTL scrollLeft is negative
    [...photoDots.children].forEach((d, i) => d.classList.toggle('is-active', i === index));
  }

  function openSheet(p) {
    current = p;
    sheetState = { qty: 1, choices: Object.fromEntries(p.options.map((group) => [group.id, group.defaultIds || (group.defaultId ? [group.defaultId] : [])])) };

    photoTrack.innerHTML = '';
    [p.photo, p.photo, p.photo].forEach((src) => {
      const slide = el('div', 'photo-slide');
      if (src) slide.innerHTML = `<img src="${src}" alt="">`;   // a product without a photo leaves its slide empty
      photoTrack.appendChild(slide);
    });
    photoTrack.scrollLeft = 0;

    photoDots.innerHTML = '';
    [0, 1, 2].forEach((i) => photoDots.appendChild(el('span', 'dot' + (i === 0 ? ' is-active' : ''))));

    sheetName.textContent = p.name;
    sheetDesc.textContent = p.longDesc;
    sheetDetails.replaceChildren();
    if (p.details?.tags?.length) {
      const tags = el('div', 'sheet-tags');
      p.details.tags.forEach((tag) => tags.appendChild(el('span', 'sheet-tag', tag)));
      sheetDetails.appendChild(tags);
    }
    (p.details?.facts || []).forEach((fact) => {
      const line = el('div', 'sheet-fact');
      line.appendChild(el('strong', '', fact.label));
      line.appendChild(document.createTextNode(`: ${fact.value}`));
      sheetDetails.appendChild(line);
    });
    if (p.details?.includes?.length) {
      const includes = el('div', 'sheet-includes');
      includes.appendChild(el('strong', '', SiteCopy.t('Includes')));
      includes.appendChild(document.createTextNode(`: ${p.details.includes.join(', ')}`));
      sheetDetails.appendChild(includes);
    }
    renderGroups(p);
    sheetPrice.textContent = fmtPrice(p.price);
    updatePrice();

    addCartBtn.textContent = SiteCopy.t('Add to cart');
    // the morphing dialog (below) shows the window; closing it is its job too (close button, Escape, backdrop)
  }

  photoTrack.addEventListener('scroll', updateDots, { passive: true });
  document.getElementById('qty-minus').addEventListener('click', () => { sheetState.qty = Math.max(1, sheetState.qty - 1); updatePrice(); });
  document.getElementById('qty-plus').addEventListener('click', () => { sheetState.qty = Math.min(9, sheetState.qty + 1); updatePrice(); });

  addCartBtn.addEventListener('click', () => {
    const chosen = selectedOptions();
    window.Cart.add({
      key: [current.id, ...chosen.map((choice) => choice.id)].join('|'),
      name: current.name,
      desc: current.enhanced ? (current.desc || current.longDesc) : chosen.map((choice) => choice.label).join(' · '),
      options: chosen,
      showOptions: current.enhanced,
      price: current.price,
      photo: current.photo,
    }, sheetState.qty);
    addCartBtn.textContent = SiteCopy.t('Added {qty} to cart', { qty: sheetState.qty });
    clearTimeout(addTimer);
    addTimer = setTimeout(() => { addCartBtn.textContent = SiteCopy.t('Add to cart'); }, 1400);
  });

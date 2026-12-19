
  /* =========================================================
     DATA — read from the embedded site data; catalog-data.js maps it to the constants below
     ========================================================= */
  const SITE_DATA = window.SiteCatalogData.embedded();
  const CURRENCY = SITE_DATA.CURRENCY;
  const PREVIEW_COUNT = 2;   // items shown per category in All before "SEE MORE" (a chosen category shows all of them)
  const PRODUCTS = SITE_DATA.PRODUCTS;
  const SECTIONS = SITE_DATA.SECTIONS;   // categories with products, each with its recommendation title
  const OFFERS = SITE_DATA.OFFERS;
  OFFERS.forEach((offer) => {
    if (!offer.cartProductId) return;
    PRODUCTS.push({ id: offer.cartProductId, name: offer.title, price: offer.priceMinor / 100, desc: offer.detail,
      // the window's Includes line already names the items, so the text is the offer's own line, not a second list (owner)
      longDesc: offer.detail,
      was: offer.was, photo: offer.image, morePhotos: offer.morePhotos, options: offer.options || [], section: '',
      enhanced: offer.enhanced, soldOut: offer.soldOut,
      // a bundle window shows its tags and facts, then the items it includes (final-next's Includes line when it has any)
      details: { tags: offer.details?.tags || [], facts: offer.details?.facts || [], includes: offer.includes || [] } });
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

  // A card photo with a blurred preview (SiteData.previews, by media id, keyed here by the photo's address as catalog-data.js
  // builds it) shows it as its background until the file paints over it (.pv in site.css). previewFrame is the gallery's
  // soft look (photo-preview-svg.ts previewBackground) split around the preview, so the page carries one copy of it.
  const RAW = globalThis.__nextapSiteData, PREVIEWS = {};
  for (const id in RAW.previews) PREVIEWS[(globalThis.SitePhoto || String)(RAW.media?.[id] ?? `/media/${encodeURIComponent(id)}.avif`)] = RAW.previews[id];
  function blur(img) {
    const uri = img && PREVIEWS[img.dataset.src || img.getAttribute('src')];
    if (uri && RAW.previewFrame) { img.classList.add('pv'); img.style.backgroundImage = RAW.previewFrame.join(uri); }
  }

  // The deal sticker for an item with an original price: the owner's kind and text, with the computed percentage.
  // Shared by offer cards and product cards (final-next's sticker kinds); dealClass adds the offer row's placement.
  function stickerHTML(item, pct, inOffer = false) {
    if (item.stickerImage) return `<img class="deal-kind custom-sticker" src="${SiteEscape.html(item.stickerImage)}" alt="" decoding="async">`;
    if (item.badge === 'family') return `<span class="deal-kind b-family">${SiteEscape.html(item.stickerLabel || '')}<b>${SiteEscape.html(SiteCopy.t('{pct}% OFF', { pct }))}</b></span>`;
    if (item.badge === 'combo') return `<span class="deal-kind b-combo">${SiteEscape.html(item.stickerLabel || '')}</span>`;
    if (item.badge === 'limited') return `<span class="deal-kind b-limited">${SiteEscape.html(item.stickerLabel || '')}</span>`;
    if (item.badge === 'new') return `<span class="deal-kind b-new"><span class="n">${SiteEscape.html(item.stickerLabel || '')}</span><span class="o">−${SiteEscape.html(pct)}%</span></span>`;
    if (inOffer) return `<span class="deal-badge offer-deal-badge"><span>${SiteEscape.html(item.stickerLabel || '')}</span><b>${SiteEscape.html(pct)}%</b></span>`;
    return `<span class="deal-badge"><span>${SiteEscape.html(item.stickerLabel || '')}</span><b>${SiteEscape.html(pct)}%</b></span>`;
  }

  function offerCard(o, held) {
    const card = el('article', 'offer');
    const was = Number.isFinite(o.was) && o.was > 0 ? o.was : null;
    const now = o.priceMinor / 100;   // not parsed from o.price: the currency text (ج.م) has a dot, which the number parse kept
    const pct = was ? Math.round((1 - now / was) * 100) : 0;
    const badge = was ? stickerHTML(o, pct, true) : '';
    const savedAmount = was ? `${(was - now).toFixed(2)} ${CURRENCY}` : '';
    card.innerHTML = `
      <img class="offer-img" ${held ? 'data-' : ''}src="${SiteEscape.html(o.image)}" alt="" loading="lazy" decoding="async">
      <div class="glass"></div>
      <div class="offer-body glass-variant${was ? ' is-deal' : ''}">
        <div class="offer-title-row">
          <p dir="auto" class="offer-title type-sb">${SiteEscape.html(o.title)}</p>
          ${was ? `<p class="deal-price"><s>${SiteEscape.html(was.toFixed(2))}</s><b>${SiteEscape.html(now.toFixed(2))} <span class="cur">${SiteEscape.html(CURRENCY)}</span></b></p>` : `<p class="offer-price">${SiteEscape.html(now.toFixed(2))} <span class="cur">${SiteEscape.html(CURRENCY)}</span></p>`}
        </div>
        <div class="offer-detail-row">
          <p dir="auto" class="offer-detail">${SiteEscape.html(o.detail)}${was ? ` · <span class="deal-save">${SiteEscape.html(SiteCopy.t('You save {amount}', { amount: savedAmount }))}</span>` : ''}</p>
          <button class="offer-cta" type="button">${SiteEscape.html(o.soldOut ? SiteCopy.t('Sold out') : o.cta)}</button>
        </div>
      </div>`;
    blur(card.querySelector('.offer-img'));
    if (badge) card.querySelector('.glass').after(document.createRange().createContextualFragment(badge));
    // The whole card opens the offer's item window (final-next: GET OFFER included), like a product card.
    const product = PRODUCTS.find((p) => p.id === o.cartProductId);
    if (product) {
      card.setAttribute('data-md-trigger', '');
      card.dataset.i = product.id;
      card.setAttribute('aria-controls', 'item-sheet');
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `${o.title}, ${o.price}`);
      card.tabIndex = 0;
      card.addEventListener('click', () => openSheet(product));
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); card.click(); }
      });
    }
    return card;
  }

  function productCard(p) {
    const card = el('div', 'product');
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `${p.name}, ${p.soldOut ? SiteCopy.t('Sold out') : fmtPrice(p.price)}`);
    if (p.soldOut) card.classList.add('is-sold-out');
    // The morphing dialog maps this trigger's photo, name and box onto the item window.
    card.setAttribute('data-md-trigger', '');
    card.setAttribute('aria-controls', 'item-sheet');
    card.dataset.part = 'surface';
    card.dataset.i = p.id;   // the tap counter's item id (T3/T4 pages only load the counter)
    // A deal: the after price with the before price struck through beneath it, and the sticker on the photo.
    const pct = p.was ? Math.round((1 - p.price / p.was) * 100) : 0;
    const sticker = p.was ? stickerHTML(p, pct) : '';
    card.innerHTML = `
      ${p.photo ? `<img class="product-photo" data-part="image" data-src="${SiteEscape.html(p.photo)}" width="350" height="440" alt="" decoding="async">` : '<div class="product-photo" data-part="image"></div>'}
      <div class="glass"></div>
      <div class="product-info">
        <div class="product-head">
          <p dir="auto" class="product-name" data-part="title">${SiteEscape.html(p.name)}</p>
          ${p.was ? `<div class="deal-prices"><p class="product-price deal-now">${SiteEscape.html(p.price.toFixed(2))} <span class="cur">${SiteEscape.html(CURRENCY)}</span></p><p class="deal-was">${SiteEscape.html(p.was.toFixed(2))}</p></div>` : `<p class="product-price">${SiteEscape.html(p.price.toFixed(2))} <span class="cur">${SiteEscape.html(CURRENCY)}</span></p>`}
        </div>
        <p dir="auto" class="product-desc">${SiteEscape.html(p.desc)}</p>
      </div>
      ${p.soldOut ? `<span class="product-add product-sold">${SiteEscape.html(SiteCopy.t('Sold out'))}</span>` : `<button class="product-add" type="button" aria-label="${SiteEscape.html(SiteCopy.t('Add {name}', { name: p.name }))}">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="#2D0917" stroke-width="1.33333" stroke-linecap="round" aria-hidden="true"><path d="M8 3.3333v9.3334M3.3333 8h9.3334"/></svg>
      </button>`}`;
    blur(card.querySelector('img.product-photo'));
    if (sticker) card.querySelector('.glass').after(document.createRange().createContextualFragment(sticker));
    // The click fills the item window before the morphing dialog opens from this card.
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
          <h2></h2>
          <button class="see-more" type="button" aria-expanded="false"><span class="see-more-label">${SiteCopy.t('SEE MORE')}</span><svg class="see-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
        </div>
      </div>`;
    // "Recommended in" on SEE MORE's line, the category name on the line under it (owner); an owner heading is one block
    const heading = block.querySelector('h2');
    if (section.lead) {
      const name = el('span', 'section-name', section.name);
      name.dir = 'auto';
      heading.append(section.lead, document.createElement('br'), name);
    } else heading.textContent = section.title;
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

  // Forgiving search (owner, Dec 11). Text is folded first: lower case, accents and Arabic marks dropped, so أ إ آ match
  // ا, ة matches ه and ى matches ي. A word typed 3 letters or longer may then be 1 edit off the start of a word in the
  // name (2 from 6 letters): capuccino and cupuccino both find Cappuccino. Each item is scored once per key press.
  const fold = (text) => text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u0640\u064b-\u065f\u0670]/g, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  // the fewest edits (a letter added, dropped, changed, or two swapped) that turn a into the start of b
  function editsToStart(a, b) {
    let before = [];
    let prev = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1]));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      }
      before = prev;
      prev = row;
    }
    return Math.min(...prev);
  }
  const foldedText = new Map();
  // 0 for a name that starts with the text, 1 for text found as typed, more for each edit; Infinity for no match
  function score(label, extra, q) {
    let f = foldedText.get(label + extra);
    if (!f) foldedText.set(label + extra, f = { name: fold(label), all: fold(`${label} ${extra}`), words: fold(label).split(/\s+/) });
    if (f.name.startsWith(q)) return 0;
    if (f.all.includes(q)) return 1;
    let total = 1;
    for (const word of q.split(/\s+/)) {
      if (f.all.includes(word)) continue;
      const edits = Math.min(...f.words.map((w) => editsToStart(word, w)));
      if (edits > (word.length < 3 ? 0 : word.length < 6 ? 1 : 2)) return Infinity;
      total += edits;
    }
    return total;
  }
  const scores = new Map();
  // the item keywords the window shows (the owner's facts, then tags); the Filters window filters on these
  const keywordsOf = (p) => [...(p.details?.facts || []).map(({ label, value }) => `${label} ${value}`), ...(p.details?.tags || [])];
  const passes = (p, f) => !f || (p.price <= f.max && (!f.tags.size || keywordsOf(p).some((k) => f.tags.has(k))));
  function matches(p) {
    return (!state.query || scores.get(p) < Infinity) && passes(p, state.filter);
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
    void getComputedStyle(node).opacity;    // commit the starting height for the transition (a style pass, not a layout)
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
    if (node.style.transition) node.style.transition = '';
    if (node.style.height) node.style.height = '';
  }
  // Writes only what changed: rewriting the same value on every section and card still made the browser restyle them.
  const setHidden = (node, hidden) => { if (node.hidden !== hidden) node.hidden = hidden; };

  function setLabel(v, isOpen, count) {
    const label = v.seeMore.querySelector('.see-more-label'), text = SiteCopy.t(isOpen ? 'SEE LESS' : 'SEE MORE');
    if (label.textContent !== text) label.textContent = text;
    if (v.seeMore.getAttribute('aria-expanded') !== String(isOpen)) v.seeMore.setAttribute('aria-expanded', String(isOpen));
    // nothing more to reveal, or the visitor chose this category: there every item shows (owner, Dec 17)
    setHidden(v.seeMore, count <= PREVIEW_COUNT || state.category === v.id);
  }

  // Card, chip and offer photos carry their file in data-src and start here (startPhoto), in the order the visitor will see
  // them (loadInOrder below). Native lazy loading is not reliable for cards that are unhidden or slid in from the side (iOS
  // Safari leaves them blank until the next scroll), and left to itself the browser started them all at once, so on a slow
  // line they shared it and all came late. A card that is shown or about to be starts at once, ahead of the queue.
  const introOver = () => (document.documentElement.dataset.intro || 'off') === 'off';
  let firstRender = true;
  const cardPhoto = (p) => p.node && p.node.querySelector('img.product-photo');
  function startPhoto(img, priority = 'auto') {
    if (!img?.dataset.src || img.src) return;
    img.loading = 'eager';
    img.fetchPriority = priority;
    img.src = img.dataset.src;
  }
  function warmPhoto(p) {
    const img = cardPhoto(p);
    if (img && !firstRender) { steady(img); startPhoto(img); }
  }
  // decoding="async" lets Safari paint a photo blank until it is decoded again, and it does that each time the same
  // loaded photo is shown anew: a card unhidden by a category or search, or the copy of the old list made for the push.
  // So once the visitor is switching, the photos draw in the same frame as their card (they are small, so it is quick).
  function steady(img) {
    if (img.decoding !== 'sync') img.decoding = 'sync';
  }

  // first two items only, unless the category is expanded
  function setItems(v, visible, isOpen) {
    v.products.forEach((p) => {
      const index = visible.indexOf(p);
      setHidden(p.node, index === -1 || (!isOpen && index >= PREVIEW_COUNT));
      if (!p.node.hidden) warmPhoto(p);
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
      // A chosen category shows all its items at once, so none is missed; SEE MORE stays in All only (owner, Dec 17).
      const isOpen = state.category === v.id || !!state.expanded[v.id];
      const willShow = inCategory && visible.length > 0;
      if (willShow) shown += 1;
      settle(v.el);
      setHidden(v.el, !willShow);
      if (v.el.classList.contains('is-expanded') !== isOpen) v.el.classList.toggle('is-expanded', isOpen);
      setLabel(v, isOpen, visible.length);
      setItems(v, visible, isOpen);
    });

    const showEmpty = shown === 0;
    if (showEmpty) {
      const chip = CHIPS.find((c) => c.category === state.category);
      emptyP.textContent = state.category
        ? SiteCopy.t('No items in {category} yet.', { category: chip ? chip.label : SiteCopy.t('this category') })
        : SiteCopy.t(state.query || state.filter ? 'Nothing matches your search.' : 'No items yet.');
    }
    settle(emptyEl);
    setHidden(emptyEl, !showEmpty);
  }

  /* ---------- Offers ---------- */
  const offersEl = document.getElementById('offers');
  OFFERS.forEach((o) => offersEl.appendChild(offerCard(o, true)));
  // The offers row is a carousel like Top picks: carousel.js (loaded first) makes its dots and auto-advances it once mounted here.
  offersEl.classList.add('carousel');
  Object.assign(offersEl.dataset, { carousel: '', autoplay: '', dots: 'offers-dots' });
  // Home Top picks: the row, dots and auto-advance are carousel.js's (data-carousel); the cards are built here.
  const homeOffers = document.getElementById('home-offers');
  if (homeOffers) OFFERS.forEach((o) => homeOffers.appendChild(offerCard(o)));
  // The first Top picks photo is on screen on Home: on a 3G line it shared the bandwidth evenly with the catalog tab's
  // hidden photos started in the same moment, and came 6 s late. It goes first.
  const firstPick = homeOffers?.querySelector('.offer-img');
  if (firstPick) { firstPick.fetchPriority = 'high'; firstPick.loading = 'eager'; }
  if (OFFERS.length) [offersEl, homeOffers].forEach((row) => row && window.SiteCarousel?.mount(row));
  else homeOffers?.closest('section')?.setAttribute('hidden', '');
  document.getElementById('offers-count').textContent = `${SiteCopy.t('{count} AVAILABLE', { count: OFFERS.length })}`;
  if (OFFERS.length === 0) {   // no offers: no heading, and the hero (fixed height for the offers) sizes to its title and search
    document.getElementById('offers').parentNode.style.display = 'none';
    document.getElementById('offers').closest('.hero').style.height = 'auto';
  }

  /* ---------- Category chips ---------- */
  // The chip row stays left to right on Arabic pages too (same order, pill and motion as English); only the label text is dir=auto.
  const chipsEl = document.getElementById('chips');
  chipsEl.dir = 'ltr';
  const chipButtons = CHIPS.map((c, i) => {
    const chip = el('button', 'chip');
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(c.category === null));
    // a category with no photo keeps the round slot (no broken-image icon) and shows the label's first letter, so the
    // slot never reads as an empty half circle beside the pill
    const initial = [...String(c.label || '').trim()][0] || '';
    chip.innerHTML = `${c.image ? `<img class="chip-photo" data-src="${SiteEscape.html(c.image)}" alt="" style="width:${c.size}px;height:${c.size}px">` : `<span class="chip-photo" aria-hidden="true" style="width:${c.size}px;height:${c.size}px">${SiteEscape.html(initial.toUpperCase())}</span>`}<span class="chip-label"><span dir="auto" class="chip-text">${SiteEscape.html(c.label)}</span></span>`;
    chip.addEventListener('click', () => chooseChip(i));
    // a finger on the chip starts that category's photos before the tap lands
    const warmCategory = () => views.forEach((v) => {
      if (c.category === null) v.products.slice(0, PREVIEW_COUNT).forEach(warmPhoto);
      else if (c.category === v.id) v.products.forEach(warmPhoto);   // a chosen category shows every item
    });
    chip.addEventListener('pointerdown', warmCategory, { passive: true });
    chip.addEventListener('focus', warmCategory);
    chipsEl.appendChild(chip);
    return chip;
  });

  // the label of a chip opens (its width grows to the text) only while the chip is selected. The text widths are
  // measured together, once (and again when the fonts or page finish loading): measuring each chip's text after
  // writing the previous chip's width forced a full layout per chip on every tap.
  const labelWidths = new Map();
  const measureLabels = () => chipButtons.forEach((b) => labelWidths.set(b, b.querySelector('.chip-text').offsetWidth));
  function setLabelOpen(chip, open) {
    const label = chip.querySelector('.chip-label');
    const width = open ? `${labelWidths.get(chip) || 0}px` : '0px';
    if (label.style.width !== width) label.style.width = width;
  }
  // sets every label at once with no motion (first paint, font load)
  function placeLabels(openIndex) {
    measureLabels();
    chipButtons.forEach((b) => { b.querySelector('.chip-label').style.transition = 'none'; setLabelOpen(b, b === chipButtons[openIndex]); });
    void chipsEl.offsetWidth;
    chipButtons.forEach((b) => { b.querySelector('.chip-label').style.transition = ''; });
  }

  // the pill covers the photo's right edge and the label; it starts under the photo, so no sliver shows at its left
  const photoOf = (chip) => chip.querySelector('.chip-photo');
  let chipIndex = 0;
  let motionDir = 1;   // the direction the lists slide in (or stagger in from)
  const chipPill = SelectPill.create(chipsEl, chipButtons, {
    inkClass: 'chip-ink',
    radius: 22,
    active: 0,
    pillBox: (chip) => {
      const p = photoOf(chip);
      return { left: chip.offsetLeft + p.offsetLeft, width: chip.offsetWidth - p.offsetLeft };
    },
    inkHost: (chip) => chip.querySelector('.chip-label'),
    inkHTML: (chip) => chip.querySelector('.chip-text').outerHTML,
    inkBox: (chip, ink) => {
      const p = photoOf(chip);
      return { left: chip.offsetLeft + p.offsetLeft + p.offsetWidth, width: ink.offsetWidth };
    },
  });
  const refreshChips = () => {
    placeLabels(chipIndex);
    chipPill.place();
  };
  placeLabels(0);
  chipPill.place();
  window.addEventListener('load', refreshChips);
  if (document.fonts) document.fonts.ready.then(refreshChips);

  // the chip row shows chip i as chosen and the state takes its category (the list itself is left to the caller)
  function setChip(i) {
    motionDir = i >= chipIndex ? 1 : -1;   // the direction the lists slide in (or stagger in from)
    chipIndex = i;
    state.category = CHIPS[i].category;
    chipButtons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
    chipButtons.forEach((b, j) => setLabelOpen(b, j === i));
    chipPill.move(i);
    keepChipVisible(chipButtons[i]);
  }

  function chooseChip(i) {
    // Read before anything is written (no extra layout): where the list starts on the page now. The list's top does not
    // move when the category changes, so this is where it will be.
    const page = wrapEl.closest('.page');
    const box = page && page.getBoundingClientRect(), top = page && wrapEl.getBoundingClientRect().top - box.top;
    const scale = page ? page.clientHeight / box.height : 1;   // screen px to the page's own px (zoom)
    setChip(i);
    wipe();
    // The page moves down the way SEE MORE does, so the chosen category's heading sits about 15% from the top and its
    // first items show (owner: a tester tapped a category and asked where the photos were). Skipped when already there.
    if (page) {
      const by = (top - box.height * 0.15) * scale;
      if (by > 1) glideBy(page, by);
    }
  }

  // Category change: the new list slides in from the side and pushes the old one out, like tabs (final-next).
  // The two lists sit one above the other, so nothing overlaps and no space is left empty.
  // Only the two lists move (transforms); nothing changes height while they do. The incoming cards' photos are already
  // set to draw at once by render() (warmPhoto).
  // A click on another category mid-way finishes the move quickly first, so nothing jumps.
  const wrapEl = document.getElementById('sections-wrap');
  let shownCat = null;     // the category the list currently shows
  let wipeRef = null;      // the push in progress: { snap, oldCat, e, raf, dir, W }
  const wipeEase = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);   // the navbar's ease

  // e: 0 = the old list is in place, 1 = the new list is in place. Each frame moves the two lists and nothing else: the
  // page takes the new list's height once, at the swap. Growing or shrinking the list's frame every frame laid out the
  // whole page (and moved the footer) on every frame of the 0.9 s push; that was the lag that was still left.
  function paintWipe(w, e) {
    const W = w.W;   // measured once per push
    sectionsEl.style.transform = `translate3d(${(1 - e) * w.dir * W}px, 0, 0)`;   // the new list, coming in from the side (on its own layer)
    w.snap.style.transform = `translate3d(${-e * w.dir * W}px, 0, 0)`;           // the old list, pushed out
  }

  // ends the push where it is: the new list is shown in full, in the normal flow
  function finishWipe() {
    if (!wipeRef) return;
    cancelAnimationFrame(wipeRef.raf);
    wipeRef.snap.remove();
    sectionsEl.style.transform = '';
    wrapEl.style.overflow = '';
    wrapEl.style.minHeight = '';
    wipeRef = null;
  }

  // moves the push from where it is to `to` (0 = old list, 1 = new list), taking `span` ms for a full move. After a
  // swipe, `speed` (the finger's, in pushes per ms) carries on: the move eases out from that speed instead of starting
  // from rest, so the lists keep going from where the finger let go.
  function runWipe(to, span, onEnd, speed) {
    const w = wipeRef;
    cancelAnimationFrame(w.raf);
    const from = w.e;
    const t0 = performance.now();
    const way = Math.max(0.01, Math.abs(to - from));
    // an ease-out cubic starts at 3x its average speed, so this length starts it at the finger's speed
    const dur = speed === undefined ? way * span : Math.min(way * span, Math.max(180, 3 * way / Math.max(speed, 1e-4)));
    const ease = speed === undefined ? wipeEase : (p) => 1 - (1 - p) ** 3;
    const frame = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      w.e = from + (to - from) * ease(p);
      paintWipe(w, w.e);
      if (p < 1) w.raf = requestAnimationFrame(frame);
      else onEnd();
    };
    w.raf = requestAnimationFrame(frame);
  }

  // pushes the list on screen out, and renders the category in state.category in its place
  // on screen, top to bottom (the lists slide sideways, so only this band is ever seen while they move)
  const onScreen = (node) => {
    const box = node.getBoundingClientRect();
    return box.bottom > 0 && box.top < innerHeight;
  };

  // distance from the top of the list's frame, in layout pixels (offsets ignore the page zoom; boxes do not)
  const topInWrap = (node) => {
    let top = 0;
    for (let n = node; n && n !== wrapEl; n = n.offsetParent) top += n.offsetTop;
    return top;
  };

  function startWipe(run = true) {
    const oldH = sectionsEl.offsetHeight;
    // The frozen copy of the old list holds only the sections on screen, without their hidden cards: copying the whole
    // catalog (every section and every hidden card) on each switch was the main cost of a switch, and it grew with the menu.
    const snap = sectionsEl.cloneNode(false);
    snap.removeAttribute('id');
    snap.className = 'wipe-old';
    snap.setAttribute('aria-hidden', 'true');
    snap.inert = true;
    snap.style.height = `${oldH}px`;
    const seen = [...sectionsEl.children].filter((node) => !node.hidden && onScreen(node));
    // The old photos on screen draw at once (steady) before the copy is made, so the copy's photos carry the setting and
    // draw from the memory cache in their first frame. No canvas copies and no wait for decoding: painting each photo into a
    // canvas and holding the push for up to 150 ms on every tap was what made a switch feel slow (Dec 11, 14:01).
    seen.forEach((node) => node.querySelectorAll('img.product-photo').forEach(steady));
    seen.forEach((node) => {
      const copy = node.cloneNode(true);
      copy.querySelectorAll('[hidden]').forEach((n) => n.remove());
      copy.removeAttribute('id');
      copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));   // the frozen copy has no ids
      snap.appendChild(copy);
    });
    wrapEl.appendChild(snap);
    // the copy starts where the first copied section was, so the sections skipped above it leave no jump
    if (seen.length) snap.style.paddingTop = `${topInWrap(seen[0]) - topInWrap(snap.firstElementChild)}px`;
    const oldCat = shownCat;
    render();
    shownCat = state.category;
    const w = { snap, oldCat, e: 0, raf: null, dir: motionDir, W: wrapEl.clientWidth };
    wipeRef = w;
    // The frame is at least as tall as the old list while it slides out, so rows the old category had opened with SEE MORE
    // leave with it instead of vanishing at the start (owner). The frame takes the new list's own height once, when the
    // push lands (finishWipe): one layout at the start and one at the end, none per frame. The cards keep their glass blur.
    wrapEl.style.overflow = 'hidden';
    wrapEl.style.minHeight = `${oldH}px`;
    paintWipe(w, 0);
    if (run) runWipe(1, 900, finishWipe);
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
    const view = chipsEl.scrollLeft, width = chipsEl.clientWidth;
    const behavior = reduceMotion.matches ? 'auto' : 'smooth';
    if (left < view + 16) chipsEl.scrollTo({ left: Math.max(0, left - 16), behavior });
    else if (right > view + width - 16) chipsEl.scrollTo({ left: right - width + 16, behavior });
  }

  /* ---------- SEE MORE / SEE LESS ---------- */
  function playChevron(chevron) {
    if (!chevron || reduceMotion.matches) return;
    chevron.classList.remove('is-play');
    void getComputedStyle(chevron).animationName;   // restarts the play with a style pass, not a layout
    chevron.classList.add('is-play');
    chevron.addEventListener('animationend', () => chevron.classList.remove('is-play'), { once: true });
  }
  // Scrolls `page` down by `by` px with the page's one scroller (shell.js, SiteGlide: 750 ms, eased, a touch stops it).
  function glideBy(page, by) { window.SiteGlide?.by(page, by); }
  views.forEach((v) => {
    v.seeMore.addEventListener('click', () => {
      // Read before anything is written, so this costs no extra layout: the heading does not move when the list below it
      // opens, so where it is now is where it will be.
      const page = v.el.closest('.page');
      const box = page && page.getBoundingClientRect(), top = page && v.el.getBoundingClientRect().top - box.top;
      const scale = page ? page.clientHeight / box.height : 1;   // screen px to the page's own px (zoom)
      state.expanded[v.id] = !state.expanded[v.id];
      clearTimeout(v.scrollTimer);
      expandSection(v);
      // the chevron moves the way the list goes (down for SEE MORE, up for SEE LESS), then flips to point back
      playChevron(v.seeMore.querySelector('.see-chev'));
      // SEE MORE moves the page down, so the section's heading sits about 15% from the top and its first two rows of cards
      // show (owner). A heading already at or above that point is left where it is. The move is a short eased tween, about
      // 20% slower than the browser's own smooth scroll: each frame writes scrollTop once and reads nothing, so the only
      // layout it costs is the one the opening list needs that frame anyway. A touch or wheel on the page stops it.
      if (state.expanded[v.id]) {
        if (!page) return;
        const by = (top - box.height * 0.15) * scale;
        if (by > 1) glideBy(page, by);
      }
      // after SEE LESS has closed, bring the section into view only if it ended up above the screen
      else {
        v.scrollTimer = setTimeout(() => {
          if (v.el.getBoundingClientRect().top < 0) v.el.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
        }, 950);
      }
    });
  });

  /* ---------- Swipe between categories ---------- */
  // Owner (Dec 11): a sideways drag on the item lists switches category; the chip tap's push follows the finger and the
  // chip pill moves with it. Let go past 30% of the width, or flick faster than 0.5 px/ms, to switch; otherwise it slides
  // back. At the first and last category the list stretches like a stiff rubber band (40px at most); past half the
  // width the next tab starts coming in with the finger, and letting go there goes to it (otherwise it springs back). The direction is
  // decided in the first 10px, so a scroll never switches, and only the category it moves to is rendered.
  // The whole category area swipes (owner, Dec 11): the "Browse categories" heading, the lists with their gaps and
  // headings, and the empty space under a short category down to the footer. Only the chip row keeps its own sideways
  // scroll. Swipes above it (offers) or on the footer still change tabs: shell.js reads e.catSwipe.
  const screenEl = wrapEl.closest('.cat-screen') || wrapEl;
  const EDGE = 40;      // the most the list stretches at the first and last category, in px
  const EDGE_AT = 0.5;  // past this share of the width the pull there hands over to the next tab
  let sw = null;
  let swiped = false;
  screenEl.addEventListener('pointerdown', (e) => {
    swiped = false;
    sw = null;
    const t = e.target;
    if (e.button || t.closest('.chips, dialog')) return;
    if (!t.closest('#sections-wrap, .categories') && !(t === screenEl && e.clientY > wrapEl.getBoundingClientRect().top)) return;
    e.catSwipe = true;
    if (!wipeRef) sw = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, t: e.timeStamp, v: 0, d: 0 };
  });
  screenEl.addEventListener('pointermove', (e) => {
    if (!sw || e.pointerId !== sw.id) return;
    const dx = e.clientX - sw.x;
    if (!sw.on) {
      if (Math.abs(e.clientY - sw.y) > Math.abs(dx) && Math.abs(e.clientY - sw.y) > 10) { sw = null; return; }
      if (Math.abs(dx) < 10) return;
      sw.on = swiped = true;
      screenEl.setPointerCapture(e.pointerId);
      sw.z = Number(document.querySelector('.app').dataset.scale) || 1;
      sw.W = wrapEl.clientWidth;
      sw.dir = dx < 0 ? 1 : -1;   // 1: the next category, coming in from the right
      sw.from = chipIndex;
      sw.to = chipIndex + sw.dir;
      if (sw.to < 0 || sw.to >= CHIPS.length) sw.to = null;
      else if (!reduceMotion.matches) { setChip(sw.to); startWipe(false); }
    }
    sw.v = (e.clientX - sw.lx) / sw.z / Math.max(1, e.timeStamp - sw.t);
    sw.lx = e.clientX;
    sw.t = e.timeStamp;
    sw.d = dx / sw.z;
    if (reduceMotion.matches) return;
    if (sw.to !== null) paintWipe(wipeRef, wipeRef.e = Math.min(1, Math.max(0, -sw.d * sw.dir / sw.W)));   // the push keeps where it is
    else {
      // the list stretches until the pull reaches half the width; past that point it stays stretched and the next tab
      // comes in, following the finger, so the page shows that letting go now will switch (owner)
      const pull = -sw.d * sw.dir, past = Math.max(0, pull - EDGE_AT * sw.W) / sw.W;
      const band = Math.min(Math.max(0, pull), EDGE_AT * sw.W);
      sectionsEl.style.transform = `translate3d(${-sw.dir * EDGE * (1 - 1 / (band * 0.35 / EDGE + 1))}px, 0, 0)`;
      if (past || sw.peek) { sw.peek = past > 0; sw.peeked = true; window.__tabPeek?.(sw.dir, past); }
    }
  });
  const endSwipe = (e) => {
    if (!sw || e.pointerId !== sw.id) return;
    const s = sw;
    sw = null;
    if (!s.on) return;
    const pull = -s.d * s.dir;    // how far it went the way it started
    const flick = -s.v * s.dir;   // how fast it was moving that way when let go
    if (s.to === null) {
      sectionsEl.style.transition = 'transform 400ms var(--jelly-ease)';
      sectionsEl.style.transform = '';
      setTimeout(() => { sectionsEl.style.transition = ''; }, 400);
      // the next tab comes only from a pull past half the width, where it has started to show; a shorter pull or a
      // flick alone springs back (owner: leaving should take effort)
      const go = pull > EDGE_AT * s.W;
      if (s.peeked && window.__tabPeek) window.__tabPeek(s.dir, 0, go);
      else if (go) document.querySelectorAll('.tab')[s.dir > 0 ? 2 : 0]?.click();
      return;
    }
    if (pull > 0.3 * s.W || flick > 0.5) {
      // a list scrolled past its top comes back into view, so a shorter category never leaves the page jumping
      const page = wrapEl.closest('.page');
      const box = page.getBoundingClientRect(), top = wrapEl.getBoundingClientRect().top - box.top;
      if (top < 0) glideBy(page, (top - box.height * 0.15) * page.clientHeight / box.height);
      if (reduceMotion.matches) { setChip(s.to); wipe(); } else runWipe(1, 900, finishWipe, Math.max(0, flick) / s.W);
    } else if (!reduceMotion.matches) {
      setChip(s.from);
      runWipe(0, 900, () => { render(); shownCat = state.category; finishWipe(); }, Math.max(0, -flick) / s.W);
    }
  };
  screenEl.addEventListener('pointerup', endSwipe);
  screenEl.addEventListener('pointercancel', endSwipe);
  // a swipe that ends on a card or SEE MORE does not also open it
  screenEl.addEventListener('click', (e) => { if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; } }, true);

  /* ---------- Search ---------- */
  // Suggestions under the field while typing (owner, Dec 11): matching categories, then item names, 4 rows at most,
  // closest first, the typed part in bold. Built in one write per key press.
  const searchInput = document.getElementById('search');
  const suggestEl = document.getElementById('search-suggest');
  let picks = [];
  let at = -1;
  const showSuggest = (open) => {
    suggestEl.hidden = !open;
    searchInput.setAttribute('aria-expanded', String(open));
    at = -1;
    searchInput.removeAttribute('aria-activedescendant');
  };
  // the field's text becomes the search: every item is scored once here, and the list filters on the scores
  function setQuery(text) {
    state.raw = text.trim().toLowerCase();
    state.query = fold(state.raw);
    scores.clear();
    if (state.query) views.forEach((v) => v.products.forEach((p) => scores.set(p, score(p.name, p.desc, state.query))));
    render(false);
  }
  // A tap on a suggestion clears the search and goes to that category (owner). An item also opens its window once the
  // list has landed there, from its own card; an item past the first two opens its section's SEE MORE first.
  const pick = (choice) => {
    remember(choice.name);   // the chosen name, never the letters typed to find it (owner, Dec 13)
    searchInput.value = choice.recent ? choice.name : '';   // a recent search runs again in the field, as if typed
    setQuery(searchInput.value);
    showSuggest(false);
    searchInput.blur();
    if (choice.recent) return;
    const p = choice.product;
    const i = p ? Math.max(0, CHIPS.findIndex((c) => c.category === p.section)) : choice.chip;
    if (p) state.expanded[p.section] ||= views.find((v) => v.id === p.section).products.indexOf(p) >= PREVIEW_COUNT;
    const moving = i !== chipIndex;
    if (p && !moving) render();
    chooseChip(i);
    if (p) setTimeout(() => p.node.click(), reduceMotion.matches ? 0 : moving ? 950 : 450);
  };
  // one row of the list; the field keeps focus until the tap lands
  const sgRow = (i, cls) => {
    const row = el('li', cls);
    row.id = `sg-${i}`;
    row.setAttribute('role', 'option');
    row.onmousedown = (e) => e.preventDefault();
    return row;
  };
  function suggest() {
    const q = state.query;
    const names = new Set();
    const ranked = (list) => list.filter((c) => c.score < Infinity).sort((a, b) => a.score - b.score);
    // categories come from the owner's own chips; up to 2 of them first, then items, 4 rows at most
    const cats = q ? ranked(CHIPS.map((c, i) => ({ name: c.label, chip: i, score: c.category === null ? Infinity : score(c.label, '', q) }))).slice(0, 2) : [];
    const items = q ? ranked(views.flatMap((v) => v.products).map((p) => ({ name: p.name, price: p.price, product: p, score: scores.get(p) })))
      .filter((c) => !names.has(c.name) && names.add(c.name)) : [];
    picks = [...cats, ...items].slice(0, 4);
    if (!picks.length) return showSuggest(false);
    suggestEl.replaceChildren(...picks.map((c, i) => {
      const row = sgRow(i, 'sg');
      const k = c.name.toLowerCase().indexOf(state.raw);
      const name = el('span', 'sg-name');
      name.dir = 'auto';
      if (k < 0) name.textContent = c.name;
      else name.append(c.name.slice(0, k), el('b', '', c.name.slice(k, k + state.raw.length)), c.name.slice(k + state.raw.length));
      row.append(name, el('span', 'sg-price', c.product ? fmtPrice(c.price) : SiteCopy.t('Category')));
      row.onclick = () => pick(c);
      return row;
    }));
    if (suggestEl.hidden) showSuggest(true);
  }
  // Recent searches (owner, Dec 13: what was searched before showed nowhere). Kept in this browser only, per page, the
  // newest 5, and never more than 5 show. A search is kept when the visitor settles on it: the suggestion they picked, by
  // its own name, or the words sent with Enter when they found something. Letters typed and left are not kept.
  // An empty, focused field shows them; a tap runs that search again, the x forgets it. The list closes when the field
  // loses focus or on a tap anywhere else.
  const RECENT = `nextap:recent-search:${location.pathname}`;
  const recent = () => { try { return JSON.parse(localStorage[RECENT]); } catch { return []; } };   // kept 5 at most
  const keep = (list) => { try { localStorage[RECENT] = JSON.stringify(list.slice(0, 5)); } catch { /* storage is optional */ } };
  const remember = (text) => { const t = text.trim().slice(0, 60); if (t.length > 1) keep([t, ...recent().filter((r) => fold(r) !== fold(t))]); };
  const showRecent = () => {
    picks = recent().map((name) => ({ name, recent: true }));
    if (!picks.length || searchInput.value.trim() || document.activeElement !== searchInput) return showSuggest(false);
    suggestEl.replaceChildren(...picks.map((c, i) => {
      const row = sgRow(i, 'sg sg-recent'), x = el('button', 'sg-forget', '×');
      x.type = 'button';
      x.ariaLabel = SiteCopy.t('Remove');
      x.onclick = (e) => { e.stopPropagation(); keep(recent().filter((r) => r !== c.name)); showRecent(); };
      row.append(el('span', 'sg-name', c.name), el('span', 'sg-price', SiteCopy.t('Recent')), x);
      row.onclick = () => pick(c);
      return row;
    }));
    showSuggest(true);
  };
  searchInput.addEventListener('input', (e) => {
    setQuery(e.target.value);
    if (e.target.value.trim()) suggest(); else showRecent();
  });
  searchInput.addEventListener('focus', () => { if (!searchInput.value.trim()) showRecent(); });
  searchInput.addEventListener('blur', () => showSuggest(false));
  // iPhone Safari can leave the field focused after a tap on the page, so a tap outside closes the list too
  // (a tap anywhere else closes the list: see the pointerdown listener under Photos)
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (suggestEl.hidden || at < 0)) { if ([...scores.values()].some((v) => v < Infinity)) remember(searchInput.value); searchInput.blur(); return; }
    if (suggestEl.hidden) return;
    if (e.key === 'Escape') return showSuggest(false);
    if (e.key === 'Enter' && at >= 0) { e.preventDefault(); return pick(picks[at]); }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    suggestEl.children[at]?.classList.remove('is-active');
    at = (at + step + picks.length) % picks.length;
    suggestEl.children[at].classList.add('is-active');
    searchInput.setAttribute('aria-activedescendant', `sg-${at}`);
  });
  /* ---------- Filters ---------- */
  // The Filters window (owner, Dec 11): sort, a top price, and the keywords the owner already writes for each item, so
  // nothing is typed twice. A change shows its count on the button; the tap applies it in one render. The button's
  // sliders slide across and back when it is pressed, and a dot on it shows that filters are on.
  const filterBtn = document.querySelector('.filter-btn');
  const items = views.flatMap((v) => v.products);
  const prices = items.map((p) => p.price);
  const low = Math.floor(Math.min(...prices));
  const high = Math.ceil(Math.max(...prices));
  const freshFilter = () => ({ sort: 0, max: high, tags: new Set() });
  let draft = freshFilter();
  const priceInput = document.getElementById('filter-price');
  const applyBtn = document.getElementById('filter-apply');
  Object.assign(priceInput, { min: low, max: high, step: 1 });
  const pill = (host, label, onTap) => {
    const b = el('button', 'ftag', label);
    b.type = 'button';
    b.dir = 'auto';
    b.addEventListener('click', () => { onTap(); syncFilters(); });
    host.appendChild(b);
    return b;
  };
  const sortPills = ['Recommended', 'Lowest price', 'Highest price'].map((label, i) => pill(document.getElementById('filter-sort'), SiteCopy.t(label), () => { draft.sort = i; }));
  // every keyword once, the most used first
  const counts = new Map();
  items.forEach((p) => new Set(keywordsOf(p)).forEach((k) => counts.set(k, (counts.get(k) || 0) + 1)));
  const tagsHost = document.getElementById('filter-tags');
  const tagPills = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a))
    .map((k) => [k, pill(tagsHost, k, () => { if (!draft.tags.delete(k)) draft.tags.add(k); })]);
  document.getElementById('filter-tags-field').hidden = !tagPills.length;
  function syncFilters() {
    sortPills.forEach((b, i) => b.setAttribute('aria-pressed', String(draft.sort === i)));
    tagPills.forEach(([k, b]) => b.setAttribute('aria-pressed', String(draft.tags.has(k))));
    priceInput.value = draft.max;
    document.getElementById('filter-price-text').textContent = draft.max >= high ? SiteCopy.t('Any price') : SiteCopy.t('Up to {price}', { price: fmtPrice(draft.max) });
    const count = items.filter((p) => (state.category === null || state.category === p.section) && (!state.query || scores.get(p) < Infinity) && passes(p, draft)).length;
    applyBtn.textContent = SiteCopy.t('Show {count} items', { count });
    applyBtn.disabled = !count;
  }
  priceInput.addEventListener('input', () => { draft.max = Number(priceInput.value); syncFilters(); });
  document.getElementById('filter-clear').addEventListener('click', () => { draft = freshFilter(); syncFilters(); });
  filterBtn.addEventListener('click', () => {
    filterBtn.classList.add('is-tuning');
    const f = state.filter || freshFilter();
    draft = { ...f, tags: new Set(f.tags) };
    syncFilters();
  });
  filterBtn.addEventListener('animationend', () => filterBtn.classList.remove('is-tuning'));
  applyBtn.addEventListener('click', () => {
    const sortChanged = draft.sort !== (state.filter?.sort || 0);
    state.filter = draft;
    if (sortChanged) views.forEach((v) => {
      v.base ||= v.products;
      v.products = draft.sort ? [...v.base].sort((a, b) => (a.price - b.price) * (draft.sort === 1 ? 1 : -1)) : v.base;
      v.el.querySelector('.section-row').append(...v.products.map((p) => p.node));
    });
    filterBtn.classList.toggle('is-on', draft.sort > 0 || draft.max < high || draft.tags.size > 0);
    render();
  });

  render(false);
  firstRender = false;
  // A card, chip or offer photo starts as it nears the screen: from below, or as the catalog slides in (a tap on the Catalog tab
  // or a swipe). Those on the screen start at high priority, ahead of the gallery's photos and of the queue below; an item's
  // window photo waits for the end of the queue, or for the first touch on its card (the item window shows the card's photo
  // until its own has loaded). Each photo is decoded as it arrives and then drawn in its card's own
  // frame, so it never shows blank for a moment.
  const ready = (img) => Promise.resolve(img.decode?.()).then(() => steady(img), () => {});   // decode() waits for the file
  const productOf = new Map();
  views.forEach((v) => v.products.forEach((p) => { if (p.node) productOf.set(p.node, p); }));
  const nearBy = (node, onScreen) => {
    const p = productOf.get(node), img = p ? cardPhoto(p) : node;
    if (img) { startPhoto(img, onScreen ? 'high' : 'auto'); ready(img); }
  };
  const near = window.IntersectionObserver && new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    near.unobserve(en.target);
    nearBy(en.target, en.boundingClientRect.top < innerHeight);
  }), { rootMargin: '0px 0px 100% 0px' });
  [...productOf.keys(), ...offersEl.querySelectorAll('img.offer-img'), ...chipsEl.querySelectorAll('img.chip-photo')].forEach((node) => near?.observe(node));   // without the observer the queue below still brings every photo
  // Every category's photos must be in before the visitor switches to it: a hidden card (another category, or behind
  // SEE MORE) never comes near the screen, so the observer above never starts it, and a switch then showed an empty card
  // until its photo arrived (Dec 11, 20:25). So they load in the order the visitor will see them, a batch at a time, starting
  // on Home once the intro is over and the first Top picks photo is in: the offers (the same files as Top picks, so each is
  // fetched once), the category chips, the first category's shown cards, each next category's shown cards, the hidden cards,
  // and last the item windows' photos. A batch starts when the one before has loaded, or after 1.5 s, so one slow photo holds
  // nothing. While the visitor is near the gallery band on Home its photos go first: the queue waits for them (at most 3 s).
  // What is on the catalog's screen starts through the observer above, whatever the queue is doing.
  const within = (imgs, ms) => Promise.race([Promise.all(imgs.map((img) => img && ready(img))), new Promise((go) => setTimeout(go, ms))]);
  const band = document.querySelector('.gallery-card')?.closest('section');
  // The Catalog tab shown: the gallery's extra photos still downloading on Home (about 93 kB on a slow line) stop, so the
  // catalog's chips and cards get the line; they start again when Home is shown (Dec 12: Catalog opened just after the intro
  // painted its photos 6.5 s after the tap on Chrome 3G). A removed src ends the browser's request without an error event,
  // and a pending decode() fails quietly (carousel.js and ready() catch it). Extras made while Catalog is up (after the
  // page's load) are stopped by the queue below.
  const extras = () => [...document.querySelectorAll('.gallery-card')].flatMap((c) => c._extras || []);
  const tab = (i) => document.querySelector(`.tab[data-index="${i}"]`)?.hasAttribute('aria-current');
  const hold = () => tab(1) && extras().forEach((img) => {
    if (!img.complete) { img.dataset.held = img.getAttribute('src'); img.removeAttribute('src'); }
  });
  // A screen ahead while the visitor scrolls the catalog: the observer above measures against the window, but the catalog
  // scrolls inside its .page, which clips a card below it, so its margin never looked ahead (idea 3.1). This one measures
  // against the .page itself; it acts only while the Catalog tab is shown, and starts again on each switch to it, so the
  // cards it finds then are counted afresh. A card it finds starts at normal priority.
  const catalogPage = wrapEl.closest('.page');
  const ahead = window.IntersectionObserver && catalogPage && new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting || !tab(1)) return;
    ahead.unobserve(en.target);
    nearBy(en.target, false);
  }), { root: catalogPage, rootMargin: '0px 0px 100% 0px' });
  const lookAhead = () => { if (ahead && tab(1)) { ahead.disconnect(); productOf.forEach((_, node) => ahead.observe(node)); } };
  window.MutationObserver && new MutationObserver(() => lookAhead() || hold() || tab(0) && extras().forEach((img) => {
    if (img.dataset.held) { img.src = img.dataset.held; delete img.dataset.held; img.decode?.().catch(() => {}); }
  })).observe(document.querySelector('.tabbar') || document.body, { subtree: true, attributeFilter: ['aria-current'] });
  lookAhead();
  async function loadInOrder() {
    const shown = views.map((v) => v.products.slice(0, PREVIEW_COUNT).map(cardPhoto));
    const batches = [[...offersEl.querySelectorAll('img.offer-img')], [...chipsEl.querySelectorAll('img.chip-photo')], ...shown,
      views.flatMap((v) => v.products.slice(PREVIEW_COUNT).map(cardPhoto))];
    await within([firstPick], 3000);
    for (const [i, batch] of batches.entries()) {
      const at = band?.getBoundingClientRect();   // near the gallery on Home: on the stage (not parked) and within two screens
      if (at && at.left >= 0 && at.bottom > 0 && at.top < 2 * innerHeight) await within(extras(), 3000);
      hold();
      batch.forEach((img) => startPhoto(img, i > 2 ? 'low' : 'high'));
      await within(batch, 1500);
    }
    productOf.forEach(warmWindow);
    // Once they are all in (each batch above waits 1.5 s at most, so on a slow line most are still arriving), the service
    // worker may save the other photos for offline (sw.js "page-photos-done"): saving them sooner shared the slow line
    // with the photos the visitor needs first (3G review, Dec 18: it began at 19 s, beside the catalog's photos).
    await within([...batches.flat(), ...windowImages.values()], 20000);
    navigator.serviceWorker?.ready.then((registration) => registration.active?.postMessage({ type: 'page-photos-done' }));
  }
  if (introOver()) loadInOrder(); else addEventListener('nextap:intro', () => introOver() && loadInOrder());
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('#search, #search-suggest')) searchInput.blur();   // Search: its blur closes the list
    const card = e.target.closest?.('[data-md-trigger][aria-controls="item-sheet"]');
    if (card && productOf.has(card)) warmWindow(productOf.get(card), 'high');
  }, { capture: true, passive: true });
  // The item window has its own wide photo (cut from the same upload as the card photo). It loads in the background
  // with the card photos, so the window opens on it; one not loaded yet takes over from the card photo once decoded.
  const windowImages = new Map();
  function warmWindow(p, priority = 'low') {   // a tapped card's photo goes first, so its window less often opens on the card crop
    if (!p.windowPhoto || windowImages.has(p.windowPhoto)) return;
    const image = new Image();
    image.fetchPriority = priority;
    image.src = p.windowPhoto;
    windowImages.set(p.windowPhoto, image);
  }
  const windowReady = (p) => { const image = p.windowPhoto && windowImages.get(p.windowPhoto); return Boolean(image && image.complete && image.naturalWidth); };

  /* =========================================================
     ITEM WINDOW
     ========================================================= */
  const NF_MONEY = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  const totalEl = document.getElementById('sheet-total');
  const totalWasEl = document.getElementById('sheet-total-was');
  let addLabelTimer = 0;
  totalEl.format = NF_MONEY;
  const photoTrack = document.getElementById('photo-track');
  const sheetName = document.getElementById('sheet-name');
  const sheetDesc = document.getElementById('sheet-desc');
  const sheetPrice = document.getElementById('sheet-price');
  const qtyEl = document.getElementById('qty');
  const addCartBtn = document.getElementById('add-cart');
  const addNote = document.getElementById('add-note');   // after an add: the item is in the cart, other choices add another kind
  const sheetClose = document.getElementById('sheet-close');
  const itemSheet = sheetClose.closest('dialog');
  const optionsHost = document.getElementById('option-groups');
  const sheetDetails = document.getElementById('sheet-details');
  const cartPhotoWarm = el('div', 'cart-photo-warm');
  document.body.appendChild(cartPhotoWarm);

  let current = null;
  let sheetState = { qty: 1, choices: {} };   // option group id -> selected choice ids
  let editing = null;   // { item, commit } while the window edits a cart line; null when adding

  const selectedFor = (group) => sheetState.choices[group.id] || [];
  const selectedOptions = () => current.options.flatMap((group) => group.choices.filter((choice) => selectedFor(group).includes(choice.id)).map((choice) => ({ ...choice, group: group.label })));
  const optionDelta = () => selectedOptions().reduce((sum, choice) => sum + choice.price, 0);

  const missingChoice = () => current.options.some((group) => group.required && !selectedFor(group).length);
  function syncOptionGroups() {
    // Update checked and disabled state in place so picking an option preserves its focused row node.
    current.options.forEach((group, i) => {
      const selected = selectedFor(group);
      const maxed = group.selection === 'multi' && selected.length >= group.max;
      const rows = optionsHost.children[i].querySelector('.options').children;
      group.choices.forEach((choice, j) => {
        const checked = selected.includes(choice.id);
        const row = rows[j];
        row.setAttribute('aria-checked', String(checked));
        // a sold-out or refused row stays focusable and reads as disabled (final-next: aria-disabled); its click is ignored
        if (choice.soldOut || (maxed && !checked)) row.setAttribute('aria-disabled', 'true');
        else row.removeAttribute('aria-disabled');
      });
    });
    addCartBtn.disabled = current.soldOut || missingChoice();
    // the label follows the required picks until an add (the Added / Add another labels, timer set) takes it over
    if (!addLabelTimer) addCartBtn.textContent = SiteCopy.t(current.soldOut ? 'Sold out' : addCartBtn.disabled ? 'Pick your options' : editing ? 'Update item' : 'Add to cart');
  }

  function renderChoice(choice, group, row) {
    const multi = group.selection === 'multi';
    // a div, not a button: a choice has no button press or wobble (final-next's selection row), but it takes focus and keys
    const button = el('div', 'sel-row');
    button.tabIndex = 0;
    button.setAttribute('role', multi ? 'checkbox' : 'radio');
    button.innerHTML = `<span class="sel-ctl" aria-hidden="true"><svg viewBox="0 0 100 100"><use href="#${multi ? 'sc-box' : 'sc-radio'}"/></svg></span>`;
    // The name wraps inside its grid cell; the price sits under it. A free option has no price line.
    const text = el('span', 'sel-text');
    const name = el('span', 'sel-name', choice.label);
    name.dir = 'auto';
    // a choice that is another item of the menu (an add-on, a pick in a combo) shows that item's photo over its name
    if (choice.photo) { const photo = el('img', 'sel-photo'); photo.src = choice.photo; photo.alt = ''; photo.loading = 'lazy'; photo.decoding = 'async'; text.appendChild(photo); }
    text.appendChild(name);
    if (choice.soldOut) text.appendChild(el('span', 'sel-state', SiteCopy.t('Sold out')));
    else if (choice.price > 0) text.appendChild(el('span', 'sel-price', `+${choice.price} ${CURRENCY}`));
    button.appendChild(text);
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') === 'true') return;
      const selected = selectedFor(group).includes(choice.id);
      const picked = selectedFor(group);
      sheetState.choices[group.id] = !multi ? [choice.id]
        : selected ? picked.filter((id) => id !== choice.id) : [...picked, choice.id];
      // a picked choice with its own photo turns the window's photos to it, and they stay there until swiped (owner)
      // (the first slide when the choice's photo is the item's own)
      if (choice.view && !selected && window.sheetCarousel) {
        const at = choice.view === current.windowPhoto ? 0 : (current.morePhotos || []).indexOf(choice.view) + 1;
        if (at >= 0) { window.sheetCarousel.go(at); window.sheetCarousel.hooks.hold(); }
      }
      syncOptionGroups();
      updatePrice();
    });
    button.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); button.click(); return; }
      if (multi) return;
      const rtl = document.documentElement.dir === 'rtl';   // the option picker's arrow keys follow the reading direction
      const step = event.key === 'ArrowDown' || event.key === (rtl ? 'ArrowLeft' : 'ArrowRight') ? 1
        : event.key === 'ArrowUp' || event.key === (rtl ? 'ArrowRight' : 'ArrowLeft') ? -1 : 0;
      if (!step) return;
      event.preventDefault();
      const enabled = [...row.querySelectorAll('.sel-row:not([aria-disabled="true"])')];
      enabled[(enabled.indexOf(button) + step + enabled.length) % enabled.length]?.focus();
    });
    row.appendChild(button);
  }

  // Each item's option rows (and their listeners) are built the first time its window opens and kept: reopening an
  // item, or opening it again from the cart, puts the same rows back instead of building them again on the tap.
  const builtGroups = new WeakMap();
  function renderGroups(product) {
    const built = builtGroups.get(product);
    if (built) {
      if (optionsHost.firstElementChild !== (built[0] || null) || optionsHost.childElementCount !== built.length) optionsHost.replaceChildren(...built);
      syncOptionGroups();
      return;
    }
    optionsHost.replaceChildren();
    product.options.forEach((group, i) => {
      const wrap = el('section', 'option-group');
      // heading: the group's name, its Required or Optional pill, and the choice rule under it
      const head = el('div', 'og-head');
      const label = el('p', 'group-label', group.label);
      label.dir = 'auto';
      label.id = `og-${i}`;
      label.appendChild(el('span', `og-req${group.required ? ' is-required' : ''}`, SiteCopy.t(group.required ? 'Required' : 'Optional')));
      head.append(label, el('p', 'og-help', SiteCopy.t(group.selection === 'multi' ? 'Choose up to {max}' : 'Choose 1', { max: group.max })));
      wrap.appendChild(head);
      const row = el('div', 'options');
      row.setAttribute('role', group.selection === 'multi' ? 'group' : 'radiogroup');
      row.setAttribute('aria-labelledby', label.id);
      wrap.appendChild(row);
      optionsHost.appendChild(wrap);
      group.choices.forEach((choice) => renderChoice(choice, group, row));
    });
    // Three choices to a row, always, and a word never breaks (owner). A name has 67px at 12px beside its circle
    // (site.css, .options). Only a word wider than that (none in the demo menu) lets its own choice take two columns.
    // Words are measured off-screen once, when the rows are built; a hyphen is a break point too.
    const font = document.documentElement.dir === 'rtl' ? 'Tajawal' : '"Open Sans"';
    [...optionsHost.children].forEach((wrap, i) => product.options[i].choices.forEach((choice, j) => {
      if (Math.max(...choice.label.replace(/-/g, '- ').split(/\s+/).map((word) => textWidth(word, `400 12px ${font}`))) > 67) wrap.querySelector('.options').children[j].style.gridColumn = 'span 2';
    }));
    builtGroups.set(product, [...optionsHost.children]);
    syncOptionGroups();
  }

  // The unit price is fixed when the window fills; only the counter and total update below.
  function updatePrice() {
    qtyEl.setAttribute('value', String(sheetState.qty));
    document.getElementById('qty-minus').disabled = sheetState.qty <= 1;
    totalEl.setAttribute('value', String(Math.round((current.price + optionDelta()) * sheetState.qty * 100) / 100));
    // a deal's total also shows the original total struck through (final-next's sheet-total-was)
    totalWasEl.hidden = !current.was;
    totalWasEl.textContent = current.was ? (Math.round((current.was + optionDelta()) * sheetState.qty * 100) / 100).toFixed(2) : '';
  }

  // the photo the window shows: the swipe carousel (carousel.js) moves the slides, so its index is the slide
  const slideIndex = () => window.sheetCarousel?.index() ?? 0;

  // "Label: value" line (final-next's .sheet-fact and .sheet-includes)
  const factLine = (className, label, value) => {
    const line = el('div', className);
    const text = el('span', '', value);
    text.dir = 'auto';
    line.append(el('strong', '', label), ': ', text);
    return line;
  };

  // A clothing product's size chart (domain/size-chart.ts, owner Dec 17): a closed "Size chart" line that opens to the
  // table, sizes down the side and the owner's measurements across, in cm or in. A native <details>, so it needs no script.
  function sizeChartBlock(chart) {
    const block = el('details', 'sheet-size');
    block.append(el('summary', 'sheet-size-open', `${SiteCopy.t('Size chart')} (${chart.unit})`));
    const table = el('table', 'sheet-size-table');
    const head = el('tr');
    head.append(el('th', '', SiteCopy.t('Size')), ...chart.columns.map((name) => Object.assign(el('th', '', name), { dir: 'auto' })));
    table.append(head, ...chart.rows.map((row) => {
      const line = el('tr');
      line.append(el('th', '', row.size), ...row.values.map((value) => el('td', '', value)));
      return line;
    }));
    const wrap = el('div', 'sheet-size-wrap');
    wrap.append(table);
    block.append(wrap);
    return block;
  }

  // One row of keywords separated by dots (owner): the facts ("Ready in 5 minutes", "Serves 2") then the tags;
  // then the items it includes, when there are any, as a "Label: value" line.
  const builtDetails = new WeakMap();
  function renderDetails(details) {
    if (details && builtDetails.has(details)) {
      const kept = builtDetails.get(details);
      if (sheetDetails.firstElementChild !== (kept[0] || null) || sheetDetails.childElementCount !== kept.length) sheetDetails.replaceChildren(...kept);
      return;
    }
    const words = [
      ...(details?.facts || []).map(({ label, value }) => `${label} ${value}`),
      ...(details?.tags || []),
    ].map((word) => Object.assign(el('span', 'sheet-tag', word), { dir: 'auto' }));
    const row = words.length ? [el('div', 'sheet-tags')] : [];
    row[0]?.append(...words);
    const includes = details?.includes?.length ? [factLine('sheet-includes', SiteCopy.t('Includes'), details.includes.join(SiteCopy.t(', ')))] : [];
    const chart = details?.sizeChart ? [sizeChartBlock(details.sizeChart)] : [];
    sheetDetails.replaceChildren(...row, ...includes, ...chart);
    if (details) builtDetails.set(details, [...row, ...includes, ...chart]);
  }

  // The file the item's card (or offer card) already shows, so the window can show it at once while its own window file
  // is still loading, instead of an empty frame.
  // Any copy of it on the page counts: its card, an offer card, or its line in the cart (Edit opens the window from the cart
  // before the catalog's card photo has loaded, and the window then waited for a file the cart already showed, Dec 14).
  function loadedPhoto(p) {
    const ready = [...document.images].find((img) => img.getAttribute('src') === p.photo && img.complete && img.naturalWidth);
    return ready ? ready.currentSrc : '';
  }

  // When the window scrolls, something is always cut at the price bar's edge, so it is plain that there is more below (owner).
  // With options, that is the first group: its heading shows just above the edge with its choices under it. Run once as the
  // window opens (morph-dialog.js), before its boxes are read for the flight, so its one layout serves both; nothing runs
  // while it moves or scrolls. All boxes are read first and the few style changes are written after, and the answer is kept
  // per item and screen size, so opening the same item again reads nothing.
  // 1. Too tall to show the first group's heading: the description (3 lines with options) loses lines, down to one, with More.
  // 2. The edge in a gap between rows, as after a whole group: the window is made a little shorter (72px at most) so the
  //    row of choices above the gap is cut, never a clean break that looks like the last option.
  const sheetBox = itemSheet.querySelector('.sheet');
  // See more opens the rest of the description; See less, under the opened text, closes it again (owner, Dec 13).
  const sheetMore = Object.assign(el('button', 'sheet-more text-link', SiteCopy.t('See more')), { type: 'button', hidden: true });
  sheetDesc.after(sheetMore);
  const openDesc = (open) => {
    sheetDesc.classList.toggle('is-open', open);
    sheetMore.textContent = SiteCopy.t(open ? 'See less' : 'See more');
  };
  sheetMore.addEventListener('click', () => openDesc(!sheetDesc.classList.contains('is-open')));
  const fitKept = new Map();
  const applyFit = (fit) => {
    sheetBox.style.maxHeight = fit.height ? `${fit.height}px` : '';
    sheetBox.style.setProperty('--desc-lines', fit.lines);
    sheetMore.hidden = !fit.more;
  };
  itemSheet._fit = () => {
    const key = `${current.id}|${innerWidth}x${innerHeight}`;
    openDesc(false);
    if (fitKept.has(key)) return applyFit(fitKept.get(key));
    applyFit({ height: 0, lines: 3, more: false });
    // reads: one layout
    const fit = { height: 0, lines: 3, more: false };
    const z = Number(document.querySelector('.app').dataset.scale) || 1;
    const over = sheetBox.scrollHeight - sheetBox.clientHeight;
    const hidden = sheetDesc.scrollHeight - sheetDesc.clientHeight;   // description text past its 3 lines (0 without options)
    const edge = sheetBox.querySelector('.sheet-foot').getBoundingClientRect().top;
    const boxHeight = sheetBox.getBoundingClientRect().height / z;
    const desc = sheetDesc.getBoundingClientRect();
    const head = sheetBox.querySelector('.og-head')?.getBoundingClientRect();
    const rows = [...sheetBox.querySelectorAll('.sheet-head, .sheet-tags, .sheet-includes, .sheet-desc, .og-head, .sel-row')].map((node) => [node, node.getBoundingClientRect()]);
    const line = (parseFloat(getComputedStyle(sheetDesc).lineHeight) || 19) * z;
    // the whole description fits without scrolling: shown in full
    if (over + hidden <= 1) fit.lines = 'none';
    else fit.more = hidden > 1;
    let lift = 0;
    if (fit.lines !== 'none' && head && head.bottom > edge - 4 * z) {
      const shown = Math.round(desc.height / line);
      const cut = Math.min(shown - 1, Math.ceil((head.bottom - edge + 4 * z) / line));
      if (cut > 0) { fit.lines = shown - cut; fit.more = true; lift = cut * line; }
    }
    if (fit.lines !== 'none' && over - lift / z > 1) {
      // the boxes as they will be once the description is shorter: everything under it moves up by the same amount
      const moved = rows.map(([node, r]) => (node === sheetDesc ? { top: r.top, bottom: r.bottom - lift, height: r.height - lift }
        : r.top >= desc.bottom - 1 ? { top: r.top - lift, bottom: r.bottom - lift, height: r.height } : r));
      if (!moved.some((r) => r.top < edge - 10 * z && r.bottom > edge + 6 * z)) {
        const above = moved.filter((r) => r.height && r.bottom <= edge + 6 * z).pop();
        const shorter = above ? (edge - above.bottom) / z + Math.min(14, above.height / z / 2) : 0;
        // the new height comes from the window as drawn: the screen can hold it below its own limit, so a limit cut from that would not move the edge
        if (shorter > 0 && shorter < 72) fit.height = Math.floor(boxHeight - shorter);
      }
    }
    // writes
    applyFit(fit);
    if (document.fonts?.status !== 'loading') fitKept.set(key, fit);
  };

  const measure = document.createElement('canvas').getContext('2d');
  const textWidth = (text, font) => { measure.font = font; return measure.measureText(text).width; };

  // Edit mode (cart line): the window opens on the line's saved choices and quantity; Save hands the line back to the cart.
  function openSheet(p, edit = null) {
    current = p;
    editing = edit;
    cartPhotoWarm.style.backgroundImage = p.photo ? `url("${p.photo}")` : '';
    sheetState = { qty: edit ? edit.item.qty : 1, choices: Object.fromEntries(p.options.map((group) => [group.id, edit
        ? group.choices.filter((choice) => edit.item.options.some((option) => option.name === group.label && option.value === choice.label)).map((choice) => choice.id)
        : []])) };
    addLabelTimer = clearTimeout(addLabelTimer);   // undefined: no add is in flight, so syncOptionGroups (from renderGroups below) sets the label
    addNote.hidden = true;

    // The slides are rebuilt only for a different photo: reopening the same item keeps its decoded photos instead of
    // making new images that paint blank while the window grows. One photo is shown alone (no dots, no auto-advance);
    // an item with more photos gets one slide each, its own photo first, and the carousel's dots.
    const morePhotos = p.morePhotos || [];
    const windowSrc = [p.windowPhoto || p.photo || '', ...morePhotos].join(' ');
    if (photoTrack.dataset.photo !== windowSrc) {
      photoTrack.dataset.photo = windowSrc;
      const late = p.windowPhoto && !windowReady(p);
      const slide = (src) => {
        const node = el('div', 'photo-slide');
        if (src) {
          // a wide photo loaded ahead (warmWindow) is used as it is: already decoded, so the open's flight can show it
          const warmed = windowImages.get(src);
          const image = warmed && warmed.complete && warmed.naturalWidth ? warmed : new Image();
          image.alt = '';
          image.decoding = 'sync';   // drawn in the window's first frame, not a moment later
          if (image !== warmed) image.src = src;
          // a file that is not in yet: the slide shows its soft tone and the photo fades in when it arrives, instead of the
          // frame sitting empty and the picture popping in (owner, Dec 14)
          if (!image.complete) { node.classList.add('is-loading'); image.onload = () => node.classList.remove('is-loading'); }
          node.appendChild(image);
        }
        return node;
      };
      const first = !p.photo ? '' : p.windowPhoto && !late ? p.windowPhoto : loadedPhoto(p) || p.photo;
      photoTrack.replaceChildren(slide(first), ...morePhotos.map(slide));
      if (late) {
        warmWindow(p);
        const next = windowImages.get(p.windowPhoto);
        next.decode().then(() => {
          const image = photoTrack.dataset.photo === windowSrc && photoTrack.firstElementChild?.querySelector('img');
          if (!image) return;
          // the wide photo fades in over the card photo it replaces, instead of the picture changing its crop at once
          const wide = new Image();
          wide.alt = '';
          wide.decoding = 'sync';
          wide.src = p.windowPhoto;
          image.after(wide);
          if (reduceMotion.matches || !wide.animate) { image.remove(); return; }
          wide.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' }).finished.then(() => image.remove(), () => image.remove());
        }, () => {});
      }
    }
    photoTrack.parentElement.classList.toggle('is-single', !morePhotos.length);
    sheetBox.classList.toggle('has-options', p.options.length > 0);
    // back to the first photo; the dots are made for the slides (carousel.js)
    window.sheetCarousel?.reset();
    window.sheetCarousel?.hooks.resume();   // a photo held by a picked choice in the last window plays on again

    sheetName.dir = 'auto';
    if (sheetName.textContent !== p.name) sheetName.textContent = p.name;
    sheetDesc.dir = 'auto';
    if (sheetDesc.textContent !== (p.longDesc ?? '')) sheetDesc.textContent = p.longDesc ?? '';
    renderDetails(p.details);
    renderGroups(p);
    // a deal shows its original price struck through under the price (owner, Dec 11)
    sheetPrice.innerHTML = `<span>${SiteEscape.html(p.price.toFixed(2))} <span class="cur">${SiteEscape.html(CURRENCY)}</span></span>${p.was ? `<s class="sheet-was">${SiteEscape.html(p.was.toFixed(2))}</s>` : ''}`;
    // a name wider than the room the price leaves steps down a size; the text is measured off-screen, so nothing is laid out
    const font = document.documentElement.dir === 'rtl' ? 'Tajawal' : 'Poppins';
    const room = 290 - textWidth(`${p.price.toFixed(2)} `, `600 18px ${font}`) - textWidth(CURRENCY, `600 14.4px ${font}`);
    sheetName.classList.toggle('is-long', textWidth(p.name, `600 20px ${font}`) > room);
    updatePrice();

    sheetClose.setAttribute('aria-label', SiteCopy.t('Close'));
  }

  document.getElementById('qty-minus').addEventListener('click', () => { sheetState.qty = Math.max(1, sheetState.qty - 1); updatePrice(); });
  document.getElementById('qty-plus').addEventListener('click', () => { sheetState.qty = Math.min(99, sheetState.qty + 1); updatePrice(); });
  // Tap the count to type one (owner, Dec 11): a field with the number pad takes the number's place; Done, Enter or a tap
  // elsewhere keeps it (1 to 99), an empty field keeps the old count. The cart's line counts use the same (cart.js).
  window.editQty = (host, value, apply) => {
    if (host.querySelector('.qty-input')) return;
    const input = document.createElement('input');
    input.className = 'qty-input';
    input.type = 'text';
    input.inputMode = 'numeric';
    input.maxLength = 2;
    input.autocomplete = 'off';
    input.enterKeyHint = 'done';
    input.setAttribute('aria-label', SiteCopy.t('Quantity'));
    input.value = String(value);
    host.classList.add('is-editing');
    host.append(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (keep) => {
      if (done) return;
      done = true;
      const n = parseInt(input.value, 10);
      input.remove();
      host.classList.remove('is-editing');
      if (keep && n >= 1 && n !== value) apply(Math.min(99, n));
    };
    // Arabic-Indic and Persian digits (an Arabic phone's number pad, owner, Dec 12) turn into 0-9: \D alone dropped them
    input.addEventListener('input', () => { input.value = input.value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => d.charCodeAt() & 15).replace(/\D/g, '').slice(0, 2); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  };
  qtyEl.parentElement.addEventListener('click', () => window.editQty(qtyEl.parentElement, sheetState.qty, (qty) => { sheetState.qty = qty; updatePrice(); }));
  // Hold + or - to count fast (owner, Dec 11: big orders, up to 99 a line): after .4s the button repeats, quicker as it
  // goes, for the item window's counter and the cart's. The release that ends a hold adds nothing more.
  // Each step of a hold taps on Android, a little longer as it speeds up (owner, Dec 12: feel it grow, 10 to 25 ms).
  // iPhone can't: from iOS 26.5 only a real tap on a switch ticks, so a hold ticks once, as the finger lifts (the
  // release lands on the .tap-hit label: its switch flips and ticks, and skipTap stops it counting one more).
  let holdTimer = 0, held = false, skipTap = 0;
  const STEPS = '.step-btn, .cart-qty-btn';
  const stopHold = () => clearTimeout(holdTimer);
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest?.(STEPS);
    held = false;
    stopHold();
    if (!b || b.disabled) return;
    let step = 200;
    const tick = () => {
      held = true;
      b.click();
      navigator.vibrate?.(30 - step / 10 | 0);   // 10 ms at the start, 25 ms at full speed
      if (!b.isConnected || b.disabled || b.getAttribute('aria-disabled') === 'true') return;
      step = Math.max(50, step * 0.85);
      holdTimer = setTimeout(tick, step);
    };
    holdTimer = setTimeout(tick, 400);
  });
  addEventListener('pointerup', stopHold, true);
  addEventListener('pointercancel', stopHold, true);
  // A real press of a choice, + or -, or the order type taps (siteTap, below; nothing on iPhone, whose tap is the label's).
  document.addEventListener('click', (e) => {
    const c = e.isTrusted && e.target.closest?.(STEPS + ', .sel-row, .cart-seg');
    if (held && c?.matches(STEPS)) {
      held = false;
      e.stopImmediatePropagation();
      if (e.target.closest('.tap-hit')) skipTap = 1; else e.preventDefault();
    } else if (c && c.getAttribute('aria-disabled') !== 'true') window.siteTap();
  }, true);

  // The photo the flight carries. A photo that has not decoded yet still flies, with its URL (final-next's flight never skips).
  function visiblePhotoUrl() {
    const image = photoTrack.children[slideIndex()]?.querySelector('img');
    if (!image) return '';
    return image.complete && image.naturalWidth ? image.currentSrc : (image.currentSrc || image.src);
  }

  function flyToCart(photoUrl, onLand) {
    const to = document.querySelector('.tab[data-index="2"]')?.getBoundingClientRect();
    if (!photoUrl || !to?.width || reduceMotion.matches) {   // one media query for the page, not a new one per add (idea 7.10)
      onLand();
      return;
    }
    const from = addCartBtn.getBoundingClientRect();
    const zoom = Number(document.querySelector('.app').dataset.scale) || 1;
    const frame = itemSheet.getBoundingClientRect();
    const ghost = el('div', 'cart-fly');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.backgroundImage = `url("${photoUrl}")`;
    // the 44 px ghost starts and ends centred on its boxes (final-next's flyToCart)
    const size = 44;
    const startX = from.left + from.width / 2 - size / 2;
    const startY = from.top + from.height / 2 - size / 2;
    const endX = to.left + to.width / 2 - size / 2;
    const endY = to.top + to.height / 2 - size / 2;
    ghost.style.left = `${(startX - frame.left) / zoom}px`;
    ghost.style.top = `${(startY - frame.top) / zoom}px`;
    ghost.style.setProperty('--fly-dx', `${(endX - startX) / zoom}px`);
    ghost.style.setProperty('--fly-dy', `${(endY - startY) / zoom}px`);
    itemSheet.appendChild(ghost);
    const land = () => { ghost.remove(); onLand(); };
    const animation = ghost.getAnimations()[0];
    if (animation) animation.finished.then(() => { land(); const b = document.querySelector('.cart-badge'); b.classList.remove('is-pop'); b.offsetWidth; b.classList.add('is-pop'); }, land);
    else land();
  }

  // A light tap on deliberate presses (owner, Dec 11). Android: navigator.vibrate as the photo lands (add to cart), on
  // a confirmed order and on Copy (window.siteTap, also used by cart.js and windows.js), and on the press of a choice,
  // + or -, or the order type; at most one per 120 ms, and a held + or - taps once. iPhone Safari has no vibrate and,
  // since iOS 26.5, ticks only when a real tap lands on a switch's label: each TAPS control gets a clear label with a
  // hidden switch (put back when the control is rebuilt). The tap stops at the label and the switch's change clicks the
  // control, so handlers see the control as target. Screen readers skip both; a disabled control's label takes no tap
  // (site.css .tap-hit).
  let tapAt = 0;
  window.siteTap = () => { if (Date.now() - tapAt > 120) { tapAt = Date.now(); navigator.vibrate?.(10); } };
  const TAPS = '#add-cart, #vf-copy, .wifi-copy, .cart-confirm:not(.cart-browse), .sel-row, .step-btn, .cart-qty-btn, .cart-seg';
  if (!navigator.vibrate) {
    let queued = 0;
    const label = () => {
      queued = 0;
      for (const btn of document.querySelectorAll(TAPS)) {
        if (btn.querySelector('.tap-hit')) continue;
        const hit = el('label', 'tap-hit');
        hit.ariaHidden = 'true';
        hit.innerHTML = '<input type="checkbox" switch tabindex="-1">';
        hit.onclick = (e) => e.stopPropagation();
        hit.firstChild.onchange = () => skipTap ? skipTap = 0 : btn.click();
        btn.append(hit);
      }
    };
    label();
    // Only an added element can be a new button: text changes (a counting number redraws every frame) wake nothing (idea 7.2).
    new MutationObserver((records) => {
      if (records.some((r) => [...r.addedNodes].some((n) => n.nodeType === 1))) queued ||= requestAnimationFrame(label);
    }).observe(document.body, { childList: true, subtree: true });
  }

  // Cart Edit (cart.js): opens the item window for a cart line; the line's product must still be in the catalog.
  window.editCartItem = (item, commit) => {
    const product = PRODUCTS.find((candidate) => candidate.id === item.productId);
    if (product) openSheet(product, { item, commit });
  };

  addCartBtn.addEventListener('click', () => {
    const chosen = selectedOptions();
    const qty = sheetState.qty;
    const line = {
      key: [current.id, ...chosen.map((choice) => choice.id)].join('|'),
      name: current.name,
      desc: current.enhanced ? (current.desc || current.longDesc) : chosen.map((choice) => choice.label).join(' · '),
      options: chosen,
      showOptions: current.enhanced,
      price: current.price,
      photo: current.photo,
    };
    if (editing) {
      const { item, commit } = editing;
      editing = null;
      commit(item, line, qty);
      sheetClose.click();
      return;
    }
    // Snapshot the visible decoded photo before the sheet starts closing.
    const photoUrl = visiblePhotoUrl();
    addCartBtn.disabled = true;
    // the button confirms the add for 1.4 s (final-next: "Added 1 to cart"), then reads Add to cart again
    addCartBtn.textContent = SiteCopy.t('Added {count} to cart', { count: qty });
    clearTimeout(addLabelTimer);
    // The window stays open so another kind can be added (owner): the button then reads Add another, and an item with
    // choices says under its total that other choices add another kind, until the window shows another item.
    addLabelTimer = setTimeout(() => { addCartBtn.textContent = SiteCopy.t('Add another'); }, 1400);
    addNote.textContent = SiteCopy.t('In your cart. Change the choices to add another kind.');
    addNote.hidden = !current.options.length;
    flyToCart(photoUrl, () => {
      window.siteTap();
      window.Cart.add(line, qty);
      syncOptionGroups();   // the window may show another item by now, with a required choice still open
    });
  });

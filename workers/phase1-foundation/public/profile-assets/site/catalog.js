
  /* =========================================================
     DATA — read from the embedded site data; catalog-data.js maps it to the constants below
     ========================================================= */
  const SITE_DATA = window.SiteCatalogData.embedded();
  const CURRENCY = SITE_DATA.CURRENCY;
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

  // "ج.م" written inside a text gets its own .cur, so the one rule of site-price-level.ts sizes and levels it wherever a price is
  // written. The words do not change; the tags are unknown ones, so no span style and no receipt picture takes them for its own.
  function markCurrency(node) {
    if (node.nodeType !== 3) {
      const walk = document.createTreeWalker(node, 4), texts = [];
      while (walk.nextNode()) texts.push(walk.currentNode);
      return texts.forEach(markCurrency);
    }
    if (!node.data.includes(CURRENCY) || node.parentElement?.closest('.cur,script,style,option,textarea,svg')) return;
    const [first, ...rest] = node.data.split(CURRENCY), box = el('x-m', 'amt', first);
    for (const words of rest) box.append(el('x-c', 'cur', CURRENCY), words);
    node.replaceWith(box);
  }
  if (CURRENCY === 'ج.م') {
    new MutationObserver((changes) => changes.forEach((change) => change.addedNodes.forEach(markCurrency))).observe(document.body, { childList: true, subtree: true });
    markCurrency(document.body);
  }

  // A card photo with a blurred preview (SiteData.previews, by media id, keyed here by the photo's address as catalog-data.js
  // builds it) shows it as its background until the file paints over it (.pv in site.css). previewFrame is the gallery's
  // soft look (photo-preview-svg.ts previewBackground) split around the preview, so the page carries one copy of it.
  const RAW = globalThis.__nextapSiteData, PREVIEWS = {};
  for (const id in RAW.previews) PREVIEWS[RAW.media?.[id] ?? `/media/${encodeURIComponent(id)}.avif`] = RAW.previews[id];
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

  function offerCard(o) {
    const card = el('article', 'offer');
    const was = Number.isFinite(o.was) && o.was > 0 ? o.was : null;
    const now = o.priceMinor / 100;   // not parsed from o.price: the currency text (ج.م) has a dot, which the number parse kept
    const pct = was ? Math.round((1 - now / was) * 100) : 0;
    const badge = was ? stickerHTML(o, pct, true) : '';
    const savedAmount = was ? `${(was - now).toFixed(2)} ${CURRENCY}` : '';
    card.innerHTML = `
      <img class="offer-img" src="${SiteEscape.html(o.image)}" alt="" loading="lazy" decoding="async">
      <div class="glass"></div>
      <div class="offer-body glass-variant${was ? ' is-deal' : ''}">
        <div class="offer-title-row">
          <p dir="auto" class="offer-title type-sb">${SiteEscape.html(o.title)}</p>
          ${was ? `<p class="deal-price"><s>${SiteEscape.html(was.toFixed(2))}</s><b>${SiteEscape.html(now.toFixed(2))} <span class="cur">${SiteEscape.html(CURRENCY)}</span></b></p>` : `<p class="offer-price">${SiteEscape.html(now.toFixed(2))} <span class="cur">${SiteEscape.html(CURRENCY)}</span></p>`}
        </div>
        <div class="offer-detail-row">
          <p dir="auto" class="offer-detail">${SiteEscape.html(String(o.detail ?? '').replace(/ (?=ج\.م)/g, '\u00a0'))}${was ? ` · <span class="deal-save">${SiteEscape.html(SiteCopy.t('You save {amount}', { amount: savedAmount }))}</span>` : ''}</p>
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

  /* ---------- Motion ---------- */
  // Everything on this page moves by transform, translate, clip-path or opacity in the browser's own animations, so a busy
  // phone keeps it smooth and nothing is laid out while something moves. Reduced motion lands at once.
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const RTL = document.documentElement.dir === 'rtl' ? -1 : 1;   // the side the next category comes from: 1 the right
  const GLIDE = 'cubic-bezier(.65,0,.35,1)', LAND = 'cubic-bezier(.2,.8,.2,1)';
  const move = (node, frames, duration, easing = LAND, options = {}) => node.animate(frames, { duration: reduceMotion.matches ? 1 : duration, easing, fill: 'both', ...options });
  const measure = document.createElement('canvas').getContext('2d');
  const textWidth = (text, font) => { measure.font = font; return measure.measureText(text).width; };

  /* ---------- Photos ---------- */
  // A card, chip or offer photo carries its file in data-src and starts as it nears the screen: from below, or as the menu
  // slides in. Those on the screen start at high priority, ahead of the gallery's photos and of the queue (loadInOrder).
  // Native lazy loading is not reliable for cards that slide in from the side (iOS Safari leaves them blank until the next
  // scroll). Each photo is decoded as it arrives and then drawn in its card's own frame, so it never shows blank.
  const introOver = () => (document.documentElement.dataset.intro || 'off') === 'off';
  const productOf = new Map();   // a card on the page: its item
  const warmed = new Map();   // window photos loaded ahead (warm)
  function startPhoto(img, priority = 'auto') {
    if (!img?.dataset.src || img.src) return;
    img.loading = 'eager';
    img.fetchPriority = priority;
    img.src = img.dataset.src;
  }
  // decoding="async" lets Safari paint a photo blank until it is decoded again each time it is shown anew, so a photo that
  // has arrived is drawn in the same frame as its card.
  const steady = (img) => { if (img.decoding !== 'sync') img.decoding = 'sync'; };
  const ready = (img) => Promise.resolve(img.decode?.()).then(() => steady(img), () => {});   // decode() waits for the file
  const near = window.IntersectionObserver && new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    near.unobserve(en.target);
    startPhoto(en.target, en.boundingClientRect.top < innerHeight ? 'high' : 'auto');
    ready(en.target);
  }), { rootMargin: '0px 0px 100% 0px' });

  // A press on something that is not a <button> (a card, a door): the same click and keys for all of them.
  function pressable(node, onPress) {
    node.tabIndex = 0;
    node.setAttribute('role', 'button');
    node.addEventListener('click', onPress);
    node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); node.click(); } });
  }
  const priceHTML = (p) => `<p class="product-price${p.was ? ' deal-now' : ''}">${p.was ? `<s class="deal-was">${SiteEscape.html(p.was.toFixed(2))}</s>` : ''}<span>${SiteEscape.html(p.price.toFixed(2))} <span class="cur">${SiteEscape.html(CURRENCY)}</span></span></p>`;

  // One item of the menu: the card (photo, shade, sticker, name, price), which opens the item window, and beside it the +,
  // which adds without opening it (quick-add.js). offer: the wide card of the offers row, with the offer's own line.
  function productCard(p, offer = false) {
    const item = p.item || p;
    const card = el('div', `product${offer ? ' is-offer' : ''}${p.photo ? '' : ' no-photo'}`);
    if (p.soldOut) card.classList.add('is-sold-out');
    const pct = p.was ? Math.round((1 - p.price / p.was) * 100) : 0;
    const sticker = p.soldOut ? `<span class="pc-sold">${SiteEscape.html(SiteCopy.t('Sold out'))}</span>` : p.was ? stickerHTML(p, pct) : '';
    const says = `${p.name}, ${p.soldOut ? SiteCopy.t('Sold out') : fmtPrice(p.price)}`;
    // The morphing dialog maps the card's photo, name and box onto the item window; data-i is the tap counter's item id.
    card.innerHTML = `
      <div class="pc" data-md-trigger data-part="surface" data-i="${SiteEscape.html(p.id)}" aria-controls="item-sheet" aria-label="${SiteEscape.html(says)}">
        ${p.photo ? `<img class="product-photo" data-part="image" data-src="${SiteEscape.html(p.photo)}" width="350" height="440" alt="" decoding="async">` : ''}
        <div class="pc-shade"></div>
        ${sticker}
        <div class="product-info">
          <p dir="auto" class="product-name" data-part="title">${SiteEscape.html(p.name)}</p>
          ${(offer || !p.photo) && p.desc ? `<p dir="auto" class="product-desc">${SiteEscape.html(p.desc)}</p>` : ''}
          ${p.soldOut ? '' : priceHTML(p)}
        </div>
      </div>
      ${p.soldOut ? '' : '<button class="product-add" type="button"></button>'}`;
    const open = card.querySelector('.pc'), add = card.querySelector('.product-add'), img = card.querySelector('.product-photo');
    pressable(open, () => openSheet(item));
    if (add) {
      add.dataset.i = p.id;
      paintAdd(add, item);
      add.addEventListener('click', () => quick().then((q) => q.plus(item, card), () => open.click()));
    }
    if (img) { blur(img); near?.observe(img); }
    productOf.set(open, item);
    (item.nodes ||= []).push(card);
    return card;
  }

  // The + reads the count once the item is in the cart. The cart saves itself in this browser (cart.js); a browser that
  // keeps nothing leaves the +.
  const CART_KEY = `nextap:cart:${RAW.catalog.pageId}`;
  const cartLines = () => { try { return JSON.parse(localStorage.getItem(CART_KEY)).lines || []; } catch { return []; } };
  const countOf = (p, lines = cartLines()) => lines.reduce((sum, line) => sum + (line.productId === p.id ? line.quantity : 0), 0);
  const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v13M5.500 12h13"/></svg>';
  function paintAdd(add, p, lines) {
    const n = countOf(p, lines);
    if (add.dataset.n === String(n)) return;
    add.dataset.n = n;
    const flow = add.querySelector('flow-number');
    if (!n) add.innerHTML = PLUS; else if (flow) flow.setAttribute('value', n); else add.innerHTML = `<flow-number value="${SiteEscape.html(n)}"></flow-number>`;
    add.classList.toggle('has-count', n > 0);
    add.setAttribute('aria-label', `${n || SiteCopy.t('Add to cart')}: ${p.name}`);
  }
  function paintCounts() {
    const lines = cartLines();
    PRODUCTS.forEach((p) => p.nodes?.forEach((card) => { const add = card.querySelector('.product-add'); if (add) paintAdd(add, p, lines); }));
  }

  // quick-add.js: what the + does (the card that turns over, the count's − and +), the cart button that opens to the total,
  // and the list of names. It loads once the menu is on screen and the phone is idle, or at the first touch of a +.
  let quickFile = null;
  const quick = () => (quickFile ||= new Promise((resolve, reject) => {
    const path = '/profile-assets/site/quick-add.js', names = JSON.parse(document.getElementById('nextap-asset-map')?.textContent || '{}');
    document.body.append(Object.assign(document.createElement('script'), { src: names[path] || path, onload: () => resolve(globalThis.SiteQuick), onerror: () => { quickFile = null; reject(); } }));
  }));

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

  /* =========================================================
     STATE + PAGES
     ========================================================= */
  // The menu is one page per category, and only the one on screen is in the document (both, while one turns into the next),
  // so a big menu costs what one category costs. A page is built the first time it is shown, and kept.
  const state = { query: '', filter: null };
  const EDITOR = document.documentElement.dataset.nextapEditor === 'true';
  const sectionsEl = document.getElementById('sections'), wrapEl = document.getElementById('sections-wrap');
  const pageEl = wrapEl.closest('.page'), topEl = document.querySelector('.cat-top');
  const items = SECTIONS.flatMap((s) => PRODUCTS.filter((p) => p.section === s.id));
  // a category the owner's own chip row leaves out still gets its chip, or its items could not be reached
  SECTIONS.forEach((s) => { if (!CHIPS.some((c) => c.category === s.id)) CHIPS.push({ label: s.name || s.title, image: items.find((p) => p.section === s.id && p.photo)?.photo || '', category: s.id }); });
  if (CHIPS[0]?.category !== null) { const at = CHIPS.findIndex((c) => c.category === null); if (at > 0) CHIPS.unshift(...CHIPS.splice(at, 1)); }
  const TONES = ['cream', 'gold', 'wine', 'light'];
  const toneOf = (i) => TONES[i % 4];
  const WAVES = ['M0 0H390V22Q390 8 368 8H344C318 8 322 26 290 26C258 26 262 8 232 8H22Q0 8 0 22Z', 'M0 0H390V22Q390 8 368 8H158C128 8 132 26 100 26C68 26 72 8 46 8H22Q0 8 0 22Z'];
  const wave = (i) => `<svg class="wave" viewBox="0 0 390 27" aria-hidden="true"><path d="${WAVES[i % 2]}"/></svg>`;
  // "12 items", with the words Arabic uses for one, two, a few and many
  const itemsText = (n) => SiteCopy.t(n === 1 ? '1 item' : n === 2 ? '2 items' : n < 11 ? '{n} items' : '{n} items.', { n }).replace(/\.$/, '');
  const inOrder = (list, sort) => (sort ? [...list].sort((a, b) => (a.price - b.price) * (sort === 1 ? 1 : -1)) : list);
  const listOf = (i, f = state.filter) => inOrder(items.filter((p) => (CHIPS[i].category === null || p.section === CHIPS[i].category) && passes(p, f)), f?.sort);

  // All opens on what is on offer today: one item from up to six categories, the discounted ones first. With fewer than
  // three discounts it is simply the menu, starting with each category's first item.
  function forAll() {
    if (state.filter) return { title: CHIPS[0].label, list: listOf(0) };
    const seen = new Set(), pick = (from) => from.filter((p) => !seen.has(p.section) && seen.add(p.section));
    const deals = pick(items.filter((p) => p.was && p.photo && !p.soldOut));
    const list = deals.length > 2 ? deals : [...deals, ...pick(items.filter((p) => p.photo && !p.soldOut)), ...pick(items)];
    return { title: deals.length > 2 ? SiteCopy.t("Today's deals") : CHIPS[0].label, list: list.slice(0, 6) };
  }

  // On a filtered page, under its name: how many items, what is on (a tap takes one off), and Clear.
  function filterLine(n) {
    const f = state.filter, line = el('div', 'filter-line');
    const off = (change) => { const next = { ...f, tags: new Set(f.tags) }; change(next); setFilter(isOn(next) ? next : null); redraw(); };
    const tag = (label, change) => {
      const b = el('button', 'ftag', label);
      b.type = 'button';
      b.dir = 'auto';
      b.ariaLabel = SiteCopy.t('Remove filter: {name}', { name: label });
      b.onclick = () => off(change);
      return b;
    };
    line.append(el('b', '', itemsText(n)));
    if (f.sort) line.append(tag(sortPills[f.sort].textContent, (next) => { next.sort = 0; }));
    if (f.max < high) line.append(tag(SiteCopy.t('Up to {price}', { price: fmtPrice(f.max) }), (next) => { next.max = high; }));
    line.append(...[...f.tags].map((k) => tag(k, (next) => next.tags.delete(k))));
    const clear = el('button', 'text-link', SiteCopy.t('Clear'));
    clear.type = 'button';
    clear.onclick = () => { setFilter(null); redraw(); };
    line.append(clear);
    return line;
  }

  // The category's name, as large as the page is wide: its size comes from the text measured off-screen (no layout).
  // The face and the capitals are the page's own (a template changes both), read once from the item window's name.
  const { fontFamily: HEAD, textTransform } = getComputedStyle(document.getElementById('sheet-name')), CAPS = textTransform === 'uppercase', PULL = RTL < 0 ? 0 : Number(getComputedStyle(document.documentElement).getPropertyValue('--pull') || -0.05);
  function fitWord(node, text, size, room, least) {
    const width = textWidth(CAPS ? text.toUpperCase() : text, `600 ${size}px ${HEAD}`) + PULL * size * [...text].length;
    const fit = Math.min(size, size * room / width);
    node.style.fontSize = `${Math.max(least, fit).toFixed(1)}px`;
    node.classList.toggle('wraps', fit < least);
    return Math.max(0, room - width * fit / size);
  }
  const fitPage = (page) => page.querySelectorAll('[data-fit]').forEach((node) => {
    const left = fitWord(node, node.textContent, ...node.dataset.fit.split(' ').map(Number));
    if (node.classList.contains('big-word')) node.style.setProperty('--room', `${left * RTL}px`);
  });

  // The cards stand in two uneven columns; an item with no photo takes a line of its own. The first twelve are built with
  // the page, the rest once it has landed (fill), so a turn costs the same in a long category as in a short one.
  const FIRST = 12;
  function addCards(page, count) {
    const { left, wall } = page.menu;
    wall.append(...left.splice(0, count).map((p) => {
      const card = productCard(p);
      if (!p.photo) page.menu.col = 0;
      else if (page.menu.col++ % 2) card.classList.add('is-low');
      return card;
    }));
    page.spots = null;
  }
  const fill = (page, all) => {
    if (!page.menu?.left.length) return;
    if (all) return addCards(page, page.menu.left.length);
    (window.requestIdleCallback || setTimeout)(() => { if (page.isConnected && !turn) { addCards(page, FIRST); fill(page); } });
  };

  // A coloured band that leads to category i: under All one for each category, and the next one at a category's end.
  function door(i, from, end) {
    const c = CHIPS[i], node = el('div', `door tone-${toneOf(i)} from-${from}${end ? ' is-end' : ''}`);
    node.innerHTML = `${wave(i)}<small>${SiteEscape.html(end ? SiteCopy.t('Next') : itemsText(listOf(i).length))}</small><b dir="auto" data-fit="${RTL < 0 ? 46 : 54} ${c.image ? end ? 226 : 252 : 350} 22">${SiteEscape.html(c.label)}</b>${c.image ? `<img data-src="${SiteEscape.html(c.image)}" alt="" decoding="async">` : ''}`;
    const img = node.querySelector('img');
    if (img) near?.observe(img);
    pressable(node, () => chooseChip(i));
    return node;
  }

  const pages = new Map();
  function pageOf(i) {
    if (pages.has(i)) return pages.get(i);
    const { category, label } = CHIPS[i], section = SECTIONS.find((s) => s.id === category), all = category === null;
    const { title, list } = all ? forAll() : { title: section && !section.name ? section.title : label, list: listOf(i) };
    const page = el('section', `section tone-${toneOf(i)}`), tone = toneOf(i);
    page.setAttribute('aria-label', label);
    page.innerHTML = `${wave(i)}<h2 class="big-word" dir="auto" data-fit="${RTL < 0 ? 76 : 88} 358 46">${SiteEscape.html(title)}</h2>`;
    if (state.filter) page.append(filterLine(list.length));
    const wall = el('div', 'section-row');
    page.menu = { wall, left: [...list], col: 0 };
    page.append(wall);
    if (!list.length) wall.append(el('p', 'empty', SiteCopy.t(state.filter ? 'Nothing here matches your filters.' : all || !items.length ? 'No items yet.' : 'No items in {category} yet.', { category: label })));
    addCards(page, EDITOR ? Infinity : FIRST);
    // under All a door to every category (not on a filtered page: it holds them all already), at a category's end the next one
    const after = CHIPS.map((_, j) => (i + 1 + j) % CHIPS.length).filter((j) => j !== i && listOf(j).length);
    const doors = CHIPS.length < 3 || EDITOR ? [] : !all ? after.slice(0, 1) : state.filter ? [] : after;
    doors.forEach((j, n) => page.append(door(j, n ? toneOf(doors[n - 1]) : tone, !all)));
    fitPage(page);
    pages.set(i, page);
    return page;
  }

  // What the guest scrolls moves a little on its own: the big name slides along its line and each photo drifts in its card.
  // Both follow the place on the screen, never the scroll number, so a page that turns in is already drawn exactly as it
  // will stand, and nothing changes when it lands. CSS does it with no script (site-overlay.css, animation-timeline: view()).
  // A browser without that (Safari before 26) gets the same look from here: where each card stands is read once per page,
  // and a frame that scrolls reads one number and moves only the few cards on screen.
  const drifts = !reduceMotion.matches && !EDITOR && !CSS.supports('animation-timeline: view()');
  let drifting = 0, stage = null;   // stage: the scroll area's height and where the pages start in it, read once
  const spotsOf = (page) => (page.spots ||= [...page.querySelectorAll('.big-word, .product .product-photo')].map((node) => {
    const box = node.closest('.product') || node;
    let top = box.offsetTop;
    for (let up = box.offsetParent; up && up !== page; up = up.offsetParent) top += up.offsetTop;
    return { node, top, h: box.offsetHeight, word: box === node };
  }));
  function drift() {
    drifting = 0;
    stage ||= { H: pageEl.clientHeight, at: wrapEl.offsetTop };
    const y = pageEl.scrollTop - stage.at, { H } = stage;
    (turn ? [turn.next] : [shownPage]).forEach((page) => spotsOf(page).forEach(({ node, top, h, word }) => {
      const at = (H - top + y) / (H + h);   // 0 as it comes in at the bottom, 1 as it leaves at the top
      if (at < 0 || at > 1) return;
      node.style.transform = word ? `translate3d(calc(var(--room) * ${Math.min(1, Math.max(0, (at - 0.5) / 0.55))}),0,0)` : `translate3d(0,${at * 10.4 - 5.2}%,0)`;
    }));
  }
  const driftSoon = () => { if (drifts) drifting ||= requestAnimationFrame(drift); };
  if (drifts) {
    pageEl.addEventListener('scroll', driftSoon, { passive: true });
    addEventListener('resize', () => { stage = null; driftSoon(); });
  }

  /* ---------- Turning from one category to the next ---------- */
  // The new page goes in at once where it will stand, scroll place included, and only the two pages (and the new name, which
  // comes in a little behind) slide. The old page is lifted out of the way to where it was on the screen. So the slide ends
  // on the finished page: nothing is put right on the last frame (owner, Dec 29).
  const W = 390;
  let shownPage = null, chipIndex = 0, turn = null;
  const barAt = () => topEl.offsetHeight;   // how far the page scrolls until the category bar reaches the header

  function startTurn(to, y = pageEl.scrollTop, bar = barAt()) {
    const old = shownPage, next = pageOf(to), way = (to > chipIndex ? 1 : -1) * RTL;
    turn = { to, old, next, word: next.querySelector('.big-word'), way, e: 0, y, bar, runs: [] };
    if (y > bar) old.style.top = `${bar - y}px`;
    old.classList.add('is-leaving');
    next.querySelectorAll('.product-photo').forEach((img, n) => { if (n < 6) { steady(img); startPhoto(img, 'high'); } });
    paintTurn(0);
    old.before(next);
    if (y > bar) pageEl.scrollTop = bar;
    if (drifts) drift();
  }
  // e: 0 the old page is in place, 1 the new one is
  const places = ({ old, next, word, way }) => [[old, (e) => -e * way * W], [next, (e) => (1 - e) * way * W], [word, (e) => (1 - e) * way * 170]];
  // the pages move by transform; the name's own transform is its drift, so it takes translate
  const placed = (node, x) => (node === turn.word ? { translate: `${x}px 0` } : { transform: `translate3d(${x}px,0,0)` });
  function paintTurn(e) {
    turn.e = e;
    places(turn).forEach(([node, x]) => Object.assign(node.style, placed(node, x(e))));
  }
  // wait: that long the new page stands in its place under the old one, unseen, before it slides in. A phone draws words and
  // stickers only where they can be seen, so a page that starts outside the screen came in with its photos and the rest
  // popped in after (owner, Dec 29).
  function runTurn(e, ms, easing, wait = 0) {
    const t = turn, from = t.e;
    t.going = e;
    if (wait) { places(t).forEach(([node, x]) => Object.assign(node.style, placed(node, x(node === t.old ? 0 : 1)))); t.next.style.opacity = '.01'; }
    t.runs = places(t).map(([node, x]) => move(node, [from, e].map((p) => ({ ...placed(node, x(p)), ...(node === t.next && { opacity: 1 }) })), ms, easing, { delay: wait, fill: wait ? 'forwards' : 'both' }));
    t.runs[0].onfinish = () => endTurn(t);
  }
  function endTurn(t) {
    if (turn !== t) return;
    turn = null;
    const on = t.going ? t.next : t.old, off = t.going ? t.old : t.next;
    t.runs.forEach((run) => run.cancel());
    [t.old, t.next, t.word].forEach((node) => { node.style.translate = ''; });
    [t.old, t.next].forEach((node) => { node.style.transform = node.style.opacity = ''; });
    t.old.style.top = '';
    t.old.classList.remove('is-leaving');
    off.remove();
    if (!t.going && t.y > t.bar) pageEl.scrollTop = t.y;   // let go halfway: the page it left, where it was
    shownPage = on;
    driftSoon();
    fill(on);
    t.then?.();
  }

  // the category on screen, drawn again (filters); the page it replaces is not kept
  function redraw() {
    pages.clear();
    items.forEach((p) => { p.nodes = p.nodes?.filter((card) => !card.closest('.section')); });
    const fresh = pageOf(chipIndex);
    shownPage.replaceWith(fresh);
    shownPage = fresh;
    driftSoon();
    fill(fresh);
  }

  /* ---------- What the page says on top ---------- */
  // Closed now, with when it opens (open-status.js), or no internet; nothing the rest of the time.
  const sayEl = document.getElementById('cat-say');
  function paintSay() {
    const now = globalThis.SiteOpenNow, what = navigator.onLine === false ? 'No internet' : now && !now.open ? 'Closed now' : globalThis.SitePaused ? 'Orders are paused' : '';
    const wasShown = !sayEl.hidden;
    sayEl.hidden = !what;
    if (what || wasShown) stage = null;
    if (!what) return;
    const { remote, orderModes, booking } = RAW.settings || {}, shut = what === 'Closed now';
    const later = shut && now.detail ? `<b>${SiteEscape.html(now.detail)}</b> ` : '';
    const more = shut ? (booking || remote?.days !== 0 && orderModes?.some((mode) => mode.id !== 'dine_in') ? 'Choose now, and book a time in your cart.' : '')
      : what === 'No internet' ? 'The menu still works. Prices are from your last visit.' : 'You can keep choosing. Your cart is saved.';
    sayEl.className = `cat-say${shut ? '' : ' is-small'}`;
    sayEl.innerHTML = `<p class="say-word" data-fit="${RTL < 0 ? 60 : 72} 350 34">${SiteEscape.html(SiteCopy.t(what))}</p><p>${later}${SiteEscape.html(more && SiteCopy.t(more))}</p>`;
    if (shut) fitPage(sayEl);
  }
  ['online', 'offline', 'nextap:open'].forEach((name) => addEventListener(name, paintSay));
  paintSay();

  /* ---------- Offers ---------- */
  const offersEl = document.getElementById('offers');
  // The offers row is a carousel like Top picks: carousel.js (loaded first) makes its dots and auto-advances it once mounted here.
  offersEl.classList.add('carousel');
  Object.assign(offersEl.dataset, { carousel: '', autoplay: '', dots: 'offers-dots' });
  // Home Top picks: the row, dots and auto-advance are carousel.js's (data-carousel); the cards are built here.
  const homeOffers = document.getElementById('home-offers');
  OFFERS.forEach((o) => {
    homeOffers?.appendChild(offerCard(o));
    const p = PRODUCTS.find((product) => product.id === o.cartProductId);
    if (p) offersEl.append(productCard({ ...p, price: o.priceMinor / 100, desc: o.detail, photo: o.image, was: o.was, soldOut: o.soldOut, badge: o.badge, stickerLabel: o.stickerLabel, stickerImage: o.stickerImage, item: p }, true));
  });
  // The first Top picks photo is on screen on Home: on a 3G line it shared the bandwidth evenly with the catalog tab's
  // hidden photos started in the same moment, and came 6 s late. It goes first.
  const firstPick = homeOffers?.querySelector('.offer-img');
  if (firstPick) { firstPick.fetchPriority = 'high'; firstPick.loading = 'eager'; }
  if (OFFERS.length) [offersEl, homeOffers].forEach((row) => row && window.SiteCarousel?.mount(row));
  else {
    homeOffers?.closest('section')?.setAttribute('hidden', '');
    offersEl.parentNode.style.display = 'none';
  }

  /* ---------- Category bar ---------- */
  // Each category is its round photo over its name; the chosen one opens to a gold pill. The row is the phone's own scroll,
  // sideways only. A category with no photo shows its first letter.
  const chipsEl = document.getElementById('chips');
  const chipButtons = CHIPS.map((c, i) => {
    const chip = el('button', 'chip'), initial = [...String(c.label || '').trim()][0] || '';
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(!i));
    chip.innerHTML = `<span class="chip-in">${c.image ? `<img class="chip-photo" data-src="${SiteEscape.html(c.image)}" alt="" decoding="async">` : `<span class="chip-photo" aria-hidden="true">${SiteEscape.html(initial.toUpperCase())}</span>`}<span dir="auto" class="chip-text">${SiteEscape.html(c.label)}</span><svg class="chip-list" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9"/></svg></span>`;
    chip.addEventListener('click', () => { if (i !== chipIndex) chooseChip(i); else globalThis.SiteQuick?.names(); });
    // a finger on the chip builds that category's page before the tap lands
    chip.addEventListener('pointerdown', () => { if (!turn) pageOf(i); }, { passive: true });
    chipsEl.append(chip);
    return chip;
  });
  if (CHIPS.length < 3) chipsEl.parentNode.hidden = true;

  // The row takes its new layout once, and every chip then slides from where it was to where it is (transforms only), in the
  // time of the page below: the chosen one opens out of its round photo, and the row brings it to the middle.
  // between: the page's own writes, so the row and the page share that one layout.
  // The gold pill travels to it from the last one: it squeezes, goes, and settles a little past its size, as the pill of the
  // tabs does. Two round ends and a middle move apart (a scaled pill would bend its corners); the places are worked out once.
  const runner = el('span', 'chip-run');
  runner.ariaHidden = 'true';
  runner.innerHTML = '<i></i><i></i><i></i><b dir="auto"></b><small dir="auto"></small>';
  chipsEl.prepend(runner);
  let chipRuns = [];
  const settle = (p) => (p < 0.2 ? 1 - 0.08 * (1 - (1 - p / 0.2) ** 3) : p < 0.7 ? 0.92 : 0.92 + 0.08 * (1 + 2.7 * ((p - 0.7) / 0.3 - 1) ** 3 + 1.7 * ((p - 0.7) / 0.3 - 1) ** 2));
  function runPill(l0, w0, l1, w1, ms, inset) {   // inset: where the last name stood in it; that name leaves as the pill sets off
    const at = Array.from({ length: 25 }, (_, n) => {
      const p = n / 24, e = p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2, l = l0 + (l1 - l0) * e, w = w0 + (w1 - w0) * e, thin = w * settle(p);
      return [l + (w - thin) / 2, thin];
    });
    const [from, to, mid, name] = runner.children, go = (node, place) => move(node, { transform: at.map(place) }, ms, 'linear', { fill: 'none' });
    chipsEl.classList.add('is-moving');
    chipRuns.push(go(from, ([l]) => `translate3d(${l}px,0,0)`), go(to, ([l, w]) => `translate3d(${l + w - 54}px,0,0)`), go(mid, ([l, w]) => `translate3d(${l + 27}px,0,0) scaleX(${Math.max(0, w - 54) / 100})`),
      move(name, at.map(([l], n) => ({ transform: `translate3d(${l + inset}px,0,0)`, opacity: Math.max(0, 1 - n / 8) })), ms, 'linear', { fill: 'none' }));
    const last = chipRuns.at(-1);
    last.onfinish = () => { if (chipRuns.includes(last)) { chipRuns = []; chipsEl.classList.remove('is-moving'); } };
  }
  function setChip(i, between, ms = 620) {
    const was = chipButtons[chipIndex], now = chipButtons[i], x0 = chipsEl.scrollLeft;
    if (i === chipIndex) return;
    chipRuns = [];
    const l0 = was.offsetLeft - x0, w0 = was.offsetWidth, inset = was.querySelector('.chip-text').offsetLeft, [, , , nameIn, nameUnder] = runner.children, under = now.offsetLeft - x0;
    nameIn.textContent = CHIPS[chipIndex].label;
    nameUnder.textContent = CHIPS[i].label;
    const edge = (b) => b.offsetLeft + (RTL < 0 ? b.offsetWidth : 0), from = chipButtons.map(edge);   // where each chip starts
    was.setAttribute('aria-pressed', 'false');
    now.setAttribute('aria-pressed', 'true');
    between?.();
    chipIndex = i;
    chipsEl.scrollLeft = now.offsetLeft - (W - now.offsetWidth) / 2;
    const x1 = chipsEl.scrollLeft, to = chipButtons.map(edge), shift = (n) => from[n] - x0 - to[n] + x1;
    // the pill opens by its end alone: the chip, a rounded window, slides out while what is in it slides back as far
    const shut = (58 - now.offsetWidth) * RTL;
    chipButtons.forEach((b, n) => {
      if (Math.min(from[n] - x0, to[n] - x1) < W + 260 && Math.max(from[n] - x0, to[n] - x1) > -260) chipRuns.push(move(b, { translate: [`${shift(n) + (b === now ? shut : 0)}px 0`, '0 0'] }, ms, GLIDE, { fill: 'none' }));
    });
    chipRuns.push(move(now.firstChild, { translate: [`${-shut}px 0`, '0 0'] }, ms, GLIDE, { fill: 'none' }));
    for (const node of [was.querySelector('.chip-text'), now.querySelector('.chip-text'), now.querySelector('.chip-list')]) chipRuns.push(move(node, { opacity: [0, 0, 1] }, ms, 'ease-in', { fill: 'none' }));   // a name shows once the pill has come, or gone
    // the two round photos go between their place in the pill and their place over the name; the name under the new one fades
    // as the pill comes for it
    chipRuns.push(move(was.querySelector('.chip-photo'), { transform: [`translate(${-8 * RTL}px,7px) scale(1.1)`, 'none'] }, ms, GLIDE, { fill: 'none' }),
      move(now.querySelector('.chip-photo'), { transform: [`translate(${8 * RTL}px,-7px) scale(.91)`, 'none'] }, ms, GLIDE, { fill: 'none' }),
      move(nameUnder, { transform: [`translate3d(${under + x1}px,0,0)`, `translate3d(${under + x1 - shift(i)}px,0,0)`], opacity: [1, 0, 0, 0, 0] }, ms, GLIDE, { fill: 'none' }));
    runPill(l0 + x1, w0, now.offsetLeft, now.offsetWidth, ms, inset);
    globalThis.SiteQuick?.chosen();
  }

  // then: runs once the category has landed
  function chooseChip(i, then) {
    if (turn) {
      // a tap while a page is still turning: that turn hurries home, and the new one starts from there
      [...turn.runs, ...chipRuns].forEach((run) => run.updatePlaybackRate(4));
      if (turn.runs.length) turn.then = () => chooseChip(i, then);
      return;
    }
    if (i === chipIndex) return then?.();
    // Read before anything is written. The page also goes down until the bar meets the header, so the first items show
    // (owner: a tester tapped a category and asked where the photos were).
    const y = pageEl.scrollTop, bar = barAt(), by = bar - y;
    setChip(i, () => startTurn(i, y, bar));
    turn.then = then;
    if (by > 4) pageEl.scrollTo({ top: bar, behavior: reduceMotion.matches ? 'auto' : 'smooth' });   // the browser's own scroll
    runTurn(1, 620, GLIDE, 40);
  }

  // brings an item's card on screen, in its own category: from a suggestion or the list of names
  function showItem(p, then) {
    const i = Math.max(0, CHIPS.findIndex((c) => c.category === p.section));
    chooseChip(i, () => {
      fill(shownPage, true);
      const card = p.nodes.find((node) => shownPage.contains(node));
      if (!card) return then?.();
      const by = card.getBoundingClientRect().top - pageEl.getBoundingClientRect().top, scale = pageEl.clientHeight / pageEl.getBoundingClientRect().height;
      window.SiteGlide?.by(pageEl, by * scale - 250);
      setTimeout(() => then?.(card), reduceMotion.matches ? 0 : 780);
    });
  }

  /* ---------- Swipe between categories ---------- */
  // Owner (Dec 11): a sideways drag on the item lists switches category; the pages follow the finger. Let go past 30% of the
  // width, or flick faster than 0.5 px/ms, to switch; otherwise it slides back. At the first and last category the page
  // stretches like a stiff rubber band (40px at most); past half the width the next tab starts coming in with the finger, and
  // letting go there goes to it (otherwise it springs back). The direction is decided in the first 10px, so a scroll never
  // switches. The bar and the offers keep their own sideways scroll; swipes on the header, the offers' edges or the footer
  // still change tabs: shell.js reads e.catSwipe.
  const screenEl = wrapEl.closest('.cat-screen');
  const EDGE = 40;      // the most the page stretches at the first and last category, in px
  const EDGE_AT = 0.5;  // past this share of the width the pull there hands over to the next tab
  let sw = null;
  let swiped = false;
  screenEl.addEventListener('pointerdown', (e) => {
    swiped = false;
    sw = null;
    if (e.button || EDITOR || !e.target.closest('#sections-wrap')) return;
    e.catSwipe = true;
    if (!turn) sw = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, t: e.timeStamp, v: 0, d: 0 };
  });
  screenEl.addEventListener('pointermove', (e) => {
    if (!sw || e.pointerId !== sw.id) return;
    const dx = e.clientX - sw.x;
    if (!sw.on) {
      if (Math.abs(e.clientY - sw.y) > Math.abs(dx) && Math.abs(e.clientY - sw.y) > 10) { sw = null; return; }
      if (Math.abs(dx) < 10) return;
      if (turn) { sw = null; return; }
      sw.on = swiped = true;
      screenEl.setPointerCapture(e.pointerId);
      sw.z = Number(document.querySelector('.app').dataset.scale) || 1;
      sw.dir = dx < 0 ? 1 : -1;   // 1: what comes in from the right
      sw.to = chipIndex + sw.dir * RTL;
      if (sw.to < 0 || sw.to >= CHIPS.length || CHIPS.length < 3) sw.to = null;
      else if (!reduceMotion.matches) startTurn(sw.to);
    }
    sw.v = (e.clientX - sw.lx) / sw.z / Math.max(1, e.timeStamp - sw.t);
    sw.lx = e.clientX;
    sw.t = e.timeStamp;
    sw.d = dx / sw.z;
    if (reduceMotion.matches) return;
    const pull = Math.max(0, -sw.d * sw.dir);
    if (sw.to !== null) paintTurn(Math.min(1, pull / W));
    else {
      // the page stretches until the pull reaches half the width; past that point it stays stretched and the next tab
      // comes in, following the finger, so the page shows that letting go now will switch (owner)
      const past = Math.max(0, pull - EDGE_AT * W) / W;
      shownPage.style.translate = `${-sw.dir * EDGE * (1 - 1 / (Math.min(pull, EDGE_AT * W) * 0.35 / EDGE + 1))}px 0`;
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
      const at = shownPage.style.translate;
      shownPage.style.translate = '';
      if (at) move(shownPage, { translate: [at, '0 0'] }, 400, 'cubic-bezier(.34,1.56,.64,1)', { fill: 'none' });
      // the next tab comes only from a pull past half the width, where it has started to show; a shorter pull or a
      // flick alone springs back (owner: leaving should take effort)
      const go = pull > EDGE_AT * W;
      if (s.peeked && window.__tabPeek) window.__tabPeek(s.dir, 0, go);
      else if (go) document.querySelectorAll('.tab')[s.dir > 0 ? 2 : 0]?.click();
      return;
    }
    const go = pull > 0.3 * W || flick > 0.5;
    if (reduceMotion.matches) return go && chooseChip(s.to);
    // it carries on at the finger's speed: an ease-out starts at about 3x its average speed
    const way = go ? 1 - turn.e : turn.e, speed = Math.max(0, go ? flick : -flick) / W, ms = Math.max(180, Math.min(way * 700, 3 * way / Math.max(speed, 1e-4)));
    if (go) setChip(s.to, undefined, Math.max(420, ms));
    runTurn(go ? 1 : 0, ms, 'cubic-bezier(.22,.8,.36,1)');
  };
  screenEl.addEventListener('pointerup', endSwipe);
  screenEl.addEventListener('pointercancel', endSwipe);
  // a swipe that ends on a card does not also open it
  screenEl.addEventListener('click', (e) => { if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; } }, true);

  // First paint. The owner's preview shows every category, one under another: a tap there edits, so nothing can be turned.
  // In the categories' own order, which editor-marks.js goes by.
  if (EDITOR) sectionsEl.append(...SECTIONS.map((s) => pageOf(CHIPS.findIndex((c) => c.category === s.id))));
  else {
    if (CHIPS.length < 3) chipIndex = Math.max(0, CHIPS.findIndex((c) => c.category !== null));   // one category: no All, no bar
    sectionsEl.append(shownPage = pageOf(chipIndex));
    fill(shownPage);
    driftSoon();
  }
  document.fonts?.ready.then(() => pages.forEach(fitPage));

  /* ---------- Search ---------- */
  // The magnifier turns the header into the field, and a list opens under it over the menu (owner, Dec 29): the matching
  // categories and items as the guest types, each with its small photo; before that, what was searched last and every
  // category. An item opens its window, a category closes the search and goes to it. The photos are the menu's own files.
  const layer = document.getElementById('search-layer'), drop = document.getElementById('search-drop'), noneEl = document.getElementById('search-none');
  const searchInput = document.getElementById('search'), suggestEl = document.getElementById('search-suggest');
  let searched = false;
  function openSearch() {
    layer.style.height = '';
    layer.showModal();
    move(layer, { opacity: [0, 1] }, 200, LAND, { fill: 'none' });
    move(searchInput.closest('.search'), { clipPath: [RTL < 0 ? 'inset(0 82% 0 0 round 22px)' : 'inset(0 0 0 82% round 22px)', 'inset(0 0 0 0 round 22px)'] }, 320, LAND, { fill: 'none' });
    searchInput.focus();
    showResults();
    drop.scrollTop = 0;
  }
  const closeSearch = () => {
    if (!layer.open) return;
    searchInput.blur();
    move(layer, { opacity: [1, 0] }, 160, 'ease-in', { fill: 'none' }).onfinish = () => layer.close();
  };
  document.getElementById('search-open').addEventListener('click', openSearch);
  layer.addEventListener('close', () => { searchInput.value = ''; setQuery(''); });   // Escape closes it too
  layer.addEventListener('click', (e) => { if (e.target === layer) closeSearch(); });   // the menu behind it
  document.getElementById('search-close').addEventListener('click', closeSearch);
  // A phone's keyboard covers the lower half: the list ends above it, and a finger on the list puts it away.
  window.visualViewport?.addEventListener('resize', () => { if (layer.open) layer.style.height = `${visualViewport.height / (Number(document.querySelector('.app').dataset.scale) || 1)}px`; });
  drop.addEventListener('touchmove', () => searchInput.blur(), { passive: true });

  // One row of the list: its photo (or first letter), its name, and what stands at its end.
  // The field keeps focus until the tap lands.
  function searchRow(name, end, photo, round, onPick) {
    const row = el('li', 'sg');
    row.setAttribute('role', 'option');
    row.innerHTML = `${photo === null ? '' : `<span class="sg-photo${round ? ' is-round' : ''}" aria-hidden="true">${photo ? `<img class="product-photo" data-part="image" src="${SiteEscape.html(photo)}" alt="" decoding="async">` : SiteEscape.html([...name.trim()][0] || '')}</span>`}<span class="sg-name" dir="auto">${SiteEscape.html(name)}</span><span class="sg-price">${end}</span>`;
    row.onmousedown = (e) => e.preventDefault();
    row.onclick = onPick;
    return row;
  }
  const recentRow = (name) => {
    const row = searchRow(name, SiteEscape.html(SiteCopy.t('Recent')), null, false, () => { searchInput.value = name; setQuery(name); searchInput.blur(); }), x = el('button', 'sg-forget', '×');   // runs again, as if typed
    x.type = 'button';
    x.ariaLabel = SiteCopy.t('Remove');
    x.onclick = (e) => { e.stopPropagation(); keep(recent().filter((r) => r !== name)); showResults(); };
    row.append(x);
    return row;
  };
  // what is remembered is the chosen name, never the letters typed to find it (owner, Dec 13)
  const chipRow = ([c, n]) => searchRow(c.label, SiteEscape.html(itemsText(items.filter((p) => p.section === c.category).length)), c.image || '', true, () => { if (state.query) remember(c.label); closeSearch(); chooseChip(n); });
  const itemRow = (p) => {
    const row = searchRow(p.name, p.soldOut ? SiteEscape.html(SiteCopy.t('Sold out')) : `${p.was ? `<s>${SiteEscape.html(p.was.toFixed(2))}</s> ` : ''}${SiteEscape.html(fmtPrice(p.price))}`, p.photo || '', false, (e) => {
      if (!e.target.closest('.sg-photo')) return thumb.click();
      remember(p.name);
      searchInput.blur();
      openSheet(p);
    }), thumb = row.firstChild;
    Object.assign(thumb.dataset, { mdTrigger: '', part: 'surface', i: p.id });   // the window grows out of the small photo (morph-dialog.js)
    thumb.setAttribute('aria-controls', 'item-sheet');
    return row;
  };
  // the matching categories, then the items, closest first; with none, what to do next and every category
  function showResults() {
    const q = state.query, cats = CHIPS.map((c, n) => [c, n]).filter(([c]) => c.category !== null);
    const list = q ? items.filter((p) => scores.get(p) < Infinity).sort((a, b) => scores.get(a) - scores.get(b)) : [];
    const found = q ? cats.filter(([c]) => score(c.label, '', q) < Infinity) : cats, none = q && !list.length && !found.length;
    noneEl.hidden = !none;
    noneEl.replaceChildren(...(none ? [el('p', 'search-none', SiteCopy.t('Nothing here called “{q}”', { q: searchInput.value.trim() })), el('p', 'search-help', SiteCopy.t('Check the spelling, or pick a category:'))] : []));
    suggestEl.replaceChildren(...(q ? [] : recent().map(recentRow)), ...(none ? cats : found).map(chipRow));
    // the first 24 at once, the rest while the phone is idle, unless another letter came
    const last = {};
    showResults.last = last;
    const add = () => {
      suggestEl.append(...list.splice(0, 24).map(itemRow));
      [...suggestEl.children].forEach((row, i) => { row.id = `sg-${i}`; });
      if (list.length) (window.requestIdleCallback || setTimeout)(() => { if (showResults.last === last) add(); });
    };
    add();
    at = -1;
    searchInput.removeAttribute('aria-activedescendant');
    if (Boolean(q) !== searched) move(suggestEl, { opacity: [0, 1], translate: ['0 -6px', '0 0'] }, 200, LAND, { fill: 'none' });   // the first letter, or the field cleared
    searched = Boolean(q);
    if (q) drop.scrollTop = 0;
  }
  let at = -1;   // the row the arrow keys are on
  // the field's text becomes the search: every item is scored once here
  function setQuery(text) {
    state.raw = text.trim().toLowerCase();
    state.query = fold(state.raw);
    scores.clear();
    if (state.query) items.forEach((p) => scores.set(p, score(p.name, p.desc, state.query)));
    showResults();
  }
  // Recent searches (owner, Dec 13: what was searched before showed nowhere). Kept in this browser only, per page, the
  // newest 5. A search is kept when the visitor settles on it: the row they picked, by its own name, or the words sent with
  // Enter when they found something. Letters typed and left are not kept. A tap runs one again, the x forgets it.
  const RECENT = `nextap:recent-search:${location.pathname}`;
  const recent = () => { try { return JSON.parse(localStorage[RECENT]).slice(0, 5); } catch { return []; } };
  const keep = (list) => { try { localStorage[RECENT] = JSON.stringify(list.slice(0, 5)); } catch { /* storage is optional */ } };
  const remember = (text) => { const t = text.trim().slice(0, 60); if (t.length > 1) keep([t, ...recent().filter((r) => fold(r) !== fold(t))]); };
  searchInput.addEventListener('input', (e) => setQuery(e.target.value));
  searchInput.addEventListener('keydown', (e) => {
    const rows = suggestEl.children;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (at >= 0) return rows[at].click();
      if ([...scores.values()].some((v) => v < Infinity)) remember(searchInput.value);
      return searchInput.blur();   // the keyboard goes, the list stays
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || !rows.length) return;
    e.preventDefault();
    rows[at]?.classList.remove('is-active');
    at = at < 0 && step < 0 ? rows.length - 1 : (at + step + rows.length) % rows.length;
    rows[at].classList.add('is-active');
    rows[at].scrollIntoView({ block: 'nearest' });
    searchInput.setAttribute('aria-activedescendant', rows[at].id);
  });

  /* ---------- Filters ---------- */
  // The Filters window (owner, Dec 11): sort, a top price, and the keywords the owner already writes for each item, so
  // nothing is typed twice, all of it over the whole menu or one category (All to start with; owner, Dec 29). A change shows
  // its count on the button, and the tap opens exactly those items; each page then says what is on, with its own ×. The button's
  // sliders slide across and back when it is pressed, and a dot on it shows that filters are on.
  const filterBtn = document.querySelector('.filter-btn');
  const prices = items.map((p) => p.price);
  const low = Math.floor(Math.min(...prices));
  const high = Math.ceil(Math.max(...prices));
  const freshFilter = () => ({ cat: 0, sort: 0, max: high, tags: new Set() });
  const isOn = (f) => Boolean(f) && (f.sort > 0 || f.max < high || f.tags.size > 0);
  let draft = freshFilter();
  const priceInput = document.getElementById('filter-price');
  const applyBtn = document.getElementById('filter-apply');
  Object.assign(priceInput, { min: low, max: high, step: 1 });
  // The choices are the item window's own rows, filled with the same scribble.
  const pill = (host, label, onTap, multi) => {
    const b = choiceRow(multi);
    b.append(Object.assign(el('span', 'sel-name', label), { dir: 'auto' }));
    b.addEventListener('click', () => { onTap(); syncFilters(); });
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); } });
    host.appendChild(b);
    return b;
  };
  const catPills = CHIPS.map((c, i) => pill(document.getElementById('filter-cats'), c.label, () => { draft.cat = i; }));
  document.getElementById('filter-cats-field').hidden = CHIPS.length < 3;
  document.getElementById('filter-cats').classList.toggle('is-many', CHIPS.length > 7);
  const sortPills = ['Recommended', 'Lowest price', 'Highest price'].map((label, i) => pill(document.getElementById('filter-sort'), SiteCopy.t(label), () => { draft.sort = i; }));
  // every keyword once, the most used first
  const counts = new Map();
  items.forEach((p) => new Set(keywordsOf(p)).forEach((k) => counts.set(k, (counts.get(k) || 0) + 1)));
  const tagsHost = document.getElementById('filter-tags');
  const tagPills = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a))
    .map((k) => [k, pill(tagsHost, k, () => { if (!draft.tags.delete(k)) draft.tags.add(k); }, true)]);
  document.getElementById('filter-tags-field').hidden = !tagPills.length;
  function syncFilters() {
    catPills.forEach((b, i) => b.setAttribute('aria-checked', String(draft.cat === i)));
    sortPills.forEach((b, i) => b.setAttribute('aria-checked', String(draft.sort === i)));
    tagPills.forEach(([k, b]) => b.setAttribute('aria-checked', String(draft.tags.has(k))));
    priceInput.value = draft.max;
    document.getElementById('filter-price-text').textContent = draft.max >= high ? SiteCopy.t('Any price') : SiteCopy.t('Up to {price}', { price: fmtPrice(draft.max) });
    const count = listOf(draft.cat, draft).length, says = !count ? SiteCopy.t('Nothing matches') : count === 2 ? SiteCopy.t('Show 2 items') : SiteCopy.t('Show {items}', { items: itemsText(count) });
    const roll = applyBtn.querySelector('flow-number'), parts = says.split(String(count));
    if (parts.length < 2) applyBtn.textContent = says;
    else if (roll && roll.dataset.says === parts.join()) roll.setAttribute('value', count);
    else { applyBtn.innerHTML = `<span>${SiteEscape.html(parts[0])}<flow-number value="${count}"></flow-number>${SiteEscape.html(parts[1])}</span>`; applyBtn.querySelector('flow-number').dataset.says = parts.join(); }
    applyBtn.ariaLabel = says;
    applyBtn.disabled = !count;
  }
  function setFilter(f) {
    state.filter = f;
    filterBtn.classList.toggle('is-on', isOn(f));
    chipButtons.forEach((chip, i) => chip.classList.toggle('is-none', isOn(f) && !listOf(i).length));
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
    const to = draft.cat;
    setFilter(isOn(draft) || !to ? draft : null);   // All with nothing set is the whole menu in its own order
    if (to === chipIndex) redraw();
    else { pages.clear(); setTimeout(() => chooseChip(to), reduceMotion.matches ? 0 : 320); }   // the window leaves first
    const bar = barAt();
    if (to === chipIndex && pageEl.scrollTop !== bar) pageEl.scrollTo({ top: bar, behavior: 'auto' });
  });

  /* ---------- The photos' queue ---------- */
  [...offersEl.querySelectorAll('.product-photo'), ...chipsEl.querySelectorAll('img.chip-photo')].forEach((img) => near?.observe(img));   // without the observer the queue below still brings every photo
  // A category's photos must be in before the visitor turns to it, and its page is not built yet, so their files load ahead,
  // a batch at a time, once the first Top picks photo is in: the menu's own screen behind the intro (so a guest who opens it
  // first finds it whole; owner, Dec 29), everything else after it. In turn: the offers (the same
  // files as Top picks, so each is fetched once), the category chips, the first page's cards, then the first four of every
  // category, the rest, and last the item windows' photos. A batch starts when the one before has loaded, or after 1.5 s, so
  // one slow photo holds nothing. While the visitor is near the gallery band on Home its photos go first: the queue waits
  // for them (at most 3 s). What is on the menu's screen starts through the observer above, whatever the queue is doing.
  const within = (waits, ms) => Promise.race([Promise.all(waits), new Promise((go) => setTimeout(go, ms))]);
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
  // the menu on screen: the counts follow the cart, and what the + needs loads while the phone is idle
  const menuShown = () => {
    if (!tab(1)) return;
    hold();
    paintCounts();
    if (!EDITOR) (window.requestIdleCallback || setTimeout)(() => quick().catch(() => {}));
  };
  window.MutationObserver && new MutationObserver(() => { menuShown(); if (tab(0)) extras().forEach((img) => {
    if (img.dataset.held) { img.src = img.dataset.held; delete img.dataset.held; img.decode?.().catch(() => {}); }
  }); }).observe(document.querySelector('.tabbar') || document.body, { subtree: true, attributeFilter: ['aria-current'] });
  menuShown();
  // a file loaded ahead of the card or window that will show it, kept so the browser keeps it
  function warm(src, priority = 'low') {
    if (!src) return;
    if (!warmed.has(src)) {
      const image = new Image();
      image.fetchPriority = priority;
      image.src = src;
      warmed.set(src, image);
    }
    const image = warmed.get(src);
    return image.complete || new Promise((come) => { image.addEventListener('load', come, { once: true }); image.addEventListener('error', come, { once: true }); });
  }
  async function loadInOrder() {
    const show = (selector, root) => () => [...root.querySelectorAll(selector)].map((img) => { startPhoto(img, introOver() ? 'high' : 'auto'); return ready(img); });
    const ahead = (list) => () => list.map((p) => warm(p.photo));
    const each = SECTIONS.map((s) => items.filter((p) => p.section === s.id));
    const batches = [show('.product-photo', offersEl), show('img.chip-photo', chipsEl), show('.product-photo', sectionsEl), ...each.map((list) => ahead(list.slice(0, 4))), ahead(each.flatMap((list) => list.slice(4)))];
    await within([firstPick && ready(firstPick)], 3000);
    for (const batch of batches) {
      if (batches.indexOf(batch) > 2 && !introOver()) await new Promise((go) => addEventListener('nextap:intro', () => introOver() && go()));
      const at = band?.getBoundingClientRect();   // near the gallery on Home: on the stage (not parked) and within two screens
      if (at && at.left >= 0 && at.bottom > 0 && at.top < 2 * innerHeight) await within(extras().map(ready), 3000);
      hold();
      await within(batch(), 1500);
    }
    PRODUCTS.forEach((p) => warm(p.windowPhoto));
  }
  loadInOrder();
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('#search, #search-suggest')) searchInput.blur();   // Search: its blur closes the list
    const p = productOf.get(e.target.closest?.('.pc'));
    if (p) warm(p.windowPhoto, 'high');   // a tapped card's photo goes first, so its window less often opens on the card crop
  }, { capture: true, passive: true });
  // The item window has its own wide photo (cut from the same upload as the card photo). It loads in the background
  // with the card photos, so the window opens on it; one not loaded yet takes over from the card photo once decoded.
  const windowReady = (p) => { const image = p.windowPhoto && warmed.get(p.windowPhoto); return Boolean(image && image.complete && image.naturalWidth); };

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

  // The guest's own words on this item, kept as its last choice (cart-order.js isNote). An order line takes 8 choices.
  const noteBox = document.getElementById('sheet-note'), noteEl = noteBox.querySelector('input');
  noteEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') noteEl.blur(); });
  const withNote = (chosen) => {
    const text = noteEl.value.replace(/\s+/g, ' ').trim();
    return text && chosen.length < 8 ? [...chosen, { id: text, label: text, price: 0, group: SiteCopy.t('Note') }] : chosen;
  };
  const selectedFor = (group) => sheetState.choices[group.id] || [];
  const selectedOptions = () => current.options.flatMap((group) => group.choices.filter((choice) => selectedFor(group).includes(choice.id)).map((choice) => ({ ...choice, group: group.label })));
  const optionDelta = () => selectedOptions().reduce((sum, choice) => sum + choice.price, 0);

  const missingChoice = () => current.options.find((group) => group.required && !selectedFor(group).length);
  let onPick = null;   // quick-add.js: a choice was made on a turned card
  function syncOptionGroups() {
    // Update checked and disabled state in place so picking an option preserves its focused row node.
    current.options.forEach((group, i) => {
      const selected = selectedFor(group);
      const maxed = group.selection === 'multi' && selected.length >= group.max;
      const wrap = builtGroups.get(current)[i], rows = wrap.querySelector('.options').children;
      if (selected.length && wrap.classList.contains('is-missing')) askFor(group, wrap, false);
      group.choices.forEach((choice, j) => {
        const checked = selected.includes(choice.id);
        const row = rows[j];
        row.setAttribute('aria-checked', String(checked));
        // a sold-out or refused row stays focusable and reads as disabled (final-next: aria-disabled); its click is ignored
        if (choice.soldOut || (maxed && !checked)) row.setAttribute('aria-disabled', 'true');
        else row.removeAttribute('aria-disabled');
      });
    });
    addCartBtn.disabled = Boolean(current.soldOut);
    noteBox.hidden = selectedOptions().length > 7;
    // the label follows the required picks until an add (the Added / Add another labels, timer set) takes it over
    if (!addLabelTimer) {
      const missing = asked && missingChoice();
      addCartBtn.textContent = missing ? SiteCopy.t('Choose: {name}', { name: missing.label }) : SiteCopy.t(current.soldOut ? 'Sold out' : editing ? 'Update item' : 'Add to cart');
    }
  }

  // A press on Add to cart with a required choice still open: that group turns red and says so, the button names it, and the
  // window goes there. It clears as the choice is made.
  let asked = false;
  function askFor(group, wrap, on) {
    wrap.classList.toggle('is-missing', on);
    if (group.required) wrap.querySelector('.og-req').firstChild.data = SiteCopy.t(on ? 'Choose one' : 'Required');
  }
  function askMissing() {
    const group = missingChoice();
    if (!group) return false;
    const wrap = builtGroups.get(current)[current.options.indexOf(group)];
    asked = true;
    askFor(group, wrap, true);
    syncOptionGroups();
    if (sheetBox.contains(wrap)) sheetBox.scrollTo({ top: wrap.offsetTop - 84, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    move(wrap, { translate: ['0', '7px', '-7px', '5px', '-3px', '0'] }, reduceMotion.matches ? 1 : 420, 'ease-out', { delay: 160, fill: 'none' });
    return true;
  }

  // One row that is picked: its round or square mark (filled with the hand-drawn scribble) and what it says.
  function choiceRow(multi) {
    const row = el('div', 'sel-row');   // a div, not a button: a choice has no button press or wobble (final-next's selection row), but it takes focus and keys
    row.tabIndex = 0;
    row.setAttribute('role', multi ? 'checkbox' : 'radio');
    row.innerHTML = `<span class="sel-ctl" aria-hidden="true"><svg viewBox="0 0 100 100"><use href="#${multi ? 'sc-box' : 'sc-radio'}"/></svg></span>`;
    return row;
  }

  function renderChoice(choice, group, row) {
    const multi = group.selection === 'multi';
    const button = choiceRow(multi);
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
      onPick?.();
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
      optionsHost.replaceChildren(...built);
      built.forEach((wrap, i) => askFor(product.options[i], wrap, false));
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
    // Three choices to a row, always, and a word never breaks (owner). A name has 72px at 14px beside its circle
    // (site.css, .options). Only a word wider than that lets its own choice take two columns.
    // Words are measured off-screen once, when the rows are built; a hyphen is a break point too.
    const font = document.documentElement.dir === 'rtl' ? 'Tajawal' : '"Open Sans"';
    [...optionsHost.children].forEach((wrap, i) => product.options[i].choices.forEach((choice, j) => {
      if (Math.max(...choice.label.replace(/-/g, '- ').split(/\s+/).map((word) => textWidth(word, `400 14px ${font}`))) > 72) wrap.querySelector('.options').children[j].style.gridColumn = 'span 2';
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

  // Edit mode (cart line): the window opens on the line's saved choices and quantity; Save hands the line back to the cart.
  function startChoices(p, edit = null) {
    current = p;
    editing = edit;
    asked = false;
    onPick = null;
    cartPhotoWarm.style.backgroundImage = p.photo ? `url("${p.photo}")` : '';
    sheetState = { qty: edit ? edit.item.qty : 1, choices: Object.fromEntries(p.options.map((group) => [group.id, edit
        ? group.choices.filter((choice) => edit.item.options.some((option) => option.name === group.label && option.value === choice.label)).map((choice) => choice.id)
        : []])) };
    noteEl.value = edit?.item.options.find((option) => option.name === 'Note' || option.name === 'ملاحظة')?.value || '';
    addLabelTimer = clearTimeout(addLabelTimer);   // undefined: no add is in flight, so syncOptionGroups (from renderGroups) sets the label
    renderGroups(p);
    updatePrice();
  }
  let opening = null;   // quick-add.js: how the next open starts, when not from nothing (the choices made on a turned card)
  function openSheet(p, edit = null) {
    if (opening) opening(); else startChoices(p, edit);
    opening = null;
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
          const kept = warmed.get(src);
          const image = kept && kept.complete && kept.naturalWidth ? kept : new Image();
          image.alt = '';
          image.decoding = 'sync';   // drawn in the window's first frame, not a moment later
          if (image !== kept) image.src = src;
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
        warm(p.windowPhoto, 'high');
        const next = warmed.get(p.windowPhoto);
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
    globalThis.SiteQuick?.near(p);
    // a deal shows its original price struck through under the price (owner, Dec 11)
    sheetPrice.innerHTML = `<span>${SiteEscape.html(p.price.toFixed(2))} <span class="cur">${SiteEscape.html(CURRENCY)}</span></span>${p.was ? `<s class="sheet-was">${SiteEscape.html(p.was.toFixed(2))}</s>` : ''}`;
    // a name wider than the room the price leaves steps down a size; the text is measured off-screen, so nothing is laid out
    const font = document.documentElement.dir === 'rtl' ? 'Tajawal' : 'Poppins';
    const room = 310 - textWidth(`${p.price.toFixed(2)} `, `600 18px ${font}`) - textWidth(CURRENCY, `600 14.4px ${font}`);
    sheetName.classList.toggle('is-long', textWidth(p.name, `600 20px ${font}`) > room);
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
    if (!photoUrl || !to?.width || matchMedia('(prefers-reduced-motion: reduce)').matches) {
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
  const TAPS = '#add-cart, .cat-btn, .ct-add, .count-steps button, #vf-copy, .wifi-copy, .cart-confirm:not(.cart-browse), .cart-again, .sel-row, .step-btn, .cart-qty-btn, .cart-seg';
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
    new MutationObserver(() => { queued ||= requestAnimationFrame(label); }).observe(document.body, { childList: true, subtree: true });
  }

  // Cart Edit (cart.js): opens the item window for a cart line; the line's product must still be in the catalog.
  window.editCartItem = (item, commit) => {
    const product = PRODUCTS.find((candidate) => candidate.id === item.productId);
    if (product) openSheet(product, { item, commit });
  };

  // the cart line an item and its choices make (cart.js, addItem)
  const lineFor = (p, chosen) => ({
    key: [p.id, ...chosen.map((choice) => choice.group + choice.id)].join('|'),
    name: p.name,
    desc: p.enhanced ? (p.desc || p.longDesc) : chosen.map((choice) => choice.label).join(' · '),
    options: chosen,
    showOptions: p.enhanced,
    price: p.price,
    photo: p.photo,
  });
  addCartBtn.addEventListener('click', () => {
    if (askMissing()) return;
    const chosen = withNote(selectedOptions());
    const qty = sheetState.qty;
    const line = lineFor(current, chosen);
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
      paintCounts();
      globalThis.SiteQuick?.total();
      syncOptionGroups();   // the window may show another item by now, with a required choice still open
    });
  });

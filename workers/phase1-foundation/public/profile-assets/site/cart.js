
  /* =========================================================
     CART: one page, the order on the café's paper bill (owner, Dec 28): the shop and the table on top, the guest's details,
     every item with its photo, sharing with friends, the fees, and a stub with the total and Send order that stays in view.
     Choosing how to receive the order changes only the bill's head, the details and the lines that depend on it.
     ========================================================= */
  (() => {

    // Order types, charges and the WhatsApp destination come from the page's settings (site-cart-settings.ts).
    // Items come only from the item window's Add to cart; the saved cart (the old public cart's key and format) is restored at start.
    // the raw embedded site data (catalog.js's SITE_DATA is the mapped engine data, without settings)
    const SITE_RAW = globalThis.__nextapSiteData ??= JSON.parse(document.getElementById('nextap-site-data').textContent);   // parsed once per page
    // table orders: to staff phones (a page with the pager), or shown to the waiter as a code (tier 2 and up: waiter scan page)
    const AT_TABLE = SITE_RAW.publicPageSlug || SITE_RAW.waiter;
    const ITEMS = [];
    const language = document.documentElement.lang === 'ar' ? 'ar' : 'en', ar = language === 'ar';
    const SEGMENTS = SiteCartOrder.segments(SITE_RAW.settings.orderModes, language);
    // A booking type (salon, clinic; site-cart-settings.ts): pickup is a booking request. The time is only a preferred one
    // and may be left empty, since the business replies on WhatsApp with the times it has free (owner, Dec 17).
    const BOOKING = SITE_RAW.settings.booking === 1;
    const CHARGES = SITE_RAW.settings.charges;
    const STORAGE_KEY = `nextap:cart:${SITE_RAW.catalog.pageId}`;
    const LAST_KEY = `nextap:last:${SITE_RAW.catalog.pageId}`;   // the last order that went, for Order again (empty-cart.js)
    const GAP = CURRENCY === 'ج.م' ? '\u00a0' : ' ';   // an Arabic amount never wraps apart from its currency
    const money = n => `${n.toFixed(2)}${GAP}${CURRENCY}`;
    const esc = SiteEscape.html;
    const MAX_QTY = 99;   // a line never holds more (owner, Dec 11; the order form takes up to 99); past it a line keeps 99 and shows a note
    let capNoteKey;   // key of the line whose row shows the "Max 99 per item" note (set by the last add, merge or edit)
    // The customer's own entries for the details card (not kept after a reload). Labels and placeholders in EN and AR.
    // Name and address are remembered in this browser only ('nextap:guest', shared with the Wi-Fi form), never on the
    // server, so what the guest typed once is filled in next time; the phone's own autofill covers the first time.
    const GUEST_KEY = 'nextap:guest';
    let guest = {};
    try { guest = JSON.parse(localStorage.getItem(GUEST_KEY) || '{}') || {}; } catch { /* storage is optional */ }
    const kept = key => (typeof guest[key] === 'string' ? guest[key].slice(0, 200) : '');
    const details = { address: kept('address'), building: kept('building'), instructions: '', at: '', pickup: '', name: kept('name').slice(0, 40), tableNumber: '', note: '' };
    // at: the time the guest chose, the café's clock (YYYY-MM-DDTHH:MM), '' for as soon as possible; pickup: the same as they
    // read it (cart-time.js sets both). A chosen time that has gone is as soon as possible again.
    const REMOTE = SITE_RAW.settings.remote || {};   // who confirms delivery and pickup (wa: WhatsApp), and how many days ahead
    const LATER = BOOKING || REMOTE.days !== 0;
    const timeText = () => { if (details.at && Date.now() >= details.due) details.at = detailsEl.at = details.pickup = ''; return details.pickup || (BOOKING ? T.free : SiteCopy.t('As soon as possible')); };
    const T = ar ? {
      address: ['العنوان', 'الشارع والمنطقة'], building: ['المبنى', 'المبنى والطابق والشقة'], instructions: ['للمندوب', 'رمز البوابة، معلم (اختياري)'], name: ['الاسم', 'اسمك'],
      to: 'إلى', at: 'من', when: 'الموعد', change: 'تغيير', free: 'هنرد عليك بالمواعيد المتاحة', miss: 'ينقص: ', book: 'احجز الطلب', was: 'كان {a}، والآن {b}', gone: 'احذف الصنف الذي نفد لترسل الباقي.', fill: 'أكمل البيانات',
      off: 'لا يوجد إنترنت. سلتك محفوظة، ويمكنك أن تُري الفاتورة للنادل.', offRemote: 'لا يوجد إنترنت. سلتك محفوظة.', sent: 'تم إرسال طلبك. يظهر تأكيد المكان هنا.',
    } : {
      address: ['Address', '12 Main St, Cairo'], building: ['Building', 'Building, floor, apartment'], instructions: ['For the driver', 'Gate code, landmark (optional)'], name: ['Name', 'Your name'],
      to: 'To', at: 'From', when: 'When', change: 'Change', free: 'We reply with the free times', miss: 'Missing: ', book: 'Book order', was: 'Was {a}, now {b}', gone: 'Remove the sold-out item to send the rest.', fill: 'Fill it in',
      off: 'No internet. Your cart is kept, and you can show the bill to your waiter.', offRemote: 'No internet. Your cart is kept.', sent: 'Order sent. We confirm it here.',
    };
    // the item window's total is "<amount> <currency>": its unit text is set here, since its markup is currency-free
    const sheetUnit = document.querySelector('.sheet-total-value');
    if (sheetUnit) sheetUnit.lastChild.textContent = ` ${CURRENCY}`;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    // NumberFlow figures: the list and the summary are built once, then only their numbers change
    const NF_MONEY = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
    const r2 = n => Math.round(n * 100) / 100;
    const optionDelta = options => (options || []).reduce((sum, option) => sum + (option.priceMinorDelta || 0), 0) / 100;
    const unitPrice = it => r2(it.price + optionDelta(it.options));
    // the receipt's choices: under their option names, each with its extra price
    const receiptOptions = options => SiteCartOrder.optionSummary(options, {
      valueSeparator: SiteCopy.t(', '),
      valueText: option => option.value + (option.priceMinorDelta ? ' (+' + money(option.priceMinorDelta / 100) + ')' : ''),
    });
    // A line is rounded once, not per unit: a percentage offer's unit keeps its fraction (catalog-data.js), so 20 x 10.025 is
    // 200.50, not 20 x 10.03. domain/order-pricing.ts lineMinor repeats these exact float steps, so both agree to the minor unit.
    const lineOf = it => r2((it.price + optionDelta(it.options)) * it.qty);
    // charges and the total count the lines the catalog still offers (the old cart's rule)
    const validItems = () => ITEMS.filter(it => SiteCartOrder.isValidLine(it, PRODUCTS)).map(it => ({
      ...it,
      priceMinor: lineOf(it) * 100 / it.qty,   // may be a fraction: SiteCartOrder.amounts rounds each line's total back
      options: it.options.map(option => ({ ...option, value: option.priceMinorDelta ? `${option.value} (+${money(option.priceMinorDelta / 100)})` : option.value })),
    }));
    // Offers run on the café's clock (CHARGES.tz), not the phone's: a Date whose own hours and day read the café's time.
    const cafeNow = () => { try { const d = new Date(new Date().toLocaleString('sv', { timeZone: CHARGES.tz, hourCycle: 'h23' }).replace(' ', 'T')); if (+d) return d; } catch {} return new Date(); };
    const orderAmounts = m => SiteCartOrder.amounts(validItems(), CHARGES, SEGMENTS[m].id, cafeNow());
    // an applied owner offer's name, as the WhatsApp text writes it
    const dealText = d => SiteCartOrder.dealLabel(d, SiteCartOrder.words(language));
    // The sums are listed in the order they are worked out, so they add up from the top: the item and order offers, the service
    // fee, the tax, the delivery fee, then free delivery. Both give [name, amount] rows.
    const dealRows = (rows, free) => rows.deals.filter(d => d.kind === 'free_delivery' === free).map(d => [dealText(d), '-' + money(d.minor / 100)]);
    const feeRows = (label, fee) => fee ? [[SiteCopy.t(label), money(fee.minor / 100)]] : [];
    // the line under Confirm, shown only while it has words (looked up each time: the summary may be rebuilt meanwhile)
    const say = text => {
      const status = summaryEl.querySelector('.cart-status');
      status.textContent = text;
      status.hidden = !text;
    };
    // after a reprice or the server's prices_changed (409): the new total, then Confirm again
    const sayChanged = minor => say(SiteCopy.t('Prices or items changed. The new total is {t}.', { t: money(minor / 100) }));
    const saveCart = () => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(SiteCartOrder.toStored(ITEMS, Date.now()))); } catch { /* storage is optional */ }
    };
    const flowMoney = v => `<flow-number data-money value="${r2(v)}"></flow-number> ${esc(CURRENCY)}`;
    const mountFlows = root => root.querySelectorAll('flow-number[data-money]').forEach(f => { f.format = NF_MONEY; });
    const setFlow = (root, v) => root?.querySelector('flow-number')?.setAttribute('value', v);

    // a photo address inside CSS url(''): quotes, brackets, backslashes and spaces are percent-encoded, as the HTML
    // escape is undone before the CSS is read
    const cssUrl = v => String(v ?? '').replace(/['"()\\\s]/g, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'));
    // Lines a friend added by QR stand under that friend's name (owner, Dec 14 and 28). group-cart.js keeps each friend's
    // last code for 6 hours as [[line key, qty]] under 'nextap:group:<pageId>'; read here, as that file loads later.
    // A line holding more than the friends sent also has this phone's own ("Mona, you").
    const lineKey = it => JSON.stringify([it.productId, (it.options || []).map(o => [o.name, o.value])]);
    const friendLines = () => {
      const map = new Map();
      let g = null;
      try { g = JSON.parse(localStorage.getItem(`nextap:group:${SITE_RAW.catalog.pageId}`)); } catch { /* storage is optional */ }
      if (!g || !(Date.now() - g.at < 6 * 3600e3) || !g.from) return map;
      for (const [id, f] of Object.entries(g.from)) {
        const name = (Array.isArray(g.members) && g.members.find(m => m.id === id)?.name) || SiteCopy.t('A friend');
        for (const [k, qty] of f.lines || []) { const e = map.get(k) || { names: [], qty: 0 }; e.names.push(name); e.qty += qty; map.set(k, e); }
      }
      return map;
    };
    const fromOf = (it, friends) => {
      const e = friends.get(lineKey(it));
      return e ? [...e.names, ...(it.qty > e.qty ? [SiteCopy.t('you')] : [])].join(SiteCopy.t(', ')) : '';
    };
    const BIN = '<svg class="ico ico-delete" aria-hidden="true"><use href="#site-icon-delete"/></svg>', MINUS = '<span class="step-mark minus" aria-hidden="true"></span>';
    const itemHTML = (it, i) => `
      <article class="cart-item${it.out ? ' is-out' : ''}" data-index="${i}">
        <button class="cart-swipe-del" type="button" data-remove tabindex="-1" aria-hidden="true">${BIN}${SiteCopy.t('Delete')}</button>
        <div class="cart-photo" data-open-item data-md-trigger aria-controls="item-sheet" tabindex="-1" ${it.photo ? `style="background-image: url('${esc(cssUrl(it.photo))}')"><img class="product-photo" data-part="image" src="${esc(it.photo)}" alt="" decoding="async">` : '><div class="product-photo" data-part="image"></div>'}</div>
        <div class="cart-item-info">
          <div class="cart-line"><p class="cart-name">${esc(it.name)}</p><p class="cart-price">${flowMoney(lineOf(it))}</p></div>
          <div class="cart-line">
            <p class="cart-desc"><span class="is-one-line">${it.out ? `<b>${SiteCopy.t('Sold out')}</b>` : it.was ? `<b>${esc(T.was.replace('{a}', it.was.toFixed(2)).replace('{b}', it.price.toFixed(2)))}</b>` : esc(it.options?.length ? it.options.map(o => (/^(yes|no|نعم|لا)$/i.test(o.value) ? `${o.name}: ${o.value}` : o.value)).join(SiteCopy.t(', ')) : it.desc)}</span>
              ${it.out ? '' : `<button class="cart-act" type="button" data-edit aria-haspopup="dialog">${SiteCopy.t('Edit')}</button>`}</p>
            ${it.out ? `<button class="cart-act" type="button" data-remove>${SiteCopy.t('Remove')}</button>` : `<div class="cart-qty">
              <button class="cart-qty-btn" type="button" data-step="-1"></button>
              <span class="cart-qty-num" data-qty-edit><flow-number value="${it.qty}"></flow-number></span>
              <button class="cart-qty-btn" type="button" data-step="1" aria-label="${SiteCopy.t('Increase quantity')}"><span class="step-mark plus" aria-hidden="true"></span></button>
            </div>`}
          </div>
          ${capNoteKey === it.key ? `<p class="cart-desc" role="status">${SiteCopy.t('Max 99 per item')}</p>` : ''}
        </div>
      </article>`;
    // with a friend's items in the cart each person's stand together, the guest's own first, under their name and its sum
    const itemsHTML = friends => {
      if (!ITEMS.length) return `
      <section class="cart-empty">
        <p class="cart-desc">${SiteCopy.t('Add something from the menu and it shows here on your bill.')}</p>
        ${SITE_RAW.page?.aboutText ? `<p class="cart-desc">${esc(SITE_RAW.page.aboutText)}</p>` : ''}
        <button class="cart-confirm cart-browse" type="button" data-browse>${SiteCopy.t('Browse the menu')}</button>
      </section>`;
      const rows = ITEMS.map(itemHTML);
      if (!friends.size) return rows.join('');
      const whose = ITEMS.map(it => fromOf(it, friends));
      return [...new Set(['', ...whose])].map(who => (whose.includes(who) ? `<p class="cart-from"><bdi>${esc(who || SiteCopy.t('You'))}</bdi><span data-of="${esc(who)}"></span></p>` : '') + rows.filter((_, i) => whose[i] === who).join('')).join('');
    };

    // inner content of the receive-order card
    const receiveHTML = mode => `
        <div class="cart-seg-row">
          ${SEGMENTS.map((s, i) => `<button class="cart-seg${i === mode ? ' active' : ''}" type="button" data-mode="${i}" aria-pressed="${i === mode}"><svg class="ico ico-${s.icon}" aria-hidden="true"><use href="#site-icon-${s.icon}"/></svg>${esc(s.label)}</button>`).join('')}
        </div>`;

    // Required details per order type. A tap on Send with one missing says which under it, and moves to the first one, instead
    // of sending an order the shop cannot act on.
    const filled = v => v.trim().length > 0, NAME = { key: 'name', input: 'cart-name', ok: filled, message: 'Enter your name', label: T.name[0] };
    const REQUIRED = {
      dine_in: [{ key: 'tableNumber', input: 'table-number', ok: v => /^\d{1,4}$/.test(v.trim()), message: 'Enter your table number', label: SiteCopy.t('Table number') }, NAME],
      delivery: [
        { key: 'address', input: 'cart-address', ok: v => v.trim().length >= 3, message: 'Enter your delivery address', label: T.address[0] },
        { key: 'building', input: 'cart-building', ok: filled, message: 'Enter your building, floor and apartment', label: T.building[0] },
        NAME,
      ],
      pickup: [NAME],
    };
    const rulesFor = m => REQUIRED[SEGMENTS[m].id] || [];
    const errorLine = key => { const rule = Object.values(REQUIRED).flat().find(r => r.key === key); return rule ? `<p class="wifi-error pay-note" id="${esc(rule.input)}-error" role="alert" hidden>${esc(SiteCopy.t(rule.message))}</p>` : ''; };
    const missingDetails = () => rulesFor(mode).filter(rule => !rule.ok(details[rule.key] || ''));
    const showFieldError = (rule, show) => {
      const error = document.getElementById(`${rule.input}-error`), input = document.getElementById(rule.input);
      if (error) error.hidden = !show;
      if (show) input?.setAttribute('aria-invalid', 'true'); else input?.removeAttribute('aria-invalid');
    };
    // asked: Send was tapped with details missing; until they are in, the stub names them and the button offers to fill them in
    let asked = false;
    const syncConfirm = () => {
      const button = summaryEl.querySelector('.cart-confirm');
      if (!button) return;
      const missing = asked ? missingDetails() : [], gone = ITEMS.some(it => it.out), off = navigator.onLine === false, table = SEGMENTS[mode].id === 'dine_in';
      asked = missing.length > 0;
      const note = summaryEl.querySelector('.bill-note'), text = gone ? T.gone : off ? (table ? T.off : T.offRemote) : asked ? T.miss + missing.map(rule => rule.label).join(SiteCopy.t(', ')) : '';
      note.classList.toggle('is-bad', asked && !gone && !off);
      if (note.textContent !== text) note.textContent = text;
      note.hidden = !text;
      button.setAttribute('aria-disabled', gone);
      const word = asked ? T.fill : off && table ? SiteCopy.t('Show this to your waiter') : details.at && !BOOKING && !table ? T.book : SiteCopy.t(table || inApp() ? 'Send order' : 'Send on WhatsApp');
      if (button.textContent !== word) button.textContent = word;
    };
    // delivery and pickup orders the cashier app confirms: sent from here, as a table order is. Otherwise (the owner chose
    // WhatsApp, a booking type, a page with no pager, or phone.js never came) the guest sends the message on WhatsApp.
    const inApp = () => !BOOKING && !REMOTE.wa && !!SITE_RAW.publicPageSlug && !!window.SitePhone?.orderBody;

    // what the phone may offer to fill in for each field (its saved name and address), with fitting keyboard hints
    const AUTOFILL = { name: 'name', address: 'address-line1', building: 'address-line2' };
    // free text (delivery instructions) keeps the keyboard's corrections; names and addresses do not
    const plain = key => key !== 'instructions';
    // The bill's head never changes but for its right end: the table number to write, or how the order is received.
    // Under it the guest's details, each a dotted line to write on. Once all of them are in they read as plain rows with
    // Change (is-folded); the fields stay in the page, as the order and the other files read them there.
    const row = (label, inner, cls = '') => `<div class="bill-line ${cls}"><span class="cart-label">${esc(label)}</span>${inner}</div>`;
    const said = (id, label) => row(label, `<b dir="auto" data-said="${id}"></b><button class="cart-act" type="button" data-change="${id}">${T.change}</button>`, 'is-said');
    const whereHTML = () => SEGMENTS[mode].id === 'dine_in'
      ? `<label for="table-number">${SiteCopy.t('Table')}</label> <input class="table-number-input" id="table-number" name="table" type="text" enterkeyhint="next" value="${esc(details.tableNumber)}" inputmode="numeric" pattern="[0-9]{1,4}" maxlength="4" autocomplete="off" aria-label="${SiteCopy.t('Table number')}">`
      : esc(SEGMENTS[mode].label);
    const detailsHTML = () => {
      const id = SEGMENTS[mode].id;
      // each value is an input the customer fills in; the labels and placeholders come from T
      const field = key => `<div class="bill-line"><label class="cart-label" for="cart-${key}">${esc(T[key][0])}</label><div class="cart-detail-text"><input class="cart-value cart-input" id="cart-${key}" data-field="${key}" type="text" name="${esc(AUTOFILL[key] || key)}" autocomplete="${esc(AUTOFILL[key] || 'off')}" autocapitalize="${esc(plain(key) ? 'words' : 'sentences')}" autocorrect="${esc(plain(key) ? 'off' : 'on')}" spellcheck="${esc(String(!plain(key)))}" maxlength="${esc(key === 'name' ? 40 : 200)}" enterkeyhint="${esc(plain(key) ? 'next' : 'done')}" value="${esc(details[key])}" placeholder="${esc(T[key][1])}">${errorLine(key)}</div></div>`;
      const who = said('who', id === 'dine_in' ? '' : T.name[0]) + `<div class="bill-ask">${field('name')}</div>`;
      if (id === 'dine_in') return `<div class="bill-in">${errorLine('tableNumber')}${who}</div>`;
      const area = id === 'pickup' && !BOOKING && SITE_RAW.settings.business.area;
      return `<div class="bill-in">${id === 'delivery' ? said('to', T.to) + `<div class="bill-ask">${field('address')}${field('building')}${field('instructions')}</div>` : area ? row(T.at, `<b dir="auto">${esc(area)}</b>`) : ''}${
        LATER ? row(T.when, `<b data-when>${esc(timeText())}</b><button class="cart-act" type="button" data-change="when" aria-haspopup="dialog">${T.change}</button>`) : ''}${who}</div>`;
    };
    const readPhone = () => document.getElementById('cart-phone')?.value.trim() || '';
    // phone.js calls this too, once its number field is in
    const fold = () => {
      const table = SEGMENTS[mode].id === 'dine_in', phone = readPhone(), set = (id, text) => { const el = slotEl.querySelector(`[data-said="${id}"]`); if (el) el.textContent = text; };
      set('who', [details.name.trim(), phone && `\u2066${phone}\u2069`].filter(Boolean).join(' · '));
      set('to', [details.address, details.building, details.instructions].map(v => v.trim()).filter(Boolean).join(SiteCopy.t(', ')));
      const known = rulesFor(mode).every(rule => rule.key === 'tableNumber' || rule.ok(details[rule.key] || ''));
      slotEl.classList.toggle('is-folded', known && !!(phone ? window.SitePhone?.valid?.(phone) : table && !SITE_RAW.loyalty));
      slotEl.classList.toggle('at-table', table);
    };

    // Special instructions: a free text box; what the customer writes goes in the WhatsApp order text.
    const noteHTML = `<textarea class="cart-note" id="cart-note-text" rows="1" maxlength="100" autocomplete="off" autocapitalize="sentences" aria-label="${SiteCopy.t('Special instructions')}" placeholder="${SiteCopy.t('Add a note for your order...')}"></textarea>`;

    // sharing the cart, the offers and fees, and the stub; the amounts and the button's words are set by paintOrder
    const summaryHTML = () => `
        <button class="cart-group" type="button" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c0-3 2.5-5.2 5.5-5.2s5.5 2.2 5.5 5.2M16 13.9c2.6.2 4.5 2.2 4.5 4.8"/><circle cx="17" cy="9" r="2.5"/></svg><span>${SiteCopy.t(friendLines().size ? 'Add another friend' : 'Share cart with friends')}</span><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>
        <div class="cart-sum-lines">
          <div class="cart-sum-deals" data-deals></div>
          <div class="cart-sum-row" data-tax><span>${SiteCopy.t('Taxes')} <small></small></span><span class="cart-sum-price" data-tax-amount>${flowMoney(0)}</span></div>
          <div class="cart-sum-deals" data-after></div>
        </div>
        <div class="bill-stub">
          <div class="bill-grain" aria-hidden="true"><canvas></canvas></div>
          <p class="cart-desc bill-note" id="bill-note" role="status" hidden></p>
          <p class="cart-desc cart-status" role="status" hidden></p>
          <div class="cart-sum-total"><span class="cart-label">${SiteCopy.t('Total')}</span><span>${flowMoney(0)}</span></div>
          <button class="cart-confirm" type="button" aria-describedby="bill-note"></button>
        </div>`;

    const receiveEl = document.getElementById('cart-receive');
    const detailsEl = document.getElementById('cart-details');
    const shop = SITE_RAW.settings.business.name, face = document.querySelector('img.site-hero-logo')?.currentSrc;
    detailsEl.innerHTML = `<div class="bill-head">${face ? `<img class="bill-logo" src="${esc(face)}" alt="">` : ''}<p class="bill-shop">${esc(shop)}</p><div class="bill-where"></div></div><div class="cart-slot"></div>`;
    const whereEl = detailsEl.querySelector('.bill-where'), slotEl = detailsEl.querySelector('.cart-slot');
    detailsEl.fold = fold;
    // The details are a form, so the phone's autofill sees them together; it never submits. The keyboard's Next moves to
    // the next field and, on the last one, closes the keyboard.
    detailsEl.addEventListener('submit', e => e.preventDefault());
    detailsEl.addEventListener('keydown', e => {
      if (e.key !== 'Enter' || e.isComposing || e.target.tagName !== 'INPUT') return;
      e.preventDefault();
      const fields = [...detailsEl.querySelectorAll('input.cart-input, #table-number')].filter(el => el.offsetParent);
      const next = fields[fields.indexOf(e.target) + 1];
      if (next) next.focus(); else e.target.blur();
    });
    const summaryEl = document.getElementById('cart-summary');
    // the customer's entries are kept in `details` as they type, so a change of order type keeps them
    const touched = new Set();   // fields the customer has typed in: only these show a hint when left
    detailsEl.addEventListener('input', e => {
      touched.add(e.target.id);
      if (e.target.id === 'table-number') {
        // Arabic-Indic digits are taken as the same table number
        if (/[\u0660-\u0669\u06f0-\u06f9]/.test(e.target.value)) e.target.value = e.target.value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, d => String(d.charCodeAt(0) & 15));
        details.tableNumber = e.target.value;
      }
      else {
        const key = e.target.dataset.field; if (key) details[key] = e.target.value;
      }
      // a field's message goes as soon as it is filled in, and the stub's with the last one
      rulesFor(mode).forEach(rule => { if (rule.input === e.target.id && rule.ok(details[rule.key] || '')) showFieldError(rule, false); });
      syncConfirm();
    });
    // Typing never shows a hint (above, it only takes one away). Leaving a field the customer typed in shows its hint
    // if it still needs something, so they know before they reach Confirm.
    detailsEl.addEventListener('focusout', e => {
      if (!touched.has(e.target.id)) return;
      const rule = rulesFor(mode).find(r => r.input === e.target.id);
      if (rule && !rule.ok(details[rule.key] || '')) showFieldError(rule, true);
    });
    // The same timer re-prices an open cart when a happy hour starts or ends (its offers follow the café's clock), and takes a
    // chosen time off once it has passed.
    const refresh = () => {
      if (document.hidden) return;
      const was = details.at;
      timeText();
      if (was !== details.at) setTime();
      if (ITEMS.length && JSON.stringify(orderAmounts(mode)) !== priced) paintOrder();
    };
    setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    for (const kind of ['online', 'offline']) addEventListener(kind, () => syncConfirm());
    // the chosen time on its row, and on the button
    const setTime = (at = '', text = '', due = 0) => {
      details.at = detailsEl.at = at; details.pickup = text; details.due = due;   // detailsEl.at: for order-times.js and phone.js
      const el = slotEl.querySelector('[data-when]');
      if (el) el.textContent = timeText();
      syncConfirm();
      window.SiteOrderTimes?.();
    };
    // Change opens the fields of its row (or the time window, cart-time.js, asked for on the first tap); a tap beside a field
    // puts the cursor in it
    detailsEl.addEventListener('click', e => {
      const change = e.target.closest('[data-change]')?.dataset.change;
      if (change === 'when') {
        detailsEl.when = { mode: SEGMENTS[mode].id, at: details.at, booking: BOOKING, days: REMOTE.days ?? 7, set: setTime, from: e.target };
        if (window.SiteCartTime) SiteCartTime(); else lateFile('cart-time');
      } else if (change) {
        slotEl.classList.remove('is-folded');
        document.getElementById(change === 'to' ? 'cart-address' : 'cart-name')?.focus();
      } else if (!e.target.closest('input,label')) e.target.closest('.bill-line')?.querySelector('input')?.focus();
    });
    let mode = 0;

    document.getElementById('cart-note').innerHTML = noteHTML;
    const noteText = document.getElementById('cart-note-text'), noteButton = document.getElementById('cart-add-note');
    noteText.addEventListener('input', e => { details.note = e.target.value; });
    // the note's line is on the bill once it is asked for, and stays while it holds words
    let noting = false;
    noteButton.addEventListener('click', () => { noting = true; paintOrder(); noteText.focus(); });
    receiveEl.innerHTML = receiveHTML(mode);
    const showMode = () => { whereEl.innerHTML = whereHTML(); };
    showMode();
    slotEl.innerHTML = detailsHTML();
    fold();

    // The one place that paints the order. The list and the summary are rebuilt only when items are added or removed;
    // otherwise their NumberFlow numbers are updated in place, so the numbers roll instead of being redrawn.
    const itemsEl = document.getElementById('cart-items');
    const noteEl = document.getElementById('cart-note');
    const badgeEl = document.getElementById('cart-badge'), headingEl = document.getElementById('cart-heading');
    const cartPage = document.querySelector('.cart-page');
    // The first tap in the cart while delivery or pickup is chosen, or on-site with loyalty on, loads phone.js (the WhatsApp
    // number field, the order to staff phones, the stamp count) and hands it the details' rules; a later tap retries a failed
    // load (once it is in, window.SitePhone is its helpers, no longer the loader function). Until it is in, the order goes by
    // WhatsApp only, or on-site without a number.
    const loadPhone = () => typeof window.SitePhone === 'function' && (SITE_RAW.loyalty || SEGMENTS[mode].id !== 'dine_in') && SitePhone(detailsEl.rules = REQUIRED);
    // a listener, not onclick: an onclick that returns false cancels every link's tap on the cart page (the late order's
    // WhatsApp and call buttons did nothing, Dec 13)
    cartPage.addEventListener('click', e => { if (e.target.closest('[data-browse]')) document.querySelector('.tab[data-index="1"]').click(); else loadPhone(); });
    let askGrain = () => {};   // draws the bill's paper (set with the receipt's files, below)
    // The same load starts as the guest opens the Cart tab (shell.js lifts inert off the page it shows), so the field is
    // there by their first tap on On-site, not 2 s later on a slow connection. Not during the first page load or intro.
    const cartHost = cartPage.closest('#page-cart');
    if (cartHost) {
      const opened = () => { if (!cartHost.inert) { phoneWatch.disconnect(); loadPhone(); askGrain(); } };
      const phoneWatch = new MutationObserver(opened);
      phoneWatch.observe(cartHost, { attributes: true, attributeFilter: ['inert'] });
      opened();
    }
    // An empty cart on a phone that keeps a last order: empty-cart.js adds Order again under the empty state; stamps.js (below)
    // adds the stamps left. Other guests never download either.
    const paintEmpty = () => { try { if (localStorage.getItem(LAST_KEY)) window.SiteEmptyCart?.(); } catch { /* storage is optional */ } };
    let builtFor = null;   // the item names the list was built for
    let orderShown = false;   // whether the order sections (receive, details, note, summary) are showing
    let placeSegPill = () => {};   // set once the segmented pill exists (below)
    let priced = '';
    const paintOrder = () => {
      // a change of the note, or of whose a line is ("From: …"), rebuilds the list too
      const friends = friendLines();
      const names = `${ITEMS.map(it => it.key + fromOf(it, friends) + it.out + it.was).join('|')}#${capNoteKey}`;
      if (names !== builtFor) {
        // Rebuilt lines keep the photo boxes already on screen (matched by picture), so removing one line does not make
        // the other lines' photos blank and load again (owner, Dec 14).
        const kept = new Map();
        itemsEl.querySelectorAll('.cart-item:not(.is-vanishing) .cart-photo').forEach(ph => {
          const src = ph.querySelector('img')?.getAttribute('src') || '';
          kept.set(src, [...(kept.get(src) || []), ph]);
        });
        itemsEl.innerHTML = itemsHTML(friends);
        itemsEl.querySelectorAll('.cart-photo').forEach(ph => {
          const old = kept.get(ph.querySelector('img')?.getAttribute('src') || '')?.shift();
          if (old) ph.replaceWith(old);
        });
        mountFlows(itemsEl);
        summaryEl.innerHTML = summaryHTML();
        mountFlows(summaryEl);
        builtFor = names;
      }
      // an empty cart shows only its empty state: the order sections belong to items that exist
      const hasItems = ITEMS.length > 0;
      [receiveEl, whereEl, slotEl, summaryEl].forEach(el => { el.hidden = !hasItems; });
      noteEl.hidden = !hasItems || !(noting || details.note);
      noteButton.hidden = !hasItems || !noteEl.hidden;
      cartPage.classList.toggle('cart-is-empty', !hasItems);
      headingEl.textContent = SiteCopy.t(hasItems ? 'Your order' : 'Your cart is empty');
      if (hasItems !== orderShown) { orderShown = hasItems; placeSegPill(); fold(); askGrain(); }   // the pill was measured while hidden
      const count = ITEMS.reduce((s, it) => s + it.qty, 0);
      setFlow(badgeEl, count);
      badgeEl.hidden = !count;
      repriced &&= hasItems;   // an emptied cart (also a sent order) forgets a reprice: the next item is not told of it
      if (!hasItems) paintEmpty();
      ITEMS.forEach((it, i) => {
        const row = itemsEl.querySelector(`.cart-item[data-index="${i}"]`);
        setFlow(row.querySelector('.cart-price'), lineOf(it));
        if (it.out) return;
        setFlow(row.querySelector('.cart-qty-num'), it.qty);
        // the last one of a line is taken out, not counted down
        const [down, up] = row.querySelectorAll('[data-step]'), last = it.qty <= 1;
        if (down.dataset.last !== `${last}`) {
          down.dataset.last = last;
          down.toggleAttribute('data-remove', last);
          down.innerHTML = last ? BIN : MINUS;
          down.setAttribute('aria-label', SiteCopy.t(last ? 'Remove' : 'Decrease quantity'));
        }
        // at the cap the + stays focusable but reports aria-disabled (its tap shows the cap note instead of adding)
        if (it.qty >= MAX_QTY) up.setAttribute('aria-disabled', 'true');
        else up.removeAttribute('aria-disabled');
        // a line whose product left the catalog cannot be edited (a disabled button does not open the item window)
        const valid = SiteCartOrder.isValidLine(it, PRODUCTS);
        row.querySelector('[data-edit]').disabled = !valid;
        row.querySelector('[data-open-item]').toggleAttribute('data-md-trigger', valid);
      });
      itemsEl.querySelectorAll('[data-of]').forEach(el => { el.textContent = money(ITEMS.reduce((sum, it) => sum + (fromOf(it, friends) === el.dataset.of && !it.out ? lineOf(it) : 0), 0)); });
      // the tax row and the fees show only when the page's charges set them
      const computed = orderAmounts(mode), rows = SiteCartOrder.chargeRows(CHARGES, SEGMENTS[mode].id, computed);
      priced = JSON.stringify(computed);
      // each offer that applies is a minus row (dealRows); what is left to add for free delivery comes where free delivery would
      const sumHTML = list => list.map(([label, value]) => `<div class="cart-sum-row"><span>${esc(label)}</span><span class="cart-sum-price">${esc(value)}</span></div>`).join('');
      summaryEl.querySelector('[data-deals]').innerHTML = sumHTML([...dealRows(rows, false), ...feeRows('Service fees', rows.service)]);
      summaryEl.querySelector('[data-after]').innerHTML = sumHTML([...feeRows('Delivery Fees', rows.deliveryFee), ...dealRows(rows, true)])
        + (computed.hint > 0 ? `<p class="cart-desc">${esc(SiteCopy.t('Add {m} more for free delivery', { m: money(computed.hint / 100) }))}</p>` : '');
      const taxRow = summaryEl.querySelector('[data-tax]');
      taxRow.hidden = !rows.tax;
      if (rows.tax) {
        taxRow.querySelector('small').textContent = `(${rows.tax.percent}%)`;
        setFlow(taxRow.querySelector('[data-tax-amount]'), rows.tax.minor / 100);
      }
      setFlow(summaryEl.querySelector('.cart-sum-total'), computed.totalMinor / 100);
      // friends send their items to one phone by QR (group-cart.js), on a page whose orders reach staff phones or a waiter
      const group = summaryEl.querySelector('.cart-group');
      group.hidden = !AT_TABLE;
      // this phone's group code is built in idle time after each change, so the window opens at once (group-cart.js)
      if (!group.hidden && ITEMS.length) (window.requestIdleCallback || setTimeout)(() => { window.SiteGroup?.('ready'); codeAhead(); });
      if (repriced) sayChanged(computed.totalMinor);
      syncConfirm();
    };
    // The cart line for an item window's choice set (the same shape for a new line and an edited one)
    const lineFrom = ({ key, name, desc, price, photo, options: selected = [], showOptions = false }) => {
      const { productId, options: keyedOptions } = SiteCartOrder.optionsFromKey(key, PRODUCTS);
      const options = selected.length ? selected.map(option => ({ name: option.group || option.name, value: option.label || option.value, priceMinorDelta: Math.round((option.price || 0) * 100) })) : keyedOptions.filter(option => option.value);   // no choice picked: no empty "Size:" (e2e Dec 15)
      return { key, productId, name, desc, price, photo, options, showOptions, priceMinor: Math.round(price * 100) };
    };
    // Add to cart (item window): the same product with the same options adds to its quantity
    const addItem = (line, n) => {
      const found = ITEMS.find(it => it.key === line.key);
      capNoteKey = found && found.qty + n > MAX_QTY ? line.key : null;
      if (found) found.qty = Math.min(MAX_QTY, found.qty + n);
      else ITEMS.push({ ...lineFrom(line), qty: n });
      saveCart();
      paintOrder();
    };
    // Edit (item window, saved back to the same line): the line takes the new choices and quantity. If another line already
    // has those choices, the two lines merge into that one. Returns nothing; the list repaints.
    const updateItem = (item, line, qty) => {
      const next = lineFrom(line);
      const sameLine = ITEMS.find(it => it !== item && it.key === next.key);
      capNoteKey = (sameLine ? sameLine.qty + qty : qty) > MAX_QTY ? next.key : null;
      if (sameLine) {
        sameLine.qty = Math.min(MAX_QTY, sameLine.qty + qty);
        ITEMS.splice(ITEMS.indexOf(item), 1);
      } else Object.assign(item, next, { qty: Math.min(MAX_QTY, qty) });
      saveCart();
      paintOrder();
      // Save repainted the list: the window closes back into the kept line's new photo, not a detached one (a snap close)
      const photo = itemsEl.querySelector(`.cart-item[data-index="${ITEMS.indexOf(sameLine || item)}"] [data-open-item]`);
      const sheet = document.getElementById('item-sheet');
      if (photo && sheet) sheet._trigger = photo;
    };
    // the saved cart is restored before the first paint; an expired or malformed one is cleared. Cart.sync reads it again
    // after group-cart.js merged a friend's items into it (here or in another tab of this browser).
    const readSaved = () => { try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { return null; } };
    // repriced: a line's price is not the one the guest was shown (painted here before, else saved). The new one is saved, and
    // paintOrder says so under Confirm, with the total it shows, until the next Confirm.
    let repriced = false;
    const restore = () => {
      const restored = SiteCartOrder.fromStored(readSaved(), Date.now()), shown = [...ITEMS];
      let changed;
      ITEMS.length = 0;
      if (restored) ITEMS.push(...restored.map(line => {
        const item = SiteCartOrder.itemFromLine(line, PRODUCTS);
        const product = PRODUCTS.find(candidate => candidate.id === item.productId);
        item.showOptions = product?.enhanced;   // truthy when the item window has rich options
        // out: the line's item is sold out (catalog-data.js, or menu-refresh.js on an open page, then Cart.sync); never stored,
        // cleared by the next restore once the item is back. The line stays out of the total (validItems), and Confirm is dimmed
        // and only says which item is sold out until the line is removed; menu-refresh.js writes "Sold out" after its name.
        item.out = product?.soldOut;
        item.options = item.options.map(option => {
          const choice = product?.options.find(group => group.label === option.name)?.choices.find(candidate => candidate.label === option.value);
          return { ...option, priceMinorDelta: Math.round((choice?.price || 0) * 100) };
        });
        // a saved line has no option prices, so a paid option's new price is told only to a page that stayed open
        const was = shown.find(it => it.key === item.key) || line;
        item.was = item.priceMinor !== was.priceMinor ? was.priceMinor / 100 : was.was;
        if (item.priceMinor !== was.priceMinor || item.options.some((option, i) => (was.options[i].priceMinorDelta ?? option.priceMinorDelta) !== option.priceMinorDelta)) changed = 1;
        return item;
      }));
      else { try { localStorage.removeItem(STORAGE_KEY); } catch { /* storage is optional */ } }
      if (changed) saveCart(repriced = true);
    };
    restore();
    window.Cart = { add: addItem, edit: updateItem, sync: () => { restore(); paintOrder(); } };
    // a friend's code opened this page (#gc=), this phone is collecting a group order, or an order it could not send was
    // shown as a waiter's code: group-cart.js takes over from here
    try { if (location.hash.includes('gc=') || localStorage.getItem(`nextap:group:${SITE_RAW.catalog.pageId}`) || localStorage.getItem(`nextap:code:${SITE_RAW.publicPageSlug}`)) window.SiteGroup?.(); } catch { /* storage is optional */ }
    // a file this one adds by its name (order-ready.js, receipt.js), once; a dropped download is asked for again next time
    const late = {}, lateFile = (name, async = false) => {
      const path = `/profile-assets/site/${name}.js`;
      late[path] ||= document.body.appendChild(Object.assign(document.createElement('script'), { src: JSON.parse(document.getElementById('nextap-asset-map')?.textContent || '{}')[path] || path, async, onerror: () => { late[path] = null; } }));
    };
    // an order sent earlier and not yet confirmed (sent-order.js), or confirmed and not ready yet (order-ready.js), shows again
    // order-ready.js comes just before sent-order.js, which works without it: on a dropped download it only says "confirmed"
    const sentOrders = () => {
      lateFile('order-ready');
      window.SiteSentOrder?.();
      // then the order pager (pager-show.js and paper.js, on the receipt's drawing, sounds and ball), in this order: when the page is idle,
      // or 2.6 s on while a receipt is open, so nothing is read in under its film
      const pager = () => {
        lateFile('receipt'); lateFile('paper-sound'); lateFile('crumple');
        lateFile('paper'); lateFile('pager-show');
      };
      // while the page still loads they would hold its intro back (2 s on slow 3G): they are asked for after its load
      const idle = () => (window.requestIdleCallback || setTimeout)(pager);
      if (document.querySelector('.cf-overlay')) setTimeout(pager, 2600); else if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
    };
    const SENT_KEY = `nextap:sent:${SITE_RAW.publicPageSlug}`;
    try { if (localStorage.getItem(SENT_KEY) || localStorage.getItem(`nextap:made:${SITE_RAW.publicPageSlug}`)) sentOrders(); } catch { /* storage is optional */ }
    // the stamp count this phone keeps, or its card token alone, and a new stamp to show (stamps.js)
    try { if (['stamps', 'card'].some(kept => localStorage.getItem(`nextap:${kept}:${SITE_RAW.publicPageSlug}`))) window.SiteStamps?.(); } catch { /* storage is optional */ }
    // An order the server saved (its id and the request body), added as { id, at, body } to this phone's list of orders
    // waiting for staff (an older page kept one object), and the cart empties for a next round. Table orders call it here;
    // delivery and pickup orders from phone.js once their order reaches staff phones. No id: nothing was saved, and the
    // cart stays as it was. sent-order.js drops orders not confirmed within an hour.
    // agreed: the server's total from its last prices_changed answer, which the guest has seen; the next send expects it
    // lastBill: the lines of the receipt on screen (no name, phone or address), kept with its order for the order pager (pager-show.js)
    let codeBody = null, lost = {}, agreed, lastBill;
    // The table order as it will be sent, and its signature. Its id is chosen ahead (nextKey) so the waiter's order code can be
    // drawn while the guest is still in the cart (owner, Dec 13: no wait at all on Order code); the same order again after a
    // send whose answer never came keeps that send's id, and every send attempt takes a fresh id for the next one.
    let nextKey = crypto.randomUUID();
    const orderBody = (tableNumber, phoneText) => {
      const id = SEGMENTS[mode].id, remote = id !== 'dine_in';
      const body = remote ? { ...SitePhone.orderBody({ mode: id, phone: phoneText, name: details.name, detail: id === 'delivery' ? details.address : '', building: details.building, instructions: details.instructions, note: details.note, lines: ITEMS }), ...(details.at ? { at: details.at } : {}) }
        : SitePagerRequest.body({ tableNumber, customerName: details.name, note: details.note, items: ITEMS });
      const sig = JSON.stringify(remote ? [body.items, id, body.at, body.details] : [tableNumber, body.items]);
      body.idempotencyKey = lost.sig === sig ? lost.key : window.SiteWaiterCode?.id?.(sig) || nextKey;
      return { sig, body: { ...body, ...(phoneText && !remote ? { phone: SitePhone.clean(phoneText) } : {}) } };
    };
    // the order code drawn ahead in idle time, 0.6 s after the cart or a field last changed; only a changed order draws anew
    let aheadTimer = 0;
    const codeAhead = () => {
      clearTimeout(aheadTimer);
      aheadTimer = setTimeout(() => {
        const table = detailsEl.querySelector('#table-number')?.value.trim() || '';
        const phoneText = (detailsEl.querySelector('#cart-phone')?.value || '').trim();
        if (SEGMENTS[mode].id !== 'dine_in' || !ITEMS.length || !/^\d{1,4}$/.test(table) || !window.SiteWaiterCode?.ahead || !AT_TABLE) return;
        if (phoneText && !(typeof SitePhone?.valid === 'function' && SitePhone.valid(phoneText))) return;
        window.SiteWaiterCode(orderBody(table, phoneText).body, 'ready');
      }, 600);
    };
    cartPage.addEventListener('input', codeAhead);
    // the order that just went, for Order again: its lines without sold-out ones (not sent), over the one before it
    const keepLast = () => { try { if (ITEMS.length) localStorage.setItem(LAST_KEY, JSON.stringify(SiteCartOrder.toStored(ITEMS.filter(it => !it.out), Date.now()))); } catch { /* storage is optional */ } };
    const keepSentOrder = (id, body, bill, unrung) => {
      // no pager: the waiter took it from this phone's code, so it went too
      if (id || !SitePagerRequest.endpoint(SITE_RAW)) keepLast();
      if (!id) return;
      lost = {};   // it went (also by a waiter's scan of its code): the same items again are a new order
      const keep = bill => localStorage.setItem(SENT_KEY, JSON.stringify([...[].concat(JSON.parse(localStorage.getItem(SENT_KEY) || '[]')), { id, at: Date.now(), bill, unrung, body: { ...body, idempotencyKey: undefined } }]));
      // a full phone keeps the order without its receipt's lines
      try { try { keep(bill || lastBill); } catch { keep(); } } catch { /* storage is optional */ }
      ITEMS.length = 0; saveCart(); paintOrder(); sentOrders(); window.SiteGroupCart?.done(id);
    };
    window.SiteCartSent = keepSentOrder;

    paintOrder();

    // Confirm sends on-site pager requests; delivery and pickup retain their WhatsApp handoff.
    const CF = {
      shopName: SITE_RAW.settings.business.name,
      shopArea: SITE_RAW.settings.business.area,
      redirectSeconds: 5,                 // delivery and pickup: the countdown shown on the receipt (starts after the print), then WhatsApp opens
      stamps: { pending: SiteCopy.t('Pending'), confirmed: SiteCopy.t('Confirmed'), sent: SiteCopy.t('Sent'), notSent: SiteCopy.t('Not sent') },
      doneLabel: SiteCopy.t('Done'),
      onsite: {
        title: SiteCopy.t('Show this to your waiter'),
        text: SiteCopy.t('This receipt lists everything you ordered. Show it to the waiter or any staff member so they know what to bring.'),
        thanks: SiteCopy.t('Request sent. Staff will be with you soon.'), remote: T.sent,
        unrung: SiteCopy.t('Order sent. Please tell your waiter too.'),   // sent, but no staff phone rang
      },
      whatsapp: {
        title: SiteCopy.t('What happens next'),
        steps: SiteCopy.t('Press Send in WhatsApp; the shop confirms your order there.'),
        countdownBefore: SiteCopy.t('Opening WhatsApp in'),
        countdownAfter: SiteCopy.t('seconds. Press Cancel if you are still not sure.'),
        cancelLabel: SiteCopy.t('Cancel'),
        openLabel: SiteCopy.t('Open WhatsApp'),
        invalid: SiteCopy.t('Review changed items or contact the business directly.'),
        noDestination: SiteCopy.t('This business has no WhatsApp number yet.'),
      },
    };
    // The order's receipt: this part works out what is on it, receipt.js draws and plays it.
    // receipt.js is asked for on the first touch in the cart, long before Confirm. If it still is not here when
    // the receipt must open, the guest gets this plain slip at once: what happened, the total and the same buttons. Nothing waits
    // for the file, nothing changes under a finger later, and the next receipt is the full one. WhatsApp opens on a tap only.
    const askReceipt = () => { if (!window.SiteReceipt) lateFile('receipt'); };
    cartPage.addEventListener('pointerdown', askReceipt, { once: true });
    // The bill's own paper is that receipt's, drawn once the page is idle after the cart with items is open, and laid under the
    // bill as it is ready; until then, and without it, the bill is plain paper.
    let grained = 0;
    const grain = (tries = 24) => {
      const kit = window.SiteReceipt?.kit, bill = document.getElementById('cart-bill');
      if (!kit?.sheet) { window.SiteReceipt?.ahead(); if (tries) setTimeout(grain, 350, tries - 1); return; }
      const tall = Math.ceil(bill.offsetHeight / 300) * 300;
      if (!tall || tall <= grained) return;
      grained = tall;
      bill.querySelectorAll('canvas').forEach((el, i) => { kit.paintPaper(el, bill.offsetWidth, i ? 120 : tall, i * 300); el.classList.add('is-in'); });
    };
    askGrain = () => { if (ITEMS.length && cartHost && !cartHost.inert) (window.requestIdleCallback || setTimeout)(() => { askReceipt(); grain(); }); };
    askGrain();
    // its paper and stamp are drawn on the phone, a few ms at a time, once the guest starts on the details or the summary: someone
    // who only looks at the cart costs nothing
    // With its paper come the ways it leaves: its sounds (paper-sound.js), the ball and bin (crumple.js) and their link to the receipt
    // (receipt-away.js), after receipt.js. None waits for another, and nothing waits for them: without one the receipt closes plainly or silently.
    const askPaper = () => {
      askReceipt();
      lateFile('paper-sound', true);
      lateFile('crumple', true);
      lateFile('receipt-away', true);
    };
    for (const el of [detailsEl, summaryEl]) el.addEventListener('pointerdown', () => { askPaper(); window.SiteReceipt?.ahead(); });
    const plainSlip = o => {
      const host = document.createElement('div'), close = () => host.remove(), button = (word, more = '') => `<button class="nx-code" type="button"${more}>${esc(word)}</button>`;
      host.className = 'cf-overlay'; host.tabIndex = -1; host.setAttribute('role', 'dialog');
      host.style.cssText = 'position:absolute;inset:0;z-index:60;display:grid;place-items:center;background:var(--scrim)';
      host.innerHTML = `<div class="cart-card cart-desc" style="display:grid;gap:12px;margin:32px;padding:20px;text-align:center"><b class="cf-stamp" role="status">${esc(o.stamps[o.state])}</b>${esc(o.wa ? o.text : o.note)}<b class="cf-total">${esc(o.big)} · ${esc(o.total)}</b>${o.onCode ? button(o.code, ' data-cf-code') : ''}${o.wa ? `<a class="cf-done nx-code" href="${esc(o.wa)}" target="_blank" rel="noopener">${esc(o.open)}</a>` : ''}${button(o.wa ? o.cancel : o.done)}</div>`;
      host.addEventListener('click', e => {   // on the way down, before phone.js hears the link
        const on = e.target.closest('a,button');
        if (on?.href) { if (o.gone()) e.preventDefault(); else o.leave(); }
        else if (on?.dataset.cfCode === '') o.onCode();
        else if (on || e.target === host) close();
      }, true);
      host.onkeydown = e => { if (e.key === 'Escape') close(); };
      // staff confirmed its order (sent-order.js): the word changes, is read, and it closes, as the full receipt does
      host.confirm = () => { const stamp = host.querySelector('.cf-stamp'); stamp.textContent = o.stamps.confirmed; stamp.nextSibling.textContent = ''; setTimeout(close, 2000); };
      o.app.append(host); host.focus();
      return { host, close };
    };
    let receipt = null;
    const cfWhen = new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    // the delivery address as the details card shows it: its first two values (address, building / floor / apartment)
    const addressText = () => [details.address, details.building].map(v => v.trim()).filter(Boolean).join(SiteCopy.t(', '));
    // paid: the server's total for a sent table order (its 202 answer), shown in place of this page's own sum
    const showConfirmReceipt = (pagerSent = false, paid, unrung = false) => {
      receipt?.close();
      lastBill = undefined;
      const modeId = SEGMENTS[mode].id, remote = modeId !== 'dine_in', viaWA = remote && (!pagerSent || unrung), t = SiteCopy.t;
      // nothing is shown when a line no longer matches the catalog, or when WhatsApp has no destination
      const problem = ITEMS.some(it => !SiteCartOrder.isValidLine(it, PRODUCTS)) ? CF.whatsapp.invalid
        : viaWA && !pagerSent && !SiteCartOrder.isHandoffDestination(SITE_RAW.settings.whatsapp) ? CF.whatsapp.noDestination : '';
      say(problem);
      if (problem) return;
      if (viaWA || pagerSent) window.siteTap?.();   // one light tap for a confirmed order (catalog.js); none for the waiter fallback
      const now = new Date(), note = details.note.trim();
      const name = details.name.trim();
      const instructions = modeId === 'delivery' ? details.instructions.trim() : '';
      const when = remote && LATER && details.pickup, detail = SiteCartOrder.detailsText(modeId, language, addressText() + (when && modeId === 'delivery' ? ` · ${T.when}: ${when}` : ''), timeText(), SITE_RAW.messages);
      const lines = ITEMS.map(lineOf), computed = orderAmounts(mode), rows = SiteCartOrder.chargeRows(CHARGES, modeId, computed);
      const minor = n => money(n / 100);
      const label = SEGMENTS[mode].label;
      // only delivery and pickup hand off to WhatsApp; an on-site order may have no WhatsApp number at all
      const waUrl = viaWA && SiteCartOrder.whatsappUrl(SITE_RAW.settings.whatsapp, SiteCartOrder.orderMessage({ language, modeId, details: detail, name, instructions, note, orderNo: 'NS-' + String(now.getTime()).slice(-5), items: validItems(), rows, totalMinor: computed.totalMinor, currency: CURRENCY, words: SITE_RAW.messages }));
      const text = viaWA ? CF.whatsapp : CF.onsite;
      askReceipt();
      const o = {
        app: document.querySelector('.app'), state: viaWA ? 'pending' : pagerSent ? 'sent' : 'notSent', stamps: CF.stamps, label: t('Order receipt'),
        shop: CF.shopName, area: CF.shopArea, when: cfWhen.format(now), logo: document.querySelector('img.site-hero-logo')?.currentSrc,
        // who, where and their notes first, then what was ordered, then the money
        big: remote ? label : `${t('Table')} ${details.tableNumber.trim()}`, line: remote ? '' : label,
        guest: [[t('Name'), name], [t('Details'), detail], [t('Delivery instructions'), instructions], [t('Special instructions'), note]].filter(row => row[1]),
        items: ITEMS.map((it, i) => ({ qty: it.qty, name: it.name, amt: money(lines[i]), sub: [it.qty > 1 && `${it.qty} × ${money(unitPrice(it))}`, it.showOptions && it.options?.length && receiptOptions(it.options)].filter(Boolean).join(' · ') })),
        sums: [[t('Subtotal'), money(r2(lines.reduce((s, v) => s + v, 0)))], ...dealRows(rows, false), ...feeRows('Service fees', rows.service),
          rows.tax && [t('Taxes'), minor(rows.tax.minor), `(${rows.tax.percent}%)`], ...feeRows('Delivery Fees', rows.deliveryFee), ...dealRows(rows, true)].filter(Boolean),
        totalLabel: t('Total'), total: minor(paid ?? computed.totalMinor), title: text.title, text: viaWA ? text.steps : pagerSent && !remote && text.text,
        note: pagerSent ? (remote ? CF.onsite.remote : unrung ? CF.onsite.unrung : CF.onsite.thanks) : CF.onsite.title, aside: !viaWA && !pagerSent && text.text,
        done: CF.doneLabel, code: t('Order code'), onCode: !remote && codeBody && (() => { codeBody.unsent = !pagerSent && lastBill; window.SiteWaiterCode?.(codeBody); }),
        wa: waUrl, before: text.countdownBefore, after: text.countdownAfter, cancel: text.cancelLabel, open: text.openLabel, seconds: CF.redirectSeconds,
        gone: () => false,
        leave: keepLast,
        // the same tab goes to WhatsApp (a new tab would be blank on iOS Safari), after at most 1.5 s for phone.js's send;
        // not when that send was answered "closed"
        go: () => { keepLast(); Promise.race([window.SiteOrderSending, new Promise(done => setTimeout(done, 1500))]).then(refused => { if (!refused) location.href = waUrl; }); },
      };
      lastBill = { shop: o.shop, area: o.area, when: o.when, items: o.items, sums: o.sums, totalLabel: o.totalLabel, total: o.total };
      const opened = receipt = (window.SiteReceipt || plainSlip)(o);
    };
    // The network's shared order limit: Confirm stays off and the line counts down once a second on this phone
    // (SitePagerRequest.countdown, no request), then the line goes and Confirm is back.
    let waiting = false, stopWait = () => {};
    const startNetworkWait = seconds => {
      stopWait();
      waiting = true;
      const show = (text, off) => {
        const confirm = summaryEl.querySelector('.cart-confirm');   // looked up each time, like the line
        say(text);
        confirm.disabled = off;
        if (off) confirm.setAttribute('aria-disabled', 'true'); else syncConfirm();
      };
      stopWait = SitePagerRequest.countdown(seconds, left => show(SiteCopy.t('Too many orders from this network. Try again in {s} s', { s: left }), true), () => { waiting = false; show('', false); });
    };
    summaryEl.addEventListener('click', async e => {
      if (e.target.closest('.cart-group')) { window.SiteGroup?.(true); return; }
      const button = e.target.closest('.cart-confirm');
      if (!button) return;
      say('');
      window.SitePaperSound?.();   // inside the tap, before anything is awaited: an iPhone lets the printing be heard only then
      if (button.disabled) return;
      // an order line carries 8 choices at most (pager-request.js, the order route): a 9th is never dropped without a word
      const it = ITEMS.find(it => it.options[8]); if (it) return say(SiteCopy.t('Choose up to {max}', { max: 8 }) + ': ' + it.name);
      // a sold-out line is never left off an order without a word: nothing is sent until the guest removes it
      const gone = ITEMS.find(it => it.out); if (gone) return say(SiteCopy.t('Sold out') + ': ' + gone.name);
      // 40 lines at most in one order (the order route's limit): more is refused here with a line, never cut (job 7 item 7)
      if (ITEMS.length > 40) { say(SiteCopy.t('An order can have up to 40 different items. Remove some and send them as a second order.')); return; }
      const missing = missingDetails();
      if (missing.length) {
        asked = true;
        slotEl.classList.remove('is-folded');
        rulesFor(mode).forEach(rule => showFieldError(rule, missing.includes(rule)));
        syncConfirm();
        const first = document.getElementById(missing[0].input);
        first?.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'center' });
        first?.focus({ preventScroll: true });
        return;
      }
      repriced = false;
      ITEMS.forEach(it => { it.was = 0; });
      // name and address are remembered in this browser only, so the next order (or the Wi-Fi form) fills them in
      try {
        const latest = JSON.parse(localStorage.getItem(GUEST_KEY) || '{}') || {};
        ['name', 'address', 'building'].forEach(key => { if (details[key].trim()) latest[key] = details[key].trim(); });
        localStorage.setItem(GUEST_KEY, JSON.stringify(latest));
      } catch { /* storage is optional */ }
      const remote = SEGMENTS[mode].id !== 'dine_in';
      timeText();
      if (!remote || inApp()) {
        const input = detailsEl.querySelector('#table-number');
        const error = detailsEl.querySelector('#table-number-error');
        details.tableNumber = details.tableNumber.trim();   // the check above accepted "12 " too
        if (!remote) error.hidden = true;   // the server's table range line, when no typing has cleared it
        input?.removeAttribute('aria-invalid');
        // the optional WhatsApp number (phone.js, loyalty on): empty is fine; one that is filled in must look like a number
        const phoneInput = detailsEl.querySelector('#cart-phone');
        const phoneText = (phoneInput?.value || '').trim();
        if (phoneText && !SitePhone.valid(phoneText)) {
          slotEl.classList.remove('is-folded');
          detailsEl.querySelector('#cart-phone-error').hidden = false;
          phoneInput.setAttribute('aria-invalid', 'true');
          phoneInput.focus();
          return;
        }
        button.disabled = true;
        let saved, body, paid, unrung;   // saved: the id of an order the server took; paid: its total by the server; unrung: no staff phone rang
        try {
          // an unsent code is kept: ask first. The café has it: its card is up and the cart changed, so this tap sends nothing
          // (nothing kept: nothing is awaited, and the order leaves inside this tap as before)
          const asked = window.SiteWaiterCode?.ask?.();
          if (asked && await asked) return;
          const endpoint = SitePagerRequest.endpoint(SITE_RAW);
          // the same order again after a send whose answer never came (it may have arrived): the same id, so the
          // server answers "already received" instead of taking it twice. With no pager the order is only the waiter's code.
          const order = orderBody(details.tableNumber, phoneText), sig = order.sig;
          body = AT_TABLE && { ...order.body, ...window.SiteGroupCart?.body() };
          if (endpoint) {
            // the ids of the offers the cart applied; the server keeps the published, live ones and names them for staff
            const computed = orderAmounts(mode), offers = computed.deals.map(d => d.id);
            if (offers.length) body.offers = offers;
            // the total this cart shows: the server sends nothing on and rings no one when its own price differs (409 below)
            body.expectTotalMinor = agreed ?? computed.totalMinor;
            agreed = undefined;
            lost = { sig, key: body.idempotencyKey };   // kept until the server saves it (cleared below)
            const response = await fetch(endpoint + (remote ? '&c=1' : ''), {   // c: the cashier app confirms it, so its phones ring
              // same-origin (the default) so the order route's own nx_pager cookie can mark this phone for the order limits
              // a group order names the codes its friends showed, so their phones hear of their stamps (group-cart.js); no one else's order does
              method: 'POST', headers: { 'content-type': 'application/json', ...window.SiteGroupCart?.codes }, body: JSON.stringify(body),
            }), reply = await response.json().catch(() => ({}));   // an answer cut short reads as {}
            if (response.status === 429) {
              // order_limit: the server names the English line (Arabic comes from SiteCopy) and its minutes as n.
              // rate_limited (the network's shared limit): count the server's wait down here, no more requests
              if (reply.error === 'rate_limited') { startNetworkWait(Math.ceil(Number(reply.retryAfterSeconds)) || 60); return; }
              // closed or stopped (domain/order-closed.ts), or nothing in the cart can be ordered: nothing was saved, so
              // the next Confirm takes a fresh id (an order limit, which counts its minutes in n, keeps it). Only closed
              // or stopped reads the running stops at once
              if (reply.message && !reply.n) { lost = {}; reply.closed && window.SiteMenuCheck?.(); }
              if (reply.reason === 'later') setTime();   // that time can't be had: back to as soon as possible
              say(SiteCopy.t(reply.message || 'Please wait a moment and try again', reply));
              return;
            }
            // The restaurant set how many tables it has: say the range under the table field and let the guest fix it.
            if (response.status === 422) {
              if (reply.error === 'table_out_of_range' && reply.tableCount > 0) {
                error.textContent = SiteCopy.t('Table numbers here go from 1 to {max}', { max: reply.tableCount });
                error.hidden = false;
                input.setAttribute('aria-invalid', 'true');
                input.focus();
                return;
              }
            }
            // prices_changed: the owner repriced an item or marked one sold out since this page loaded (Job 8 items 1, 2).
            // Nothing was saved and no code was shown for this id, so the next Confirm takes a fresh one (the server's
            // one-send-a-minute limit on an id would refuse the same id again). Each line takes the server's price and a line it can
            // no longer take leaves the cart; the line under Confirm gives the server's new total and asks to confirm again.
            if (response.status === 409) {
              lost = {};
              agreed = reply.totals?.totalMinor;
              // (the page's own menu is as it was; after a reload or a menu update the lines take its price, cart-order.js)
              // the reply's lines are the lines sent, in order: a sold-out line (out) was not sent
              ITEMS.filter(it => !it.out).forEach((it, i) => {
                const line = reply.lines?.[i];
                if (line?.problem) ITEMS.splice(ITEMS.indexOf(it), 1);
                else if (line) {
                  const was = it.price;
                  it.priceMinor = Math.round(100 * (it.price = line.lineMinor / line.quantity / 100 - optionDelta(it.options)));
                  if (r2(was) !== r2(it.price)) it.was = was;
                }
              });
              saveCart(); paintOrder();
              sayChanged(agreed);
              return;
            }
            // Saved by the server: the order waits locked on this page until staff confirm it (sent-order.js), and the
            // cart empties for a next round. Not saved: the cart stays as it was, and Confirm sends it again.
            if (response.status === 202) {
              lost = {};   // not saved: the same order keeps its id, so a waiter's scan of its code and a later tap stay one order
              saved = reply.orderId || body.idempotencyKey;   // an answer cut short still names this order: one id, one card (job 7 item 9)
              paid = reply.totals?.totalMinor;
              unrung = !!reply.unrung || (reply.accepted && !reply.already ? false : undefined);   // false only when a phone rang: the waiter's code says so
              if (phoneText) SitePhone.remember(phoneText, reply);   // the number for next time, and the private card token
            }
          }
        } catch { /* a failed request still shows the waiter fallback receipt */ }
        // every attempt, sent or not and also with no pager, takes a fresh id for the next order (the waiter page tells orders apart by it)
        finally { button.disabled = waiting; nextKey = crypto.randomUUID(); }
        // the receipt's Order code button beside "Show this to your waiter", sent or not: the code carries this order's id,
        // so a waiter's scan of an order that did arrive adds nothing twice, and one that did not (weak internet) reaches staff
        codeBody = remote ? null : body;
        if (codeBody && window.SiteWaiterCode?.ahead) window.SiteWaiterCode(body, 'ready');   // drawn ahead in idle time, never opened
        showConfirmReceipt(saved, paid, unrung);   // a delivery or pickup that reached no one opens WhatsApp instead
        if (body && (saved || !remote)) receipt?.host.setAttribute('id', saved || body.idempotencyKey);   // staff's confirm finds it by its id, sent or not (sent-order.js)
        keepSentOrder(saved, body, undefined, unrung);
        return;
      }
      codeBody = null;
      showConfirmReceipt();
    });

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
      row.classList.add('is-vanishing');
      scatterDust(row, 10, 0, 24, 24, 16);
      row.addEventListener('transitionend', ev => { if (ev.target === row && ev.propertyName === 'height') finish(); });
      setTimeout(finish, 800);   // fallback if the transition never fires
    };

    // Last item gone: the order sections (receive, details, note, summary) dissolve the same way, then the empty state fades in.
    const vaporizeSections = () => {
      const els = [receiveEl, slotEl, ...summaryEl.children].filter(el => !el.hidden);
      if (reduceMotion.matches || els.length === 0) return;
      els.forEach((el, s) => {
        el.classList.add('is-vanishing-block');
        if (el.offsetHeight) scatterDust(el, 8, s, 28, 28, 20);
      });
      // paintOrder (run with the last row) hides them; the class is cleared after, so a restored cart shows them normally
      setTimeout(() => els.forEach(el => el.classList.remove('is-vanishing-block')), 600);
    };

    itemsEl.addEventListener('click', e => {
      const row = e.target.closest('.cart-item');
      if (!row) return;
      const item = ITEMS[Number(row.dataset.index)];
      const step = e.target.closest('[data-step]');
      // The line's photo and its Edit button open the item window from the photo (data-md-trigger on the photo), so the
      // window grows out of the photo and shrinks back into it like a catalog card (owner, Dec 11). Edit taps the photo.
      if (e.target.closest('[data-edit]')) { row.querySelector('[data-open-item]').click(); return; }
      if (e.target.closest('[data-open-item]')) {
        if (row.querySelector('[data-open-item]').hasAttribute('data-md-trigger')) window.editCartItem(item, window.Cart.edit);
        return;
      }
      // tap the count to type one (catalog.js editQty)
      const typed = e.target.closest('[data-qty-edit]');
      if (typed && window.editQty) {
        window.editQty(typed, item.qty, (qty) => { capNoteKey = null; item.qty = Math.min(MAX_QTY, qty); saveCart(); paintOrder(); });
        return;
      }
      if (step && !step.disabled) {
        if (Number(step.dataset.step) > 0 && item.qty >= MAX_QTY) capNoteKey = item.key;   // + at the cap keeps 99 and shows the note
        else {
          capNoteKey = null;
          item.qty = Math.max(1, item.qty + Number(step.dataset.step));
          saveCart();
        }
        paintOrder();
      } else if (e.target.closest('[data-remove]')) removeRow(row);
    });
    const removeRow = row => {
      const item = ITEMS[Number(row.dataset.index)];
      if (!item || row.classList.contains('is-vanishing')) return;   // already going
      if (row === openRow) openRow = null;
      if (ITEMS.length === 1) vaporizeSections();   // the order sections dissolve together with the last row
      vaporizeRow(row, () => {
        capNoteKey = null;
        ITEMS.splice(ITEMS.indexOf(item), 1);
        saveCart();
        paintOrder();
      });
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
      if (d > row.offsetWidth / 2) { shift(row, row.offsetWidth, true); setTimeout(() => removeRow(row), reduceMotion.matches ? 0 : 180); }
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

    // the sliding pill behind the active segment (shared SelectPill component, see <head>)
    const segRow = receiveEl.querySelector('.cart-seg-row');
    const segs = [...segRow.querySelectorAll('.cart-seg')];
    const segPill = SelectPill.create(segRow, segs, { inkClass: 'cart-seg-ink', radius: 24, active: mode });
    placeSegPill = segPill.place;
    window.addEventListener('load', segPill.place);
    if (document.fonts) document.fonts.ready.then(segPill.place);

    // Only the details section animates: it grows or shrinks from its current height to the new one,
    // with the same ease as the navbar pages. Everything else on the page stays put.
    let detailsTurn = 0;   // which order-type change owns the card's inline height now
    const animateDetails = () => {
      const from = slotEl.offsetHeight;
      showMode();
      slotEl.innerHTML = detailsHTML();
      fold();
      if (reduceMotion.matches) return;
      const to = slotEl.scrollHeight;
      if (to === from) return;
      slotEl.style.transition = 'none';
      slotEl.style.height = `${from}px`;
      void slotEl.offsetHeight;   // commit the starting height before the change
      slotEl.style.transition = 'height 900ms cubic-bezier(0.65, 0, 0.35, 1)';
      slotEl.style.height = `${to}px`;
      // The height is cleared when the card's own transition ends, or a beat after it should have if none ran (phone.js can
      // grow the target to exactly the starting height, and then no transition and no transitionend happen).
      const turn = ++detailsTurn;
      const finish = () => {
        slotEl.removeEventListener('transitionend', onEnd);
        if (turn !== detailsTurn) return;
        slotEl.style.transition = '';
        slotEl.style.height = '';
      };
      const onEnd = ev => { if (ev.target === slotEl) finish(); };   // a child's transition bubbling up is not the card's end
      slotEl.addEventListener('transitionend', onEnd);
      setTimeout(finish, 1000);
    };

    const setMode = next => {
      if (next === mode) return;
      mode = next;
      segs.forEach((seg, i) => seg.setAttribute('aria-pressed', i === next));
      segPill.move(next);
      asked = false;
      animateDetails();
      paintOrder();
    };

    receiveEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-mode]');
      if (!btn) return;
      setMode(Number(btn.dataset.mode));
      // the page moves down until the whole details card, down to its last field, sits above the navbar (a card taller
      // than the space shows from its title down); also when the order type was already chosen (owner, Dec 11)
      window.SiteGlide?.reveal(detailsEl.closest('.page'), () => {
        const card = slotEl.firstElementChild.getBoundingClientRect();   // laid out at full size inside the opening box
        return { top: whereEl.parentNode.getBoundingClientRect().top, bottom: card.bottom };
      });
    });
  })();

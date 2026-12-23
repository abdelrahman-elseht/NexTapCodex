/* The WhatsApp number on checkout, the order sent to staff phones, and the guest's stamp count under the number. Required on
   delivery and pickup; on-site it is optional and shows only when the page data says loyalty is on (data.loyalty), with the
   owner's loyalty line under it. Loaded by cart.js (lazy-loader.js's window.SitePhone) on the first tap in the cart while
   delivery or pickup is chosen, or on-site with loyalty on, so everyone else and people browsing never download it. Until it
   is in, or if it never loads, the order goes as before (WhatsApp only, or the on-site order without a number): nothing in the
   cart waits on this file.
   The count is the one kept on this phone ('nextap:stamps:<slug>'); stamps.js keeps and reads it. A guest keeps one card token
   for every order (Dec 12), so a saved order marks the kept count as out of date (d: 3, the reads left to see its stamp) and
   the kept count still shows meanwhile. Exposes window.SitePhone (helpers, and showCount for stamps.js). */
(() => {
  const detailsEl = document.getElementById('cart-details');
  const rules = detailsEl?.rules;   // cart.js's REQUIRED, handed over on the tap that loaded this file
  const data = globalThis.__nextapSiteData;
  const loyalty = data?.loyalty;   // present when the business has stamps on: { line: { en, ar } | null }
  const slug = data?.publicPageSlug;
  const esc = globalThis.SiteEscape?.html;
  const ar = document.documentElement.lang === 'ar';
  const words = ar
    ? { label: 'رقم واتساب', error: 'أدخل رقم واتساب', count: (n, of) => `معك ${n} من ${of} أختام`, ready: r => `هديتك جاهزة: ${r}، قل رقمك للكاشير`, add: 'ختم هذا الطلب يضيفه الكاشير' }
    : { label: 'WhatsApp number', error: 'Enter your WhatsApp number', count: (n, of) => `You have ${n} of ${of} stamps`, ready: r => `Your ${r} is ready, tell the cashier your number`, add: "Staff add this order's stamp" };
  // Arabic-Indic digits are taken as the same number; spaces, brackets and dashes are allowed as typed
  const digits = v => String(v).replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15)).trim();
  const valid = v => /^\+?[\d ()-]{7,20}$/.test(digits(v));
  const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, value.trim ? value : JSON.stringify(value)); } catch { /* storage is optional */ } };
  const CARD_KEY = `nextap:card:${slug}`;
  const STAMPS_KEY = `nextap:stamps:${slug}`;

  // the count line at checkout: "You have 3 of 8 stamps", the reward when one is ready, and that staff add this order's
  // stamp (never automatic: without SMS anyone could type any number); nothing for a card with no stamp yet. No request:
  // it is the count kept on this phone.
  const countText = card => (card?.state === 'card' && card.stampsNeeded > 0
    ? words.count(card.stamps, card.stampsNeeded) + (card.rewardsReady > 0 ? ` · ${words.ready(ar ? card.rewardAr : card.rewardEn)}` : '') + `. ${words.add}`
    : '');
  // the notes under the number: with loyalty on, the owner's line (when there is one) and the privacy sentence; otherwise
  // that the number is for the order only
  const copy = key => globalThis.SiteCopy.t(key);   // the Arabic of these lines is in the page's copy map (site-copy.ts)
  const noteLines = program => (program ? [program.line?.[ar ? 'ar' : 'en'], copy('We only use your number for this order and your stamps.')] : [copy('For your order only')]).filter(Boolean);
  // what a saved order leaves on this phone: the number (it fills the field next time), the card token the server answers
  // with, and the kept count marked out of date (three reads left to see this order's stamp)
  const remember = (number, reply) => {
    write('nextap:guest', { ...read('nextap:guest'), phone: number.trim() });
    if (!reply.cardToken) return;
    write(CARD_KEY, reply.cardToken);
    // read again five minutes from now at the earliest: staff's Confirm brings the count by itself (stamps.js)
    const t = reply.cardToken.slice(-8), was = read(STAMPS_KEY);
    write(STAMPS_KEY, { ...(was?.t === t ? was : {}), at: Date.now(), t, d: 3 });   // another number's count is not this guest's
  };

  // the same inset field as the cart's own (cart.js detailsHTML), with the loyalty notes under it; on-site it says optional
  const fieldHTML = (value, count, optional = false) => `<div class="cart-box cart-box-soft"><div class="cart-box-left"><svg class="ico ico-call" aria-hidden="true"><use href="#site-icon-call"/></svg><div class="cart-detail-text"><label class="cart-label" for="cart-phone">${esc(words.label)}${optional ? ` <span class="cart-small">${esc(copy('(optional)'))}</span>` : ''}</label><input class="cart-value cart-input" id="cart-phone" data-field="phone" type="tel" name="tel" autocomplete="tel" autocorrect="off" spellcheck="false" maxlength="40" enterkeyhint="done" value="${esc(value)}" placeholder="01x xxxx xxxx"><p class="wifi-error pay-note" id="cart-phone-error" role="alert" hidden>${esc(words.error)}</p>${noteLines(loyalty).map(line => `<p class="pay-note">${esc(line)}</p>`).join('')}<p class="pay-note" data-stamps${count ? '' : ' hidden'}>${esc(count)}</p></div></div></div>`;

  // The order for staff phones: the guest's number, what they ordered and where it goes (the WhatsApp message stays the
  // copy the shop answers). Pickup names the guest; delivery sends the street and area, the building / floor / apartment, its instructions (gate
  // code, landmark) and the order's special instructions each in their own field, so staff read them apart.
  // the number as the order carries it: digits and a leading +
  const clean = v => digits(v).replace(/[^\d+]/g, '');
  const orderBody = ({ mode, phone, name, detail, building, instructions, note, lines }) => {
    const request = globalThis.SitePagerRequest;
    const only = text => (mode === 'delivery' && request.line(text, 100)) || undefined;
    return {
      ...request.body({ customerName: mode === 'pickup' ? name : '', note, items: lines }),
      tableNumber: undefined, mode, phone: clean(phone), details: detail.replace(/\s+/g, ' ').trim().slice(0, 200),
      building: only(building), instructions: only(instructions),
    };
  };

  globalThis.SitePhone = ({ valid, clean, countText, noteLines, remember, fieldHTML, orderBody });
  if (!detailsEl || !rules || !slug || !esc || rules.delivery.some(rule => rule.key === 'phone')) return;

  const saved = read('nextap:guest')?.phone;
  let phone = typeof saved === 'string' ? saved.slice(0, 40) : '';
  const input = () => document.getElementById('cart-phone');
  // the cart checks this rule with the rest; it reads the field itself, so a number filled in from last time counts
  const rule = { key: 'phone', input: 'cart-phone', ok: () => valid(input()?.value || ''), message: words.error };
  rules.delivery.push(rule);
  rules.pickup.push(rule);

  // the cart redraws its details card on every change of order type: the field goes back at the card's end each time.
  // On-site (the card has the table number) it is optional and only for a business with loyalty on.
  const mount = () => {
    const card = detailsEl.querySelector('.cart-card');
    const onsite = Boolean(detailsEl.querySelector('#table-number'));
    if (!card || detailsEl.querySelector('#cart-phone') || (onsite && !loyalty)) return;
    const before = card.offsetHeight;
    card.insertAdjacentHTML('beforeend', fieldHTML(phone, countText(read(STAMPS_KEY)?.card), onsite));
    // while the card's height animates (cart.js animateDetails), its end height grows by the field's own height (scrollHeight
    // of the height-held element is its current height, so a shrinking card would never move and its height would stick)
    if (detailsEl.style.height) detailsEl.style.height = `${parseFloat(detailsEl.style.height) + card.offsetHeight - before}px`;
    // The cart checked Confirm before this field existed (it mounts after each redraw), so a saved number left Confirm
    // dimmed though every detail was in (owner, Dec 13): check again now that the field and its number are here.
    detailsEl.dispatchEvent(new Event('input', { bubbles: true }));
  };
  new MutationObserver(mount).observe(detailsEl, { childList: true });
  mount();
  // typing takes the number's hint away (on-site it is shown by the cart's Confirm; delivery and pickup show it through their rule)
  detailsEl.addEventListener('input', e => {
    if (e.target.id !== 'cart-phone') return;
    phone = e.target.value;
    if (valid(phone) || !phone.trim()) { document.getElementById('cart-phone-error').hidden = true; e.target.removeAttribute('aria-invalid'); }
  });

  // stamps.js reads the count (only while the cart is open) and calls this when it changed
  globalThis.SitePhone.showCount = () => {
    const line = detailsEl.querySelector('[data-stamps]');
    const text = countText(read(STAMPS_KEY)?.card);
    if (line) { line.textContent = text; line.hidden = !text; }
  };

  // A WhatsApp receipt (delivery or pickup): the order goes to staff phones once, when the guest leaves for WhatsApp:
  // a tap on Open WhatsApp, or one second before the countdown opens it. Cancel (the receipt goes) sends nothing.
  // Its total may be old (the café changed a price since the page loaded). The menu is checked as the receipt opens, and a
  // new cart total closes it while nothing is sent. The countdown's send also tells the server the receipt's total, which
  // refuses another (409, nothing saved). A send the page leaves at once, or stops waiting for, is never refused: WhatsApp
  // has the order by then, so staff phones must too.
  const app = document.querySelector('.app');
  let refused;   // the server refused a total once: from then on orders go as they were always sent, never refused again
  const watch = host => {
    const link = host.querySelector?.('a.cf-done');
    const mode = detailsEl.querySelector('#cart-address') ? 'delivery' : detailsEl.querySelector('#cart-pickup') ? 'pickup' : '';
    const number = input()?.value || '';
    const endpoint = globalThis.SitePagerRequest?.endpoint(data);
    if (!link || !mode || !valid(number)) return;
    const value = id => document.getElementById(id)?.value.trim() || '';
    const detail = mode === 'delivery' ? value('cart-address') : detailsEl.querySelector('.pickup-text')?.textContent || '';
    const lines = globalThis.SiteCartOrder?.fromStored(read(`nextap:cart:${data.catalog?.pageId}`), Date.now()) || [];
    let sent, gone;   // gone: WhatsApp is opening, by the guest's tap or because the countdown stopped waiting
    // as Cancel does, by the receipt's first button; a receipt already closed has none left to hear it
    const close = () => host.querySelector('button')?.click();
    // a line's price changed: the cart says so under Confirm already, with the new total (cart.js paintOrder)
    globalThis.SiteMenuCheck?.(1).then(() => { sent || document.querySelector('.cart-desc.cart-status').hidden || close(); });
    const send = expect => {
      if (sent || !host.isConnected || !(sent = endpoint)) return;
      remember(number, {});
      const body = orderBody({ mode, phone: number, name: value('cart-name'), detail, building: value('cart-building'), instructions: value('cart-instructions'), note: value('cart-note-text'), lines });
      // saved by the server: the order waits on this page until staff confirm it, as a table order does (cart.js SiteCartSent)
      const post = expectTotalMinor => fetch(endpoint, { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, expectTotalMinor }) })
        .then(response => response.json()).then(reply => {
          if (reply.lines && !reply.accepted) {
            // the guest is in WhatsApp already, or about to be: send it as it was always sent, under a fresh id
            if (gone) { body.idempotencyKey = crypto.randomUUID(); return post(); }
            if (link.isConnected) { close(); globalThis.SiteRefused(reply); refused = 1; }
            return 1;
          }
          remember(number, reply);   // the card token, and the kept count marked out of date
          globalThis.SiteCartSent?.(reply.orderId, body);   // only a saved order (202) has an id
        })
        .catch(() => {});
      // the countdown opens WhatsApp once this settles: the answer, or this wait, longer when the answer can stop it
      globalThis.SiteOrderSending = Promise.race([post(expect), new Promise(done => setTimeout(() => { gone = 1; done(); }, expect ? 9000 : 2500))]);
    };
    link.addEventListener('click', e => { if (!e.defaultPrevented) { gone = 1; send(); } });
    const count = host.querySelector('[data-cf-count]');
    if (count) new MutationObserver(() => {
      if (count.getAttribute('value') === '1') send(refused ? undefined : host.querySelector('.cf-total').textContent.match(/\d+\.\d\d/) * 100 + .5 | 0);
    }).observe(count, { attributeFilter: ['value'] });
  };
  if (app) new MutationObserver(list => list.forEach(change => change.addedNodes.forEach(watch))).observe(app, { childList: true });
})();

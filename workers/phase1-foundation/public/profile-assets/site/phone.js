/* The WhatsApp number on delivery and pickup checkout ("for your order and your loyalty stamps"), the order sent to staff
   phones, and the guest's stamp count under the number. Loaded by cart.js (lazy-loader.js's window.SitePhone) on the first tap in
   the cart while delivery or pickup is chosen, so dine-in guests and people browsing never download it. Until it is in,
   or if it never loads, the order goes by WhatsApp only, as before: nothing in the cart waits on this file.
   The count is kept on this phone ('nextap:stamps:<slug>') and read from the server at most once a day, or when the phone
   gets a new card token (the answer to an order). Exposes window.SitePhone (pure helpers, for tests). */
(() => {
  const detailsEl = document.getElementById('cart-details');
  const rules = detailsEl?.rules;   // cart.js's REQUIRED, handed over on the tap that loaded this file
  const data = globalThis.__nextapSiteData;
  const slug = data?.publicPageSlug;
  const esc = globalThis.SiteEscape?.html;
  const ar = document.documentElement.lang === 'ar';
  const DAY = 864e5;
  const words = ar
    ? { label: 'رقم واتساب', note: 'لطلبك ولأختام الولاء', error: 'أدخل رقم واتساب', count: (n, of) => `معك ${n} من ${of} أختام`, ready: r => `هديتك جاهزة: ${r}`, add: 'ختم هذا الطلب يضيفه الكاشير' }
    : { label: 'WhatsApp number', note: 'For your order and your loyalty stamps', error: 'Enter your WhatsApp number', count: (n, of) => `You have ${n} of ${of} stamps`, ready: r => `Your ${r} is ready`, add: "Staff add this order's stamp" };
  // Arabic-Indic digits are taken as the same number; spaces, brackets and dashes are allowed as typed
  const digits = v => String(v).replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15)).trim();
  const valid = v => /^\+?[\d ()-]{7,20}$/.test(digits(v));
  const read = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)); } catch { /* storage is optional */ } };
  const CARD_KEY = `nextap:card:${slug}`;
  const STAMPS_KEY = `nextap:stamps:${slug}`;
  const token = () => { try { return localStorage.getItem(CARD_KEY); } catch { return null; } };

  // the count line at checkout: "You have 3 of 8 stamps", the reward when one is ready, and that staff add this order's
  // stamp (never automatic: without SMS anyone could type any number); nothing for a card with no stamp yet. No request:
  // it is the count kept on this phone.
  const countText = card => (card && card.state === 'card' && card.stampsNeeded > 0
    ? words.count(card.stamps, card.stampsNeeded) + (card.rewardsReady > 0 ? ` · ${words.ready(ar ? card.rewardAr : card.rewardEn)}` : '') + `. ${words.add}`
    : '');
  // the kept count is read again once it is a day old, or when this phone got another card token since
  const stale = (kept, current, now) => !kept || kept.t !== current.slice(-8) || !(now - kept.at < DAY);

  // the same inset field as the cart's own (cart.js detailsHTML), with the loyalty note under it
  const fieldHTML = (value, count) => `
        <div class="cart-box cart-box-soft">
          <div class="cart-box-left">
            <svg class="ico ico-call" aria-hidden="true"><use href="#site-icon-call"/></svg>
            <div class="cart-detail-text"><label class="cart-label" for="cart-phone">${esc(words.label)}</label><input class="cart-value cart-input" id="cart-phone" data-field="phone" type="tel" name="tel" autocomplete="tel" autocorrect="off" spellcheck="false" maxlength="40" enterkeyhint="done" value="${esc(value)}" placeholder="01x xxxx xxxx"><p class="wifi-error pay-note" id="cart-phone-error" role="alert" hidden>${esc(words.error)}</p><p class="pay-note">${esc(words.note)}</p><p class="pay-note" data-stamps${count ? '' : ' hidden'}>${esc(count)}</p></div>
          </div>
        </div>`;

  // The order for staff phones: the guest's number, what they ordered and where it goes (the WhatsApp message stays the
  // copy the shop answers). Pickup names the guest; delivery sends the street and area, the building / floor / apartment, its instructions (gate
  // code, landmark) and the order's special instructions each in their own field, so staff read them apart.
  const orderBody = ({ mode, phone, name, detail, building, instructions, note, lines }) => {
    const request = globalThis.SitePagerRequest;
    const extra = mode === 'delivery' ? request.line(instructions, 100) : '';
    const place = mode === 'delivery' ? request.line(building, 100) : '';
    return {
      ...request.body({ customerName: mode === 'pickup' ? name : '', note, items: lines.map(line => ({ name: line.name, quantity: line.qty, options: line.options.map(o => `${o.name}: ${o.value}`) })) }),
      tableNumber: undefined, mode, phone: digits(phone).replace(/[^\d+]/g, ''), details: detail.replace(/\s+/g, ' ').trim().slice(0, 200),
      ...(place ? { building: place } : {}), ...(extra ? { instructions: extra } : {}),
    };
  };

  globalThis.SitePhone = Object.freeze({ valid, countText, stale, fieldHTML, orderBody });
  if (!detailsEl || !rules || !slug || !esc || rules.delivery.some(rule => rule.key === 'phone')) return;

  const guest = read('nextap:guest') || {};
  let phone = typeof guest.phone === 'string' ? guest.phone.slice(0, 40) : '';
  let kept = read(STAMPS_KEY);
  const input = () => document.getElementById('cart-phone');
  // the cart checks this rule with the rest; it reads the field itself, so a number filled in from last time counts
  const rule = { key: 'phone', input: 'cart-phone', ok: () => valid(input()?.value || ''), message: words.error };
  rules.delivery.push(rule);
  rules.pickup.push(rule);

  // the cart redraws its details card on every change of order type: the field goes back at the card's end each time
  const mount = () => {
    const card = detailsEl.querySelector('.cart-card');
    if (!card || detailsEl.querySelector('#table-number, #cart-phone')) return;
    card.insertAdjacentHTML('beforeend', fieldHTML(phone, countText(kept?.card)));
    // while the card's height animates (cart.js animateDetails), its end height takes the new field in
    if (detailsEl.style.height) detailsEl.style.height = `${detailsEl.scrollHeight}px`;
  };
  new MutationObserver(mount).observe(detailsEl, { childList: true });
  mount();
  detailsEl.addEventListener('input', e => { if (e.target.id === 'cart-phone') phone = e.target.value; });
  // Confirm dims until the number is in: the cart's own input handler re-checks every rule
  detailsEl.dispatchEvent(new Event('input', { bubbles: true }));

  const showCount = () => {
    const line = detailsEl.querySelector('[data-stamps]');
    const text = countText(kept?.card);
    if (line) { line.textContent = text; line.hidden = !text; }
  };
  const refresh = () => {
    const current = token();
    if (!current || !stale(kept, current, Date.now())) return;
    fetch(`/api/loyalty/card/${encodeURIComponent(slug)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: current }) })
      .then(response => {
        if (response.status === 404) { try { localStorage.removeItem(CARD_KEY); localStorage.removeItem(STAMPS_KEY); } catch { /* storage is optional */ } kept = null; }
        return response.ok ? response.json() : null;
      })
      .then(card => { if (card) { kept = { at: Date.now(), t: current.slice(-8), card }; write(STAMPS_KEY, kept); } showCount(); })
      .catch(() => {});
  };
  refresh();

  // A WhatsApp receipt (delivery or pickup): the order goes to staff phones once, when the guest leaves for WhatsApp:
  // a tap on Open WhatsApp, or one second before the countdown opens it. Cancel (the receipt goes) sends nothing.
  const app = document.querySelector('.app');
  const watch = host => {
    const link = host.querySelector?.('a.cf-done');
    const mode = detailsEl.querySelector('#cart-address') ? 'delivery' : detailsEl.querySelector('#cart-pickup') ? 'pickup' : '';
    const number = input()?.value || '';
    const endpoint = globalThis.SitePagerRequest?.endpoint(data);
    if (!link || !mode || !valid(number) || !endpoint) return;
    const value = id => (document.getElementById(id)?.value || '').trim();
    const detail = mode === 'delivery' ? value('cart-address') : detailsEl.querySelector('.pickup-text')?.textContent || '';
    const saved = read(`nextap:cart:${data.catalog?.pageId}`);
    const lines = globalThis.SiteCartOrder?.fromStored(saved, Date.now()) || [];
    let sent = false;
    const send = () => {
      if (sent || !host.isConnected) return;
      sent = true;
      write('nextap:guest', { ...(read('nextap:guest') || {}), phone: number.trim() });
      fetch(endpoint, { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(orderBody({ mode, phone: number, name: value('cart-name'), detail, building: value('cart-building'), instructions: value('cart-instructions'), note: value('cart-note-text'), lines })) })
        .then(response => response.json())
        .then(reply => { if (typeof reply.cardToken === 'string') write(CARD_KEY, reply.cardToken); })
        .catch(() => {});
    };
    link.addEventListener('click', e => { if (!e.defaultPrevented) send(); });
    const count = host.querySelector('[data-cf-count]');
    if (count) new MutationObserver(() => { if (count.getAttribute('value') === '1') send(); }).observe(count, { attributes: true, attributeFilter: ['value'] });
  };
  if (app) new MutationObserver(list => list.forEach(change => change.addedNodes.forEach(watch))).observe(app, { childList: true });
})();

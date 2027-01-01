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
    ? { label: 'واتساب', error: 'أدخل رقم واتساب', count: (n, of) => `معك ${n} من ${of} أختام`, ready: r => `هديتك جاهزة: ${r}`, add: 'ختم هذا الطلب يضيفه الكاشير' }
    : { label: 'WhatsApp', error: 'Enter your WhatsApp number', count: (n, of) => `You have ${n} of ${of} stamps`, ready: r => `Your ${r} is ready`, add: "Staff add this order's stamp" };
  // Arabic-Indic digits are taken as the same number; spaces, brackets and dashes are allowed as typed
  const digits = v => String(v).replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15)).trim();
  const valid = v => /^\+?[\d ()-]{7,20}$/.test(digits(v));
  const read = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value)); } catch { /* storage is optional */ } };
  const CARD_KEY = `nextap:card:${slug}`;
  const STAMPS_KEY = `nextap:stamps:${slug}`;

  // the count line at checkout: "You have 3 of 8 stamps", the reward when one is ready, and that staff add this order's
  // stamp (never automatic: without SMS anyone could type any number); nothing for a card with no stamp yet. No request:
  // it is the count kept on this phone.
  const countText = card => (card && card.state === 'card' && card.stampsNeeded > 0
    ? words.count(card.stamps, card.stampsNeeded) + (card.rewardsReady > 0 ? ` · ${words.ready(ar ? card.rewardAr : card.rewardEn)}` : '') + `. ${words.add}`
    : '');
  // the note under the number: the owner's loyalty line, when loyalty is on and there is one
  const copy = key => globalThis.SiteCopy.t(key);   // the Arabic of these lines is in the page's copy map (site-copy.ts)
  const noteLines = program => [program?.line?.[ar ? 'ar' : 'en']].filter(Boolean);
  // what a saved order leaves on this phone: the number (it fills the field next time), the card token the server answers
  // with, and the kept count marked out of date (three reads left to see this order's stamp)
  const remember = (number, reply) => {
    write('nextap:guest', { ...read('nextap:guest'), phone: number.trim() });
    if (!reply.cardToken) return;
    // one card has a token for each use, the same in its first 42 letters (the PIN window's, then an order's)
    const same = localStorage.getItem(CARD_KEY)?.slice(0, 42) === reply.cardToken.slice(0, 42);
    write(CARD_KEY, reply.cardToken);
    // read again five minutes from now at the earliest: staff's Confirm brings the count by itself (stamps.js)
    const t = reply.cardToken.slice(-8), was = read(STAMPS_KEY);
    write(STAMPS_KEY, { ...(same ? was : {}), at: Date.now(), t, d: 3 });   // another number's count is not this guest's
  };

  // the same line to write on as the cart's own (cart.js detailsHTML), with the loyalty line under it; on-site the hint says optional
  const fieldHTML = (value, count, optional = false) => `<div class="bill-line"><label class="cart-label" for="cart-phone">${esc(words.label)}</label><div class="cart-detail-text"><input class="cart-value cart-input" id="cart-phone" data-field="phone" type="tel" name="tel" autocomplete="tel" autocorrect="off" spellcheck="false" maxlength="40" enterkeyhint="done" value="${esc(value)}" placeholder="01x xxxx xxxx${optional ? ` ${esc(copy('(optional)'))}` : ''}"><p class="wifi-error pay-note" id="cart-phone-error" role="alert" hidden>${esc(words.error)}</p>${noteLines(loyalty).map(line => `<p class="pay-note">${esc(line)}</p>`).join('')}<p class="pay-note" data-stamps${count ? '' : ' hidden'}>${esc(count)}</p></div></div>`;

  // The order for staff phones: the guest's number, what they ordered and where it goes (the WhatsApp message stays the
  // copy the shop answers). Both name the guest; delivery sends the street and area, the building / floor / apartment, its instructions (gate
  // code, landmark) and the order's special instructions each in their own field, so staff read them apart.
  // the number as the order carries it: digits and a leading +
  const clean = v => digits(v).replace(/[^\d+]/g, '');
  const orderBody = ({ mode, phone, name, detail, building, instructions, note, lines }) => {
    const request = globalThis.SitePagerRequest;
    const extra = mode === 'delivery' ? request.line(instructions, 100) : '';
    const place = mode === 'delivery' ? request.line(building, 100) : '';
    return {
      ...request.body({ customerName: name, note, items: lines }),
      tableNumber: undefined, mode, phone: clean(phone), details: detail.replace(/\s+/g, ' ').trim().slice(0, 200),
      ...(place ? { building: place } : {}), ...(extra ? { instructions: extra } : {}),
    };
  };

  globalThis.SitePhone = ({ valid, clean, countText, noteLines, remember, fieldHTML, orderBody });
  if (!detailsEl || !rules || !slug || !esc || rules.delivery.some(rule => rule.key === 'phone')) return;

  const guest = read('nextap:guest') || {};
  let phone = typeof guest.phone === 'string' ? guest.phone.slice(0, 40) : '';
  const input = () => document.getElementById('cart-phone');
  // the cart checks this rule with the rest; it reads the field itself, so a number filled in from last time counts
  const rule = { key: 'phone', input: 'cart-phone', ok: () => valid(input()?.value || ''), message: words.error, label: words.label };
  rules.delivery.push(rule);
  rules.pickup.push(rule);

  // the cart redraws its details on every change of order type: the field goes back after the name each time.
  // On-site (the bill's head has the table number) it is optional and only for a business with loyalty on.
  const slot = detailsEl.querySelector('.cart-slot');
  const mount = () => {
    const ask = [...slot.querySelectorAll('.bill-ask')].pop(), onsite = Boolean(detailsEl.querySelector('#table-number'));
    if (!ask || slot.querySelector('#cart-phone') || (onsite && !loyalty)) return;
    const card = slot.firstElementChild, before = card.offsetHeight;
    ask.insertAdjacentHTML('beforeend', fieldHTML(phone, countText(read(STAMPS_KEY)?.card), onsite));
    detailsEl.fold?.();   // everything known: the details read as plain rows
    // while the slot's height animates (cart.js animateDetails), its end height changes by what the field and the fold did (scrollHeight
    // of the height-held element is its current height, so a shrinking slot would never move and its height would stick)
    if (slot.style.height) slot.style.height = `${parseFloat(slot.style.height) + card.offsetHeight - before}px`;
    // the cart checked its button before this field existed: check again now that the field and its number are here
    detailsEl.dispatchEvent(new Event('input', { bubbles: true }));
  };
  new MutationObserver(mount).observe(slot, { childList: true });
  mount();
  // typing takes the number's hint away (on-site it is shown by the cart's Confirm; delivery and pickup show it through their rule)
  detailsEl.addEventListener('input', e => {
    if (e.target.id !== 'cart-phone') return;
    phone = e.target.value;
    if (valid(phone) || !phone.trim()) { document.getElementById('cart-phone-error').hidden = true; e.target.removeAttribute('aria-invalid'); }
  });

  // stamps.js reads the count (only while the cart is open) and calls this when it changed
  const showCount = () => {
    const line = detailsEl.querySelector('[data-stamps]');
    const text = countText(read(STAMPS_KEY)?.card);
    if (line) { line.textContent = text; line.hidden = !text; }
  };
  globalThis.SitePhone.showCount = showCount;

  // A booking type (salon, clinic) books on WhatsApp, and its request goes to staff phones once too, as the guest leaves for
  // WhatsApp: a tap on Open WhatsApp, or one second before the countdown opens it. Cancel (the receipt goes) sends nothing. Every other
  // delivery and pickup is sent by cart.js itself, or on WhatsApp alone when the owner chose that.
  // The menu is checked as the receipt opens: a cart price that changed before anything is sent closes the receipt.
  const app = document.querySelector('.app');
  const watch = host => {
    const link = host.querySelector?.('a.cf-done');
    const mode = detailsEl.querySelector('#table-number') ? '' : 'pickup';
    const number = input()?.value || '';
    const endpoint = globalThis.SitePagerRequest?.endpoint(data);
    if (!link || !mode || !valid(number)) return;
    globalThis.SiteOrderSending = 0;   // an earlier receipt's refusal must not keep this one from WhatsApp
    const value = id => (document.getElementById(id)?.value || '').trim();
    const detail = detailsEl.at ? detailsEl.querySelector('[data-when]').textContent : '';
    const lines = globalThis.SiteCartOrder?.fromStored(read(`nextap:cart:${data.catalog?.pageId}`), Date.now()) || [];
    let sent = false;
    const send = () => {
      if (sent || !host.isConnected) return;
      sent = true;
      if (!endpoint) return;
      write('nextap:guest', { ...(read('nextap:guest') || {}), phone: number.trim() });
      const body = orderBody({ mode, phone: number, name: value('cart-name'), detail, note: value('cart-note-text'), lines });
      const at = detailsEl.at;   // the server judges a pickup by its time
      // saved by the server: the order waits on this page until staff confirm it, as a table order does (cart.js SiteCartSent)
      // resolves true when the server refused the order as closed or stopped: cart.js then keeps WhatsApp shut
      // keepalive lets the send outlive the page, but a browser refuses it outright past 64 KB: a very big order goes without
      const json = JSON.stringify(body);
      globalThis.SiteOrderSending = fetch(at ? `${endpoint}&at=${at}` : endpoint, { method: 'POST', keepalive: new Blob([json]).size < 6e4, headers: { 'content-type': 'application/json' }, body: json })
        .then(response => response.json().then(reply => {
          // nothing was saved: the receipt closes as Cancel closes it, the guest reads why under Confirm with the cart
          // as it was, and the page reads the running stops at once
          if (reply.closed || reply.off) {
            host.querySelector('button')?.click();
            // items outside their menu time (menu-times-cart.js greys their lines)
            const cart = document.querySelector('.cart-page');
            if (reply.off && (cart.off = reply, globalThis.SiteCartTimes?.said())) return true;
            // a page published before the menu had times has not loaded it yet: it reads .cart-page.off as it starts
            if (reply.off && !globalThis.SiteCartTimes) {
              const file = '/profile-assets/site/menu-times-cart.js', names = JSON.parse(document.getElementById('nextap-asset-map')?.textContent || '{}');
              document.body.appendChild(Object.assign(document.createElement('script'), { src: names[file] || file }));
            }
            const status = summary.querySelector('.cart-status');
            status.textContent = reply.message;
            status.hidden = false;
            globalThis.SiteMenuCheck?.();
            return true;
          }
          remember(number, reply);   // the card token, and the kept count marked out of date
          globalThis.SiteCartSent?.(reply.orderId, body);   // only a saved order (202) has an id
        }))
        .catch(() => {});
    };
    // cart.js shows the line under Confirm when a price changes (paintOrder). Then the receipt closes as Cancel does, by its
    // first button; one already closed has none left to click. The whole summary is watched: a repaint may rebuild the line.
    const summary = document.getElementById('cart-summary');
    new MutationObserver(() => { if (!sent && !summary.querySelector('.cart-status').hidden) host.querySelector('button')?.click(); })
      .observe(summary, { subtree: true, attributeFilter: ['hidden'] });
    globalThis.SiteMenuCheck?.();
    link.addEventListener('click', e => { if (!e.defaultPrevented) send(); });
    const count = host.querySelector('[data-cf-count]');
    if (count) new MutationObserver(() => { if (count.getAttribute('value') === '1') send(); }).observe(count, { attributes: true, attributeFilter: ['value'] });
  };
  if (app && data.settings?.booking) new MutationObserver(list => list.forEach(change => change.addedNodes.forEach(watch))).observe(app, { childList: true });
})();

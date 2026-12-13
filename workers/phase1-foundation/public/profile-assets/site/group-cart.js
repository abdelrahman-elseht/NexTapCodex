/* Group order at one table (owner-approved 2026-12-13): friends send their carts to one phone, which confirms once.
   A friend taps "Ordering with friends?" in the cart and shows their code: a QR of this page's address with their items,
   name and number after '#gc='. The phone that sends the order scans it (Scan in the same window, where the browser has a
   QR reader) or opens it with its own camera app; the items join that cart and the friend is kept as a group member.
   Nothing goes through the server until the one order is sent: cart.js then adds the members (SiteGroupCart.body) so the
   owner's group stamp setting can stamp each friend who gave a number. Staff see one order, as before.
   Keys: 'nextap:cart:<pageId>' (the cart, cart.js's format) and 'nextap:group:<pageId>' ({ at, ids, members, from }, 6 hours),
   'nextap:friend' (this phone's own friend id, so a newer code from it replaces its earlier items).
   Loaded by lazy-loader.js (window.SiteGroup) on the cart's button, or when a code opened the page or a group is kept. */
(() => {
  const data = globalThis.__nextapSiteData;
  const pageId = data?.catalog?.pageId;
  const esc = globalThis.SiteEscape?.html;
  const order = globalThis.SiteCartOrder;
  const ar = document.documentElement.lang === 'ar';
  const CART = `nextap:cart:${pageId}`, GROUP = `nextap:group:${pageId}`;
  const HOUR = 36e5, MAX_MEMBERS = 30;
  const w = ar
    ? { title: 'تطلبون معاً', send: 'أرسل أصنافي لهاتف واحد', scan: 'امسح كود صديق', show: 'اعرض هذا الكود لمن سيرسل الطلب. يمسحه بكاميرا هاتفه أو بزر المسح في سلته.', given: 'أخذ أصنافي', close: 'إغلاق', empty: 'سلتك فارغة. أضف أصنافك أولاً.', many: 'أصناف كثيرة لكود واحد. أرسل جزءاً منها.', camera: 'وجّه الكاميرا إلى كود صديقك.', noScan: 'افتح كاميرا هاتفك ووجّهها إلى كود صديقك.', added: (n, c) => `أُضيفت ${c} أصناف من ${n}`, again: 'هذا الكود أُضيف من قبل', updated: n => `تم تحديث أصناف ${n}`, changed: (n, g, a) => `${n}: حُذف ${g}${a ? `، وأُضيف ${a}` : ''}`, keep: g => `أبقِ ${g}`, kept: g => `أبقينا ${g}`, old: 'هذا الكود قديم. اطلب كوداً جديداً.', other: 'هذا الكود لمكان آخر', friend: 'صديق', stamp: 'لتحصل على ختمك، أضف رقمك في السلة أولاً.', from: 'في السلة من', order: 'طلبك', waiter: 'اعرض هذا الكود على النادل ليمسحه من شاشة الفريق، فيصل طلبك للمطبخ.' }
    : { title: 'Ordering together', send: 'Send my items to one phone', scan: "Scan a friend's code", show: 'Show this code to the person sending the order. They scan it with their phone camera or the Scan button in their cart.', given: 'They have my items', close: 'Close', empty: 'Your cart is empty. Add your items first.', many: 'Too many items for one code. Send some of them.', camera: "Point the camera at your friend's code.", noScan: "Open your phone's camera and point it at your friend's code.", added: (n, c) => `Added ${c} item${c === 1 ? '' : 's'} from ${n}`, again: 'This code was already added', updated: n => `Updated items from ${n}`, changed: (n, g, a) => `${n}: ${g} removed${a ? `, ${a} added` : ''}`, keep: g => `Keep ${g}`, kept: g => `Kept ${g}`, old: 'This code is old. Ask for a new one.', other: 'This code is for another place', friend: 'A friend', stamp: 'To get your own stamp, add your number in the cart first.', from: 'In the cart from', order: 'Your order', waiter: 'Show this code to your waiter. They scan it on the staff screen and your order reaches the kitchen.' };
  const read = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ } };
  const group = () => { const g = read(GROUP); return g && Date.now() - g.at < 6 * HOUR && Array.isArray(g.members) ? g : { at: Date.now(), ids: [], members: [] }; };
  const digits = v => String(v || '').replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15)).trim();
  const phoneOf = v => (/^\+?[\d ()-]{7,20}$/.test(digits(v)) ? digits(v).replace(/[^\d+]/g, '') : '');
  const field = id => document.getElementById(id)?.value || '';
  const guest = read('nextap:guest') || {};

  // A code is base64url of { v, i, t, n, p, l }, kept short so the QR stays easy to scan: a line is [the product id's last
  // 6 characters, qty, [[option group, choice] indexes]]. Names and prices come from this page's own menu on the phone
  // that scans it, never from the code; the cart marks an item that is sold out or gone, as for any kept cart.
  // Deflated where the browser can ('z'), plain JSON otherwise ('j').
  const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const pipe = (bytes, stream) => new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(b => new Uint8Array(b));
  const pack = async value => {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    if (globalThis.CompressionStream) { try { return `z${b64(await pipe(bytes, new CompressionStream('deflate-raw')))}`; } catch { /* plain below */ } }
    return `j${b64(bytes)}`;
  };
  const unpack = async text => {
    const bytes = unb64(text.slice(1));
    return JSON.parse(new TextDecoder().decode(text[0] === 'z' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes));
  };
  const here = () => location.origin + location.pathname;
  const catalog = () => { try { return globalThis.SiteCatalogData.embedded().PRODUCTS || []; } catch { return []; } };
  const toCode = l => {
    const product = catalog().find(p => p.id === l.productId);
    return product && [l.productId.slice(-6), l.qty, l.options.map(o => {
      const g = product.options.findIndex(group => group.label === o.name);
      return [g, product.options[g]?.choices.findIndex(c => c.label === o.value) ?? -1];
    })];
  };
  const fromCode = ([tail, qty, picks]) => {
    const product = typeof tail === 'string' && catalog().find(p => p.id.endsWith(tail));
    if (!product || !Array.isArray(picks)) return null;
    const options = picks.map(([g, c]) => ({ name: product.options[g]?.label, value: product.options[g]?.choices[c]?.label }));
    return options.every(o => o.name && o.value) && { productId: product.id, name: product.name, quantity: qty, priceMinor: Math.round(product.price * 100), options };
  };

  // A friend's code applied to a cart (pure: tests run it through SiteGroup.apply). The friend's items join the cart,
  // never replacing what is already there: the same product with the same choices adds up (99 at most), as a second add
  // would. A newer code from the same friend (their phone's id `f`) is their whole cart now, so their earlier items
  // (`before`, [[key, qty]]) come out first: 1 then 2 of an item leaves their 2, not 3. What they dropped since their last
  // code comes back as `gone` (copies of the cart's lines with the dropped quantity), and `added` is what is new, so the
  // collector sees "Ahmed: Cappuccino removed, Pepsi added" and can keep the cappuccino (owner, Dec 13). All on this phone.
  const lineKey = l => JSON.stringify([l.productId, l.options.map(o => [o.name, o.value])]);
  const addLines = (mine, lines) => {
    for (const line of lines) {
      const same = mine.find(m => lineKey(m) === lineKey(line));
      if (same) same.qty = Math.min(99, same.qty + line.qty); else mine.push({ ...line });
    }
    return mine;
  };
  const apply = (mine, before = [], lines) => {
    const count = (list, k) => list.reduce((n, l) => n + (lineKey(l) === k ? l.qty : 0), 0);
    const was = new Map(before), gone = [];
    for (const [k, qty] of before) {
      const same = mine.find(m => lineKey(m) === k);
      if (!same) continue;
      const dropped = Math.min(same.qty, qty - count(lines, k));
      if (dropped > 0) gone.push({ ...same, qty: dropped });
      same.qty -= qty;
    }
    const added = lines.map(l => ({ ...l, qty: l.qty - (was.get(lineKey(l)) || 0) })).filter(l => l.qty > 0);
    return { mine: addLines(mine.filter(m => m.qty > 0), lines), gone, added };
  };
  const names = list => list.map(l => (l.qty > 1 ? `${l.qty} × ${l.name}` : l.name)).join(', ');

  // A scanned or opened friend's code: checked, applied to this phone's cart, the friend recorded. `kept` holds what the
  // friend dropped, offered as a Keep button until the next code or the window closes.
  let kept = null;
  const merge = async packed => {
    kept = null;
    let code;
    try { code = await unpack(packed); } catch { return w.other; }
    if (!code || code.v !== 1 || !Array.isArray(code.l)) return w.other;
    if (!(Date.now() - code.t < 3 * HOUR)) return w.old;
    const g = group();
    g.from = g.from && typeof g.from === 'object' ? g.from : {};
    const friend = typeof code.f === 'string' ? code.f.slice(0, 12) : code.i;
    const before = g.from[friend];
    // this phone's own code, an already added code, or one older than that friend's last one
    if (friend === read('nextap:friend') || g.ids.includes(code.i) || (before && !(code.t > before.t))) return w.again;
    const lines = order.fromStored({ updatedAt: Date.now(), lines: code.l.slice(0, 50).map(fromCode).filter(Boolean) }, Date.now()) || [];
    if (!lines.length) return w.other;
    const { mine, gone, added } = apply(order.fromStored(read(CART), Date.now()) || [], before?.lines, lines);
    write(CART, order.toStored(mine, Date.now()));
    const name = String(code.n || '').trim().slice(0, 40) || w.friend, phone = phoneOf(code.p);
    g.ids = [...g.ids, code.i].slice(-60);
    g.from[friend] = { t: code.t, lines: lines.map(l => [lineKey(l), l.qty]) };
    g.members = [...g.members.filter(m => m.id !== friend), { id: friend, name: name === w.friend ? '' : name, phone }];
    write(GROUP, g);
    window.Cart?.sync();
    if (gone.length) { kept = gone; return w.changed(name, names(gone), names(added)); }
    return before ? w.updated(name) : w.added(name, lines.reduce((n, l) => n + l.qty, 0));
  };
  // the Keep button under the status line: the dropped items go back as the collector's own (a later code from that
  // friend does not take them out again)
  const offer = () => {
    dialog.querySelector('[data-gc="keep"]')?.remove();
    if (kept) dialog.querySelector('[role="status"]')?.insertAdjacentHTML('afterend', `<button class="gc-main" type="button" data-gc="keep">${esc(w.keep(names(kept)))}</button>`);
  };
  const keep = () => {
    if (!kept) return;
    write(CART, order.toStored(addLines(order.fromStored(read(CART), Date.now()) || [], kept), Date.now()));
    window.Cart?.sync();
    const text = w.kept(names(kept));
    kept = null;
    offer();
    status(text);
  };

  // the window: built once, a native modal dialog with its own few styles
  let dialog, stream, timer = 0;
  const stop = () => { clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); stream = null; };
  const ui = () => {
    if (dialog) return dialog;
    const style = document.createElement('style');
    style.textContent = `.gc{border:0;border-radius:20px;padding:20px 16px;margin:auto;inset:0;max-width:420px;width:calc(100% - 24px);max-height:calc(100% - 24px);overflow:auto;text-align:center}.gc::backdrop{background:rgb(0 0 0/.45)}
.gc button{display:block;width:100%;margin-top:10px;padding:12px;border-radius:12px;border:1px solid currentColor;background:none;font:600 15px/1.2 'Open Sans',sans-serif;color:inherit}
.gc .gc-main{background:var(--primary,#111);border-color:transparent;color:#fff}.gc video{display:block;margin:12px auto 0;max-width:100%;border-radius:12px}.gc-qr{margin:12px auto 0;padding:14px;border-radius:18px;background:#3d0a1c;width:fit-content}.gc-qr canvas{display:block;border-radius:8px}.gc p{margin:10px 0 0}`;
    document.head.append(style);
    dialog = document.createElement('dialog');
    dialog.className = 'gc';
    dialog.addEventListener('close', () => { stop(); kept = null; });
    dialog.addEventListener('click', e => {
      const act = e.target.closest('[data-gc]')?.dataset.gc;
      if (act === 'close') dialog.close();
      if (act === 'keep') keep();
      if (act === 'scan') scanView();
      if (act === 'show') showView();
      if (act === 'given') { try { localStorage.removeItem(CART); } catch { /* storage is optional */ } window.Cart?.sync(); dialog.close(); }
    });
    document.body.append(dialog);
    return dialog;
  };
  const paint = (html, title = w.title) => { ui().innerHTML = `<p class="cart-card-title">${esc(title)}</p>${html}<button type="button" data-gc="close">${esc(w.close)}</button>`; };
  const members = () => {
    const names = group().members.map(m => m.name || w.friend);
    return `<p class="pay-note" data-gc-members>${names.length ? `${esc(w.from)}: ${esc(names.join(', '))}` : ''}</p>`;
  };
  const menu = () => paint(`${members()}<button class="gc-main" type="button" data-gc="scan">${esc(w.scan)}</button><button type="button" data-gc="show">${esc(w.send)}</button>`);

  // NexTap's own QR drawing (the N mark in the middle and the swarm animation; the component settles without the swarm
  // under reduced motion), made for scanning (owner, Dec 13: pale gold on white was hard to scan): nearly the window's
  // width, on a dark burgundy panel, with deep burgundy-to-dark-gold modules on a cream square. The square stays light
  // because many phone cameras cannot read a light-on-dark code.
  const INK = { angle: Math.PI / 4, stops: [[0, '#3d0a1c'], [0.5, '#5c3d0c'], [1, '#3d0a1c']] };
  const drawCode = value => {
    const canvas = dialog.querySelector('canvas');
    const size = Math.max(220, Math.min(340, Math.floor(Math.min(window.innerWidth, 420) - 24 - 32 - 28)));
    canvas.outerHTML = '<div class="gc-qr"><canvas aria-label="QR"></canvas></div>';
    const draw = () => {
      const canvas = dialog.querySelector('.gc-qr canvas');
      try {
        const qr = globalThis.GoldQrSwarm.mountGoldQrSwarm(canvas, { value, size, showLogo: true, shown: false, paper: '#fffaf0', gradient: INK, labels: { label: 'QR' } });
        // the swarm sets the width attribute back after sizing for devicePixelRatio: sized again so a 3x phone shows it whole
        canvas.width = canvas.height = Math.round(size * Math.max(1, window.devicePixelRatio || 1));
        canvas.style.width = canvas.style.height = `${size}px`;
        qr.update({ shown: true });
      } catch { dialog.querySelector('.gc-qr')?.replaceWith(Object.assign(document.createElement('p'), { className: 'pay-note', textContent: w.many })); }
    };
    if (globalThis.GoldQrSwarm) return draw();
    const script = document.createElement('script');
    script.src = '/profile-assets/site/assets/vendor/gold-qr-swarm.js';
    script.onload = draw;
    document.head.append(script);
  };

  // The order code for the waiter: when the order could not be sent (weak internet) or while it waits, the waiter scans
  // it on the staff screen (apps/owner/screens/counter/order-code-scan.tsx) and it reaches the staff phones. Its id is the
  // id this phone gave the order, so an order that did arrive is not sent twice. No prices: staff read names and quantities.
  const waiterCode = async body => {
    const value = `NXO1:${await pack({ i: body.idempotencyKey, t: body.tableNumber, n: body.customerName || '', p: body.phone || '', o: body.note || '',
      l: body.items.map(i => [i.name, i.quantity, i.options || []]) })}`;
    if (value.length > 900) return paint(`<p class="pay-note">${esc(w.many)}</p>`);
    paint(`<p class="pay-note">${esc(w.waiter)}</p><canvas aria-label="QR"></canvas>`, w.order);
    drawCode(value);
  };

  const showView = async () => {
    const lines = order.fromStored(read(CART), Date.now()) || [];
    if (!lines.length) return paint(`<p class="pay-note">${esc(w.empty)}</p>`);
    const name = (field('cart-name') || guest.name || '').trim().slice(0, 40);
    const phone = phoneOf(field('cart-phone') || guest.phone);
    const rand = () => (crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10));
    const friend = read('nextap:friend') || rand();
    write('nextap:friend', friend);
    const value = `${here()}#gc=${await pack({ v: 1, i: rand(), f: friend, t: Date.now(), n: name, p: phone, l: lines.map(toCode).filter(Boolean) })}`;
    if (value.length > 480) return paint(`<p class="pay-note">${esc(w.many)}</p>`);
    paint(`<p class="pay-note">${esc(w.show)}</p><canvas aria-label="QR"></canvas>${data?.loyalty?.group && !phone ? `<p class="pay-note">${esc(w.stamp)}</p>` : ''}<button class="gc-main" type="button" data-gc="given">${esc(w.given)}</button>`);
    drawCode(value);
  };

  const status = text => { const el = dialog?.querySelector('[role="status"]'); if (el) el.textContent = text; };
  const scanView = async () => {
    if (!globalThis.BarcodeDetector || !navigator.mediaDevices?.getUserMedia) return paint(`${members()}<p class="pay-note">${esc(w.noScan)}</p>`);
    paint(`<p class="pay-note" role="status">${esc(w.camera)}</p><video playsinline muted></video>${members()}`);
    const video = dialog.querySelector('video');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      video.srcObject = stream;
      await video.play();
    } catch { stop(); return paint(`<p class="pay-note">${esc(w.noScan)}</p>`); }
    const detector = new BarcodeDetector({ formats: ['qr_code'] });
    let last = '';
    const tick = async () => {
      if (!stream) return;
      try {
        const raw = (await detector.detect(video))[0]?.rawValue || '';
        if (raw && raw !== last) {
          last = raw;
          const [where, packed] = raw.split('#gc=');
          status(where === here() && packed ? await merge(packed) : w.other);
          offer();
          dialog.querySelector('[data-gc-members]').outerHTML = members();
        }
      } catch { /* a frame the reader could not read */ }
      timer = setTimeout(tick, 200);
    };
    tick();
  };

  const open = () => { menu(); if (!dialog.open) dialog.showModal(); };
  // a friend's code opened this page: its items join the cart, the address loses the code, and the cart opens
  const fromAddress = async () => {
    const packed = location.hash.split('#gc=')[1];
    if (!packed) return;
    history.replaceState(null, '', here() + location.search);
    const note = await merge(packed);
    document.querySelector('.tab[data-index="2"]')?.click();
    paint(`<p class="pay-note" role="status">${esc(note)}</p>${members()}`);
    offer();
    if (!dialog.open) dialog.showModal();
  };
  // another tab of this browser added a friend: this cart reads it again
  window.addEventListener('storage', e => { if (e.key === CART) window.Cart?.sync(); });

  globalThis.SiteGroupCart = Object.freeze({
    // the order's group members: friends who gave a number (the server stamps them only when the owner chose so)
    body: () => {
      const list = group().members.filter(m => m.phone).slice(0, MAX_MEMBERS).map(m => ({ phone: m.phone, ...(m.name ? { name: m.name } : {}) }));
      return list.length ? { members: list } : {};
    },
    done: () => { try { localStorage.removeItem(GROUP); } catch { /* storage is optional */ } },
  });
  globalThis.SiteWaiterCode = body => {
    if (!esc || !body?.idempotencyKey || !Array.isArray(body.items)) return;
    ui();
    waiterCode(body);
    if (!dialog.open) dialog.showModal();
  };
  globalThis.SiteGroup = Object.assign(show => (pageId && esc && order ? (show ? open() : fromAddress()) : undefined), { pack, unpack, apply });
})();

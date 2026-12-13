/* Group order at one table (owner-approved 2026-12-13): friends send their carts to one phone, which confirms once.
   A friend taps "Ordering with friends?" in the cart and shows their code: a QR of this page's address with their items,
   name and number after '#gc='. The phone that sends the order scans it (Scan in the same window, where the browser has a
   QR reader) or opens it with its own camera app; the items join that cart and the friend is kept as a group member.
   Nothing goes through the server until the one order is sent: cart.js then adds the members (SiteGroupCart.body) so the
   owner's group stamp setting can stamp each friend who gave a number. Staff see one order, as before.
   Keys: 'nextap:cart:<pageId>' (the cart, cart.js's format) and 'nextap:group:<pageId>' ({ at, ids, members }, 6 hours).
   Loaded by lazy-loader.js (window.SiteGroup) on the cart's button, or when a code opened the page or a group is kept. */
(() => {
  const data = globalThis.__nextapSiteData;
  const pageId = data?.catalog?.pageId;
  const esc = globalThis.SiteEscape?.html;
  const order = globalThis.SiteCartOrder;
  const ar = document.documentElement.lang === 'ar';
  const CART = `nextap:cart:${pageId}`, GROUP = `nextap:group:${pageId}`;
  const HOUR = 36e5, MAX_MEMBERS = 9;
  const w = ar
    ? { title: 'تطلبون معاً', send: 'أرسل أصنافي لهاتف واحد', scan: 'امسح كود صديق', show: 'اعرض هذا الكود لمن سيرسل الطلب. يمسحه بكاميرا هاتفه أو بزر المسح في سلته.', given: 'أخذ أصنافي', close: 'إغلاق', empty: 'سلتك فارغة. أضف أصنافك أولاً.', many: 'أصناف كثيرة لكود واحد. أرسل جزءاً منها.', camera: 'وجّه الكاميرا إلى كود صديقك.', noScan: 'افتح كاميرا هاتفك ووجّهها إلى كود صديقك.', added: (n, c) => `أُضيفت ${c} أصناف من ${n}`, again: 'هذا الكود أُضيف من قبل', old: 'هذا الكود قديم. اطلب كوداً جديداً.', other: 'هذا الكود لمكان آخر', friend: 'صديق', stamp: 'لتحصل على ختمك، أضف رقمك في السلة أولاً.', from: 'في السلة من' }
    : { title: 'Ordering together', send: 'Send my items to one phone', scan: "Scan a friend's code", show: 'Show this code to the person sending the order. They scan it with their phone camera or the Scan button in their cart.', given: 'They have my items', close: 'Close', empty: 'Your cart is empty. Add your items first.', many: 'Too many items for one code. Send some of them.', camera: "Point the camera at your friend's code.", noScan: "Open your phone's camera and point it at your friend's code.", added: (n, c) => `Added ${c} item${c === 1 ? '' : 's'} from ${n}`, again: 'This code was already added', old: 'This code is old. Ask for a new one.', other: 'This code is for another place', friend: 'A friend', stamp: 'To get your own stamp, add your number in the cart first.', from: 'In the cart from' };
  const read = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ } };
  const group = () => { const g = read(GROUP); return g && Date.now() - g.at < 6 * HOUR && Array.isArray(g.members) ? g : { at: Date.now(), ids: [], members: [] }; };
  const digits = v => String(v || '').replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15)).trim();
  const phoneOf = v => (/^\+?[\d ()-]{7,20}$/.test(digits(v)) ? digits(v).replace(/[^\d+]/g, '') : '');
  const field = id => document.getElementById(id)?.value || '';
  const guest = read('nextap:guest') || {};

  // A code is base64url of { v, i, t, n, p, l }: l lines are [productId, name, qty, priceMinor, [[option, value]...]].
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

  // the friend's items join this cart: the same product with the same choices adds up (99 at most), as a second add would
  const merge = async packed => {
    let code;
    try { code = await unpack(packed); } catch { return w.other; }
    if (!code || code.v !== 1 || !Array.isArray(code.l)) return w.other;
    if (!(Date.now() - code.t < 3 * HOUR)) return w.old;
    const g = group();
    if (g.ids.includes(code.i)) return w.again;
    const lines = order.fromStored({ updatedAt: Date.now(), lines: code.l.slice(0, 50).map(l => ({ productId: l[0], name: l[1], quantity: l[2], priceMinor: l[3], options: (l[4] || []).map(([name, value]) => ({ name, value })) })) }, Date.now()) || [];
    if (!lines.length) return w.other;
    const mine = order.fromStored(read(CART), Date.now()) || [];
    const key = l => JSON.stringify([l.productId, l.options.map(o => [o.name, o.value])]);
    for (const line of lines) {
      const same = mine.find(m => key(m) === key(line));
      if (same) same.qty = Math.min(99, same.qty + line.qty); else mine.push(line);
    }
    write(CART, order.toStored(mine, Date.now()));
    const name = String(code.n || '').trim().slice(0, 40), phone = phoneOf(code.p);
    g.ids = [...g.ids, code.i].slice(-30);
    if (!g.members.some(m => m.id === code.i)) g.members.push({ id: code.i, name, phone });
    write(GROUP, g);
    window.Cart?.sync();
    return w.added(name || w.friend, lines.reduce((n, l) => n + l.qty, 0));
  };

  // the window: built once, a native modal dialog with its own few styles
  let dialog, stream, timer = 0;
  const stop = () => { clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); stream = null; };
  const ui = () => {
    if (dialog) return dialog;
    const style = document.createElement('style');
    style.textContent = `.gc{border:0;border-radius:20px;padding:20px;max-width:340px;width:calc(100% - 32px);text-align:center}.gc::backdrop{background:rgb(0 0 0/.45)}
.gc button{display:block;width:100%;margin-top:10px;padding:12px;border-radius:12px;border:1px solid currentColor;background:none;font:600 15px/1.2 'Open Sans',sans-serif;color:inherit}
.gc .gc-main{background:var(--primary,#111);border-color:transparent;color:#fff}.gc video,.gc canvas{display:block;margin:12px auto 0;max-width:100%;border-radius:12px}.gc p{margin:10px 0 0}`;
    document.head.append(style);
    dialog = document.createElement('dialog');
    dialog.className = 'gc';
    dialog.addEventListener('close', stop);
    dialog.addEventListener('click', e => {
      const act = e.target.closest('[data-gc]')?.dataset.gc;
      if (act === 'close') dialog.close();
      if (act === 'scan') scanView();
      if (act === 'show') showView();
      if (act === 'given') { try { localStorage.removeItem(CART); } catch { /* storage is optional */ } window.Cart?.sync(); dialog.close(); }
    });
    document.body.append(dialog);
    return dialog;
  };
  const paint = html => { ui().innerHTML = `<p class="cart-card-title">${esc(w.title)}</p>${html}<button type="button" data-gc="close">${esc(w.close)}</button>`; };
  const members = () => {
    const names = group().members.map(m => m.name || w.friend);
    return `<p class="pay-note" data-gc-members>${names.length ? `${esc(w.from)}: ${esc(names.join(', '))}` : ''}</p>`;
  };
  const menu = () => paint(`${members()}<button class="gc-main" type="button" data-gc="scan">${esc(w.scan)}</button><button type="button" data-gc="show">${esc(w.send)}</button>`);

  const showView = async () => {
    const lines = order.fromStored(read(CART), Date.now()) || [];
    if (!lines.length) return paint(`<p class="pay-note">${esc(w.empty)}</p>`);
    const name = (field('cart-name') || guest.name || '').trim().slice(0, 40);
    const phone = phoneOf(field('cart-phone') || guest.phone);
    const id = crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
    const value = `${here()}#gc=${await pack({ v: 1, i: id, t: Date.now(), n: name, p: phone, l: lines.map(l => [l.productId, l.name, l.qty, l.priceMinor, l.options.map(o => [o.name, o.value])]) })}`;
    if (value.length > 1100) return paint(`<p class="pay-note">${esc(w.many)}</p>`);
    paint(`<p class="pay-note">${esc(w.show)}</p><canvas aria-label="QR"></canvas>${data?.loyalty?.group && !phone ? `<p class="pay-note">${esc(w.stamp)}</p>` : ''}<button class="gc-main" type="button" data-gc="given">${esc(w.given)}</button>`);
    const canvas = dialog.querySelector('canvas');
    const draw = () => {
      const size = 260, ink = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#111111';
      try {
        globalThis.GoldQrSwarm.mountGoldQrSwarm(canvas, { value, size, showLogo: false, shown: true, paper: '#ffffff', gradient: { angle: 0, stops: [[0, ink], [1, ink]] }, labels: { label: 'QR' } });
        // the swarm sizes its store by devicePixelRatio then resets width: sized again so the code is not cut on a 3x phone
        const dpr = Math.max(1, window.devicePixelRatio || 1);
        canvas.width = canvas.height = Math.round(size * dpr);
        canvas.style.width = canvas.style.height = `${size}px`;
      } catch { canvas.replaceWith(Object.assign(document.createElement('p'), { className: 'pay-note', textContent: w.many })); }
    };
    if (globalThis.GoldQrSwarm) return draw();
    const script = document.createElement('script');
    script.src = '/profile-assets/site/assets/vendor/gold-qr-swarm.js';
    script.onload = draw;
    document.head.append(script);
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
  globalThis.SiteGroup = Object.assign(show => (pageId && esc && order ? (show ? open() : fromAddress()) : undefined), { pack, unpack });
})();

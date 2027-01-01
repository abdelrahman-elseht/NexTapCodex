/* Group order at one table (owner-approved 2026-12-13): friends send their carts to one phone, which confirms once.
   A friend taps "Ordering with friends?" in the cart and shows their code: a QR of this page's address with their items,
   name and number after '#gc='. The phone that sends the order scans it (Scan in the same window: the browser's own QR
   reader, or on iPhone and Firefox the small reader worker assets/vendor/qr-reader-worker.js, about 10 KB gzipped and
   fetched only on that tap) or opens it with its own camera app; the items join that cart and the friend is kept as a group member.
   Nothing goes through the server until the one order is sent: cart.js then adds the members (SiteGroupCart.body) so the
   owner's group stamp setting can stamp each friend who gave a number. Staff see one order, as before.
   A friend whose code was on screen, with a number, waits on their own phone to hear that their stamp was given (group-after.js, which
   also flies the scanned items to the cart tab): the order carries the ids of the codes, in a header apart from the numbers.
   Keys: 'nextap:cart:<pageId>' (the cart, cart.js's format) and 'nextap:group:<pageId>' ({ at, ids, members, from, wait }, 6 hours),
   'nextap:friend' (hex: its first 8 are this phone's own friend id, so a newer code from it replaces its earlier items; its last 32,
   which that id is the hash of, are never in a code and show the server that this phone made it, group-after.js).
   It also draws the waiter's order code (SiteWaiterCode), and finds out what became of an order whose code was shown
   because its send failed (further down).
   Loaded by lazy-loader.js (window.SiteGroup) on the cart's button, or when a code opened the page, a group or an unsent
   order code is kept, and while the cart shows the button (SiteGroup('ready'), in idle time), so this phone's code is built before the tap. */
(() => {
  const data = globalThis.__nextapSiteData;
  const pageId = data?.catalog?.pageId;
  const esc = globalThis.SiteEscape?.html;
  const order = globalThis.SiteCartOrder;
  const ar = document.documentElement.lang === 'ar';
  const CART = `nextap:cart:${pageId}`, GROUP = `nextap:group:${pageId}`;
  const HOUR = 36e5, MAX_MEMBERS = 30;
  /** A count of dishes in Arabic: one and two are words with no number. */
  const dishes = c => c > 10 ? `${c} صنفًا` : c > 2 ? `${c} أصناف` : c > 1 ? 'صنفين' : 'صنف واحد';
  const w = ar
    ? { send: 'أرسل أصنافي لهاتف واحد', sendS: 'صديقك يمسح الكود من هاتفك ويطلب للجميع', scan: 'امسح كود صديقك', scanS: 'أصنافه تُضاف إلى سلتك', show: 'اعرض هذا الكود لمن سيرسل الطلب. يمسحه بكاميرا هاتفه أو بزر المسح في سلته.', given: 'أخذ أصنافي', sure: 'اضغط مرة أخرى لإفراغ سلتك', close: 'إغلاق', empty: 'سلتك فارغة. أضف أصنافك أولاً.', many: 'أصناف كثيرة لكود واحد. أرسل جزءاً منها.', gone: 'بعض أصنافك لم تعد في القائمة. احذفها من سلتك ثم أعد المحاولة.', camera: 'وجّه الكاميرا إلى كود صديقك.', noScan: 'افتح كاميرا هاتفك ووجّهها إلى كود صديقك.', added: (n, c) => `تمت إضافة ${dishes(c)} من ${n}`, again: 'هذا الكود أُضيف من قبل', back: (n, c) => `تمت إعادة ${dishes(c)} من ${n}`, updated: n => `تم تحديث أصناف ${n}`, changed: (n, g, a) => `${n}: حُذف ${g}${a ? `، وأُضيف ${a}` : ''}`, keep: g => `أبقِ ${g}`, kept: g => `أبقينا ${g}`, old: 'هذا الكود قديم. اطلب كوداً جديداً.', other: 'هذا الكود لمكان آخر', none: 'أصناف هذا الكود غير موجودة في القائمة الآن. اطلب كوداً جديداً.', friend: 'صديق', stamp: 'لتحصل على ختمك، أضف رقمك.', num: 'يُرسل رقمك مع أصنافك تحسبًا لأي تغيير (اختياري)', from: 'في السلة من', order: 'طلبك', waiter: 'اعرض هذا الكود على النادل ليمسحه من شاشة الفريق، فيصل طلبك للمطبخ.' }
    : { send: 'Send my items to one phone', sendS: 'A friend scans your phone and orders for everyone', scan: "Scan a friend's code", scanS: 'Their items are added to your cart', show: 'Show this code to the person sending the order. They scan it with their phone camera or the Scan button in their cart.', given: 'They have my items', sure: 'Tap again to empty your cart', close: 'Close', empty: 'Your cart is empty. Add your items first.', many: 'Too many items for one code. Send some of them.', gone: 'Some of your items are no longer on the menu. Remove them from your cart and try again.', camera: "Point the camera at your friend's code.", noScan: "Open your phone's camera and point it at your friend's code.", added: (n, c) => `Added ${c} item${c === 1 ? '' : 's'} from ${n}`, again: 'This code was already added', back: (n, c) => `Put ${c} item${c === 1 ? '' : 's'} from ${n} back in the cart`, updated: n => `Updated items from ${n}`, changed: (n, g, a) => `${n}: ${g} removed${a ? `, ${a} added` : ''}`, keep: g => `Keep ${g}`, kept: g => `Kept ${g}`, old: 'This code is old. Ask for a new one.', other: 'This code is for another place', none: "This code's items are not on this menu now. Ask for a new code.", friend: 'A friend', stamp: 'To get your own stamp, add your number.', num: 'Your number goes with your items, in case something changes (optional)', from: 'In the cart from', order: 'Your order', waiter: 'Show this code to your waiter. They scan it on the staff screen and your order reaches the kitchen.' };
  const read = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ } };
  let me = read('nextap:friend');
  const group = () => { const g = read(GROUP); return g && Date.now() - g.at < 6 * HOUR && Array.isArray(g.members) ? g : { at: Date.now(), ids: [], members: [] }; };
  const digits = v => String(v || '').replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15)).trim();
  const phoneOf = v => (/^\+?[\d ()-]{7,20}$/.test(digits(v)) ? digits(v).replace(/[^\d+]/g, '') : '');
  const field = id => document.getElementById(id)?.value || '';
  const guest = read('nextap:guest') || {};
  const stamps = data?.loyalty?.group;   // the owner stamps each friend, not only who sends the order

  // A friend's code is 'b' + base64url of a few bytes, kept small because every byte makes the QR denser and harder to scan
  // (owner, Dec 13; measured with two QR readers: half the length roughly doubles how often a blurred or small code reads):
  // [2, friend id (4 bytes), time (4, seconds), name length, name (UTF-8, 24 bytes at most), phone length in digits, phone
  // (two digits a byte, '+' as 10), line count, then each line: menu index (2 bytes), a check byte of the product id, qty,
  // choice count, (option group, choice) index pairs]. Names and prices come from this page's own menu on the phone that
  // scans it, never from the code; a menu that changed in between fails the check byte and that item is left out.
  // A friend's loyalty gift (its one-time code, gift-line.js share) goes as a last line at menu place 65535 with the check byte of no
  // product (7), which an older page leaves out as an item its menu does not have.
  // The waiter's order code is deflated JSON, read by the staff app: NXO2: + base45 (RFC 9285), whose letters are all in the
  // QR's alphanumeric set, 5.5 bits a letter in place of base64's 8 (owner, Dec 13: the code felt heavy): a one-latte order
  // drops from 77 to 65 modules a side, so each frame of the swarm draws about 30% fewer. NXO1: (base64url) without deflate.
  const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const pipe = (bytes, stream) => new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(b => new Uint8Array(b));
  const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  const b45 = bytes => { let out = ''; for (let i = 0; i < bytes.length; i += 2) { let n = i + 1 < bytes.length ? bytes[i] * 256 + bytes[i + 1] : bytes[i]; const k = i + 1 < bytes.length ? 3 : 2; for (let j = 0; j < k; j++, n = Math.floor(n / 45)) out += B45[n % 45]; } return out; };
  const waiterPack = async value => {
    if (globalThis.CompressionStream) { try { return `NXO2:${b45(await pipe(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream('deflate-raw')))}`; } catch { /* plain below */ } }
    return `NXO1:${await pack(value)}`;
  };
  const pack = async value => {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    if (globalThis.CompressionStream) { try { return `z${b64(await pipe(bytes, new CompressionStream('deflate-raw')))}`; } catch { /* plain below */ } }
    return `j${b64(bytes)}`;
  };
  // the page; a code's address keeps the query too (?lang=ar on the demo), so the camera app opens the same page
  const here = () => location.origin + location.pathname;
  // the cart's menu: the products, then each bundle offer as an item, in catalog.js's order so indexes agree (Dec 13: a
  // code made from a cart with a bundle offer carried no items, as the offers were left out here)
  const catalog = () => {
    try {
      const { PRODUCTS = [], OFFERS = [] } = globalThis.SiteCatalogData.embedded();
      return [...PRODUCTS, ...OFFERS.filter(o => o.cartProductId).map(o => ({ id: o.cartProductId, name: o.title, price: o.priceMinor / 100, options: o.options || [] }))];
    } catch { return []; }
  };
  const check = id => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) & 255, 7);
  // A cart line keeps the option names of the language it was added in, so a choice is matched in either language
  // (label or alt), and an option with no choice is left out (Dec 13: a line saved on the other language's page sent a
  // choice no menu has, and the scanning phone said "another place").
  const toCode = (l, menu = catalog()) => {
    const index = menu.findIndex(p => p.id === l.productId), product = menu[index];
    return product && [index, check(product.id), l.qty, l.options.filter(o => o.value).flatMap(o => {
      // the guest's note on the item: 254 and its length in bytes, then its bytes two by two
      if (order.isNote(o)) { const b = [...new TextEncoder().encode(o.value)]; return [[254, b.length], ...b.flatMap((v, i) => i % 2 ? [] : [[v, b[i + 1] || 0]])]; }
      const g = product.options.findIndex(group => group.label === o.name || group.alt === o.name);
      return [[g, product.options[g]?.choices.findIndex(c => c.label === o.value || c.alt === o.value) ?? -1]];
    })];
  };
  // the item at its menu place, or, when the menu moved since the code was made, the one item whose check byte matches
  const fromCode = ([index, sum, qty, picks], menu = catalog()) => {
    const moved = menu.filter(p => check(p.id) === sum);
    const product = check(menu[index]?.id || '') === sum ? menu[index] : moved.length === 1 ? moved[0] : null;
    if (!product) return null;
    const at = picks.findIndex(([g]) => g === 254), own = at < 0 ? picks : picks.slice(0, at);
    const options = own.map(([g, c]) => ({ name: product.options[g]?.label, value: product.options[g]?.choices[c]?.label }));
    if (at >= 0) options.push({ name: ar ? 'ملاحظة' : 'Note', value: new TextDecoder().decode(Uint8Array.from(picks.slice(at + 1).flat().slice(0, picks[at][1]))) });
    return options.every(o => o.name && o.value) && { productId: product.id, name: product.name, quantity: qty, priceMinor: Math.round(product.price * 100), options };
  };
  const encode = ({ f, t, n, p, l, g }) => {
    let name = new TextEncoder().encode(n);
    for (let chars = [...n]; name.length > 24; chars.pop()) name = new TextEncoder().encode(chars.join(''));
    const digits = [...p].map(c => (c === '+' ? 10 : +c)), bytes = [2, ...f.match(/../g).map(h => parseInt(h, 16)), t >>> 24, (t >>> 16) & 255, (t >>> 8) & 255, t & 255, name.length, ...name, digits.length];
    for (let i = 0; i < digits.length; i += 2) bytes.push((digits[i] << 4) | (digits[i + 1] ?? 15));
    if (g) l = [...l, [65535, 7, 1, [...unb64(g)].flatMap((v, i, b) => i % 2 ? [] : [[v, b[i + 1] || 0]])]];
    bytes.push(l.length);
    for (const [index, sum, qty, picks] of l) bytes.push(index >> 8, index & 255, sum, qty, picks.length, ...picks.flat());
    return `b${b64(bytes.map(b => b & 255))}`;
  };
  const hex = b => b.toString(16).padStart(2, '0');
  // null for anything that is not a whole code of this kind
  const decode = text => {
    try {
      const b = unb64(text.slice(1));
      let o = 0;
      const next = () => { if (o >= b.length) throw new RangeError(); return b[o++]; };
      const many = (n, fn) => Array.from({ length: n }, fn);
      if (text[0] !== 'b' || next() !== 2) return null;
      const f = many(4, () => hex(next())).join('');
      const t = many(4, next).reduce((v, x) => v * 256 + x, 0) * 1000;
      const n = new TextDecoder().decode(Uint8Array.from(many(next(), next)));
      const p = many(next(), (_, i) => i).map(i => (i % 2 ? b[o - 1] & 15 : next() >> 4)).map(d => (d === 10 ? '+' : d)).join('');
      const l = many(next(), () => [next() * 256 + next(), next(), next(), many(next(), () => [next(), next()])]);
      const g = l.at(-1)?.[0] === 65535 ? b64(l.pop()[3].flat().slice(0, 33)) : undefined;
      return o === b.length ? { f, t, n, p, l, g, i: f + t } : null;
    } catch { return null; }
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
  const qty = list => list.reduce((n, l) => n + l.qty, 0);
  const names = list => list.map(l => (l.qty > 1 ? `${l.qty} × ${l.name}` : l.name)).join(', ');

  // A scanned or opened friend's code: checked, applied to this phone's cart, the friend recorded. `kept` holds what the
  // friend dropped, offered as a Keep button until the next code or the window closes.
  let kept = null, good = false, flew = [];
  const merge = async packed => {
    kept = null;
    good = false;
    flew = [];
    const code = decode(packed);
    if (!code) return w.other;
    if (!(Date.now() - code.t < 3 * HOUR)) return w.old;
    const g = group();
    g.from = g.from && typeof g.from === 'object' ? g.from : {};
    const friend = code.f;
    const before = g.from[friend], nth = before?.n ?? Object.keys(g.from).length;   // the friends stand on the bill in the order they came
    // this phone's own code, or one older than that friend's last one
    if (friend === me?.slice(0, 8) || (before && code.t < before.t)) return w.again;
    const menu = catalog();
    const lines = order.fromStored({ updatedAt: Date.now(), lines: code.l.slice(0, 50).map(c => fromCode(c, menu)).filter(Boolean) }, Date.now()) || [];
    if (!lines.length) return w.none;
    const name = code.n.trim() || w.friend, phone = phoneOf(code.p);
    // the friend is kept with the last code read (c: its id, sent with the order so that friend's phone hears of its stamp)
    const join = list => {
      g.members = [...g.members.filter(m => m.id !== friend), { id: friend, name: name === w.friend ? '' : name, phone, c: code.i }];
      write(GROUP, g);
      window.Cart?.sync();
      good = true;
      flew = list.map(l => l.productId);
    };
    // a code already added: only what was taken out of the cart since goes back in (owner, Dec 13: scan, remove the
    // items, scan the same code again and they return); with all of it still in the cart it is a true repeat
    if (g.ids.includes(code.i) || (before && code.t === before.t)) {
      const cart = order.fromStored(read(CART), Date.now()) || [];
      // what is in the cart as theirs: the same item may also be someone else's (cart-split.js keeps from[friend].lines)
      const theirs = new Map(before?.lines), have = k => Math.min(theirs.get(k) || 0, cart.reduce((n, l) => n + (lineKey(l) === k ? l.qty : 0), 0));
      const back = lines.map(l => ({ ...l, qty: l.qty - have(lineKey(l)) })).filter(l => l.qty > 0);
      if (!back.length) return w.again;
      for (const l of lines) theirs.set(lineKey(l), Math.max(l.qty, have(lineKey(l))));
      write(CART, order.toStored(addLines(cart, back), Date.now()));
      g.from[friend] = { t: code.t, n: nth, lines: [...theirs], g: code.g };
      join(back);
      return w.back(name, qty(back));
    }
    const { mine, gone, added } = apply(order.fromStored(read(CART), Date.now()) || [], before?.lines, lines);
    write(CART, order.toStored(mine, Date.now()));
    g.ids = [...g.ids, code.i].slice(-60);
    g.from[friend] = { t: code.t, n: nth, lines: lines.map(l => [lineKey(l), l.qty]), g: code.g };
    join(lines);
    if (gone.length) { kept = gone; return w.changed(name, names(gone), names(added)); }
    return before ? w.updated(name) : w.added(name, qty(lines));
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
  let reader = null;
  const stop = () => { clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); stream = null; reader?.end(); reader = null; };
  // Reads a QR from the camera: the browser's BarcodeDetector, or else the reader worker on a frame cut to 640 px at most
  // (Dec 13: iPhone Safari has no BarcodeDetector, so Scan there only said to use the camera app). Every other frame goes
  // in plain black and white (inkOnly), which reads the dotted code at sizes the colour frame misses. failed() runs when
  // the worker cannot load (offline before its first fetch).
  const QR_WORKER = '/profile-assets/site/assets/vendor/qr-reader-worker.js';
  // each pixel to black or white at the cut that best splits the frame's shades (Otsu)
  const inkOnly = px => {
    const shade = new Uint32Array(256), all = px.length / 4;
    for (let i = 0; i < px.length; i += 4) shade[px[i] = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8]++;
    let sum = 0, below = 0, seen = 0, best = 0, cut = 0;
    for (let v = 0; v < 256; v++) sum += v * shade[v];
    for (let v = 0; v < 255; v++) {
      seen += shade[v];
      below += v * shade[v];
      if (!seen || seen === all) continue;
      const gap = seen * (all - seen) * (below / seen - (sum - below) / (all - seen)) ** 2;
      if (gap > best) { best = gap; cut = v; }
    }
    for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = px[i] > cut ? 255 : 0;
    return px;
  };
  const qrReader = failed => {
    if (globalThis.BarcodeDetector) {
      const detector = new BarcodeDetector({ formats: ['qr_code'] });
      return { read: async video => (await detector.detect(video))[0]?.rawValue || '', end() {} };
    }
    const worker = new Worker(QR_WORKER), canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    // an error after the first answer is one bad frame; before it, the worker never loaded
    let id = 0, heard = false, answer = () => {}, turn = 0;
    worker.onmessage = e => { heard = true; if (e.data?.id === id) answer(e.data.data || ''); };
    worker.onerror = () => { answer(''); if (!heard) failed(); };
    return {
      read: video => new Promise(done => {
        const width = video.videoWidth, height = video.videoHeight;
        if (!width || !height) return done('');
        const scale = Math.min(1, 640 / Math.max(width, height));
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        pen.drawImage(video, 0, 0, canvas.width, canvas.height);
        const frame = pen.getImageData(0, 0, canvas.width, canvas.height);
        if (turn++ % 2) inkOnly(frame.data);
        answer = done;
        worker.postMessage({ id: ++id, type: 'decode', data: frame });
      }),
      end: () => worker.terminate(),
    };
  };
  const ui = () => {
    if (dialog) return dialog;
    // A café on its own palette (custom properties on the html tag) gets its accent for the scan line and its dark ink
    // for the code's panel; the template keeps its gold and burgundy.
    const own = document.documentElement.style.getPropertyValue('--ink-dark').trim();
    const style = document.createElement('style');
    style.textContent = `.gc video{display:block;margin:12px auto 0;max-width:100%;border-radius:12px}.gc-cam{position:relative;margin:12px auto 0;width:fit-content;max-width:100%;border-radius:12px;overflow:hidden;outline:3px solid transparent;transition:outline-color .2s}.gc-cam video{margin:0}
.gc-cam::after{content:'';position:absolute;left:8%;right:8%;top:10%;height:2px;border-radius:2px;background:#f3d48a;box-shadow:0 0 12px 2px rgb(243 212 138/.75);animation:gc-scan 1.6s ease-in-out infinite alternate}@keyframes gc-scan{to{top:88%}}
.gc-cam.gc-ok{outline-color:#1f9d55}.gc-cam.gc-ok::after{content:'\\2713';inset:0;margin:auto;width:64px;height:64px;border-radius:50%;background:#1f9d55;box-shadow:none;color:#fff;font:700 34px/64px sans-serif;text-align:center;animation:gc-pop .25s ease-out}@keyframes gc-pop{from{transform:scale(.4);opacity:0}}
.gc .gc-ok[role=status]{color:#1f9d55;font-weight:600}@media (prefers-reduced-motion:reduce){.gc-cam::after{animation:none;top:50%}}.gc-qr{margin:12px auto 0;padding:14px;border-radius:18px;background:#3d0a1c;width:fit-content}.gc-qr canvas{display:block;border-radius:8px}`
      + (own ? `.gc-cam::after{background:var(--accent);box-shadow:0 0 12px 2px var(--accent)}.gc-qr{background:${own}}` : '');
    document.head.append(style);
    dialog = document.createElement('dialog');
    dialog.className = 'gc';
    dialog.addEventListener('close', () => { stop(); kept = null; });
    dialog.addEventListener('change', e => { ownPhone = e.target.value; showView(); });
    dialog.addEventListener('cancel', e => { e.preventDefault(); hide(); });
    dialog.addEventListener('click', e => {
      const act = e.target.closest('[data-gc]')?.dataset.gc;
      if (act === 'close') hide();
      if (act === 'keep') keep();
      if (act === 'scan') scanView();
      if (act === 'show') showView();
      if (act === 'gift') { window.SiteGiftLine.share(1); showView(); }
      // the friend's cart empties only on a second tap: the first asks (e2e Dec 15: one tap emptied it at once)
      const given = act === 'given' && e.target.closest('[data-gc]');
      if (given && !given.dataset.sure) { given.dataset.sure = 1; given.textContent = w.sure; }
      else if (given) { try { localStorage.removeItem(CART); } catch { /* storage is optional */ } window.Cart?.sync(); hide(); }
    });
    document.body.append(dialog);
    return dialog;
  };
  // Opens and closes like the item windows (owner, Dec 14), but light: the box alone grows out of the button that opened
  // it and shrinks back into it, one transform and its opacity on the compositor, on the item window's timing (--md-open,
  // --md-close, --md-ease in site.css); no measuring of parts. Opened from no button (a scanned address, a sent order),
  // it rises a little and fades in. None of it under reduced motion.
  let from = null, moving = null;
  const md = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  const ms = name => { const v = md(name, '0.38s'); return v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1e3; };
  const toward = el => {
    const b = el?.isConnected && el.getBoundingClientRect(), d = dialog.getBoundingClientRect();
    if (!b?.width || !d.width) return 'translateY(24px) scale(.94)';
    return `translate(${b.left + b.width / 2 - d.left - d.width / 2}px,${b.top + b.height / 2 - d.top - d.height / 2}px) scale(${Math.max(0.2, b.width / d.width)},${Math.max(0.08, b.height / d.height)})`;
  };
  // ends every motion on the box and its backdrop (a close holds its last frame until the window is shut)
  const settle = () => { moving = null; for (const a of dialog.getAnimations?.({ subtree: true }) || []) a.cancel(); };
  const still = () => !dialog.animate || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const show = by => {
    if (dialog.open && !moving?.closing) return Promise.resolve();
    const el = by || document.activeElement;
    if (!dialog.open) from = el && !dialog.contains(el) && el !== document.body ? el : null;
    settle();
    if (!dialog.open) dialog.showModal();
    if (still()) return Promise.resolve();
    const t = ms('--md-open'), ease = md('--md-ease', 'ease-out');
    moving = dialog.animate([{ transform: toward(from), opacity: 0, borderRadius: '14px' }, { transform: 'none', opacity: 1 }], { duration: t, easing: ease });
    try { dialog.animate({ opacity: [0, 1] }, { duration: t, pseudoElement: '::backdrop' }); } catch { /* the backdrop shows at once */ }
    return moving.finished.catch(() => {});
  };
  const hide = () => {
    if (!dialog.open || moving?.closing) return;
    if (still()) return dialog.close();
    const t = ms('--md-close'), ease = md('--md-ease', 'ease-out');
    settle();
    moving = dialog.animate([{ transform: 'none', opacity: 1 }, { transform: toward(from), opacity: 0, borderRadius: '14px' }], { duration: t, easing: ease, fill: 'forwards' });
    moving.closing = true;
    try { dialog.animate({ opacity: [1, 0] }, { duration: t, pseudoElement: '::backdrop', fill: 'forwards' }); } catch { /* the backdrop goes with the close */ }
    moving.finished.then(() => { dialog.close(); settle(); }, () => {});
  };
  const paint = (html, title = SiteCopy.t('Share cart with friends')) => { ui().innerHTML = `<p class="cart-heading">${esc(title)}</p>${html}<button type="button" data-gc="close">${esc(w.close)}</button>`; };
  const members = () => {
    const names = group().members.map(m => m.name || w.friend);
    return `<p class="pay-note" data-gc-members>${names.length ? `${esc(w.from)}: ${esc(names.join(', '))}` : ''}</p>`;
  };
  const way = (act, words, more) => `<button class="gc-way" type="button" data-gc="${esc(act)}">${esc(words)}<small>${esc(more)}</small></button>`;
  const menu = () => paint(`${members()}${way('scan', w.scan, w.scanS)}${way('show', w.send, w.sendS)}`);

  // NexTap's own QR drawing (the N mark in the middle and the swarm animation; the component settles without the swarm
  // under reduced motion), made for scanning (owner, Dec 13: pale gold on white was hard to scan): nearly the window's
  // width, on a dark burgundy panel, with deep burgundy-to-dark-gold modules on a cream square. The square stays light:
  // measured with two QR readers, light modules on burgundy read in almost no case, while dark on cream read best.
  // mountCode builds it hidden into its own panel; the caller puts the panel in the window and shows it.
  const INK = { angle: Math.PI / 4, stops: [[0, '#3d0a1c'], [0.5, '#5c3d0c'], [1, '#3d0a1c']] };
  // a file that sets `name`, by its hashed name when the page lists one, once; a dropped download is tried again on the next call
  const files = {};
  const load = (name, path) => (files[name] ||= globalThis[name] ? Promise.resolve() : new Promise((onload, onerror) => {
    document.head.append(Object.assign(document.createElement('script'), { src: JSON.parse(document.getElementById('nextap-asset-map')?.textContent || '{}')[path] || path, onload, onerror }));
  }).catch(e => { files[name] = 0; throw e; }));
  // what comes after a code was read: nothing waits for it, and without it the order and the stamps are the same
  const after = run => load('SiteGroupAfter', '/profile-assets/site/group-after.js').then(() => run(SiteGroupAfter)).catch(() => {});
  // Why it felt heavier than the Wi-Fi code (owner, Dec 14): the swarm draws every dot and repaints the whole canvas each
  // frame, and this code carries the page address and the items, so it has about 2.7 times the Wi-Fi code's dots (61
  // modules a side on the demo address against 37) on about 3.4 times its area (340 px against 185). So the flight now
  // plays at one canvas pixel per CSS pixel, the Wi-Fi code's pixel cost or less, and the moment it settles a sharp copy
  // (one still frame at up to 2x, no swarm) takes its place, so the code a camera reads stays crisp.
  const swarmAt = (canvas, ratio, options, size) => {
    const was = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    try { Object.defineProperty(window, 'devicePixelRatio', { value: ratio, configurable: true }); } catch { /* the screen's own ratio */ }
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    let qr;
    // On a café's own palette the modules run from its dark ink to its text ink: both pass 4.5:1 on cream, so the code
    // stays dark on light, the way it scans best.
    const css = document.documentElement.style, dark = css.getPropertyValue('--ink-dark').trim();
    const gradient = dark ? { angle: INK.angle, stops: [[0, dark], [0.5, css.getPropertyValue('--ink').trim()], [1, dark]] } : INK;
    try { qr = globalThis.GoldQrSwarm.mountGoldQrSwarm(canvas, { size, showLogo: true, paper: '#fffaf0', gradient, inkLogo: !!dark, labels: { label: 'QR' }, ...options }); }
    finally { try { was ? Object.defineProperty(window, 'devicePixelRatio', was) : delete window.devicePixelRatio; } catch { /* left as it is */ } }
    // the swarm sets the width attribute back after sizing for the ratio: sized again so the drawing shows whole
    canvas.width = canvas.height = Math.round(size * dpr);
    canvas.style.width = canvas.style.height = `${size}px`;
    return qr;
  };
  const mountCode = async value => {
    await load('GoldQrSwarm', '/profile-assets/site/assets/vendor/gold-qr-swarm.js');
    const holder = document.createElement('div'), canvas = document.createElement('canvas');
    holder.className = 'gc-qr';
    holder.append(canvas);
    const size = Math.max(220, Math.min(340, Math.floor(Math.min(window.innerWidth, 420) - 24 - 32 - 28)));
    const sharp = () => {
      const still = document.createElement('canvas');
      swarmAt(still, Math.min(2, window.devicePixelRatio || 1), { value, shown: true }, size).paintAt(1e9);
      qr.destroy?.();
      canvas.replaceWith(still);
    };
    const qr = swarmAt(canvas, 1, { value, shown: false, onSettled: () => requestAnimationFrame(sharp) }, size);
    return { holder, qr, shown: false };
  };
  // the code in the window's slot; its swarm plays once, a frame after the window shows, so opening the same code again
  // (here or from another button) shows it at once, settled
  const place = code => {
    dialog.querySelector('[data-gc-slot]')?.replaceWith(code.holder);
    if (!code.shown) { code.shown = true; requestAnimationFrame(() => code.qr.update({ shown: true })); }
  };
  const failed = () => dialog.querySelector('[data-gc-slot]')?.replaceWith(Object.assign(document.createElement('p'), { className: 'pay-note', textContent: w.many }));

  // The waiter's order codes drawn so far, by what they carry (owner, Dec 13: built ahead and kept): cart.js and
  // sent-order.js ask for one in idle time once an order is sent, the receipt and the waiting order's card share it, and
  // only a changed order draws a new one. The last 4 are kept; one that failed is drawn again on the next ask.
  const codes = new Map();
  const waiterCode = (body, show) => {
    // r: the café got this order and a staff phone rang, so the waiter page can say the cashier has it. Only a send's own
    // 202 answer keeps `unrung: false` with the order (cart.js): no answer, and `unrung: true`, leave no mark
    const id = body.idempotencyKey, r = [].concat(read(`nextap:sent:${slug}`)).some(o => o?.id === id && o.unrung === false) ? 1 : undefined;
    const plain = { i: id, t: body.tableNumber, n: body.customerName || '', p: body.phone || '', o: body.note || '', g: body.gift, m: body.own, f: body.friendGifts?.map(f => [f.code, f.own]),
      l: body.items.map(i => [i.name, i.quantity, i.options || []]), r }, key = JSON.stringify(plain);
    let code = codes.get(key);
    if (!code) {
      // a: the order's own minute (its send time when known, else now), so the waiter page prices time-based offers as
      // the guest's cart did, not at the scan's hour (Dec 15: a 10:30 breakfast offer was lost on a scan at 20:00);
      // kept out of the key, so the code drawn ahead is the one shown, not drawn again
      const value = { ...plain, a: Math.round((body.at || Date.now()) / 6e4) };
      // the mark never costs a code: one that only fits under 900 without it goes without
      codes.set(key, code = waiterPack(value).then(packed => (r && packed.length > 900 ? waiterPack({ ...value, r: undefined }) : packed)).then(packed => (packed.length > 900 ? null : mountCode(packed))));
      code.catch(() => codes.delete(key));
      if (codes.size > 4) codes.delete(codes.keys().next().value);
    }
    if (!show) return;
    paint(`<p class="pay-note">${esc(w.waiter)}</p><div data-gc-slot></div>`, w.order);
    code.then(c => (c ? place(c) : failed()), failed);
  };

  // --- an order shown as a code because its send failed (cart.js marks it `unsent`, with its receipt's lines) ---
  // A scan puts it in the café's order book without this phone hearing, so it is kept in 'nextap:code:<slug>' (the last 4,
  // a day at most) and the status route is asked on moments the page already has: opened or reloaded, back online, back on
  // the page, and before a Confirm (cart.js, so nothing the café has is sent again). Never on a timer, no write. Known there: what the code held leaves the cart, and the order
  // goes on as one this phone sent (cart.js SiteCartSent). Not known: nothing changes, and the same table and items keep
  // this id (SiteWaiterCode.id), so it is never a second order. The random id, held only by this phone and the café, is what
  // shows the order is this guest's, as for an order the phone sent.
  const slug = data?.publicPageSlug, CODES = `nextap:code:${slug}`;
  const OLD = 3 * HOUR, ASKS = 30;   // a code is taken for 3 hours (domain/order-code-age.ts); the "not here" answers one gets
  const unsent = () => [].concat(read(CODES) || []).filter(o => o?.body && Date.now() - o.at < 24 * HOUR);
  const keepUnsent = list => { if (list.length) write(CODES, list.slice(-4)); else try { localStorage.removeItem(CODES); } catch { /* storage is optional */ } };
  const forget = id => { if (read(CODES)) keepUnsent(unsent().filter(o => o.id !== id)); };
  // already a card on this phone (sent, confirmed or tapped "I got it"): its own files follow it
  const known = id => ['sent', 'made', 'got'].some(k => JSON.stringify(read(`nextap:${k}:${slug}`))?.includes(id));
  const codeId = sig => unsent().find(o => JSON.stringify([o.body.tableNumber, o.body.items]) === sig)?.id;
  const codeShown = body => {
    const { unsent: bill, idempotencyKey: id, ...sent } = body;
    if (slug && bill && !known(id)) keepUnsent([...unsent().filter(o => o.id !== id), { id, at: Date.now(), bill, body: { ...sent, friendGifts: undefined }, lines: read(CART)?.lines || [], n: 0 }]);
  };
  const same = lineKey;
  // the café has it: the coded lines leave the cart (what the guest added since stays), and SiteCartSent does the rest
  const cafeHas = o => {
    if (!unsent().some(k => k.id === o.id)) return;   // answered meanwhile, in this tab or another
    const owed = {}, took = [], left = [];
    for (const l of o.lines) owed[same(l)] = (owed[same(l)] || 0) + l.quantity;
    for (const l of read(CART)?.lines || []) {
      const key = same(l), n = Math.min(l.quantity, owed[key] || 0);
      if (n) { owed[key] -= n; took.push({ ...l, quantity: n }); }
      if (l.quantity > n) left.push({ ...l, quantity: l.quantity - n });
    }
    const put = lines => { write(CART, { updatedAt: Date.now(), lines }); window.Cart?.sync(); };
    forget(o.id);
    put(took);
    window.SiteCartSent(o.id, o.body, o.bill);
    if (left.length) put(left);
    return true;
  };
  // one run at a time; true when an order was handed over
  const sweep = async () => {
    let handed;
    keepUnsent(unsent());   // the day-old ones go
    try {
      for (const o of unsent()) {
        if (known(o.id)) { forget(o.id); continue; }
        if (o.n >= ASKS) continue;
        // given up after 6 s: a Confirm waits for this
        const r = await fetch(`/api/pager/${encodeURIComponent(slug)}/status`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId: o.id }), signal: AbortSignal.timeout?.(6e3) });
        if (r.ok && (await r.json()).state) handed = cafeHas(o) || handed;
        // not there: once no waiter can take the code any more, that is the last word
        else if (r.status === 404) keepUnsent(unsent().flatMap(k => (k.id !== o.id ? k : Date.now() - k.at > OLD ? [] : { ...k, n: k.n + 1 })));
      }
    } catch { /* no network: the next moment asks */ }
    return handed;
  };
  let askedAt = 0, asking;
  const ask = now => {
    if (!asking && read(CODES) && (now || Date.now() - askedAt >= 15e3)) { askedAt = Date.now(); asking = sweep().finally(() => { asking = null; }); }
    return asking;
  };
  if (slug) {
    const back = () => { if (document.visibilityState === 'visible') ask(); };
    document.addEventListener('visibilitychange', back);
    addEventListener('pageshow', back);
    addEventListener('online', () => setTimeout(ask, 2e3, true));   // a moment for the network to be usable
    ask(true);
  }

  // This phone's own code, built ahead (owner, Dec 13: opening it felt slow): while the cart shows "Ordering with
  // friends?", idle time after each cart change builds the code and its drawing, and keeps them. Opening the window puts
  // the kept drawing in at once; only a changed cart, name or number builds a new one (or one older than 2 hours, as a
  // code is taken for 3). Nothing leaves the phone.
  let mine = null;
  // Made once on this phone: the id is the start of a hash of the rest, so whoever reads it off a code does not have the rest. A
  // browser with no hash to offer still has an id and its codes; it only never hears of a stamp.
  const named = async () => {
    if (me?.[9]) return;
    const own = crypto.getRandomValues(new Uint8Array(16)), id = new Uint8Array(await crypto.subtle?.digest('SHA-256', own));
    write('nextap:friend', me = [...id, ...own].map(hex).join(''));
  };
  // the number that goes with the items, so whoever orders can call about a change (owner, Dec 29): the cart's own, or as set in the window
  let ownPhone;
  const ownCode = () => {
    const lines = order.fromStored(read(CART), Date.now()) || [];
    const name = (field('cart-name') || guest.name || '').trim().slice(0, 40), phone = phoneOf(ownPhone ?? (field('cart-phone') || guest.phone));
    const share = window.SiteGiftLine?.share, key = JSON.stringify([lines.map(l => [l.productId, l.qty, l.options]), name, phone, share?.().code]);
    if (mine?.key === key && Date.now() - mine.at < 2 * HOUR) return mine;
    const friend = me.slice(0, 8);
    // an item the menu no longer has makes no code, rather than one that silently leaves it out
    const menu = catalog(), packed = lines.map(l => toCode(l, menu)), at = Date.now();
    let value = '', full;
    const whole = packed.every(Boolean), link = g => (value = `${here()}${location.search}#gc=${encode({ f: friend, t: Math.floor(at / 1e3), n: name, p: phone, l: packed, g })}`).length > 480;
    // no room for the gift beside the items: they go without it, and the window says so
    if (whole && (full = link(share?.().code)) && link()) value = '';
    mine = { key, id: friend + Math.floor(at / 1e3) * 1e3, phone, at, empty: !lines.length, gone: !whole, full, value };
    if (!mine.empty && mine.value) mine.code = mountCode(mine.value);
    return mine;
  };
  // this phone waits to hear of its own stamp and says so in this window; its next code is a new one
  const waitStamp = id => after(({ wait }) => wait(id, me, () => { mine = null; }));
  const showView = async () => {
    await named();
    const code = ownCode();
    if (code.empty) return paint(`<p class="pay-note">${esc(w.empty)}</p>`);
    if (!code.value) return paint(`<p class="pay-note">${esc(code.gone ? w.gone : w.many)}</p>`);
    paint(`<p class="pay-note">${esc(w.show)}</p><div data-gc-slot></div><label class="pay-note">${esc(stamps && !code.phone ? w.stamp : w.num)}<input class="cart-input" type="tel" autocomplete="tel" maxlength="20" placeholder="01x xxxx xxxx" value="${esc(code.phone)}"></label><button class="gc-main" type="button" data-gc="given">${esc(w.given)}</button>`);
    window.SiteGiftLine?.share(0, code.full, dialog.querySelector('[data-gc-slot]'));
    code.code.then(place, failed);
    // on screen long enough to be scanned, from a guest who gets a stamp of their own: this phone waits to hear of it
    if (stamps && code.phone) setTimeout(() => { if (dialog.open && dialog.querySelector('[data-gc="given"]')) waitStamp(code.id); }, 3e3);
  };

  // an added code: its items' photos fly to the cart tab (group-after.js, asked for as the camera opens)
  const landed = from => after(({ fly }) => {
    const menu = catalog();
    fly(from, dialog, flew.slice(0, 4).map(id => menu.find(p => p.id === id)?.photo));
  });

  const status = text => { const el = dialog?.querySelector('[role="status"]'); if (el) el.textContent = text; };
  const scanView = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !(globalThis.BarcodeDetector || globalThis.Worker)) return paint(`${members()}<p class="pay-note">${esc(w.noScan)}</p>`);
    // the window opens clean (owner, Dec 13: the friends line from an earlier scan read as if this one had worked); a
    // gold line sweeps the picture while it looks, and an added code turns it green with a tick for a moment
    paint(`<p class="pay-note" role="status">${esc(w.camera)}</p><div class="gc-cam"><video playsinline muted></video></div><p class="pay-note" data-gc-members></p>`);
    after(() => {});
    const video = dialog.querySelector('video'), cam = dialog.querySelector('.gc-cam');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      video.srcObject = stream;
      await video.play();
    } catch { stop(); return paint(`<p class="pay-note">${esc(w.noScan)}</p>`); }
    const noScan = () => { stop(); paint(`<p class="pay-note">${esc(w.noScan)}</p>${members()}`); };
    reader = qrReader(noScan);
    let last = '';
    const tick = async () => {
      if (!stream) return;
      try {
        const raw = await reader.read(video);
        if (!stream) return;
        if (raw && raw !== last) {
          last = raw;
          const [where, packed] = raw.split('#gc=');
          status(where.split('?')[0] === here() && packed ? await merge(packed) : (good = false, w.other));
          dialog.querySelector('[role="status"]')?.classList.toggle('gc-ok', good);
          if (good) {
            cam.classList.add('gc-ok');
            landed(cam);
            setTimeout(() => cam.classList.remove('gc-ok'), 1600);
          }
          offer();
          dialog.querySelector('[data-gc-members]').outerHTML = members();
        }
      } catch { /* a frame the reader could not read */ }
      timer = setTimeout(tick, 200);
    };
    tick();
  };

  const open = () => { menu(); show(document.querySelector('.cart-group')); };
  // a friend's code opened this page: its items join the cart, the address loses the code, and the cart opens
  const fromAddress = async () => {
    const packed = location.hash.split('#gc=')[1];
    if (!packed) return;
    history.replaceState(null, '', here() + location.search);
    const note = await merge(packed);
    document.querySelector('.tab[data-index="2"]')?.click();
    paint(`<p class="pay-note${good ? ' gc-ok' : ''}" role="status">${esc(note)}</p>${members()}`);
    offer();
    await show(null);
    if (good) landed(dialog.querySelector('[role="status"]'));
  };
  // another tab of this browser added a friend: this cart reads it again
  window.addEventListener('storage', e => { if (e.key === CART) window.Cart?.sync(); });

  const stamped = () => stamps ? group().members.filter(m => m.phone).slice(0, MAX_MEMBERS) : [];
  globalThis.SiteGroupCart = Object.freeze({
    // the order's group members: friends who gave a number, sent only when the owner chose to stamp them (Job 7: a page
    // without group stamps sent the friends' numbers for nothing)
    body: () => {
      const list = stamped().map(m => ({ phone: m.phone, ...(m.name ? { name: m.name } : {}) }));
      return list.length ? { members: list } : {};
    },
    // the order's header with the id of the code each of them showed, in the same order ('-' for one kept by an older page):
    // the server tells a friend's own phone when that friend's stamp is given. Apart from the body, which refuses new fields
    get codes() { const list = stamped().map(m => m.c || '-'); return list.length ? { 'x-nextap-friends': list.join() } : {}; },
    // an order went: the friends it carried are done with, and it is no longer an unsent code
    done: id => { forget(id); try { localStorage.removeItem(GROUP); } catch { /* storage is optional */ } },
  });
  if (group().wait) waitStamp();   // a code shown before the page was closed or reloaded
  // SiteWaiterCode(body) opens the window with the order's code; SiteWaiterCode(body, 'ready') only draws it ahead
  globalThis.SiteWaiterCode = Object.assign((body, ready) => {
    if (!esc || !body?.idempotencyKey || !Array.isArray(body.items)) return;
    // over 40 lines (the order route's limit) no code is drawn, as a waiter's screen would read only 40 of them (Job 8
    // item 4); opened, the window says why with the cart's own 40-item line
    if (body.items.length > 40) {
      if (!ready) { ui(); paint(`<p class="pay-note">${esc(SiteCopy.t('An order can have up to 40 different items. Remove some and send them as a second order.'))}</p>`, w.order); show(); }
      return;
    }
    // ahead: the window itself is built too (its style is added now, not on the tap, so the tap restyles no page)
    if (ready) return (globalThis.requestIdleCallback || setTimeout)(() => { ui(); waiterCode(body); });
    codeShown(body);
    ui();
    waiterCode(body, true);
    show();
  }, { ahead: true, id: codeId, ask: () => ask(true) });
  // SiteGroup(true) opens the window, SiteGroup('ready') builds this phone's code ahead, SiteGroup() reads a code in the address
  const ready = async () => { try { await named(); ownCode().code?.catch(() => { mine = null; }); } catch { mine = null; } };
  globalThis.SiteGroup = Object.assign(show => (pageId && esc && order ? (show === 'ready' ? ready() : show ? open() : fromAddress()) : undefined), { apply, encode, decode, toCode: l => toCode(l), fromCode: c => fromCode(c), inkOnly, merge });
})();

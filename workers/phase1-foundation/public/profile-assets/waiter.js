/* global BarcodeDetector, Blob, createImageBitmap, DecompressionStream, Response, TextDecoder, Worker, atob, clearTimeout, document, localStorage, navigator, requestAnimationFrame, setTimeout, window, SiteWaiterHelp */
/* The waiter scan page (/b/<slug>/waiter, tier 2 and up; rendered by src/profile-ui/site/waiter-page.ts). Loads only there,
   never on a guest page. A waiter scans the order code a guest's cart shows for a table order (group-cart.js waiterCode:
   "NXO2:" + base45 of deflate-raw JSON, or "NXO1:" + base64url, 'z' deflated or 'j' plain; the JSON is
   { i: order id, t: table, n: name, p: number, o: note, l: [[item name, quantity, ["Group: Choice", ...]], ...],
   a: the order's minute, ms / 60000; a code with none, older than 3 hours or from the future is refused }).
   Time-based offers are priced at that minute, as the guest's cart did, not at the scan (Dec 15).
   The order is priced on this phone from the live page's own menu (the embedded site data, mapped by catalog-data.js)
   with the cart's own offers and charges (cart-order.js SiteCartOrder.amounts, dine-in), so the code never carries a
   price. Today's orders, and open ones from the last 12 hours, stay on this phone only (localStorage, one list per page; open on top, done below, the same order
   id once). Hand-off to the cashier: the same code shown again as a QR (the cashier scans it on this page, or with the
   owner app's order scan), or the order as a WhatsApp message to the cashier's number, kept on this phone.
   The camera reader is the group cart's: BarcodeDetector, else the QR reader worker on a frame cut to 640 px.
   With no camera, a pasted code or a photo of the code (read at up to 1600 px) goes through the same checks (Dec 15).
   This page sends nothing to the server, so its totals come from the menu loaded with it and can be stale after a price
   change or a sold-out mark (Job 8). The priced checkpoint is the cashier's scan of the code (routes/owner-counter.ts
   POST counter/orders/scan): the server prices it from the published menu, shows the cashier its prices and flags before
   Send, and staff get the server's total. A code over 40 lines is refused with its count, never cut (Job 8 item 4).
   Help is waiter-help.js, fetched only when the waiter taps the header's Help button. */
(() => {
  const ar = document.documentElement.lang === 'ar';
  const W = ar ? {
    camera: 'وجّه الكاميرا إلى كود الطلب.', noCamera: 'لا يمكن فتح الكاميرا هنا. اسمح بالكاميرا لهذه الصفحة وحاول مرة أخرى.',
    old: 'كود الطلب هذا قديم (أكثر من 3 ساعات)، فلم يُضف. اطلب من الضيف أن يطلب مرة أخرى.',
    ahead: 'وقت كود الطلب متقدم عن ساعة هذا الهاتف، فلم يُضف. راجع التاريخ والوقت على هاتف الضيف وعلى هذا الهاتف.',
    noTime: 'كود الطلب هذا لا يحمل وقتًا، فلم يُضف. اطلب من الضيف أن يعيد تحميل الصفحة ويطلب مرة أخرى.',
    notMenu: 'في هذا الطلب أصناف غير موجودة في المنيو، فلم يُضف.',
    tooMany: 'في هذا الكود {n} صنفًا، ويمكن إرسال 40 فقط. اطلب من الضيف أن يرسل طلبًا ثانيًا.',
    notCode: 'هذا ليس كود طلب.', added: 'أُضيف الطلب.', already: 'هذا الطلب موجود في قائمتك.', close: 'إغلاق',
    table: 'طاولة {t}', done: 'تم', reopen: 'إعادة فتح', show: 'اعرضه على الكاشير', whatsapp: 'واتساب للكاشير',
    showText: 'دع الكاشير يمسح هذا الكود من نفس الصفحة.', missing: 'بعض الأصناف غير موجودة في المنيو الآن، فالإجمالي غير مكتمل.',
    soldOut: 'نفد', soldNote: 'بعض الأصناف نفدت الآن، وهي خارج الإجمالي. راجع الضيف.',
    items: 'الأصناف', service: 'الخدمة', tax: 'الضريبة', total: 'الإجمالي', empty: 'لا توجد طلبات اليوم بعد.',
    cashier: 'رقم واتساب الكاشير', save: 'حفظ', change: 'تغيير رقم الكاشير', badNumber: 'اكتب رقمًا صحيحًا.',
    note: 'ملاحظة', order: 'طلب طاولة {t}', name: 'الاسم', phone: 'الرقم', offer: 'عرض',
    paste: 'أو الصق نص الكود (من تطبيق الكاميرا مثلًا)', add: 'إضافة الطلب', photo: 'التقط صورة للكود',
    help: 'مساعدة', noHelp: 'المساعدة ما فتحتش. راجع النت وحاول تاني.',
  } : {
    camera: 'Point the camera at the order code.', noCamera: 'The camera cannot open here. Allow the camera for this page and try again.',
    old: 'This order code is more than 3 hours old, so it was not added. Ask the guest to order again.',
    ahead: "This order code's time is ahead of this phone's clock, so it was not added. Check the date and time on the guest's phone and on this one.",
    noTime: 'This order code has no time in it, so it was not added. Ask the guest to reload the page and order again.',
    notMenu: 'This order has items that are not on the menu, so it was not added.',
    tooMany: 'This code has {n} items; only 40 can be sent. Ask the guest to send a second order.',
    notCode: 'This is not an order code.', added: 'Order added.', already: 'This order is already in your list.', close: 'Close',
    table: 'Table {t}', done: 'Done', reopen: 'Reopen', show: 'Show to cashier', whatsapp: 'WhatsApp cashier',
    showText: 'Let the cashier scan this code on this same page.', missing: 'Some items are not on the menu now, so the total is incomplete.',
    soldOut: 'Sold out', soldNote: 'Some items are sold out now, so they are left out of the total. Check with the guest.',
    items: 'Items', service: 'Service', tax: 'Tax', total: 'Total', empty: 'No orders yet today.',
    cashier: "Cashier's WhatsApp number", save: 'Save', change: 'Change cashier number', badNumber: 'Type a valid number.',
    note: 'Note', order: 'Table {t} order', name: 'Name', phone: 'Number', offer: 'Offer',
    paste: "Or paste the code's text (from the phone's camera app, for example)", add: 'Add order', photo: 'Take a photo of the code',
    help: 'Help', noHelp: 'Help did not open. Check the connection and try again.',
  };
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fill = (text, t) => text.replace('{t}', t);
  const raw = globalThis.__nextapSiteData ??= JSON.parse(document.getElementById('nextap-site-data').textContent);
  const order = globalThis.SiteCartOrder;
  const currency = raw.currency || '';
  const money = (minor) => `${(minor / 100).toFixed(2)} ${currency}`;
  const words = order ? order.words(ar ? 'ar' : 'en') : {};
  const slug = document.body.dataset.slug || '';
  const LIST = `nextap:waiter:${slug}`, CASHIER = 'nextap:waiter:cashier';
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ } };

  // ---- the code ----
  const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  const fromB45 = (text) => {
    const out = [];
    for (let i = 0; i < text.length; i += 3) {
      const part = [...text.slice(i, i + 3)].map((c) => B45.indexOf(c));
      if (part.length < 2 || part.includes(-1)) return null;
      const n = part[0] + part[1] * 45 + (part[2] ?? 0) * 2025;
      if (part.length === 3 ? n > 0xffff : n > 0xff) return null;
      if (part.length === 3) out.push(n >> 8, n & 255); else out.push(n);
    }
    return Uint8Array.from(out);
  };
  const inflate = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  // cut by letters, as the guest page does, so a cut never splits an emoji or other two-part letter
  const str = (value, max) => (typeof value === 'string' ? [...value.trim()].slice(0, max).join('') : '');
  // the order in a code, or null; the same checks as the owner app's order scan (apps/owner/screens/counter/order-code-scan.tsx)
  const decode = async (code) => {
    if (!/^NXO[12]:/.test(code) || code.length > 1200) return null;
    try {
      const packed = code.slice(5);
      let plain;
      if (code.startsWith('NXO2:')) {
        const bytes = fromB45(packed);
        if (!bytes) return null;
        plain = await inflate(bytes);
      } else {
        const bytes = Uint8Array.from(atob(packed.slice(1).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
        plain = packed[0] === 'z' ? await inflate(bytes) : bytes;
      }
      const value = JSON.parse(new TextDecoder().decode(plain));
      if (Array.isArray(value.l) && value.l.length > 40) return { refused: W.tooMany.replace('{n}', value.l.length) };
      const l = Array.isArray(value.l) ? value.l.map((line) => {
        const [name, qty, options] = Array.isArray(line) ? line : [];
        return [str(name, 80), Number(qty), Array.isArray(options) ? options.slice(0, 8).map((o) => str(o, 60)).filter(Boolean) : []];
      }) : [];
      const i = str(value.i, 36).toLowerCase(), t = str(value.t, 12);   // one order id however its letters are cased (job 7 item 9)
      if (!/^[0-9a-fA-F-]{36}$/.test(i) || !t || !l.length || l.some(([name, qty]) => !name || !Number.isInteger(qty) || qty < 1 || qty > 99)) return null;
      // the order's minute: a code with no time, older than 3 hours or more than 15 minutes ahead of this phone's clock is
      // refused, each with its own line (owner, Dec 15: a time limit in place of signing; src/domain/order-code-age.ts has
      // the same numbers; job 7: a guest phone a day off read as "more than 3 hours old")
      const ot = Number(value.a) * 6e4, age = Date.now() - ot;
      if (!(age <= 108e5 && age >= -9e5)) return { refused: age < -9e5 ? W.ahead : age > 108e5 ? W.old : W.noTime };
      return { i, t, n: str(value.n, 40), p: str(value.p, 40), o: str(value.o, 100), l, code, ot };
    } catch { return null; }
  };

  // ---- pricing from this page's menu ----
  let menu = null;
  // an item's names in both languages: a guest on the Arabic page sends the Arabic name to an English waiter page
  const titles = new Map((raw.catalog?.products || []).map((p) => [p.id, Object.values(p.title || {}).map((v) => String(v).trim())]));
  const catalog = () => {
    if (menu) return menu;
    try {
      const { PRODUCTS = [], OFFERS = [] } = globalThis.SiteCatalogData.embedded();
      return (menu = [...PRODUCTS.map((p) => ({ id: p.id, names: [p.name, ...(titles.get(p.id) || [])], price: Math.round(p.price * 100), options: p.options || [], soldOut: !!p.soldOut })),
        ...OFFERS.map((o) => ({ id: o.cartProductId, names: [o.title], price: o.priceMinor, options: o.options || [] }))]);
    } catch { return (menu = []); }
  };
  // A name or option as the code carries it, cut by letters as the guest's cart cuts it (site/pager-request.js: names 80,
  // options 60), so a long menu name is matched cut the same way (job 7 item 8: a name past the cut never matched and the
  // whole code was refused). A guest page from before Job 8 item 5 cut names at 60, so a name also matches cut there.
  const asSent = (value, max) => str(String(value ?? ''), max);
  const displayItemName = (name, item) => {
    if (!item.names.some((value) => [...String(value).trim()].length > 80 && asSent(value, 80) === name)) return name;
    const letters = [...name];
    const room = letters.slice(0, 79);
    let space = /\s/.test(letters[room.length] || '') ? room.length : room.length - 1;
    while (space > 0 && !/\s/.test(letters[space])) space--;
    return `${(space > 0 ? room.slice(0, space) : room).join('').replace(/[\s,;:]+$/, '')}…`;
  };
  // one line: the item by its name, each "Group: Choice" by its group and choice names (or their other-language names)
  const priceLine = ([name, qty, options]) => {
    const item = catalog().find((m) => m.names.some((n) => asSent(n, 80) === name || asSent(n, 60) === name));
    if (!item) return { name, qty, options, missing: true };
    let price = item.price, out = item.soldOut;
    for (const option of options) {
      let choice = null;
      for (const g of item.options) {
        choice = g.choices.find((c) => [g.label, g.alt].some((gl) => gl && [c.label, c.alt].some((cl) => cl && asSent(`${gl}: ${cl}`, 60) === option)));
        if (choice) break;
      }
      if (!choice) return { name, qty, options, missing: true };
      price += Math.round((choice.price || 0) * 100);
      out ||= !!choice.soldOut;
    }
    // the item or a choice sold out now (the live page's flag): kept on the card with a warning, left out of the total (job 7 item 5)
    return { name: displayItemName(name, item), qty, options, productId: item.id, priceMinor: price, ...(out ? { soldOut: true } : {}) };
  };
  // The order's time on the café's clock (charges.tz), as the guest's cart checked its offers (cart.js cafeNow)
  const cafeTime = (ms, tz) => {
    try { const d = new Date(new Date(ms).toLocaleString('sv', { timeZone: tz, hourCycle: 'h23' }).replace(' ', 'T')); if (+d) return d; } catch { /* an unknown zone: the phone's clock */ }
    return new Date(ms);
  };
  const priced = (entry) => {
    const lines = entry.l.map(priceLine);
    const known = lines.filter((line) => !line.missing && !line.soldOut);
    const charges = raw.settings?.charges || null;
    let sums = null;
    if (order && known.length) {
      const computed = order.amounts(known.map((line) => ({ productId: line.productId, priceMinor: line.priceMinor, qty: line.qty })), charges, 'dine_in', cafeTime(entry.ot || entry.at, charges?.tz));
      sums = { rows: order.chargeRows(charges, 'dine_in', computed), total: computed.totalMinor };
    }
    return { lines, sums, missing: lines.some((line) => line.missing), soldOut: lines.some((line) => line.soldOut) };
  };

  // ---- the list ----
  // today's orders, and an order still open from the last 12 hours, so a table that ordered before midnight stays on the
  // list until it is marked done (job 7 item 10)
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  let orders = (read(LIST) || []).filter((entry) => entry && typeof entry.code === 'string' && (entry.at >= today() || (!entry.done && entry.at >= Date.now() - 432e5)));
  const save = () => write(LIST, orders.slice(-200));
  const status = document.querySelector('[data-w-status]');
  const say = (text) => { status.textContent = text; };

  const card = (entry) => {
    const { lines, sums, missing, soldOut } = priced(entry);
    const time = new Date(entry.ot || entry.at).toLocaleTimeString(ar ? 'ar-EG' : [], { hour: 'numeric', minute: '2-digit' });
    const who = [entry.n, entry.p].filter(Boolean).join(' · ');
    const rows = sums ? [
      ...sums.rows.deals.map((deal) => [order.dealLabel(deal, words), `-${money(deal.minor)}`]),
      sums.rows.service && [`${W.service}${sums.rows.service.percent ? ` (${sums.rows.service.percent}%)` : ''}`, money(sums.rows.service.minor)],
      sums.rows.tax && [`${W.tax} (${sums.rows.tax.percent}%)`, money(sums.rows.tax.minor)],
    ].filter(Boolean) : [];
    return `<article class="order${entry.done ? ' is-done' : ''}" data-id="${esc(entry.i)}">
<div class="top"><span>${esc(fill(W.table, entry.t))}</span><span>${esc(time)}</span></div>
${who ? `<p class="who">${esc(who)}</p>` : ''}${entry.o ? `<p class="note">${esc(W.note)}: ${esc(entry.o)}</p>` : ''}
<ul class="lines">${lines.map((line) => `<li><span>${esc(line.name)} × ${line.qty}${line.options.length ? `<small>${esc(line.options.join(' · '))}</small>` : ''}</span><span>${line.missing ? '—' : line.soldOut ? esc(W.soldOut) : esc(money(line.priceMinor * line.qty))}</span></li>`).join('')}</ul>
${rows.map(([label, value]) => `<div class="sum"><span>${esc(label)}</span><span>${esc(value)}</span></div>`).join('')}
${sums ? `<div class="total"><span>${esc(W.total)}</span><span>${esc(money(sums.total))}</span></div>` : ''}
${missing ? `<p class="miss">${esc(W.missing)}</p>` : ''}${soldOut ? `<p class="miss">${esc(W.soldNote)}</p>` : ''}
<div class="acts"><button type="button" data-w="toggle">${esc(entry.done ? W.reopen : W.done)}</button><button type="button" data-w="show">${esc(W.show)}</button>
<button class="wide" type="button" data-w="whatsapp">${esc(W.whatsapp)}</button></div></article>`;
  };
  const paint = () => {
    const sorted = [...orders].sort((a, b) => b.at - a.at);
    const open = sorted.filter((entry) => !entry.done), done = sorted.filter((entry) => entry.done);
    document.querySelector('[data-w-list="open"]').innerHTML = open.length ? open.map(card).join('') : `<p class="empty">${esc(W.empty)}</p>`;
    document.querySelector('[data-w-list="done"]').innerHTML = done.map(card).join('');
  };
  const add = (entry) => {
    if (orders.some((known) => known.i === entry.i)) return W.already;
    orders.push({ ...entry, at: Date.now(), done: false });
    save();
    paint();
    return W.added;
  };
  // a scanned text: the order added (or already there) and the line to say, or null when it is not an order code; an old
  // code, or one with an item or choice this menu does not have, is refused (owner, Dec 15)
  const take = async (text) => {
    const entry = await decode(text);
    if (!entry) return null;
    if (entry.refused) return entry.refused;
    if (!orders.some((known) => known.i === entry.i) && priced(entry).missing) return W.notMenu;
    return add(entry);
  };
  // pasted text: a copy can carry line breaks or spaces at its ends; a code can itself end in a space (base45), so the
  // text is read as it is first, then without its end spaces
  const paste = async (text) => {
    const code = String(text).replace(/[\r\n]/g, '').trimStart();
    return (await take(code)) ?? (code === code.trimEnd() ? null : take(code.trimEnd()));
  };
  globalThis.SiteWaiterPage = Object.freeze({ take, paste });

  // ---- the window: scanner, the code for the cashier, the cashier's number ----
  const dialog = document.querySelector('[data-w-dialog]');
  let stream = null, timer = 0, reader = null, qr = null;
  const stop = () => { clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); stream = null; reader?.end(); reader = null; qr?.destroy?.(); qr = null; };
  dialog.addEventListener('close', stop);
  const open = (html) => { stop(); dialog.innerHTML = `${html}<button type="button" data-w="close">${esc(W.close)}</button>`; if (!dialog.open) dialog.showModal(); };

  const QR_WORKER = '/profile-assets/site/assets/vendor/qr-reader-worker.js';
  // max: the frame's longest side for the QR reader worker (a photo needs more pixels than a live frame)
  const qrReader = (failed, max = 640) => {
    if (globalThis.BarcodeDetector) {
      const detector = new BarcodeDetector({ formats: ['qr_code'] });
      return { read: async (video) => (await detector.detect(video))[0]?.rawValue || '', end() {} };
    }
    const worker = new Worker(QR_WORKER), canvas = document.createElement('canvas');
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    let id = 0, heard = false, answer = () => {};
    worker.onmessage = (e) => { heard = true; if (e.data?.id === id) answer(e.data.data || ''); };
    worker.onerror = () => { answer(''); if (!heard) failed(); };
    return {
      read: (video) => new Promise((done) => {
        const width = video.videoWidth || video.width, height = video.videoHeight || video.height;
        if (!width || !height) return done('');
        const scale = Math.min(1, max / Math.max(width, height));
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        pen.drawImage(video, 0, 0, canvas.width, canvas.height);
        answer = done;
        worker.postMessage({ id: ++id, type: 'decode', data: pen.getImageData(0, 0, canvas.width, canvas.height) });
      }),
      end: () => worker.terminate(),
    };
  };
  // When the live camera fails or can't read the code (owner, Dec 15): paste the code's text, or take a photo with the
  // phone's own camera app. Both go through take(), so the same 3-hour limit and menu checks apply.
  const other = `<label>${esc(W.paste)}<textarea rows="3" autocomplete="off" spellcheck="false" data-w-code></textarea></label>`
    + `<button type="button" data-w="typed">${esc(W.add)}</button><label class="btn">${esc(W.photo)}<input type="file" accept="image/*" capture="environment" hidden data-w-photo></label>`;
  const result = (note) => { if (note) { dialog.close(); say(note); } else dialog.querySelector('[data-w-say]').textContent = W.notCode; };
  const photo = async (file) => {
    const one = qrReader(() => {}, 1600);
    try { result(await take(await one.read(await createImageBitmap(file)))); } catch { result(null); } finally { one.end(); }
  };
  const scan = async () => {
    // A camera refused or failing after the window opened only takes the picture away: the box keeps what was typed, and the cursor.
    const noCamera = () => {
      const view = dialog.querySelector('video');
      if (!view) return open(`<p role="status" data-w-say>${esc(W.noCamera)}</p>${other}`);
      stop();
      view.remove();
      dialog.querySelector('[data-w-say]').textContent = W.noCamera;
    };
    if (!navigator.mediaDevices?.getUserMedia || !(globalThis.BarcodeDetector || globalThis.Worker)) return noCamera();
    open(`<p role="status" data-w-say>${esc(W.camera)}</p><video playsinline muted></video>${other}`);
    const video = dialog.querySelector('video');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      video.srcObject = stream;
      await video.play();
    } catch { return noCamera(); }
    reader = qrReader(noCamera);
    let last = '';
    const tick = async () => {
      if (!stream) return;
      try {
        const text = await reader.read(video);
        if (!stream) return;
        if (text && text !== last) {
          last = text;
          const note = await take(text);
          if (!note) dialog.querySelector('[data-w-say]').textContent = W.notCode;
          else { dialog.close(); say(note); return; }
        }
      } catch { /* a frame the reader could not read */ }
      timer = setTimeout(tick, 200);
    };
    tick();
  };
  const showCode = (entry) => {
    open(`<p>${esc(fill(W.table, entry.t))}</p><div class="qr"><canvas></canvas></div><p class="small">${esc(W.showText)}</p>`);
    const swarm = globalThis.GoldQrSwarm, canvas = dialog.querySelector('canvas');
    const size = Math.max(220, Math.min(320, window.innerWidth - 80));
    // a café on its own colours draws the code in them (data-qr, dark on white); the template keeps NexTap's gold
    const ink = document.body.dataset.qr?.split(',');
    if (swarm) { qr = swarm.mountGoldQrSwarm(canvas, { value: entry.code, size, showLogo: true, shown: false, paper: '#ffffff', ...(ink && { gradient: { angle: Math.PI / 4, stops: ink.map((c, i) => [i / (ink.length - 1), c]) }, inkLogo: true }) }); requestAnimationFrame(() => qr?.update({ shown: true })); }
  };
  // a cashier number as WhatsApp takes it: digits with the country code (a local 0 number on an EGP page gets Egypt's 20)
  const waNumber = (text) => {
    let digits = String(text || '').replace(/\D/g, '').replace(/^00/, '');
    if (/^0\d{9,10}$/.test(digits) && (raw.currencyCode || 'EGP') === 'EGP') digits = `2${digits}`;
    return /^\d{8,15}$/.test(digits) ? digits : '';
  };
  const askCashier = (then) => {
    open(`<label>${esc(W.cashier)}<input type="tel" inputmode="tel" autocomplete="off" value="${esc(read(CASHIER) || '')}"></label><p class="miss" hidden data-w-bad>${esc(W.badNumber)}</p><button class="main" type="button" data-w="save">${esc(W.save)}</button>`);
    dialog.querySelector('[data-w="save"]').onclick = () => {
      const number = waNumber(dialog.querySelector('input').value);
      if (!number) { dialog.querySelector('[data-w-bad]').hidden = false; return; }
      write(CASHIER, number);
      dialog.close();
      then?.();
    };
  };
  const whatsapp = (entry) => {
    const number = read(CASHIER);
    if (!number) return askCashier(() => whatsapp(entry));
    const { lines, sums } = priced(entry);
    const text = [fill(W.order, entry.t), entry.n && `${W.name}: ${entry.n}`, entry.p && `${W.phone}: ${entry.p}`, entry.o && `${W.note}: ${entry.o}`,
      ...lines.map((line) => `• ${line.name} × ${line.qty}${line.options.length ? ` (${line.options.join(', ')})` : ''}${line.missing ? '' : ` — ${line.soldOut ? W.soldOut : money(line.priceMinor * line.qty)}`}`),
      ...(sums ? sums.rows.deals.map((deal) => `${order.dealLabel(deal, words)}: -${money(deal.minor)}`) : []),
      sums && `${W.total}: ${money(sums.total)}`].filter(Boolean).join('\n');
    window.open(globalThis.profileCartRouting.whatsappHandoffUrl(`https://wa.me/${number}`, text), '_blank', 'noopener');
  };

  // ---- Help ----
  let helpLoading = false;
  const help = (button) => {
    if (globalThis.SiteWaiterHelp) return SiteWaiterHelp(button, W);
    if (helpLoading) return;
    helpLoading = true;
    const script = document.createElement('script');
    script.src = '/profile-assets/waiter-help.js';
    script.onload = () => { helpLoading = false; SiteWaiterHelp(button, W); };
    script.onerror = () => { helpLoading = false; script.remove(); say(W.noHelp); };
    document.head.append(script);
  };

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-w]');
    if (!button) return;
    const action = button.dataset.w, entry = orders.find((known) => known.i === button.closest('[data-id]')?.dataset.id);
    if (action === 'scan') scan();
    else if (action === 'typed') paste(dialog.querySelector('[data-w-code]').value).then(result, () => result(null));
    else if (action === 'close') dialog.close();
    else if (action === 'cashier') askCashier();
    else if (action === 'help') help(button);
    else if (entry && action === 'toggle') { entry.done = !entry.done; save(); paint(); }
    else if (entry && action === 'show') showCode(entry);
    else if (entry && action === 'whatsapp') whatsapp(entry);
  });
  document.addEventListener('change', (event) => { const file = event.target.closest?.('[data-w-photo]')?.files?.[0]; if (file) photo(file); });
  document.querySelector('main').insertAdjacentHTML('beforeend', `<button class="gap" type="button" data-w="cashier">${esc(W.change)}</button>`);
  // The header's quiet Help button. Its look is set here, not in the page's <style>: a published page written before this
  // button keeps its old <style> until its next publish.
  const brand = document.querySelector('.brand');
  brand.insertAdjacentHTML('beforeend', `<button type="button" data-w="help" aria-haspopup="dialog">${esc(W.help)}</button>`);
  Object.assign(brand.querySelector('[data-w="help"]')?.style || {}, { width: 'auto', flex: 'none', marginInlineStart: 'auto',
    minHeight: '44px', padding: '0 16px', borderRadius: '22px', background: 'transparent', color: '#fff',
    borderColor: 'rgb(255 255 255 / .6)', fontFamily: 'inherit', fontSize: '15px', fontWeight: '600' });
  paint();
})();

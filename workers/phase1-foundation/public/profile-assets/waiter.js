/* global BarcodeDetector, Blob, createImageBitmap, CSSStyleSheet, DecompressionStream, Response, TextDecoder, Worker, atob, clearTimeout, document, localStorage, navigator, requestAnimationFrame, setTimeout, window, SiteWaiterHelp */
/* The waiter scan page (/b/<slug>/waiter, tier 2 and up; rendered by src/profile-ui/site/waiter-page.ts). Loads only there,
   never on a guest page. A waiter scans the order code a guest's cart shows for a table order (group-cart.js waiterCode:
   "NXO2:" + base45 of deflate-raw JSON, or "NXO1:" + base64url, 'z' deflated or 'j' plain; the JSON is
   { i: order id, t: table, n: name, p: number, o: note, g: the code of a loyalty gift the guest uses (the cashier's scan takes it off; this page only says so), m: with a gift in a shared cart, how many of each line are the sender's own, f: friends' gifts, [[code, units of each line]], l: [[item name, quantity, ["Group: Choice", ...]], ...],
   a: the order's minute, ms / 60000; a code with none, older than 3 hours or from the future is refused,
   r: 1 when the order had already arrived: the open order says so, and says it is not known without it }).
   Time-based offers are priced at that minute, as the guest's cart did, not at the scan (Dec 15).
   The order is priced on this phone from the live page's own menu (the embedded site data, mapped by catalog-data.js)
   with the cart's own offers and charges (cart-order.js SiteCartOrder.amounts, dine-in), so the code never carries a
   price. Today's orders, and open ones from the last 12 hours, stay on this phone only (localStorage, one list per page; the
   same order id once). The screen (docs/specs/ui-refactor/WAITER_SCREEN.md): one order open with one button, "To cashier",
   the other open ones one line each, done ones folded below, "Scan order code" at the bottom. "To cashier" opens a window:
   the total with the bill behind it, the same code again as a QR (the cashier scans it on this page, or with the owner
   app's order scan), WhatsApp to the cashier's number (kept on this phone), Done or Reopen, and Remove (asked first).
   The camera reader is the group cart's: BarcodeDetector, else the QR reader worker on a frame cut to 640 px.
   With no camera, a pasted code or a photo of the code (read at up to 1600 px) goes through the same checks (Dec 15).
   This page sends nothing to the server, so its totals come from the menu loaded with it and can be stale after a price
   change or a sold-out mark (Job 8). The priced checkpoint is the cashier's scan of the code (routes/owner-counter.ts
   POST counter/orders/scan): the server prices it from the published menu, shows the cashier its prices and flags before
   Send, and staff get the server's total. A code over 40 lines is refused with its count, never cut (Job 8 item 4).
   Help is waiter-help.js, fetched only when the waiter taps Help: in the header, or in a window (the scan, the code for the
   cashier, Remove, the cashier's number), where it explains that window. */
(() => {
  const ar = document.documentElement.lang === 'ar';
  const W = ar ? {
    camera: 'وجّه الكاميرا إلى كود الطلب.', noCamera: 'لا يمكن فتح الكاميرا هنا. اسمح بالكاميرا لهذه الصفحة وحاول مرة أخرى.',
    old: 'كود الطلب هذا قديم (أكثر من 3 ساعات)، فلم يُضف. اطلب من العميل أن يطلب مرة أخرى.',
    ahead: 'وقت كود الطلب متقدم عن ساعة هذا الهاتف، فلم يُضف. راجع التاريخ والوقت على هاتف العميل وعلى هذا الهاتف.',
    noTime: 'كود الطلب هذا لا يحمل وقتًا، فلم يُضف. اطلب من العميل أن يعيد تحميل الصفحة ويطلب مرة أخرى.',
    notMenu: 'في هذا الطلب أصناف غير موجودة في المنيو، فلم يُضف.',
    tooMany: 'في هذا الكود {n} صنفًا، ويمكن إرسال 40 فقط. اطلب من العميل أن يرسل طلبًا ثانيًا.',
    notCode: 'هذا ليس كود طلب.', added: 'أُضيف الطلب.', already: 'هذا الطلب موجود في قائمتك.', close: 'إغلاق',
    table: 'طاولة {t}', open: 'مفتوحة', doneHere: 'تمت · على هذا الهاتف', done: 'تم', reopen: 'إعادة فتح', show: 'إلى الكاشير',
    whatsapp: 'أرسل على واتساب', showText: 'دع الكاشير يمسح هذا الكود.', remove: 'حذف', removeAsk: 'تحذف هذا الطلب من هذا الهاتف؟ لا توجد نسخة أخرى منه.',
    removeYes: 'حذف الطلب', keepIt: 'الإبقاء عليه', removed: 'حُذف الطلب.', movedDone: 'نُقل الطلب إلى «تمت».', doneOnly: 'زر «تم» ينقل الطلب في قائمتك أنت فقط. لا يعلم به الكاشير ولا باقي النوادل.', reopened: 'أُعيد فتح الطلب.',
    bill: 'الفاتورة', got: 'وصل الطلب إلى الكاشير.', notKnown: 'لا نعرف إن كان الطلب وصل إلى الكاشير. تأكد منه.', orderedAt: 'طُلب الساعة {t}', now: 'الآن', mins: '{n} د', hours: '{n} س',
    missing: 'بعض الأصناف غير موجودة في المنيو الآن، فالإجمالي غير مكتمل.', notOnMenu: 'غير موجود في المنيو',
    soldOut: 'نفد', soldNote: 'بعض الأصناف نفدت الآن، وهي خارج الإجمالي. راجع العميل.', check: 'راجع هذا الطلب',
    items: 'الأصناف', service: 'الخدمة', tax: 'الضريبة', total: 'الإجمالي', empty: 'لا توجد طلبات مفتوحة. اطلب من العميل كود الطلب.',
    cashier: 'رقم واتساب الكاشير', save: 'حفظ', change: 'تغيير رقم الكاشير', badNumber: 'اكتب رقمًا صحيحًا.',
    gift: 'العميل يستخدم هدية. الكاشير يرى السعر بعد الهدية.', note: 'ملاحظة', order: 'طلب طاولة {t}', name: 'الاسم', phone: 'الرقم', offer: 'عرض',
    paste: 'أو الصق نص الكود (من تطبيق الكاميرا مثلًا)', add: 'إضافة الطلب', photo: 'التقط صورة للكود',
    help: 'مساعدة', noHelp: 'تعذر فتح المساعدة. تحقق من الإنترنت وحاول مرة أخرى.',
  } : {
    camera: 'Point the camera at the order code.', noCamera: 'The camera cannot open here. Allow the camera for this page and try again.',
    old: 'This order code is more than 3 hours old, so it was not added. Ask the guest to order again.',
    ahead: "This order code's time is ahead of this phone's clock, so it was not added. Check the date and time on the guest's phone and on this one.",
    noTime: 'This order code has no time in it, so it was not added. Ask the guest to reload the page and order again.',
    notMenu: 'This order has items that are not on the menu, so it was not added.',
    tooMany: 'This code has {n} items; only 40 can be sent. Ask the guest to send a second order.',
    notCode: 'This is not an order code.', added: 'Order added.', already: 'This order is already in your list.', close: 'Close',
    table: 'Table {t}', open: 'Open', doneHere: 'Done · on this phone', done: 'Done', reopen: 'Reopen', show: 'To cashier',
    whatsapp: 'Send on WhatsApp', showText: 'Let the cashier scan this code.', remove: 'Remove', removeAsk: 'Remove this order from this phone? There is no other copy.',
    removeYes: 'Remove order', keepIt: 'Keep it', removed: 'Order removed.', movedDone: 'Order moved to Done.', doneOnly: 'Done only moves it in your own list. The cashier and other waiters are not told.', reopened: 'Order reopened.',
    bill: 'The bill', got: 'Already with the cashier.', notKnown: 'Not known if the cashier has it. Check with them.', orderedAt: 'Ordered at {t}', now: 'now', mins: '{n} min', hours: '{n} h',
    missing: 'Some items are not on the menu now, so the total is incomplete.', notOnMenu: 'Not on the menu',
    soldOut: 'Sold out', soldNote: 'Some items are sold out now, so they are left out of the total. Check with the guest.', check: 'Check this order',
    items: 'Items', service: 'Service', tax: 'Tax', total: 'Total', empty: 'No open orders. Ask the guest for their order code.',
    cashier: "Cashier's WhatsApp number", save: 'Save', change: 'Change cashier number', badNumber: 'Type a valid number.',
    gift: 'The guest uses a loyalty gift. The cashier sees the price with it.', note: 'Note', order: 'Table {t} order', name: 'Name', phone: 'Number', offer: 'Offer',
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
      // r: the guest's phone had the café's answer and a staff phone rang (site/group-cart.js). No r means not known, never not sent
      return { i, t, n: str(value.n, 40), p: str(value.p, 40), o: str(value.o, 100), l, code, ot, got: value.r === 1, ...(value.g || value.f ? { g: 1 } : {}) };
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
  const asSent = (value, max) => str(String(value ?? ''), max).trim();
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
    const shown = [];
    for (const option of options) {
      let choice = null, full = '';
      for (const g of item.options) {
        choice = g.choices.find((c) => [g.label, g.alt].some((gl) => gl && [c.label, c.alt].some((cl) => cl && asSent(full = `${gl}: ${cl}`, 60) === option)));
        if (choice) break;
      }
      if (!choice) return { name, qty, options, missing: true };
      price += Math.round((choice.price || 0) * 100);
      out ||= !!choice.soldOut;
      // a choice the guest's request had to cut ends with "…", as a long item name does
      shown.push([...full.trim()].length > 60 ? `${[...option].slice(0, 59).join('').trimEnd()}…` : option);
    }
    // the item or a choice sold out now (the live page's flag): kept on the card with a warning, left out of the total (job 7 item 5)
    return { name: displayItemName(name, item), qty, options: shown, productId: item.id, priceMinor: price, ...(out ? { soldOut: true } : {}) };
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

  const timeOf = (entry) => new Date(entry.ot || entry.at).toLocaleTimeString(ar ? 'ar-EG-u-nu-latn' : [], { hour: 'numeric', minute: '2-digit' });
  const age = (at) => {
    const mins = Math.floor((Date.now() - at) / 6e4);
    return mins < 1 ? W.now : mins < 60 ? W.mins.replace('{n}', mins) : W.hours.replace('{n}', Math.floor(mins / 60));
  };
  const ageTag = (entry) => `<span class="wp-age" data-w-age="${esc(entry.ot || entry.at)}">${esc(age(entry.ot || entry.at))}</span>`;
  const title = (entry) => [fill(W.table, entry.t), entry.n].filter(Boolean).join(' · ');
  const times = (qty) => `<bdi dir="ltr">${qty}×</bdi>`;
  const flag = (line) => (line.missing ? W.notOnMenu : line.soldOut ? W.soldOut : '');
  const warnings = ({ missing, soldOut }) => `${missing ? `<p class="wp-miss">${esc(W.missing)}</p>` : ''}${soldOut ? `<p class="wp-miss">${esc(W.soldNote)}</p>` : ''}`;
  const note = (entry) => (entry.o ? `<p class="wp-note"><span class="wp-sr">${esc(W.note)}: </span>${esc(entry.o)}</p>` : '') + (entry.g ? `<p class="wp-note">${esc(W.gift)}</p>` : '');

  // one order open in full, with its one button; its bill, the cashier's code and the rest are behind that button
  const openCard = (entry) => {
    const view = priced(entry);
    return `<article class="wp-open" data-id="${esc(entry.i)}">
<div class="wp-head"><h3>${esc(title(entry))}</h3>${ageTag(entry)}</div>
${entry.p ? `<p class="wp-sub"><bdi dir="ltr">${esc(entry.p)}</bdi></p>` : ''}
<ul class="wp-items">${view.lines.map((line) => `<li>${times(line.qty)} <span>${esc(line.name)}${line.options.length ? `<small>${esc(line.options.join(' · '))}</small>` : ''}${flag(line) ? `<em>${esc(flag(line))}</em>` : ''}</span></li>`).join('')}</ul>
${note(entry)}${warnings(view)}
<p class="wp-sub">${esc(entry.got ? W.got : W.notKnown)}</p>
<button class="wp-go" type="button" data-w="show">${esc(W.show)}</button></article>`;
  };
  // every other order: one line that opens it (an open one), or opens its window (a done one, with Reopen beside it)
  const row = (entry) => {
    const { missing, soldOut, lines } = priced(entry);
    const inside = `<span class="wp-text"><strong>${esc(title(entry))}</strong><span class="wp-sub">${lines.map((line) => `${times(line.qty)} ${esc(line.name)}`).join(ar ? '، ' : ', ')}</span>${missing || soldOut ? `<span class="wp-miss">${esc(W.check)}</span>` : ''}</span>${ageTag(entry)}`;
    return `<article class="wp-row${entry.done ? ' wp-done' : ''}" data-id="${esc(entry.i)}"><button class="wp-line" type="button" data-w="${entry.done ? 'show' : 'open'}">${inside}</button>${entry.done ? `<button class="wp-reopen" type="button" data-w="toggle">${esc(W.reopen)}</button>` : ''}</article>`;
  };
  let openId = '', doneShown = false;
  const openList = document.querySelector('[data-w-list="open"]'), doneList = document.querySelector('[data-w-list="done"]');
  const openHead = openList.previousElementSibling, doneHead = doneList.previousElementSibling;
  // the lists' names, without their counts: Help says them (waiter-help.js)
  if (openHead?.dataset) openHead.dataset.name = W.open;
  if (doneHead?.dataset) doneHead.dataset.name = W.doneHere;
  const paint = () => {
    const sorted = [...orders].sort((a, b) => b.at - a.at);
    const open = sorted.filter((entry) => !entry.done), done = sorted.filter((entry) => entry.done);
    const chosen = open.find((entry) => entry.i === openId) || open[0];
    openList.innerHTML = open.length ? open.map((entry) => (entry === chosen ? openCard(entry) : row(entry))).join('') : `<p class="wp-empty">${esc(W.empty)}</p>`;
    doneList.innerHTML = done.map(row).join('');
    doneList.hidden = !doneShown || !done.length;
    if (openHead) { openHead.textContent = `${W.open} · ${open.length}`; openHead.hidden = !open.length; }
    if (doneHead) {
      doneHead.innerHTML = `<button class="wp-toggle" type="button" data-w="donelist" aria-expanded="${doneShown}">${esc(`${W.doneHere} · ${done.length}`)}</button>`;
      doneHead.hidden = !done.length;
    }
  };
  // the ages move on while the page stays open
  globalThis.setInterval?.(() => document.querySelectorAll('[data-w-age]').forEach((el) => { el.textContent = age(Number(el.dataset.wAge)); }), 3e4);
  const add = (entry) => {
    const known = orders.find((other) => other.i === entry.i);
    // a later code of the same order may say the cashier has it; an earlier one never takes that back
    if (known) { if (entry.got && !known.got) { known.got = true; save(); } openId = known.i; paint(); return W.already; }
    orders.push({ ...entry, at: Date.now(), done: false });
    openId = entry.i;
    save();
    paint();
    globalThis.scrollTo?.(0, 0);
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
  // close: false for the order's window, which has its own ✕ and help at the top
  const open = (html, close = true) => { stop(); dialog.innerHTML = `${html}${close ? `<div class="wp-pair"><button type="button" data-w="close">${esc(W.close)}</button><button type="button" data-w="help">${esc(W.help)}</button></div>` : ''}`; if (!dialog.open) dialog.showModal(); };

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
  // "To cashier": the table and total, the bill behind them, the code for the cashier, WhatsApp, Done (or Reopen) and Remove
  const top = (heading) => `<div class="wp-top"><p class="wp-title">${heading}</p><button class="wp-x wp-q" type="button" data-w="help" aria-label="${esc(W.help)}"><span>?</span></button><button class="wp-x" type="button" data-w="close" aria-label="${esc(W.close)}" autofocus>✕</button></div>`;
  const bill = (entry, { lines, sums }) => {
    const rows = sums ? [
      ...sums.rows.deals.map((deal) => [order.dealLabel(deal, words), `-${money(deal.minor)}`]),
      sums.rows.service && [`${W.service}${sums.rows.service.percent ? ` (${sums.rows.service.percent}%)` : ''}`, money(sums.rows.service.minor)],
      sums.rows.tax && [`${W.tax} (${sums.rows.tax.percent}%)`, money(sums.rows.tax.minor)],
    ].filter(Boolean) : [];
    const who = [entry.n, entry.p].filter(Boolean).join(' · ');
    return `<details class="wp-bill"><summary>${esc(W.bill)}</summary>
${who ? `<p class="wp-sub">${esc(who)}</p>` : ''}${note(entry)}
<ul>${lines.map((line) => `<li><span>${times(line.qty)} ${esc(line.name)}${line.options.length ? `<small>${esc(line.options.join(' · '))}</small>` : ''}</span><span>${esc(flag(line) || money(line.priceMinor * line.qty))}</span></li>`).join('')}</ul>
${rows.map(([label, value]) => `<div class="wp-sum"><span>${esc(label)}</span><span>${esc(value)}</span></div>`).join('')}
${sums ? `<div class="wp-sum wp-total"><span>${esc(W.total)}</span><span>${esc(money(sums.total))}</span></div>` : ''}
<p class="wp-sub">${esc(fill(W.orderedAt, timeOf(entry)))}</p></details>`;
  };
  const showCode = (entry) => {
    const view = priced(entry);
    open(`<div data-id="${esc(entry.i)}">${top([esc(fill(W.table, entry.t)), view.sums && esc(money(view.sums.total))].filter(Boolean).join(' · '))}
${bill(entry, view)}${warnings(view)}
<div class="qr"><canvas></canvas></div><p class="wp-hint">${esc(W.showText)}</p>
<button class="main" type="button" data-w="whatsapp">${esc(W.whatsapp)}</button>
<div class="wp-pair"><button type="button" data-w="toggle">${esc(entry.done ? W.reopen : W.done)}</button><button type="button" data-w="remove">${esc(W.remove)}</button></div>${entry.done ? '' : `<p class="wp-sub">${esc(W.doneOnly)}</p>`}</div>`, false);
    const swarm = globalThis.GoldQrSwarm, canvas = dialog.querySelector('canvas');
    const size = Math.max(220, Math.min(320, window.innerWidth - 80));
    // a café on its own colours draws the code in them (data-qr, dark on white). The template draws a deep gold: on this
    // white window the swarm's own pale gold could not be read by the cashier's reader worker (2026-12-24, modelled frames)
    const own = document.body.dataset.qr?.split(','), ink = own || ['#76551D', '#8a6524', '#76551D'];
    if (swarm) {
      qr = swarm.mountGoldQrSwarm(canvas, { value: entry.code, size, showLogo: true, shown: false, paper: '#ffffff', gradient: { angle: Math.PI / 4, stops: ink.map((c, i) => [i / (ink.length - 1), c]) }, inkLogo: !!own });
      // the swarm sets the width back after sizing for the screen's pixel ratio: sized again, or a phone shows only a
      // corner of the code (group-cart.js swarmAt)
      canvas.width = canvas.height = Math.round(size * Math.max(1, window.devicePixelRatio || 1));
      canvas.style.width = canvas.style.height = `${size}px`;
      requestAnimationFrame(() => qr?.update({ shown: true }));
    }
  };
  // asked first: the list is on this phone only, so a removed order is gone
  const askRemove = (entry) => {
    open(`<div data-id="${esc(entry.i)}">${top(esc(title(entry)))}<p class="wp-ask">${esc(W.removeAsk)}</p>
<button class="main" type="button" data-w="removeyes">${esc(W.removeYes)}</button><button class="wp-quiet" type="button" data-w="keep">${esc(W.keepIt)}</button></div>`, false);
  };
  const toggle = (entry) => {
    entry.done = !entry.done;
    openId = entry.done ? '' : entry.i;
    save();
    paint();
    if (dialog.open) dialog.close();
    say(entry.done ? W.movedDone : W.reopened);
  };
  const remove = (entry) => {
    orders = orders.filter((other) => other !== entry);
    save();
    paint();
    dialog.close();
    say(W.removed);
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
  // helpFrom: the button pressed last, as the file can arrive after another window opened
  let helpLoading = false, helpFrom = null;
  const noHelp = (text) => {
    document.querySelector('[data-w-nohelp]')?.remove();
    // the page's own line is behind an open window, so the window says it
    if (text && dialog.open) dialog.insertAdjacentHTML('beforeend', `<p class="wp-miss" role="alert" data-w-nohelp>${esc(text)}</p>`);
    else if (text || status.textContent === W.noHelp) say(text);
  };
  const help = (button) => {
    helpFrom = button;
    if (globalThis.SiteWaiterHelp) return SiteWaiterHelp(button, W);
    if (helpLoading) return;
    helpLoading = true;
    const script = document.createElement('script');
    script.src = '/profile-assets/waiter-help.js';
    script.onload = () => { helpLoading = false; noHelp(''); SiteWaiterHelp(helpFrom, W); };
    script.onerror = () => { helpLoading = false; script.remove(); noHelp(W.noHelp); };
    document.head.append(script);
  };

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-w]');
    if (!button) return;
    const action = button.dataset.w, entry = orders.find((known) => known.i === button.closest('[data-id]')?.dataset.id);
    // a status line is about the press before it
    if (action !== 'close' && action !== 'help') say('');
    if (action === 'scan') scan();
    else if (action === 'typed') paste(dialog.querySelector('[data-w-code]').value).then(result, () => result(null));
    else if (action === 'close') dialog.close();
    else if (action === 'cashier') askCashier();
    else if (action === 'help') help(button);
    else if (action === 'donelist') { doneShown = !doneShown; paint(); document.querySelector('[data-w="donelist"]')?.focus(); }
    else if (!entry) return;
    else if (action === 'open') { openId = entry.i; paint(); const go = openList.querySelector?.('.wp-go'); go?.focus({ preventScroll: true }); go?.closest('article').scrollIntoView({ block: 'nearest' }); }
    else if (action === 'toggle') toggle(entry);
    else if (action === 'show' || action === 'keep') showCode(entry);
    else if (action === 'whatsapp') whatsapp(entry);
    else if (action === 'remove') askRemove(entry);
    else if (action === 'removeyes') remove(entry);
  });
  document.addEventListener('change', (event) => { const file = event.target.closest?.('[data-w-photo]')?.files?.[0]; if (file) photo(file); });
  // The page's look is set here, not only in the page's <style>: a published page written before this layout keeps its old
  // markup and <style> until its next publish, and gets this script at once. A constructed stylesheet needs no hash.
  const STYLE = `
body{display:flex;flex-direction:column;background:#fff;color:#141211}
header{padding:12px 16px}header h1,header .only{display:none}
main{flex:1;width:100%;display:flex;flex-direction:column;padding:4px 20px 0}
main [hidden]{display:none!important}
main button,dialog[data-w-dialog] button,dialog[data-w-dialog] .btn{min-height:48px;transition:transform .12s ease,opacity .12s ease}
main button:active,dialog[data-w-dialog] button:active{transform:scale(.98);opacity:.85}
main h2{margin:0;font-size:14px;color:#5b5552}
main h2[data-name]:first-of-type{padding:14px 0 10px;border-bottom:1px solid #e8e5e2}
main .wp-toggle,main .wp-line,main .wp-reopen{width:auto;border:0;border-radius:0;background:none;color:inherit;padding:0}
main .wp-toggle{display:flex;width:100%;justify-content:space-between;align-items:center;min-height:56px;font-size:14px;color:#5b5552;text-align:start}
.wp-toggle::after{content:"";width:8px;height:8px;border:solid currentColor;border-width:2px 2px 0 0;transform:rotate(45deg);margin-inline-end:4px}
[dir=rtl] .wp-toggle::after{transform:rotate(225deg)}
.wp-toggle[aria-expanded=true]::after{transform:rotate(135deg)}
.wp-open{padding:18px 0 20px;border-bottom:1px solid #e8e5e2;animation:wp-in .18s ease-out}
.wp-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.wp-head h3{margin:0;font-size:24px;line-height:1.3;min-width:0;overflow-wrap:anywhere}
.wp-age{flex:none;font-size:14px;color:#5b5552}
.wp-sub{margin:2px 0 0;font-size:14px;color:#5b5552;overflow-wrap:anywhere}
.wp-items{list-style:none;margin:12px 0 0;padding:0;font-size:17px}
.wp-items li{display:flex;gap:8px;padding:5px 0}
.wp-items li>span{min-width:0;overflow-wrap:anywhere}
.wp-items small,.wp-bill small{display:block;font-size:14px;color:#5b5552}
.wp-items em{display:block;font-style:normal;font-size:14px;font-weight:600;color:#a12c2c}
.wp-note{margin:8px 0 0;padding-inline-start:12px;border-inline-start:3px solid #141211;font-size:16px;overflow-wrap:anywhere}
.wp-miss{display:block;margin:8px 0 0;font-size:14px;color:#a12c2c}
.wp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
main .wp-go{margin-top:16px;border:0;background:#f4f3f2;color:#141211;font-size:17px;min-height:64px}
.wp-row{display:flex;align-items:center;gap:8px;border-bottom:1px solid #e8e5e2}
main .wp-line{display:flex;flex:1;min-width:0;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;min-height:64px;text-align:start;font-weight:400}
.wp-text{display:block;min-width:0}.wp-text strong{display:block;font-size:17px;overflow-wrap:anywhere}
.wp-text .wp-sub{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.wp-text .wp-miss{margin:2px 0 0}
.wp-done .wp-text strong{font-weight:600;color:#5b5552}
main .wp-reopen{flex:none;min-width:64px;font-size:14px;color:var(--primary)}
.wp-empty{margin:0;padding:48px 8px;text-align:center;color:#5b5552;font-size:17px}
main .gap{margin:16px auto 24px;width:auto;border:0;background:none;color:#5b5552;font-size:14px;text-decoration:underline;text-underline-offset:4px}
.wp-bar{position:sticky;bottom:0;margin:auto -20px 0;padding:8px 20px calc(16px + env(safe-area-inset-bottom));background:#fff}
.wp-bar [data-w-status]{margin:0 0 8px;font-size:15px;font-weight:600;text-align:center;color:#141211}
.wp-bar [data-w-status]:empty{display:none}
.wp-bar .main{min-height:56px}
dialog[data-w-dialog]{box-sizing:border-box;width:100%;max-width:560px;max-height:94dvh;margin:auto auto 0;padding:14px 20px calc(16px + env(safe-area-inset-bottom));border-radius:24px 24px 0 0;overflow:auto;overscroll-behavior:contain}
dialog[data-w-dialog][open]{animation:wp-up .22s ease-out}
.wp-top{display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:start}
.wp-title{flex:1;margin:0;font-size:20px;font-weight:700;min-width:0;overflow-wrap:anywhere}
dialog[data-w-dialog] .wp-x{flex:none;width:48px;margin:0;border:0;background:none;color:#141211;font-size:20px;padding:0}
.wp-q span{display:inline-grid;place-items:center;width:22px;height:22px;border:2px solid #5b5552;border-radius:50%;color:#5b5552;font-size:14px;line-height:1}
.wp-bill{text-align:start;font-size:15px}
.wp-bill summary{min-height:44px;line-height:44px;cursor:pointer;font-weight:600;color:var(--primary)}
.wp-bill ul{list-style:none;margin:6px 0;padding:0}
.wp-bill li,.wp-sum{display:flex;justify-content:space-between;gap:12px;padding:4px 0}
.wp-bill li{border-top:1px solid #eee}.wp-bill li>span:first-child{min-width:0;overflow-wrap:anywhere}
.wp-sum{color:#5b5552;font-size:14px}.wp-total{color:#141211;font-weight:700;font-size:16px}
dialog[data-w-dialog] .qr{margin:6px auto;padding:10px;border-color:#e8e5e2}
.wp-hint{margin:6px 0 0;font-size:14px;color:#5b5552}
.wp-ask{margin:12px 0 8px;font-size:17px;text-align:start}
dialog[data-w-dialog] .wp-quiet,dialog[data-w-dialog] .wp-pair button{border:0;background:#f4f3f2;color:#141211}
.wp-pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}
@keyframes wp-in{from{opacity:0;transform:translateY(-4px)}}
@keyframes wp-up{from{transform:translateY(32px);opacity:0}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(STYLE);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  } catch { /* an older browser: the page's own styles */ }
  const main = document.querySelector('main');
  main.insertAdjacentHTML('beforeend', `<button class="gap" type="button" data-w="cashier">${esc(W.change)}</button><div class="wp-bar" data-w-bar></div>`);
  // the page's one main action and its answer stay at the bottom, under the thumb
  document.querySelector('[data-w-bar]')?.append?.(status, document.querySelector('[data-w="scan"]'));
  // The header's quiet Help button.
  const brand = document.querySelector('.brand');
  brand.insertAdjacentHTML('beforeend', `<button type="button" data-w="help" aria-haspopup="dialog">${esc(W.help)}</button>`);
  Object.assign(brand.querySelector('[data-w="help"]')?.style || {}, { width: 'auto', flex: 'none', marginInlineStart: 'auto',
    minHeight: '44px', padding: '0 16px', borderRadius: '22px', background: 'transparent', color: '#fff',
    borderColor: 'rgb(255 255 255 / .6)', fontFamily: 'inherit', fontSize: '15px', fontWeight: '600' });
  paint();
})();

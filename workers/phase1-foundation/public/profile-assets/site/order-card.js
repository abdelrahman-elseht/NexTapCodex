/* How an order looks on the cart page once it was sent (owner, Dec 28): the three steps while it waits for the café, one Pay button that
   opens in place once the café confirmed, booked, on its way and ready for delivery and pickup, and after "I got it" the thanks with the
   stamps, a review and the café's links. Loaded by cart.js just before order-ready.js and sent-order.js, only for a phone that sent an
   order. Those two own the orders, the connection, the ring and the storage, and draw plain cards without this file; here are the words,
   the markup and the look, asked for by sent(order, state) and made(order), two words for the paper: say(order) and stamp(order), and
   the rows of a bill whose gift was lost at the confirm: lost(order, total).
   Paying: the café's own ways to pay, read from its Payment options band. A wallet opens its window with the total in it, a link opens with
   the total copied, an account is copied. NexTap takes no payment and confirms none.
   The review is asked for once: a tap on it or "No, thanks" is kept in 'nextap:asked:<slug>', and it is never asked again.
   Exposes window.SiteOrderCard. No request but the cancel of a booked order. */
(() => {
  const data = globalThis.__nextapSiteData, slug = data?.publicPageSlug, esc = globalThis.SiteEscape?.html, list = document.getElementById('cart-orders');
  if (window.SiteOrderCard || !slug || !esc || !list) return;
  const ar = document.documentElement.lang === 'ar', shop = data.settings?.business?.name || '', MIN = 6e4, ASKED = `nextap:asked:${slug}`, AFTER = `nextap:after:${slug}`;
  const w = ar ? {
    wait: 'في انتظار تأكيد المقهى', table: 'طاولة', delivery: 'توصيل', pickup: 'استلام', sent: t => `أُرسل ${t}`, hi: t => `مرحبًا، أرسلت هذا الطلب الساعة ${t}:`, st: ['أُرسل', 'مؤكد', 'جاهز', 'في الطريق'], code: 'كود الطلب', show: 'اعرض الكود على النادل', askd: 'النادل طلب الكود؟', it: 'اعرضه', wa: 'واتساب', call: 'اتصال', cancel: 'إلغاء', more: 'تريد شيئًا آخر؟', browse: 'تصفح القائمة',
    tell: 'أخبر النادل أيضًا', tellS: 'لم نتأكد أن الطلب رن عند المقهى.', late: 'لم يؤكد المقهى بعد', lateS: n => `مرت ${n} دقائق. اسألهم على واتساب أو اتصل.`, too: 'فات وقت الإلغاء من هنا. اسأل المقهى.', hide: 'إخفاء من شاشتي', ask: 'اسأل على واتساب',
    sure: 'هل تريد إلغاء الطلب؟', yes: 'نعم، ألغِ الطلب', no: 'لا، أبقِه', hideSure: 'إخفاء الطلب من شاشتك؟ لن يُلغى.', hideYes: 'نعم، أخفِه', off: 'تم إلغاء الطلب', offS: 'لن يحضّره المقهى.', back: 'أعد الأصناف إلى السلة', ignored: 'لم يقبل المقهى طلبك', cafeOff: 'ألغى المقهى هذا الطلب', mistake: 'لو كان هذا خطأ، راسلهم أو اتصل بهم.', msg: 'راسل المقهى', callC: 'اتصل بالمقهى', close: 'إغلاق',
    pay: 'ادفع', wallet: 'المبلغ مكتوب داخل الكود', link: 'يُنسخ المبلغ ثم يفتح الرابط', copy: 'اضغط لنسخ رقم الحساب', copied: 'تم النسخ', person: 'ادفع في المكان', personS: { dine_in: 'للنادل', pickup: 'عند الاستلام', delivery: 'للمندوب' }, got: 'استلمت', collected: 'استلمت الطلب', undo: 'رجوع', follow: 'تابعنا وأنت تنتظر', followS: 'تابعنا',
    booked: t => `محجوز ${t}`, start: t => `نبدأ التحضير حوالي ${t}، وتظهر الدقائق هنا.`, lost: t => `هديتك استُخدمت من قبل. الإجمالي الآن ${t}.`, lostF: t => `هدية أحد أصدقائك استُخدمت من قبل. الإجمالي الآن ${t}.`, gone: 'هدية استُخدمت من قبل', way: 'طلبك في الطريق إليك', come: 'طلبك جاهز، تفضل بالاستلام', to: 'إلى', at: 'الاستلام من', dir: 'الاتجاهات', S: { booked: 'محجوز', way: 'في الطريق' },
    enjoy: n => `بالهنا والشفا${n ? ` يا ${n}` : ''}`, stamp: 'حصلت على ختم', of: (n, of) => `${n} من ${of}`, how: `كيف كان طلبك؟ تقييم قصير يساعد ${shop}.`, rate: 'قيّمنا على جوجل', nope: 'لا، شكرًا', today: 'اليوم', tonight: 'الليلة', tomorrow: 'غدًا', items: ' × ',
  } : {
    wait: 'Waiting for confirmation', table: 'Table', delivery: 'Delivery', pickup: 'Pickup', sent: t => `sent at ${t}`, hi: t => `Hi, I sent this order at ${t}:`, st: ['Sent', 'Confirmed', 'Ready', 'On its way'], code: 'Order code', show: 'Show code to waiter', askd: 'Waiter asked for your code?', it: 'Show it', wa: 'WhatsApp', call: 'Call', cancel: 'Cancel', more: 'Want something else?', browse: 'Browse the menu',
    tell: 'Please tell your waiter too', tellS: "We can't be sure the order rang at the café.", late: 'Not confirmed yet', lateS: n => `It's been ${n} minutes. Ask on WhatsApp or call.`, too: "It's too late to cancel here. Please ask the café.", hide: 'Remove from my screen', ask: 'Ask on WhatsApp',
    sure: 'Cancel this order?', yes: 'Yes, cancel it', no: 'No, keep it', hideSure: 'Remove it from your screen? The order is not cancelled.', hideYes: 'Yes, remove it', off: 'Order cancelled', offS: "The café won't make it.", back: 'Put the items back in my cart', ignored: "The café didn't accept your order", cafeOff: 'The café cancelled this order', mistake: 'If this is a mistake, message or call them.', msg: 'Message the café', callC: 'Call the café', close: 'Close',
    pay: 'Pay', wallet: 'The amount is already in the code', link: 'Copies the amount, then opens', copy: 'Tap to copy the account number', copied: 'Copied', person: 'Pay in person', personS: { dine_in: 'To your waiter', pickup: 'When you collect it', delivery: 'When it arrives' }, got: 'I got it', collected: 'I collected it', undo: 'Undo', follow: 'Follow us while you wait', followS: 'Follow us',
    booked: t => `Booked for ${t}`, start: t => `We start at about ${t}, and the minutes show here.`, lost: t => `Your gift was already used. The total is now ${t}.`, lostF: t => `A friend's gift was already used. The total is now ${t}.`, gone: 'Gift already used', way: 'Your order is on its way', come: 'Ready, come and collect it', to: 'To', at: 'Collect from', dir: 'Directions', S: { booked: 'Booked', way: 'On its way' },
    enjoy: n => `Enjoy${n ? `, ${n}` : ''}`, stamp: 'You got a stamp', of: (n, of) => `${n} of ${of}`, how: `How was it? A short review helps ${shop}.`, rate: 'Review us on Google', nope: 'No, thanks', today: 'today', tonight: 'tonight', tomorrow: 'tomorrow', items: ' × ',
  };
  const read = key => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
  const write = (key, value) => { try { value ? localStorage.setItem(key, JSON.stringify(value)) : localStorage.removeItem(key); } catch { /* storage is optional */ } };
  // the café's clock, as the cart's time window writes it, where the page knows its zone
  const zone = (() => { try { return { timeZone: data.settings.times?.tz || JSON.parse(document.querySelector('[data-hours]').dataset.hours).tz }; } catch { return {}; } })();
  const locale = ar ? 'ar-EG-u-nu-latn' : 'en-US', clock = at => new Date(at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', ...zone });
  /** That moment on the café's clock, written as this phone's own time: only for its day and hour. */
  const there = at => new Date(new Date(at).toLocaleString('en-US', zone));
  /** "tonight, 12:00 AM", "tomorrow, 9:00 AM", "Wed 30, 6:30 PM". */
  const day = at => { const d = there(at), now = there(Date.now()), h = d.getHours(), away = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5); return away === 0 ? (h >= 18 ? w.tonight : w.today) : away === 1 ? (h < 6 && now.getHours() >= 6 ? w.tonight : w.tomorrow) : d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric' }); };
  const when = at => `${day(at)}${ar ? '، ' : ', '}${clock(at)}`;
  const mode = o => o.body?.mode || 'dine_in', way = o => o.ready && mode(o) === 'delivery';

  // --- the café's own ways to be reached and paid, read from its page ---
  const tel = () => document.querySelector('a[href^="tel:"]')?.getAttribute('href');
  const chat = o => { const to = data.settings?.whatsapp || ''; return /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(to) && (globalThis.profileCartRouting?.whatsappHandoffUrl(to, [w.hi(clock(o.at)), o.body?.tableNumber && `#${o.body.tableNumber}`, ...lines(o)].filter(Boolean).join('\n')) ?? to); };
  const lines = o => (o.body?.items || []).map(i => `${i.quantity > 1 ? `${i.quantity}${w.items}` : ''}${i.name}`);
  const google = () => [...document.querySelectorAll('a[href]')].find(a => a.querySelector('[href="#site-icon-google"]'));
  const social = () => [...(document.querySelector('.footer-socials')?.querySelectorAll('a') || [])].slice(0, 4).map(a => { const b = a.cloneNode(true); b.className = 'oc-soc'; b.target = '_blank'; b.rel = 'noopener'; return b.outerHTML; }).join('');
  // the kept bill's rows when a gift on the order was lost and staff charge `total`: one row more, so that they add up to it
  const lost = (o, total) => {
    const more = total - Math.round(amount(o) * 100), sums = o.bill?.sums || [];
    return { sums: more > 0 ? [...sums, [w.gone, `+${o.bill.total.replace(/[\d.,]*\d/, (more / 100).toFixed(2))}`]] : sums };
  };
  const amount = o => /[\d.,]*\d/.exec(o.bill?.total || '')?.[0] || '';
  const tiles = () => [...document.querySelectorAll('#payment-band .pay')].filter(t => t.matches('a,[data-copy],[data-md-trigger]'));
  const waysHTML = o => tiles().map(t => {
    const b = t.cloneNode(true), copy = t.dataset.copy;
    b.className = 'oc-way text-link'; b.dataset.oc = copy ? 'account' : t.matches('a') ? 'link' : 'wallet';
    b.insertAdjacentHTML('beforeend', `<small>${esc(copy ? w.copy : t.matches('a') ? w.link : w.wallet)}</small>`);
    return b.outerHTML;
  }).join('') + `<p class="oc-way">${icon('M3 7h18v10H3zM12 14.2a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400z')}<span>${esc(w.person)}</span><small>${esc(w.personS[mode(o)])}</small></p>`;

  // --- pieces ---
  const icon = (d, size = 20) => `<svg class="oc-i" viewBox="0 0 24 24" width="${esc(size)}" height="${esc(size)}" aria-hidden="true"><path d="${esc(d)}"/></svg>`, use = name => `<svg class="oc-w" width="20" height="20" aria-hidden="true"><use href="#site-icon-${esc(name)}"/></svg>`;
  const BELL = 'M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500a2.200 2.200 0 0 0 4 0', QR = 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 20h2', X = 'M6 6l12 12M18 6L6 18', DOWN = 'M5 9l7 7 7-7', PIN = 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z';
  // act: 'sent:code' (sent-order.js), 'got:1' (order-ready.js) or this file's own data-oc
  const attr = act => { const [k, v] = act.includes(':') ? act.split(':') : ['oc', act]; return `data-${k}="${esc(v)}"`; };
  const button = (act, words, art = '', cls = 'so-btn') => `<button class="${esc(cls)}" type="button" ${attr(act)}>${art}<span>${esc(words)}</span></button>`;
  const link = (href, words, art = '', cls = 'so-btn', more = ' target="_blank" rel="noopener"') => `<a class="${esc(cls)}" href="${esc(href)}"${more}>${art}<span>${esc(words)}</span></a>`;
  const quiet = 'oc-text text-link', four = 'oc-four text-link';
  const reach = (o, cls, call = w.call) => [chat(o) && link(chat(o), w.wa, use('whatsapp'), cls), tel() && link(tel(), call, use('call'), cls, '')];
  const row = list => { const parts = list.filter(Boolean); return parts.length ? `<div class="oc-row">${parts.join('')}</div>` : ''; };
  const photo = i => { const a = data.catalog?.products?.find(p => p.id === i.id)?.imageAssetId; return a ? `<img src="${esc(data.media?.[a] ?? `/media/${encodeURIComponent(a)}.avif`)}" alt="" decoding="async">` : ''; };
  // "Notify me", or "Ring me" where the phone has no notifications, and what may be said of it (sent-order.js)
  const hear = o => window.SiteOrderNotify?.of(o.id) || {};
  const said = n => n.line ? `<p class="oc-under oc-mid">${esc(n.line)}</p>${button('notify:again', n.again, '', quiet)}` : '';
  const pile = o => `<span class="oc-pile">${(o.body?.items || []).slice(0, 3).map(photo).join('')}</span><span class="oc-names">${esc(lines(o).join(ar ? '، ' : ', '))}</span>`;
  const items = (o, all) => { const list = o.body?.items || []; return `<button class="oc-sum text-link" type="button" data-sent="more" aria-expanded="${esc(!!all)}">${pile(o)}${icon(DOWN, 18)}</button>
    ${all ? `<ul class="so-items">${list.map(i => `<li><b dir="ltr">${esc(i.quantity)}×</b><span class="so-name">${esc(i.name)}${i.options?.length ? `<small>${esc(i.options.join(ar ? '، ' : ', '))}</small>` : ''}</span></li>`).join('')}</ul>` : ''}`; };
  const steps = o => `<ol class="oc-steps">${[w.st[0], w.st[1], mode(o) === 'delivery' ? w.st[3] : w.st[2]].map((s, i) => `<li class="${i ? i === 1 ? 'is-now' : '' : 'is-done'}">${i ? '<i></i>' : `<i>${icon('M6 12.500l4 4 8-9', 14)}</i>`}<span>${esc(s)}</span></li>`).join('')}</ol>`;

  /** A sent order (sent-order.js): s is { state, late, stuck, canDrop, all, note }.
      The order code is the main button only while the guest must act on it: the order rang no phone (owner, Jan 2: a guest whose order had
      arrived thought the code always had to be pressed). Else it is a small one in the row, and a line at the end says when it is needed. */
  const sent = (o, s) => {
    const table = mode(o) === 'dine_in', ignored = s.state === 'ignored', ok = s.state === 'ok', gone = !s.canDrop, tell = table && o.unrung && !s.late, wa = chat(o), n = hear(o), code = table && button('sent:code', w.code, icon(QR), four);
    const title = ignored ? w.ignored : ok ? w.st[1] : s.note || (gone || s.late ? w.late : tell ? w.tell : w.wait);
    const under = ignored ? w.mistake : gone ? w.too : s.late ? w.lateS(Math.floor((Date.now() - o.at) / MIN)) : tell ? w.tellS : `${table ? `${w.table} ${o.body.tableNumber}` : w[mode(o)]} · ${w.sent(clock(o.at))}`;
    const ring = cls => n.ring ? button('notify:ring', n.ring[cls === four ? 1 : 0], icon(BELL), cls) : '';
    const main = ignored ? (wa ? link(wa, w.msg, use('whatsapp')) : '') + (tel() ? link(tel(), w.callC, use('call'), 'so-btn so-alt', '') : '')
      : tell ? button('sent:code', w.show, icon(QR)) : !(s.late || gone) ? ring('so-btn') : wa ? link(wa, w.ask, use('whatsapp')) : tel() ? link(tel(), w.callC, use('call'), 'so-btn', '') : '';
    const has = part => main.includes(part);
    return `<h2 class="cart-heading cart-status" role="status">${esc(title)}</h2><div class="oc-card"><p class="oc-under">${esc(under)}</p>${ignored ? '' : steps(o)}${items(o, s.all)}${ok || !main ? '' : `<div class="so-actions">${main}</div>`}
      ${ok || ignored ? '' : `<div class="oc-fours">${[!has('notify="ring"') && ring(four), ...reach(o, four).filter(a => a && !(has(w.ask) && a.includes('>' + w.wa + '<') || has(w.callC) && a.includes('>' + w.call + '<'))), !tell && code, s.canDrop && button('cancel', w.cancel, icon(X), four)].filter(Boolean).join('')}</div>${said(n)}${table && !tell ? `<p class="oc-askd">${esc(w.askd)} ${button('sent:code', w.it, '', 'text-link')}</p>` : ''}
      ${s.canDrop ? '' : button('hide', w.hide, '', quiet)}<button data-sent="${s.canDrop ? 'drop' : 'hide'}" type="button" hidden></button>`}</div>`;
  };

  const paying = new Set();
  /** A confirmed order (order-ready.js), beside the paper that pager-show.js draws. */
  const made = o => {
    const m = mode(o), remote = m !== 'dine_in', here = data.settings?.business?.area, table = o.body?.tableNumber, late = !o.ready && !o.booked && o.in && Date.now() - o.made > (o.in + 2) * MIN;
    const say_ = say(o) || (o.ready ? w.st[2] : w.st[1]);
    if (o.off) return `<h2 class="cart-heading cart-status" role="alert">${esc(w.cafeOff)}</h2><div class="oc-card"><p class="oc-under">${esc(w.mistake)}</p><div class="oc-sum">${pile(o)}</div><div class="so-actions">${chat(o) ? link(chat(o), w.msg, use('whatsapp')) : ''}${tel() ? link(tel(), w.callC, use('call'), 'so-btn so-alt', '') : ''}${button('back', w.back, '', quiet)}${button('got:1', w.close, '', quiet)}</div></div>`;
    const head = `<p class="cart-card-title">${esc(remote ? w[m] : w.table + ' ' + (table || ''))}</p><p class="cart-status or-say" role="${o.ready ? 'alert' : 'status'}">${esc(o.got ? w.enjoy('') : say_)}</p>`;
    if (o.got) return `${head}<div class="so-actions">${button('got:0', w.undo, '', 'so-btn so-alt')}</div>`;
    const got = cls => button('got:1', m === 'pickup' ? w.collected : w.got, '', cls), total = amount(o), pays = tiles().length && !way(o), open = pays && paying.has(o.id);
    const pay = cls => button('pay', `${w.pay}${total ? ` ${o.bill.total}` : ''}`, '', cls), call = tel() && link(tel(), remote ? w.callC : w.call, use('call'), quiet, ''), first = o.ready && !o.booked;
    const under = o.lost ? (o.theirs ? w.lostF : w.lost)(o.bill?.total) : o.booked && o.start ? w.start(clock(o.start)) : '', place = way(o) && o.body.details ? `${w.to} \u2068${o.body.details}\u2069` : m === 'pickup' && !o.booked && here ? `${w.at} \u2068${here}\u2069` : '';
    const second = o.booked ? '' : got('so-btn so-alt');   // under Pay: a button too, and clearly the second one
    const map = m === 'pickup' && place && [...document.querySelectorAll('.footer-action[href*="map"],a.qa[href*="map"]')][0]?.getAttribute('href'), n = hear(o), ring = !first && n.ring && button('notify:ring', n.ring[1], icon(BELL), quiet);
    const follow = !first && !open && social(), low = first ? (remote ? row([call]) : '') : row([o.booked && button('unbook', w.cancel, '', quiet), ...(late ? [call, chat(o) && link(chat(o), w.wa, use('whatsapp'), quiet)] : [o.booked ? call : ring])]);
    return `${head}<div class="so-actions so-stack${open ? ' is-open' : ''}">${under ? `<p class="oc-under oc-mid">${esc(under)}</p>` : ''}${place ? row([`<p class="oc-under">${esc(place)}</p>`, map && link(map, w.dir, icon(PIN), quiet)]) : ''}
      ${open ? `<div class="oc-card oc-pay"><button class="oc-text text-link oc-back" type="button" data-oc="pay">${icon('M15 5l-7 7 7 7')}<span>${esc(w.pay)}${total ? ` <bdi>${esc(o.bill.total)}</bdi>` : ''}</span></button>${waysHTML(o)}</div>` + (first ? '' : second) : first ? got('so-btn') + (pays ? pay('so-btn so-alt') : '') : pays ? pay('so-btn') + second : got('so-btn')}
      ${low}${o.ready ? '' : said(n)}</div>${follow ? `<div class="oc-follow"><span>${esc(w.follow)}</span><div>${follow}</div></div>` : ''}`;
  };
  /** The paper's one line and its stamp, where the pager's own words don't fit: undefined for those. */
  const say = o => (o.off || o.got ? undefined : o.booked ? w.booked(when(o.due)) : way(o) ? w.way : o.ready && mode(o) === 'pickup' ? w.come : undefined);
  const stamp = o => (o?.booked ? w.S.booked : o && way(o) ? w.S.way : undefined);

  // --- after "I got it": the thanks, kept until the guest closes it or three hours have gone ---
  let thanks;
  const thank = o => {
    if (o) write(AFTER, { at: Date.now(), n: (o.body?.customerName || '').trim().split(/\s+/)[0], s: o.stamp ? 1 : 0 });
    const kept = read(AFTER), review = !read(ASKED) && google(), links = social(), card = read(`nextap:stamps:${slug}`)?.card;
    thanks?.remove();
    if (!kept || Date.now() - kept.at > 180 * MIN || !(review || links || kept.s)) return write(AFTER);
    dress();
    thanks = Object.assign(document.createElement('section'), { className: 'oc-card oc-thanks' });
    const drawn = kept.s && card && window.SiteStamps?.places?.(card.stamps || (card.rewardsReady ? card.stampsNeeded : 0), card.stampsNeeded);
    thanks.innerHTML = `<h2 class="cart-heading">${esc(w.enjoy(kept.n))}</h2>${drawn ? `<p class="cart-card-title">${esc(w.stamp)}</p><div class="oc-stamps" aria-hidden="true">${drawn}</div><p class="oc-under">${esc(w.of(card.stamps || card.stampsNeeded, card.stampsNeeded))}</p>` : ''}
      ${review ? `<p>${esc(w.how)}</p>${link(review.href, w.rate, use('google'), 'so-btn', ' target="_blank" rel="noopener" data-oc="rate"')}${button('nope', w.nope, '', quiet)}` : ''}${links ? `<p class="oc-under">${esc(w.followS)}</p><div class="oc-socs">${links}</div>` : ''}${review ? '' : button('close', w.close, '', quiet)}`;
    list.prepend(thanks);
  };

  // --- "Cancel this order?" ---
  let sheet;
  const askFirst = (title, about, yes, run) => {
    sheet ||= document.body.appendChild(Object.assign(document.createElement('dialog'), { className: 'oc-ask' }));
    sheet.innerHTML = `<p class="cart-heading">${esc(title)}</p><p>${esc(about)}</p>${button('no', w.no)}${button('yes', yes, '', 'so-btn so-alt')}`;
    const move = back => (!sheet.animate || matchMedia('(prefers-reduced-motion: reduce)').matches ? Promise.resolve() : sheet.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: back ? 260 : 380, easing: 'cubic-bezier(0.23,1,0.32,1)', direction: back ? 'reverse' : 'normal' }).finished.catch(() => {}));
    sheet.oncancel = e => { e.preventDefault(); sheet.onclick({ target: sheet }); };
    sheet.onclick = e => { const act = e.target === sheet ? 'no' : e.target.closest('[data-oc]')?.dataset.oc; if (!act) return; sheet.onclick = null; if (act === 'yes') run(); move(1).then(() => sheet.close()); };
    sheet.showModal(); move();
  };
  // the order's items go back in the cart, at the menu's prices of now (empty-cart.js's way, from the last order this phone kept)
  const putBack = () => { try { const id = data.catalog.pageId, last = localStorage.getItem(`nextap:last:${id}`); if (last) localStorage.setItem(`nextap:cart:${id}`, JSON.stringify({ ...JSON.parse(last), updatedAt: Date.now() })); } catch { return; } window.Cart?.sync(); };
  const cancelled = o => {
    const card = Object.assign(document.createElement('section'), { className: 'cart-card so-card', innerHTML: `<h2 class="cart-heading" role="status">${esc(w.off)}</h2><div class="oc-card"><p class="oc-under">${esc(w.offS)}</p><div class="oc-sum">${pile(o)}</div><div class="so-actions">${button('back', w.back)}${button('close', w.close, '', quiet)}</div></div>` });
    dress(); list.append(card);
  };
  const orderOf = host => (read(`nextap:made:${slug}`) || []).find(o => o.id === host?.dataset.order);
  // each tap on this file's own buttons; the others reach their own files
  document.addEventListener('click', e => {
    const at = e.target.closest?.('[data-oc]'), act = at?.dataset.oc, host = at?.closest('section');
    if (!act || at.closest('.oc-ask')) return;
    const o = orderOf(host), copy = text => navigator.clipboard?.writeText(text).catch(() => {});
    if (act === 'cancel') askFirst(w.sure, host.querySelector('.oc-names')?.textContent || '', w.yes, () => { host.querySelector('[data-sent=drop]')?.click(); host.querySelector('[data-sent=drop]')?.click(); });
    if (act === 'hide') askFirst(w.hideSure, '', w.hideYes, () => { host.querySelector('[data-sent=hide]')?.click(); host.querySelector('[data-sent=hide]')?.click(); });
    if (act === 'unbook') askFirst(w.sure, lines(o).join(ar ? '، ' : ', '), w.yes, () => fetch(`/api/pager/${encodeURIComponent(slug)}/cancel`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId: o.id }) }).then(async r => { if (r.ok) { window.SiteOrderReady?.news(o.id, { state: 'cancelled' }); window.SiteOrderReady?.end(o.id); cancelled(o); window.SiteOrderReady?.returned(await r.json()); } else window.SiteOrderReady?.ask(o.id); }).catch(() => {}));
    if (act === 'pay') { const go = window.SiteSections?.(); paying[paying.has(o.id) ? 'delete' : 'add'](o.id); repaint(); go?.(); }
    if (act === 'link') copy(amount(o));
    if (act === 'account') { copy(at.dataset.copy); const note = at.querySelector('small'); note.textContent = w.copied; window.siteTap?.(); setTimeout(() => { note.textContent = w.copy; }, 1600); }
    if (act === 'wallet') { const box = document.getElementById(at.getAttribute('aria-controls'))?.querySelector('input'); if (box) { box.value = amount(o); box.dispatchEvent(new Event('input')); } }
    if (act === 'back') { putBack(); host.querySelector('[data-got="1"]')?.click(); if (!o) host.remove(); }
    if (act === 'rate' || act === 'nope') { write(ASKED, 1); setTimeout(() => (host?.classList.contains('oc-thanks') ? thank() : at.remove()), act === 'rate' ? 600 : 0); }
    if (act === 'close') { if (host === thanks) write(AFTER); host.remove(); }
  }, true);
  const repaint = () => { window.SiteOrderReady?.paint(); window.SiteSentOrder?.paint?.(); };

  let styled;
  const dress = () => { if (!styled) { styled = 1; document.head.append(Object.assign(document.createElement('style'), { textContent: CSS })); } };
  const CSS = `.cart-card:has(>.oc-card){gap:12px;padding:0;background:none}.or-top.or-top{padding:0 0 16px;background:var(--white)}.or-top>.cart-heading{padding:16px 16px 0}.or-top>.oc-card{padding-block:0}.or-tip.cart-card{display:none}
.oc-card{display:flex;flex-direction:column;gap:18px;padding:16px;border-radius:var(--radius-card);background:var(--white);color:var(--black);font:400 var(--fs-body)/1.4 'Open Sans',Tajawal,sans-serif}.oc-card :is(p,ol){margin:0}
.oc-i{flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.oc-under{margin:0;color:var(--black);font:400 var(--fs-body)/1.4 'Open Sans',Tajawal,sans-serif}.oc-mid{text-align:center;text-wrap:balance}
.oc-steps{display:grid;grid-template-columns:repeat(3,1fr);padding:0;list-style:none}.oc-steps li{position:relative;display:grid;justify-items:center;gap:8px;font-size:13px;color:var(--small-txt)}.oc-steps i{display:grid;place-items:center;box-sizing:border-box;width:22px;height:22px;border:2px solid var(--secondary);border-radius:50%}
.oc-steps li+li::before{content:"";position:absolute;top:10px;inset-inline-end:calc(50% + 15px);width:calc(100% - 30px);height:2px;background:var(--secondary)}.oc-steps .is-done{color:var(--primary);font-weight:600}.is-done i{border-color:var(--primary);background:var(--primary);color:var(--white)}.oc-steps .is-now{color:var(--primary)}.oc-steps .is-now::before{background:var(--accent)}.is-now i{border-color:var(--accent)}.is-now i::after{content:"";width:8px;height:8px;border-radius:50%;background:var(--accent)}
.oc-sum{display:flex;align-items:center;gap:12px;min-height:44px;padding:0;border:0;background:none;color:var(--black);font:400 13px/1.35 'Open Sans',Tajawal,sans-serif;text-align:start}.oc-names{flex:1;min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}.oc-sum .oc-i{color:var(--primary);transition:transform 240ms ease}.oc-sum[aria-expanded=true] .oc-i{transform:rotate(180deg)}
.oc-pile{display:flex}.oc-pile img{width:36px;height:36px;border-radius:8px;object-fit:cover;box-shadow:0 0 0 2px var(--white)}.oc-pile img+img{margin-inline-start:-14px}
.so-items{list-style:none;margin:0;padding:0;display:grid;gap:8px}.so-items li{display:flex;gap:12px}.so-items b{flex:none;min-width:24px;font:600 var(--fs-body)/1.35 Poppins,sans-serif;color:var(--primary)}.so-name small{display:block;color:var(--small-txt);font-size:var(--fs-small)}
.oc-card .so-actions,.so-stack.so-actions{display:grid;grid-template-columns:1fr;margin:0}.oc-card .so-btn,.so-stack .so-btn{height:50px;font-size:var(--fs-body-lg);gap:10px}.so-btn:not(.so-alt)>.oc-w{filter:brightness(0) invert(1)}
.oc-askd{color:var(--small-txt);font-size:13px;text-align:center}.oc-askd button{min-height:44px;padding:0 4px;border:0;background:none;color:var(--primary);font:600 13px/1.2 'Open Sans',Tajawal,sans-serif;text-decoration:underline;text-underline-offset:3px}.oc-fours{display:flex}.oc-four{flex:1;display:grid;justify-items:center;gap:6px;min-height:44px;padding:0;border:0;background:none;color:var(--primary);font:400 var(--fs-small)/1.2 'Open Sans',Tajawal,sans-serif;text-align:center;text-decoration:none}
.oc-text{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 12px;border:0;background:none;color:var(--primary);font:600 var(--fs-body)/1.2 'Open Sans',Tajawal,sans-serif;text-decoration:none}
.oc-row{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-block:-4px}.oc-row>:only-child{margin:auto}.oc-row .oc-under{padding-inline-start:12px;text-align:start}
.oc-pay{gap:0;padding:8px 16px;text-align:start}.oc-back{justify-content:start;padding:0;font:600 var(--fs-body-lg)/1.3 Poppins,Tajawal,sans-serif}[dir=rtl] .oc-back .oc-i{transform:scaleX(-1)}
.oc-way{display:grid;grid-template-columns:28px 1fr;column-gap:14px;align-items:center;min-height:54px;padding:0;border:0;background:none;box-shadow:none;color:var(--primary);font:600 var(--fs-body)/1.3 'Open Sans',Tajawal,sans-serif;text-align:start;text-decoration:none}.oc-way>svg{grid-row:1/3;justify-self:center}.oc-way>span{align-self:end}.oc-way>small{grid-column:2;align-self:start;color:var(--small-txt);font:400 var(--fs-small)/1.3 'Open Sans',Tajawal,sans-serif}
.oc-follow{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-inline-start:12px;font-size:13px}.oc-follow>div,.oc-socs{display:flex;gap:8px}.oc-socs{justify-content:center}.oc-soc{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--primary);color:var(--primary)}.oc-soc svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.pg-card .so-btn{height:50px;font-size:var(--fs-body-lg)}.pg-card .so-alt{background:var(--white)}.pg-card>.so-stack.so-actions{margin:6px 4px 0}.pg-card .oc-text,.pg-card .oc-way{height:auto}.pg-card .oc-follow{margin:8px 4px 0}
.oc-thanks p{text-wrap:balance}.oc-thanks{align-items:center;gap:12px;padding:30px 20px 20px;text-align:center}.oc-thanks .cart-heading{font-size:24px}.oc-thanks .so-btn{align-self:stretch;height:50px;font-size:var(--fs-body-lg)}.oc-stamps{display:grid;grid-template-columns:repeat(5,44px);gap:8px}
.oc-ask{box-sizing:border-box;width:100%;max-width:430px;margin:auto auto 0;padding:20px 16px 30px;border:0;border-radius:20px 20px 0 0;background:var(--white);color:var(--black);font:400 var(--fs-body)/1.4 'Open Sans',Tajawal,sans-serif}.oc-ask[open]{display:grid;gap:14px}.oc-ask p{margin:0}.oc-ask::backdrop{background:rgb(20 4 10/.55)}.oc-ask .so-btn{height:50px;font-size:var(--fs-body-lg)}`;
  dress();
  window.SiteOrderCard = { lost, sent, made, say, stamp, thank, cancelled };
  if (read(AFTER)) thank();
})();

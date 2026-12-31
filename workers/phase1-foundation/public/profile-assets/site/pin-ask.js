/* A cashier asks to use the customer's gift (owner, Dec 30), and the gift once staff put it on. order-ready.js hands each answer
   about this phone's order to window.SitePinAsk(id, reply, had): `giftAsk` opens a window by itself, after any open one has closed,
   with the gift, the old and the new total, the PIN field, "Use my gift" and "Not now"; it says what happened and closes by itself
   when the request ends elsewhere. `applied` changes the order's total wherever this phone keeps or shows it, and names the gift on
   a line of its own; the kept order carries both, so they survive a refresh. `had`, the kept order whose gift the answer says is
   gone (order-ready.js decides which answers say so), puts the old total back. Loads pin-kit.js. Excludes the sockets and checks
   (order-ready.js, sent-order.js) and the request's rules (domain/loyalty-gift-ask.ts). Exposes window.SitePinAsk. */
(() => {
  if (globalThis.SitePinAsk) return;
  const load = name => new Promise((resolve, reject) => {
    const path = `/profile-assets/site/${name}.js`;
    document.body.append(Object.assign(document.createElement('script'), { src: JSON.parse(document.getElementById('nextap-asset-map')?.textContent || '{}')[path] || path, onload: resolve, onerror: reject }));
  });

  const make = () => {
    const K = globalThis.SitePin, { esc, ar, money, field, button, link, errorLine } = K, data = globalThis.__nextapSiteData;
    const w = ar
      ? { title: 'المقهى يطلب استخدام هديتك', now: 'الإجمالي الآن', after: 'بعد الهدية', use: 'استخدم هديتي', no: 'ليس الآن', gift: 'الهدية', total: 'الإجمالي الجديد',
        done: 'تم. الإجمالي الجديد {t}.', expired: 'انتهى وقت الطلب. هديتك ما زالت معك.', ended: 'سحب المقهى الطلب. لم تُستخدم هديتك.', cancelled: 'تم إلغاء الطلب. لم تُستخدم هديتك.',
        held: 'هديتك محجوزة على طلب آخر.', none: 'لا توجد هدية جاهزة في بطاقتك.', has: 'هذا الطلب عليه هدية بالفعل.', changed: 'تغيّر العرض أو الأسعار. اسأل الكاشير.',
        other: 'تعذّر استخدام الهدية في هذا الطلب. اسأل الكاشير.', phone: 'لا يمكن الرد من هذا الهاتف. اسأل المدير.' }
      : { title: 'The café asks to use your gift', now: 'Total now', after: 'With your gift', use: 'Use my gift', no: 'Not now', gift: 'Gift', total: 'New total',
        done: 'Done. Your new total is {t}.', expired: 'The request timed out. You still have your gift.', ended: 'The café took the request back. Your gift was not used.', cancelled: 'This order was cancelled. Your gift was not used.',
        held: 'Your gift is waiting on another order.', none: 'No gift is ready on your card.', has: 'This order already has a gift.', changed: 'The offer or prices changed. Ask the cashier.',
        other: 'The gift could not go on this order. Ask the cashier.', phone: 'This phone cannot answer. Ask the manager.' };
    const REFUSED = { no_ask: w.ended, order_cancelled: w.cancelled, held: w.held, no_gift: w.none, has_gift: w.has, rules_changed: w.changed, prices_changed: w.changed, not_found: w.phone };
    const STAYS = ['wrong_pin', 'pin_locked', 'rate_limited', 'invalid_pin', 'internal_error'];   // the request still waits
    const MARK = `nextap:ask:${K.slug}`, SENT = `nextap:sent:${K.slug}`, LAST = `nextap:last:${data.catalog?.pageId}`;
    const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
    const write = (key, value) => { try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage is optional */ } };
    const card = () => { try { return localStorage.getItem(`nextap:card:${K.slug}`) || ''; } catch { return ''; } };
    K.style(`#pin-ask [data-part="surface"]{transform-origin:50% 50%}.pin-sums{display:flex;flex-direction:column;gap:4px;font:400 var(--fs-body)/1.5 'Open Sans',Tajawal,sans-serif;color:var(--small-txt)}
.pin-sums p{display:flex;justify-content:space-between;gap:var(--space-3)}.pin-sums .pin-new{color:var(--primary);font-weight:600;font-size:var(--fs-body-lg)}`);

    // --- the gift on the order, and off it again: its total, a row of the receipt and a line on its card ---
    const number = /[\d.,]*\d/;
    const priced = (text, minor) => text.replace(number, (minor / 100).toFixed(2));
    // `change` on every record this phone keeps of the order; what it answers for the screen, or nothing when none changed
    const records = (id, change) => {
      const made = globalThis.SiteOrderReady?.find(id), mine = made && change(made);
      if (mine) globalThis.SiteOrderReady.save();
      const sent = [].concat(read(SENT) || []), kept = sent.find(x => x.id === id), theirs = kept && change(kept);
      if (theirs) write(SENT, sent);
      return mine || theirs;
    };
    // c: the total before and now, the receipt's row, and whether the gift is on
    const show = (id, c) => {
      const last = read(LAST);
      if (last && c.from && last.total === c.from) write(LAST, { ...last, total: c.total });
      globalThis.SiteOrderReady?.paint();
      globalThis.SiteSentOrder?.paint?.();
      // a receipt already drawn: its paper on the card, or the one still open
      for (const root of [document.querySelector(`[data-order="${CSS.escape(id)}"]`), document.getElementById(id)]) {
        const sums = root?.querySelector('.cf-sums'), sum = root?.querySelector('.cf-total strong');
        if (sum) sum.textContent = c.total;
        if (!sums) continue;
        const line = [...sums.children].find(l => l.querySelector('dt')?.textContent === c.row[0]);
        if (!c.on) line?.remove();
        else if (!line) {
          const added = sums.appendChild(document.createElement('div'));
          added.append(Object.assign(document.createElement('dt'), { textContent: c.row[0] }), Object.assign(document.createElement('dd'), { textContent: c.row[1], dir: 'auto' }));
        }
      }
    };
    const patch = (id, a) => {
      const gift = (ar ? a.ar || a.en : a.en || a.ar) || '', label = `${w.gift}: ${gift}`, shown = money(a.total, a.currency);
      const c = records(id, order => {
        // an older answer may still carry a gift that has gone since
        if (order.off || order.lost || order.giftGone || order.gifted === a.total) return;
        const bill = order.bill || {}, was = order.was ?? bill.total ?? '', before = Math.round(Number(number.exec(was)?.[0].replace(/,/g, '')) * 100);
        const total = was ? priced(was, a.total) : shown;
        const row = [label, before > a.total ? `−${money(before - a.total, a.currency)}` : ''];
        Object.assign(order, { gifted: a.total, was, giftRow: label, giftLine: `${label} · ${w.total} ${shown}`, bill: { ...bill, total, sums: [...(bill.sums || []).filter(r => r[0] !== label), row] } });
        return { from: was, total, row, on: true };
      });
      if (c) show(id, c);
    };
    // lost, back, or the order is over. `charge`: what staff charge for a lost one
    const unpatch = (id, charge, had) => {
      const off = order => {
        if (order.gifted === undefined) return;
        const bill = order.bill || {}, was = order.was || '', total = charge === undefined ? was : priced(was, charge), row = [order.giftRow];
        const from = was ? priced(was, order.gifted) : '';
        order.bill = { ...bill, total, sums: (bill.sums || []).filter(r => r[0] !== order.giftRow) };
        order.giftGone = 1;   // an order has one gift ever
        for (const key of ['gifted', 'was', 'giftRow', 'giftLine']) delete order[key];
        return { from, total, row };
      };
      // the order may have left this phone by now (not accepted, cancelled): its copy still corrects "Order again"
      const c = records(id, off) || off(had);
      if (c) show(id, c);
    };

    // --- the window: it rises and fades as the page's windows opened from no button do (group-cart.js) ---
    const d = K.win('pin-ask'), box = d.querySelector('[data-part="surface"]');
    const asks = new Map();
    let cur, timer, waiting, moving;
    const motion = (opening, done) => {
      for (const a of moving || []) a.cancel();
      if (!box.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return done?.();
      const css = getComputedStyle(document.documentElement), token = name => css.getPropertyValue(name).trim();
      const ms = parseFloat(token(opening ? '--md-open' : '--md-close')) || 300, easing = token('--md-ease') || 'ease-out';
      const frames = [{ transform: 'translateY(24px) scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], options = { duration: ms, easing, fill: opening ? 'none' : 'forwards' };
      moving = [box.animate(opening ? frames : [...frames].reverse(), options), d.querySelector('.md-overlay').animate({ opacity: opening ? [0, 1] : [1, 0] }, options)];
      moving[0].finished.then(() => done?.(), () => {});
    };
    const hide = () => {
      clearTimeout(timer);
      if (!cur) return;
      cur.over = cur.closing = true;
      // a newer request that came while this one was closing stays, and opens next
      motion(false, () => { for (const a of moving || []) a.cancel(); d.close(); if (asks.get(cur.id)?.until === cur.ask.until) asks.delete(cur.id); cur = null; next(); });
    };
    const result = words => {
      clearTimeout(timer);
      cur.over = true;
      box.innerHTML = K.title(d.id, w.title) + `<p class="pin-say" role="status">${esc(words)}</p><button class="pay-btn primary" type="button" data-pin="ok">${esc(SiteCopy.t('Close'))}</button>`;
      box.querySelector('[data-pin="ok"]').addEventListener('click', hide);
      box.focus({ preventScroll: true });
      timer = setTimeout(hide, 6000);
    };
    const success = (total, currency) => result(w.done.replace('{t}', money(total, currency)));

    const answer = async (body) => {
      const mine = cur;
      mine.busy = true;
      write(MARK, `${mine.id}:${mine.ask.until}`);
      const a = await K.call('use', { orderId: mine.id, ...body });
      mine.busy = false;
      if (!(a.applied || a.declined)) write(MARK);
      return cur === mine && !mine.closing ? a : null;
    };
    const no = async () => {
      if (!cur || cur.busy) return;
      if (cur.over) return hide();
      if (!box.querySelector('[data-pin="no"]')) return draw();   // Escape in "Forgot PIN" goes back
      const a = await answer({ decline: true });
      if (!a) return;
      if (a.declined || a.error === 'no_ask') return hide();
      const form = box.querySelector('form');
      form ? K.say(form, K.why(a)) : hide();
    };

    const draw = said => {
      const { ask } = cur, token = card();
      box.innerHTML = K.title(d.id, w.title) + `<p class="pin-say"><b>${esc((ar ? ask.ar || ask.en : ask.en || ask.ar) || '')}</b></p>
<div class="pin-sums"><p><span>${esc(w.now)}</span><bdi>${esc(money(ask.totalMinor, ask.currency))}</bdi></p><p class="pin-new"><span>${esc(w.after)}</span><bdi>${esc(money(ask.withGiftMinor, ask.currency))}</bdi></p></div>
<form>${field('pin', 'pin', K.w.pin)}${errorLine()}${button(w.use)}<button class="pay-btn" type="button" data-pin="no">${esc(w.no)}</button>${token ? link('forgot', K.w.forgot) : ''}</form>`;
      const form = box.querySelector('form');
      if (said) K.say(form, said);
      form.querySelector('[data-pin="no"]').addEventListener('click', no);
      form.querySelector('[data-pin="forgot"]')?.addEventListener('click', () => K.forgot(d, { token }, () => draw(), () => draw(K.w.done)));
      K.send(form, async v => {
        if (v.pin.length < 4) return K.say(form, K.w.short, 'pin');
        const a = await answer({ pin: v.pin });
        K.empty(form);
        if (!a) return;
        // the live connection may have said the gift is on while this answer was lost
        const on = a.applied ? { total: a.totalMinor, currency: a.currency, en: a.gift?.en, ar: a.gift?.ar } : cur.applied;
        if (on) {
          patch(cur.id, on);
          success(on.total, on.currency);
          try { localStorage.setItem(`nextap:pin:${K.slug}`, '1'); } catch { /* storage is optional */ }
          return window.SiteStamps?.({});
        }
        if (a.status === 0 || STAYS.includes(a.error)) return K.say(form, a.error === 'wrong_pin' ? `${K.w.wrong}. ${K.w.noPin}` : K.why(a), 'pin');
        result(a.error === 'no_ask' && over(cur.ask) ? w.expired : REFUSED[a.error] || w.other);
      });
    };

    // not over another window, the intro, a page turning or a film (order-ready.js waits the same way)
    const covered = () => document.querySelector('dialog[open],.cf-overlay') || window.__pageSlide || ['wait', 'on', 'run'].includes(document.documentElement.dataset.intro)
      || document.elementFromPoint?.(innerWidth / 2, innerHeight / 2)?.shadowRoot;
    function next() {
      clearTimeout(waiting);
      const [id, ask] = asks.entries().next().value || [];
      if (cur || !id) return;
      if (covered()) return void (waiting = setTimeout(next, 500));
      cur = { id, ask };
      draw();
      d.showModal();
      K.fit();
      box.focus({ preventScroll: true });
      motion(true);
      expire();
    }
    // `until`: the server's clock, in ms
    const over = ask => Date.now() >= ask.until;
    function expire() {
      clearTimeout(timer);
      const left = cur.ask.until - Date.now();
      // a phone's clock may be off: never timed past a request's own ten minutes
      if (left > 0) timer = setTimeout(() => cur && !cur.over && !cur.busy && result(w.expired), Math.min(left, 6e5));
    }
    // Escape is "Not now"; a tap beside the window does nothing, so a gift is never answered by a slip
    window.addEventListener('cancel', e => { if (e.target === d) { e.preventDefault(); e.stopPropagation(); no(); } }, true);
    // a browser may close a window on a second Escape whatever the page says
    d.addEventListener('close', () => { if (cur && !cur.closing) { clearTimeout(timer); asks.delete(cur.id); cur = null; next(); } });
    d.addEventListener('click', e => { if (e.target === d || e.target.classList?.contains('md-overlay')) e.stopPropagation(); });

    return (id, reply, had) => {
      if (reply.applied) patch(id, reply.applied);
      else if (had) unpatch(id, reply.total, had);
      if ((reply.applied || had) && cur?.id === id) cur.applied = reply.applied;
      if (reply.giftAsk) {
        if (read(MARK) === `${id}:${reply.giftAsk.until}`) return;
        asks.set(id, reply.giftAsk);
        // a new request on this order while the window still shows the last one: the window shows the new one
        if (cur?.id === id && !cur.closing && !cur.busy && cur.ask.until !== reply.giftAsk.until) { cur = { id, ask: reply.giftAsk }; draw(); return expire(); }
        return next();
      }
      if (!reply.state) return;   // an error says nothing about the request
      const ask = asks.get(id);
      asks.delete(id);
      if (cur?.id !== id || cur.over || cur.busy) return;
      // answered in another tab: nothing to say here
      if (read(MARK) === `${id}:${ask?.until ?? cur.ask.until}`) return hide();
      if (reply.applied) return success(reply.applied.total, reply.applied.currency);
      result(reply.state === 'cancelled' || reply.state === 'ignored' ? w.cancelled : over(cur.ask) ? w.expired : w.ended);
    };
  };

  let ready;
  globalThis.SitePinAsk = (id, reply, had) => {
    ready ||= (globalThis.SitePin ? Promise.resolve() : load('pin-kit')).then(make);
    return ready.then(hear => hear(id, reply, had), () => { ready = 0; });
  };
})();

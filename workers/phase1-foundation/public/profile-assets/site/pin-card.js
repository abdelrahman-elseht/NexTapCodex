/* The gift PIN on the stamps card (owner, Dec 30). A quiet link under the stamps sets a PIN, or changes it and its email, only on a
   phone the server lets do that: one that keeps the card token of its own order, or its own free-item code. In gift-help.js's
   window ("Use my free item", a browser without the code) the phone number and PIN bring the code to this browser. Loaded by cart.js
   for a phone that keeps a stamps card, and by the empty cart's "Have a gift?" on one that keeps none; loads pin-kit.js. Never a number's card, PIN or email is told apart: the server's own
   answers are said. Excludes the card (stamps.js) and the cashier's request (pin-ask.js). */
(() => {
  if (globalThis.SitePinCard) return;
  globalThis.SitePinCard = true;
  const load = name => new Promise((resolve, reject) => {
    const path = `/profile-assets/site/${name}.js`;
    document.body.append(Object.assign(document.createElement('script'), { src: JSON.parse(document.getElementById('nextap-asset-map')?.textContent || '{}')[path] || path, onload: resolve, onerror: reject }));
  });

  const make = () => {
    const K = globalThis.SitePin, { esc, ar, slug, title, close, field, button, link, errorLine } = K;
    const w = ar
      ? { set: 'أنشئ رقمًا سريًا لهداياك', change: 'غيّر الرقم السري أو البريد', setTitle: 'أنشئ رقمًا سريًا', why: 'يطلبه المقهى قبل استخدام هديتك، فلا يستخدمها غيرك.',
        emailWhy: 'إذا نسيت الرقم السري، نرسل إليك كودًا على بريدك.', have: 'لدي رقم سري بالفعل', exists: 'لهذه البطاقة رقم سري بالفعل. غيّره من هنا.', saved: 'تم الحفظ. سيطلبه المقهى قبل استخدام هديتك.',
        changed: 'تم الحفظ.', manager: 'اطلب من المدير السماح لك، ثم احفظ الرقم السري خلال 15 دقيقة.', keep: 'رقم جديد (اتركه فارغًا إذا لم تغيّره)', nothing: 'اكتب رقمًا سريًا جديدًا أو بريدًا إلكترونيًا',
        getSay: 'لديك رقم سري؟ احصل على هديتك في هذا المتصفح.', phone: 'رقم هاتفك', get: 'انقل هديتي هنا', got: 'تم. أغلق النافذة واضغط «اعرض الكود».',
        save: 'احفظ', cleared: 'مسح المدير رقمك السري؟ أنشئ رقمًا جديدًا', held: 'هديتك على طلب ما زال قيد الانتظار.', none: 'لا توجد هدية جاهزة في بطاقتك الآن.', pair: 'رقم الهاتف أو الرقم السري غير صحيح' }
      : { set: 'Set a PIN for your gifts', change: 'Change PIN or email', setTitle: 'Set a PIN', why: 'The café asks for it before your gift is used, so nobody else can use it.',
        emailWhy: 'If you forget your PIN, we send a code there.', have: 'I already have a PIN', exists: 'This card already has a PIN. Change it here.', saved: 'Saved. The café will ask for it before your gift is used.',
        changed: 'Saved.', manager: 'Ask the manager to allow it, then save your PIN within 15 minutes.', keep: 'New PIN (empty keeps the old one)', nothing: 'Type a new PIN or an email',
        getSay: 'Have a PIN? Get your gift in this browser.', phone: 'Your phone number', get: 'Get my gift here', got: 'Done. Close this, then tap "Show my code".',
        save: 'Save', cleared: 'PIN cleared by the manager? Set a new one', held: 'Your gift is on an order that is still waiting.', none: 'No gift is ready on this card now.', pair: 'Wrong number or PIN' };
    const KEY = `nextap:stamps:${slug}`, CARD = `nextap:card:${slug}`, VIEW = `nextap:view:${slug}`, PIN = `nextap:pin:${slug}`;
    const get = key => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
    const put = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage is optional */ } };
    const kept = () => { try { return JSON.parse(get(KEY)); } catch { return null; } };
    // what this phone can prove: its own order's card token (not one only for looking), and its own free-item code
    const own = () => { const token = get(CARD), code = kept()?.code; return { ...(token && token !== get(VIEW) ? { token } : {}), ...(code ? { code } : {}) }; };

    let d, box;
    const show = (html, run) => {
      box.innerHTML = html;
      const form = box.querySelector('form');
      if (form) K.send(form, v => run(form, v));
      box.focus({ preventScroll: true });
      return form;
    };
    const done = words => show(title(d.id, words === w.saved ? w.setTitle : w.change) + close() + `<p class="pin-say" role="status">${esc(words)}</p><button class="pay-btn primary" type="button" data-md-close>${esc(SiteCopy.t('Close'))}</button>`);
    const email = () => `${field('email', 'email', K.w.email)}<p class="pay-note">${esc(w.emailWhy)}</p>`;
    const saved = words => { put(PIN, '1'); done(words); look(); };

    const setView = () => {
      const form = show(title(d.id, w.setTitle) + close() + `<form><p class="pin-say">${esc(w.why)}</p>${field('new', 'pin', K.w.newPin)}${field('new', 'again', K.w.again)}` + email() + `${errorLine()}${button(w.save)}${link('change', w.have)}</form>`, async (form, v) => {
        if (!K.twice(form, v)) return;
        const a = await K.call('set', { ...own(), pin: v.pin, ...(v.email ? { email: v.email } : {}) });
        if (a.saved) return saved(w.saved);
        if (a.error === 'pin_exists') { put(PIN, '1'); look(); return changeView(w.exists); }
        K.say(form, a.error === 'ask_manager' ? w.manager : K.why(a), a.error === 'invalid_email' ? 'email' : 'pin');
      });
      form.querySelector('[data-pin="change"]').addEventListener('click', () => changeView());
    };
    const changeView = said => {
      const form = show(title(d.id, w.change) + close() + `<form>${said ? `<p class="pin-say" role="status">${esc(said)}</p>` : ''}${field('pin', 'old', K.w.pin)}${field('new', 'pin', w.keep)}${field('new', 'again', K.w.again)}` + email() + `${errorLine()}${button(w.save)}${link('forgot', K.w.forgot)}${link('new', w.cleared)}</form>`, async (form, v) => {
        if (v.old.length < 4) return K.say(form, K.w.short, 'old');
        if ((v.pin || v.again) && !K.twice(form, v)) return;
        if (!v.pin && !v.email) return K.say(form, w.nothing, 'pin');
        const a = await K.call('change', { token: get(CARD), pin: v.old, ...(v.pin ? { newPin: v.pin } : {}), ...(v.email ? { email: v.email } : {}) });
        if (a.saved) { K.empty(form); return saved(w.changed); }
        K.say(form, a.error === 'wrong_pin' ? `${K.w.wrong}. ${K.w.noPin}` : K.why(a), a.error === 'invalid_email' ? 'email' : a.error === 'weak_pin' ? 'pin' : 'old');
      });
      form.querySelector('[data-pin="forgot"]').addEventListener('click', () => K.forgot(d, { token: get(CARD) }, () => changeView(), () => saved(w.changed)));
      // this phone keeps that it has a PIN, and only the server knows a manager cleared it: the way back to setting one stays open
      form.querySelector('[data-pin="new"]').addEventListener('click', () => setView());
    };

    // gift-help.js's window: the number and PIN bring this browser the code
    const unlock = g => {
      if (g.dataset.pin) return;   // once: a repaint of the card must not put the form into what the window says now
      g.dataset.pin = '1';
      const surface = g.querySelector('[data-part="surface"]'), part = document.createElement('div');
      g.classList.add('pin-win');
      const heading = surface.querySelector('.pay-title').textContent;
      part.className = 'pin-unlock';
      part.innerHTML = `<form><p class="pin-say">${esc(w.getSay)}</p>${field('phone', 'phone', w.phone)}${field('pin', 'pin', K.w.pin)}${errorLine()}${button(w.get)}${link('forgot', K.w.forgot)}<p class="pay-note">${esc(K.w.noPin)}</p></form>`;
      surface.querySelector('.pay-title').after(part);
      const home = [...surface.childNodes], form = part.querySelector('form');
      const back = () => surface.replaceChildren(...home);
      g.addEventListener('close', () => { back(); K.empty(form); document.querySelector('.cart-code')?.focus({ preventScroll: true }); });
      const said = words => {
        surface.innerHTML = title('gift-help', heading) + close() + `<p class="pin-say" role="status">${esc(words)}</p><button class="pay-btn primary" type="button" data-md-close>${esc(SiteCopy.t('Close'))}</button>`;
        surface.focus({ preventScroll: true });
      };
      K.send(form, async v => {
        if (!v.phone) return K.say(form, K.w.badPhone, 'phone');
        if (v.pin.length < 4) return K.say(form, K.w.short, 'pin');
        const a = await K.call('unlock', { phone: v.phone, pin: v.pin, gift: 1 });
        K.empty(form);
        if (a.state === 'card' && a.token) {
          const { token, code, status, ...card } = a, had = get(CARD);
          // the same number's token stays (it may be the one that sets a PIN); another number's is replaced, for looking only
          const same = had.slice(0, 42) === token.slice(0, 42);
          if (!same) { put(CARD, token); put(VIEW, token); }
          put(KEY, JSON.stringify({ at: Date.now(), t: (same ? had : token).slice(-8), card, d: 0, code }));
          put(PIN, '1');
          said(code ? w.got : card.held ? w.held : w.none);
          return window.SiteStamps?.();
        }
        if (a.state) return said(w.none);
        K.say(form, a.error === 'wrong_pin' ? `${w.pair}. ${K.w.noPin}` : K.why(a), a.error === 'invalid_phone' ? 'phone' : 'pin');
      });
      part.querySelector('[data-pin="forgot"]').addEventListener('click', () => {
        const phone = form.elements.phone.value.trim();   // the server reads Arabic digits, spaces and a +
        if (!phone) return K.say(form, K.w.badPhone, 'phone');
        K.forgot(g, { phone }, back, () => { back(); K.say(form, K.w.done); });
      });
    };

    const page = document.getElementById('page-cart');
    function look() {
      // gift-help.js's window is there before any card when the empty cart's "Have a gift?" asked for it
      const help = document.getElementById('gift-help');
      if (help) unlock(help);
      const section = page.querySelector('#cart-stamps section');
      if (!section) return;
      let offer = section.querySelector('.pin-offer');
      if (!own().token && !own().code) return offer?.remove();
      if (!offer) {
        if (!d) { d = K.win('pin-card'); box = d.querySelector('[data-part="surface"]'); d.addEventListener('close', () => { box.replaceChildren(); page.querySelector('.pin-offer')?.focus({ preventScroll: true }); }); }
        offer = Object.assign(document.createElement('button'), { type: 'button', className: 'cart-act pin-offer' });
        for (const [name, value] of [['data-md-trigger', ''], ['aria-controls', d.id], ['aria-haspopup', 'dialog']]) offer.setAttribute(name, value);
        // drawn before the window opens: this runs ahead of the page's own tap handler (morph-dialog.js)
        offer.addEventListener('click', () => (get(PIN) ? changeView() : setView()));
        section.append(offer);
      }
      const words = get(PIN) ? w.change : w.set;
      if (offer.textContent !== words) offer.textContent = words;
    }
    // the cart page, not the card: a browser that kept no card has none until the number and PIN bring one
    new MutationObserver(look).observe(page, { childList: true, subtree: true });
    look();
  };
  (globalThis.SitePin ? Promise.resolve() : load('pin-kit')).then(make, () => { globalThis.SitePinCard = false; });
})();

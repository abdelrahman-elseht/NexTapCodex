/* What the customer's gift PIN screens share (owner, Dec 30): the words, the PIN fields, the calls to /api/loyalty/pin/<slug>/…,
   the server's answers as plain words, the windows, and the forgotten-PIN way (email, code, new PIN). Loaded by pin-ask.js (a
   cashier's request) and pin-card.js (the stamps card), never on its own. A PIN is read from its field at the tap, sent, and the
   field emptied: nothing here stores or logs it. The fields are not password fields, so no browser offers to keep them.
   Excludes what each window is for (pin-ask.js, pin-card.js). Exposes window.SitePin. */
(() => {
  if (globalThis.SitePin) return;
  const site = globalThis.__nextapSiteData, slug = site.publicPageSlug, esc = SiteEscape.html, ar = document.documentElement.lang === 'ar';
  const w = ar
    ? { pin: 'الرقم السري', newPin: 'رقم سري جديد (4 أرقام)', again: 'أعد كتابته', email: 'البريد الإلكتروني (اختياري)', yourEmail: 'بريدك الإلكتروني', code: 'الكود المرسل إلى بريدك',
      short: 'اكتب 4 أرقام', mismatch: 'الرقمان غير متطابقين', wrong: 'الرقم السري غير صحيح', noPin: 'ليس لديك رقم سري؟ اسأل المدير.',
      weak: 'سهل التخمين، مثل 1111 أو 1234. اختر غيره.', badEmail: 'راجع البريد الإلكتروني', badPhone: 'راجع رقم هاتفك', locked: 'محاولات كثيرة. حاول مرة أخرى {t}.',
      rate: 'محاولات كثيرة. انتظر دقيقة.', net: 'لا يوجد اتصال. حاول مرة أخرى.', fail: 'لم ينجح ذلك. حاول مرة أخرى.', forgot: 'نسيت الرقم السري', fresh: 'رقم سري جديد',
      send: 'أرسل لي الكود', sent: 'إذا كان هذا البريد مسجلًا على البطاقة، فالكود في الطريق. صالح 10 دقائق.', save: 'احفظ الرقم الجديد',
      noEmail: 'لا يوجد بريد على بطاقتك؟ اسأل المدير.', emailOff: 'البريد غير متاح الآن. اسأل المدير.', emailLimit: 'لا أكواد أخرى الآن. حاول لاحقًا أو اسأل المدير.',
      badCode: 'الكود غير صحيح أو انتهى', done: 'تم. استخدم الرقم السري الجديد.', back: 'رجوع' }
    : { pin: 'Your PIN', newPin: 'New PIN (4 digits)', again: 'Type it again', email: 'Email (optional)', yourEmail: 'Your email', code: 'Code from the email',
      short: 'Type 4 digits', mismatch: 'The two PINs are not the same', wrong: 'Wrong PIN', noPin: 'No PIN yet? Ask the manager.',
      weak: 'Too easy to guess, like 1111 or 1234. Choose another.', badEmail: 'Check the email address', badPhone: 'Check your phone number', locked: 'Too many tries. Try again {t}.',
      rate: 'Too many tries. Wait a minute.', net: 'No connection. Try again.', fail: 'That did not work. Try again.', forgot: 'Forgot PIN', fresh: 'Get a new PIN',
      send: 'Send me a code', sent: 'If that email is saved for this card, a code is on its way. It works for 10 minutes.', save: 'Save new PIN',
      noEmail: 'No email on your card? Ask the manager.', emailOff: 'Email is not available now. Ask the manager.', emailLimit: 'No more codes for now. Try later or ask the manager.',
      badCode: 'That code is wrong or too old', done: 'Saved. Use your new PIN.', back: 'Back' };

  // Arabic and Persian digits count; anything else typed into a number field is dropped
  const digits = v => String(v).replace(/[٠-٩۰-۹]/g, d => d.charCodeAt(0) & 15).replace(/\D/g, '');
  // the server names the currency by its ISO code; the page shows its own label for it ("ج.م" on an Arabic page)
  const money = (minor, currency) => `${(minor / 100).toFixed(2)}${ar ? '\u00a0' : ' '}${currency === site.currencyCode && site.currency || currency}`;
  const call = (way, body) => fetch(`/api/loyalty/pin/${encodeURIComponent(slug)}/${way}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then(async r => ({ ...await r.json().catch(() => ({})), status: r.status }), () => ({ status: 0 }));
  // when a lock ends: the time, with the day too when it is hours away
  const when = iso => { const at = new Date(iso), days = at - Date.now() > 72e5; return (days ? '' : ar ? 'الساعة ' : 'at ') + at.toLocaleString(ar ? 'ar-EG' : 'en', { ...(days ? { weekday: 'long' } : {}), hour: 'numeric', minute: '2-digit' }); };
  const WHY = { wrong_pin: w.wrong, weak_pin: w.weak, invalid_pin: w.short, invalid_email: w.badEmail, invalid_phone: w.badPhone, rate_limited: w.rate,
    email_unavailable: w.emailOff, email_limit: w.emailLimit, reset_invalid: w.badCode };
  const why = answer => answer.status === 0 ? w.net : answer.error === 'pin_locked' ? w.locked.replace('{t}', when(answer.lockedUntil)) : WHY[answer.error] || w.fail;

  const style = css => document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  // controls are 58px: the page is zoomed down on a narrow phone, and they must stay 44px there
  style(`.pin-win .pay-sheet{text-align:start}.pin-win form{display:flex;flex-direction:column;gap:var(--space-3)}.pin-win .pay-title{padding-inline-end:40px}.pin-win .sheet-close{--hit:-11px}
.pin-win label{display:flex;flex-direction:column;gap:4px;color:var(--small-txt);font:600 var(--fs-small)/1.3 'Open Sans',Tajawal,sans-serif}
.pin-win .pay-input{height:var(--control-xl);text-align:center}.pin-win .pin-num{-webkit-text-security:disc;letter-spacing:.4em;direction:ltr}
.pin-win .pay-input:focus-visible,.pin-win button:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.pin-win .pay-btn,.pin-win .cart-confirm{height:var(--control-xl);flex:none}.pin-win .pin-link{min-height:54px;background:none;box-shadow:none;flex:none;color:var(--primary);font:600 var(--fs-body)/1.3 'Open Sans',Tajawal,sans-serif;text-decoration:underline}
.pin-win .pin-say{color:var(--primary);font:400 var(--fs-body)/1.5 'Open Sans',Tajawal,sans-serif}.pin-err{color:var(--announcement);font:600 var(--fs-body)/1.4 'Open Sans',Tajawal,sans-serif}.pin-err:empty{display:none}`);

  const zoom = () => Number(document.querySelector('.app')?.dataset.scale) || 1;
  // a keyboard over the page: the window keeps to what is still in view, and scrolls inside
  const fit = () => {
    const v = window.visualViewport;
    for (const d of document.querySelectorAll('dialog.pin-win[open]')) {
      d.style.height = v && v.height < innerHeight - 80 ? `${v.height / zoom()}px` : '';
      d.style.top = d.style.height ? `${v.offsetTop / zoom()}px` : '';
    }
  };
  window.visualViewport?.addEventListener('resize', fit);
  const win = id => {
    const d = Object.assign(document.createElement('dialog'), { id, className: 'md-dialog is-center pin-win' });
    d.setAttribute('aria-labelledby', `${id}-t`);
    d.innerHTML = '<div class="md-overlay"></div><div class="md-surface pay-sheet" data-part="surface" tabindex="-1" autofocus></div>';
    document.querySelector('.app').append(d);
    return d;
  };
  const title = (id, words) => `<p class="pay-title" id="${esc(id)}-t">${esc(words)}</p>`;
  const close = () => `<button class="sheet-close" type="button" aria-label="${esc(SiteCopy.t('Close'))}" data-md-close><span class="close-mark" aria-hidden="true"></span></button>`;
  // kind: 'pin' (4 to 6 digits), 'new' (4), 'code' (6, from an email), 'email', 'phone'
  const field = (kind, name, words) => {
    const num = kind === 'pin' || kind === 'new' || kind === 'code';
    const attrs = kind === 'email' ? 'type="email" inputmode="email" autocomplete="email" dir="ltr" maxlength="200"'
      : kind === 'phone' ? 'type="tel" inputmode="tel" autocomplete="tel" dir="ltr" maxlength="20"'
        : 'type="text" inputmode="numeric" data-1p-ignore data-lpignore="true" autocomplete="' + (kind === 'code' ? 'one-time-code' : 'off') + '" data-digits="' + (kind === 'new' ? 4 : 6) + '"';
    // the attributes are fixed text of this file, so they are joined on, not escaped
    return `<label>${esc(words)}` + '<input class="pay-input' + (num ? ' pin-num' : '') + '" ' + attrs + ` name="${esc(name)}"></label>`;
  };
  const button = (words, main = true) => `<button class="pay-btn${main ? ' primary' : ''}" type="submit">${esc(words)}</button>`;
  const link = (act, words) => `<button class="pin-link" type="button" data-pin="${esc(act)}">${esc(words)}</button>`;
  const errorLine = () => '<p class="pin-err" role="alert"></p>';
  document.addEventListener('input', e => {
    const n = e.target.dataset?.digits;
    if (n) e.target.value = digits(e.target.value).slice(0, Number(n));
  });

  const say = (form, words, name) => {
    form.querySelector('.pin-err').textContent = words;
    for (const i of form.querySelectorAll('input')) i.setAttribute('aria-invalid', String(!!words && i.name === name));
    if (words && name) form.elements[name]?.focus();
  };
  // one send at a time; run(values) reads them once, and the number fields are emptied
  const send = (form, run) => {
    let busy = false;
    form.noValidate = true;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (busy) return;
      busy = true; say(form, '');
      const values = Object.fromEntries([...form.querySelectorAll('input')].map(i => [i.name, i.dataset.digits ? digits(i.value) : i.value.trim()]));
      const b = form.querySelector('[type="submit"]'); b?.setAttribute('aria-disabled', 'true');
      try { await run(values); } finally { busy = false; b?.removeAttribute('aria-disabled'); }
    });
  };
  const empty = form => { for (const i of form.querySelectorAll('[data-digits]')) i.value = ''; };
  // the two new PINs of a form, or false with the reason shown
  const twice = (form, v) => v.pin.length < 4 ? (say(form, w.short, 'pin'), false) : v.pin !== v.again ? (say(form, w.mismatch, 'again'), false) : true;

  // The forgotten PIN: email, then the code and a new PIN. The answer to the first is the same for every number and email.
  const forgot = (d, who, back, done) => {
    const box = d.querySelector('[data-part="surface"]');
    const show = (html, run) => {
      box.innerHTML = html;
      box.querySelector('[data-pin="back"]')?.addEventListener('click', back);
      const form = box.querySelector('form'); send(form, v => run(form, v)); box.focus({ preventScroll: true });
    };
    // the X, except in the cashier's request: that one is answered, or gone back to
    const head = () => title(d.id, w.fresh) + (d.id === 'pin-ask' ? '' : close());
    const reset = () => show(head() + `<form><p class="pin-say" role="status">${esc(w.sent)}</p>${field('code', 'code', w.code)}${field('new', 'pin', w.newPin)}${field('new', 'again', w.again)}${errorLine()}${button(w.save)}${link('back', w.back)}</form>`, async (form, v) => {
      if (v.code.length < 6) return say(form, w.badCode, 'code');
      if (!twice(form, v)) return;
      const a = await call('reset', { ...who, code: v.code, pin: v.pin });
      if (a.saved) { empty(form); return done(); }
      say(form, why(a), a.error === 'reset_invalid' ? 'code' : 'pin');
    });
    show(head() + `<form>${field('email', 'email', w.yourEmail)}${errorLine()}${button(w.send)}<p class="pay-note">${esc(w.noEmail)}</p>${link('back', w.back)}</form>`, async (form, v) => {
      if (!v.email) return say(form, w.badEmail, 'email');
      const a = await call('forgot', { ...who, email: v.email, language: ar ? 'ar' : 'en' });
      if (a.sent) return reset();
      say(form, why(a), 'email');
    });
  };

  globalThis.SitePin = { slug, ar, esc, w, digits, money, call, why, style, zoom, fit, win, title, close, field, button, link, errorLine, say, send, empty, twice, forgot };
})();

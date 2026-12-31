/* A ready free item on a browser that does not keep its one-time code (owner, Dec 30). The code goes only to the browser whose order
   filled the card, so here the stamps card gets "Use my free item" where "Show my code" stands, in place of the claim line, and it says
   how to get the item. None while an order holds the gift. Loaded by cart.js (Cart.gift), only for such a count. It asks the server
   nothing and never makes or shows a code. Excludes the card itself (stamps.js) and the gift on the bill (gift-line.js, which needs
   the code); the window opens and closes as every window does (morph-dialog.js). Exposes window.SiteGiftHelp: looks at the card again,
   after the paint that asked for it. */
(() => {
  const slug = globalThis.__nextapSiteData.publicPageSlug, esc = SiteEscape.html, ar = document.documentElement.lang === 'ar';
  const w = ar
    ? { use: 'استخدم هديتي', title: 'احصل على هديتك', code: 'اعرض الكود:', where: 'افتح هذه الصفحة في المتصفح الذي استخدمته عندما حصلت على هديتك. ستجد الكود هناك.', link: 'انسخ رابط الصفحة', lost: 'لم تجده؟', tell: 'قل رقمك للكاشير وسيجد هديتك.' }
    : { use: 'Use my free item', title: 'Get your free item', code: 'Show your code:', where: 'open this page in the browser you used when you earned it. Your code is there.', link: 'Copy page link', lost: "Can't find it?", tell: "Give the cashier your number and they'll find your gift." };

  // the page's address alone: no card token, no code, nothing after it. A browser without the clipboard copies through a field in the window.
  const copy = async (dialog, label) => {
    const address = location.origin + location.pathname;
    try { await navigator.clipboard.writeText(address); }
    catch {
      const field = Object.assign(document.createElement('textarea'), { value: address, readOnly: true });
      dialog.append(field); field.select(); document.execCommand('copy'); field.remove();
    }
    label.textContent = SiteCopy.t('Copied');
    window.siteTap?.();
    setTimeout(() => { label.textContent = w.link; }, 1600);
  };

  document.head.append(Object.assign(document.createElement('style'), { textContent: `#cart-stamps .is-away>.cart-desc{display:none}#cart-stamps .gift-help{margin-top:4px}
#gift-help ol{margin:0;padding-inline-start:20px;list-style:decimal;display:grid;gap:16px;color:var(--primary);font:400 var(--fs-body)/1.5 'Open Sans',Tajawal,sans-serif}#gift-help .pay-btn{display:block;margin-top:10px}` }));

  let made;
  const make = () => {
    const dialog = Object.assign(document.createElement('dialog'), { id: 'gift-help', className: 'md-dialog is-center' });
    dialog.setAttribute('aria-labelledby', 'gift-help-title');
    dialog.innerHTML = `<div class="md-overlay"></div><div class="md-surface pay-sheet" data-part="surface"><button class="sheet-close" type="button" aria-label="${esc(SiteCopy.t('Close'))}" data-md-close><span class="close-mark" aria-hidden="true"></span></button><p class="pay-title" id="gift-help-title">${esc(w.title)}</p><ol><li><b>${esc(w.code)}</b> ${esc(w.where)}<button class="pay-btn" type="button"><span aria-live="polite">${esc(w.link)}</span></button></li><li><b>${esc(w.lost)}</b> ${esc(w.tell)}</li></ol></div>`;
    const link = dialog.querySelector('.pay-btn');
    link.addEventListener('click', () => copy(dialog, link.querySelector('span')));
    // back to the button, which a repaint of the card may have drawn anew
    dialog.addEventListener('close', () => document.querySelector('.gift-help')?.focus({ preventScroll: true }));
    document.querySelector('.app').append(dialog);
    return dialog;
  };

  const look = () => {
    const section = document.querySelector('#cart-stamps section');
    if (!section) return;
    let kept;
    try { kept = JSON.parse(localStorage.getItem(`nextap:stamps:${slug}`)); } catch { return; }
    const away = !!kept?.card?.rewardsReady && !kept.code;
    section.classList.toggle('is-away', away);
    const button = section.querySelector('.gift-help');
    if (!away || kept.card.held) return button?.remove();
    if (button) return;
    made ||= make();
    const use = Object.assign(document.createElement('button'), { type: 'button', className: 'cart-confirm gift-help', textContent: w.use });
    for (const [name, value] of [['data-md-trigger', ''], ['aria-controls', made.id], ['aria-haspopup', 'dialog']]) use.setAttribute(name, value);
    section.querySelector('p ~ .cart-line').before(use);   // the stamps' own heading: what is above it is the ready gift
  };
  globalThis.SiteGiftHelp = () => queueMicrotask(look);
  SiteGiftHelp();
})();

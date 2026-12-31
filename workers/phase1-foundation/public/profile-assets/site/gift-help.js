/* A ready free item on a browser that does not keep its one-time code (owner, Dec 30). The code goes only to the browser whose order
   filled the card (and to none when staff add the last stamp by number), so here the stamps card gets "Use my free item" where "Show my
   code" stands, in place of the claim line. Its window says the cashier's way; pin-card.js puts the phone-number-and-PIN form above it.
   None while an order holds the gift. Loaded by cart.js (Cart.gift), only for such a count. Asks the server nothing. Excludes the card
   (stamps.js) and the gift on the bill (gift-line.js, which needs the code); the window opens and closes as every window does
   (morph-dialog.js). Exposes window.SiteGiftHelp: looks at the card again, after the paint that asked for it. */
(() => {
  const slug = globalThis.__nextapSiteData.publicPageSlug, esc = SiteEscape.html, ar = document.documentElement.lang === 'ar';
  const w = ar
    ? { use: 'استخدم هديتي', title: 'احصل على هديتك', tell: 'أو قل رقمك للكاشير', find: '. هتكتب الرقم السري على الموبايل اللي طلبت منه، أو المدير يديك الهدية.' }
    : { use: 'Use my free item', title: 'Get your free item', tell: 'Or tell the cashier your number', find: '. You type your PIN on the phone you ordered from, or a manager gives you the item.' };

  document.head.append(Object.assign(document.createElement('style'), { textContent: `#cart-stamps .is-away>.cart-desc{display:none}#cart-stamps .gift-help{margin-top:4px}
#gift-help .gift-say{color:var(--primary);font:400 var(--fs-body)/1.5 'Open Sans',Tajawal,sans-serif}` }));

  let made;
  const make = () => {
    const dialog = Object.assign(document.createElement('dialog'), { id: 'gift-help', className: 'md-dialog is-center' });
    dialog.setAttribute('aria-labelledby', 'gift-help-title');
    dialog.innerHTML = `<div class="md-overlay"></div><div class="md-surface pay-sheet" data-part="surface"><button class="sheet-close" type="button" aria-label="${esc(SiteCopy.t('Close'))}" data-md-close><span class="close-mark" aria-hidden="true"></span></button><p class="pay-title" id="gift-help-title">${esc(w.title)}</p><p class="gift-say"><b>${esc(w.tell)}</b>${esc(w.find)}</p></div>`;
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

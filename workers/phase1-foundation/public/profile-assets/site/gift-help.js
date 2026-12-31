/* A ready free item on a browser that does not keep its one-time code (owner, Dec 30). The code goes only to the browser whose order
   filled the card (and to none when staff add the last stamp by number), so here the stamps card gets "Use my free item" where "Show my
   code" stands (stamps.js hides the claim line there). Its window says the cashier's way; pin-card.js puts the phone-number-and-PIN form above it.
   None while an order holds the gift. Loaded by cart.js: by Cart.gift for such a count, and by a tap on "Have a gift?" under the empty
   cart of a browser that keeps no card, which gets this same window. Asks the server nothing. Excludes that link, the card
   (stamps.js) and the gift on the bill (gift-line.js, which needs the code); the window opens and closes as every window does
   (morph-dialog.js). Exposes window.SiteGiftHelp: looks at the card again, after the paint that asked for it. */
(() => {
  const slug = globalThis.__nextapSiteData.publicPageSlug, esc = SiteEscape.html, ar = document.documentElement.lang === 'ar';
  const w = ar
    ? { use: 'استخدم هديتي', title: 'احصل على هديتك', tell: 'أو قل رقمك للكاشير', find: '. ستكتب الرقم السري على الهاتف الذي طلبت منه، أو يعطيك المدير الهدية.' }
    : { use: 'Use my free item', title: 'Get your free item', tell: 'Or tell the cashier your number', find: '. You type your PIN on the phone you ordered from, or a manager gives you the item.' };

  document.head.append(Object.assign(document.createElement('style'), { textContent: `#cart-stamps .gift-help{margin-top:4px}
#gift-help .gift-say{color:var(--primary);font:400 var(--fs-body)/1.5 'Open Sans',Tajawal,sans-serif}` }));

  // makes a button open this window, as morph-dialog.js opens every window
  const opens = button => {
    for (const [name, value] of [['data-md-trigger', ''], ['aria-controls', 'gift-help'], ['aria-haspopup', 'dialog']]) button.setAttribute(name, value);
    return button;
  };
  // the empty cart's "Have a gift?" (cart.js), on a browser that keeps no card
  const have = () => document.querySelector('.cart-have');

  let made;
  const make = () => {
    const dialog = Object.assign(document.createElement('dialog'), { id: 'gift-help', className: 'md-dialog is-center' });
    dialog.setAttribute('aria-labelledby', 'gift-help-title');
    dialog.innerHTML = `<div class="md-overlay"></div><div class="md-surface pay-sheet" data-part="surface"><button class="sheet-close" type="button" aria-label="${esc(SiteCopy.t('Close'))}" data-md-close><span class="close-mark" aria-hidden="true"></span></button><p class="pay-title" id="gift-help-title">${esc(w.title)}</p><p class="gift-say"><b>${esc(w.tell)}</b>${esc(w.find)}</p></div>`;
    // back to the button, which a repaint of the card may have drawn anew
    dialog.addEventListener('close', () => document.querySelector('.gift-help, .cart-have')?.focus({ preventScroll: true }));
    document.querySelector('.app').append(dialog);
    // a tap on "Have a gift?" fetched this file: the window opens once pin-card.js has put the number and PIN form in it
    new MutationObserver((_, watch) => {
      const link = have();
      if (!link || !dialog.querySelector('form')) return;
      watch.disconnect();
      opens(link).click();
    }).observe(dialog, { childList: true, subtree: true });
    return dialog;
  };

  const look = () => {
    const section = document.querySelector('#cart-stamps section');
    if (!section) return;
    let kept;
    try { kept = JSON.parse(localStorage.getItem(`nextap:stamps:${slug}`)); } catch { return; }
    const away = !!kept?.card?.rewardsReady && !kept.code;
    const button = section.querySelector('.gift-help');
    if (!away || kept.card.held) return button?.remove();
    if (button) return;
    made ||= make();
    const use = Object.assign(document.createElement('button'), { type: 'button', className: 'cart-confirm gift-help', textContent: w.use });
    section.querySelector('p ~ .cart-line').before(opens(use));   // the stamps' own heading: what is above it is the ready gift
  };
  globalThis.SiteGiftHelp = () => queueMicrotask(look);
  SiteGiftHelp();
  if (have()) made ||= make();
})();

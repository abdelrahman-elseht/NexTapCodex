/* The owner's "See my page" at an hour. src/domain/preview-page.ts adds it to the draft preview of a page with menu times only; no
   published page loads it. Takes the day and hour the owner app's slider posts and shows the menu as guests would see it then: while
   one is chosen, what menu-times.js is asked about "now" is answered for that moment, and menu-times-view.js draws it, so the rule
   and the drawing stay theirs. The message is { type: 'nextap-editor:menu-at', at: { date: 'YYYY-MM-DD', minute } | null }: the café's
   own wall clock (a minute past 1440 is in the next day); null is the real clock again. Only the window that frames this page is
   heard. Rebuilds the menu page on screen with catalog.js's own globals. Sender: apps/owner/screens/live-editor/menu-hour.
   Tested in tests/unit/site-menu-times-view.test.ts. */
/* global window, parent, location, document, addEventListener, setTimeout, turn, pageEl, chipIndex, shownPage:writable, pageOf, fill, PRODUCTS, paintCounts, chipButtons, chipsEl */
(() => {
  'use strict';
  if (parent === window) return;
  let at = null, day = '', wrapped = false;

  function show(newDay) {
    const rule = globalThis.SiteMenuTimes, view = globalThis.SiteMenuView;
    if (!rule || !view) return;
    if (!wrapped) {
      wrapped = true;
      const own = rule.state;
      // the moment is a wall clock, so it is read as UTC: there is no zone to convert through
      rule.state = (times, ids, zone, ms) => (at !== null && Math.abs(ms - Date.now()) < 60000 ? own(times, ids, 'UTC', at) : own(times, ids, zone, ms));
    }
    if (turn) return void setTimeout(show, 100, newDay);   // a page is turning: after it lands
    if (!view.redraw(newDay)) return;   // the same things are on: redraw() wrote the new words where they stand
    const old = shownPage, y = pageEl.scrollTop;
    shownPage = pageOf(chipIndex);
    old.replaceWith(shownPage);
    fill(shownPage, true);
    PRODUCTS.forEach((product) => { if (product.nodes) product.nodes = product.nodes.filter((card) => card.isConnected); });
    paintCounts();
    pageEl.scrollTop = y;
    const chip = chipButtons[chipIndex];   // the strip has a new order: the open section's chip stays in sight
    chipsEl.scrollLeft = chip.offsetLeft - (chipsEl.clientWidth - chip.offsetWidth) / 2;
  }

  addEventListener('message', (event) => {
    if (event.origin !== location.origin || event.source !== parent) return;
    if (event.data?.type !== 'nextap-editor:menu-at') return;
    const { date, minute } = event.data.at || {};
    const moment = typeof date === 'string' && Number.isSafeInteger(minute) ? Date.parse(date) + minute * 60000 : NaN;
    at = Number.isFinite(moment) ? moment : null;
    const newDay = day !== (day = at === null ? '' : date);
    if (at !== null) document.querySelector('.tab[data-index="1"]:not([aria-current="page"])')?.click();   // the menu is what the hour changes
    globalThis.SiteLazyLoader.ensure('catalog').then(() => show(newDay));
  });
})();

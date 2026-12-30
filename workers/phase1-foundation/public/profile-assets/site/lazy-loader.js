/* Loads customer-only module groups by intent and proximity. It owns group order, triggers and the click gate; module code stays in its own files.
   A tap on a control whose group is still loading is held and replayed (safety net only; window.__lazyQueueHits counts it, normal use keeps it at 0). */
(() => {
  const base = '/profile-assets/site/';
  const SHARED = '/profile-assets/profile-cart-routing.js';
  // Group order is dependency order: cart and windows follow catalog, cart reuses the item sheet (window.editCartItem) and select-pill.
  const GROUPS = {
    catalog: { css: true, scripts: ['catalog-data', 'select-pill', 'morph-dialog', 'catalog'] },
    windows: { after: 'catalog', scripts: ['windows'] },
    cart: { after: 'catalog', scripts: [SHARED, 'cart-order', 'pager-request', 'cart'] },
  };
  // A menu with times (menu-times.js is the rule, menu-times-view.js what the guest sees) has both in before catalog.js draws.
  if (document.getElementById('nextap-site-data')?.textContent.includes('menuTimes')) GROUPS.catalog.scripts.splice(3, 0, 'menu-times', 'menu-times-view');
  // A published page (publication-site-assets.ts) and the static export (export-local-publication.mjs) list each file
  // below with its content-hashed copy, so the files load under long-cached names the service worker keeps offline;
  // a page without the list (the preview) uses the plain names.
  let assetMap = {};
  try { assetMap = JSON.parse(document.getElementById('nextap-asset-map')?.textContent || '{}'); } catch { assetMap = {}; }
  const assetUrl = (path) => assetMap[path] || path;
  const scriptUrl = (name) => assetUrl(name.startsWith('/') ? name : `${base}${name}.js`);
  const whenIdle = (callback) => (window.requestIdleCallback ? window.requestIdleCallback(callback, { timeout: 4000 }) : setTimeout(callback, 1000));
  const loadedGroups = new Set();
  const loadedScripts = new Set();
  const pendingGroups = {};
  const queued = [];
  let bypass = false;
  window.__lazyQueueHits = 0;

  // The groups a control needs before its click can run. Anything not listed needs nothing extra.
  const requiredGroups = (element) => {
    const groups = [];
    if (element.closest('.tab[data-index="1"], .offer, [data-md-trigger]')) groups.push('catalog');
    if (element.closest('.tab[data-index="2"], #add-cart, .product-add')) groups.push('cart');
    if (element.closest('[aria-controls="wifi-sheet"]')) groups.push('windows');
    return groups;
  };
  const missingGroups = (element) => requiredGroups(element).filter((name) => !loadedGroups.has(name));

  const loadStyle = () => new Promise((resolve, reject) => {
    const existing = document.querySelector('link[data-lazy-overlay]');
    if (existing) {
      if (existing.sheet) return resolve();
      existing.addEventListener('load', resolve, { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = assetUrl(`${base}site-overlay.css`);
    link.dataset.lazyOverlay = 'true';
    link.addEventListener('load', resolve, { once: true });
    // A failed sheet is taken out, so the retry adds a fresh link instead of waiting on this one forever.
    link.addEventListener('error', () => { link.remove(); reject(); }, { once: true });
    document.head.appendChild(link);
  });

  // a failed file rejects with no reason: no caller reads one
  const loadScript = (name) => new Promise((resolve, reject) => {
    if (loadedScripts.has(name)) return resolve();
    const script = document.createElement('script');
    script.src = scriptUrl(name);
    script.async = false;
    script.addEventListener('load', () => { loadedScripts.add(name); resolve(); }, { once: true });
    script.addEventListener('error', () => { script.remove(); reject(); }, { once: true });
    document.body.appendChild(script);
  });

  // phone.js is no group: cart.js asks for it (window.SitePhone) on delivery or pickup checkout, or on-site with loyalty on, so
  // other guests and people browsing never download it. A failed load is tried again on the next call. A page that can need it
  // (loyalty on, or delivery or pickup offered) downloads it with the cart's files when the intro ends (download below), so the
  // number field is there the moment the cart opens, not a request later.
  const needsPhone = () => {
    const data = JSON.parse(document.getElementById('nextap-site-data')?.textContent || '{}');
    return data.loyalty || data.settings?.orderModes?.some((mode) => mode !== 'dine_in');
  };
  window.SitePhone = () => loadScript('phone').catch(() => {});
  // sent-order.js: a table order kept locked until staff confirm it; cart.js asks for it only when there is one.
  window.SiteSentOrder = () => loadScript('sent-order').then(() => globalThis.SiteSentOrder(), () => {});
  // empty-cart.js: Order again under an empty cart; cart.js asks only when this phone keeps a last order.
  window.SiteEmptyCart = () => loadScript('empty-cart').then(() => globalThis.SiteEmptyCart(), () => {});
  // stamps.js: the stamp count this phone keeps, and a new stamp's animation; cart.js asks only when there is a count or a card token,
  // and sent-order.js when staff confirmed an order with a stamp.
  window.SiteStamps = (reply, at) => loadScript('stamps').then(() => globalThis.SiteStamps(reply, at), () => {});
  // group-cart.js: friends' carts sent to one phone by QR; cart.js asks for it on a tap, or when a friend's code opened the page.
  window.SiteGroup = (open) => loadScript('group-cart').then(() => globalThis.SiteGroup(open), () => {});
  // the same file shows the order code a waiter scans (an order not sent, or one still waiting); 'ready' draws it ahead and
  // never opens it, so callers draw ahead only where .ahead says this page knows 'ready', and an older group-cart.js is skipped
  window.SiteWaiterCode = Object.assign((body, ready) => loadScript('group-cart').then(() => (!ready || globalThis.SiteWaiterCode.ahead) && globalThis.SiteWaiterCode(body, ready), () => {}), { ahead: true });

  // Replays held taps whose groups are now all loaded; taps still waiting stay queued.
  const flush = () => {
    const ready = queued.filter(({ groups }) => groups.every((name) => loadedGroups.has(name)));
    ready.forEach((item) => queued.splice(queued.indexOf(item), 1));
    bypass = true;
    try { ready.forEach(({ control }) => control.isConnected && control.click()); }
    finally { bypass = false; }
  };

  // window.__lazyLog records each trigger that starts a group (reason, time); tests read it to show what loaded a module.
  // A group whose file failed (a dropped request) is tried again after 1, 2, 4 and 8 s, and after that every 8 s while a tap
  // waits for it; its trigger has already fired, so without this the group stayed missing until the next reload.
  window.__lazyLog = [];
  const failures = {};
  const ensure = (name, reason = "dependency") => {
    if (loadedGroups.has(name)) return Promise.resolve();
    if (pendingGroups[name]) return pendingGroups[name];
    window.__lazyLog.push({ group: name, reason, at: Math.round(performance.now()) });
    const group = GROUPS[name];
    pendingGroups[name] = (async () => {
      if (group.after) {
        await ensure(group.after);
        if (!loadedGroups.has(group.after)) throw new Error(`${group.after} is not loaded`);
      }
      // the group's files download together (async=false keeps them running in order); one after another, each waited
      // on the last, which on a slow network added seconds per file
      await Promise.all([group.css ? loadStyle() : null, ...group.scripts.map(loadScript)]);
      loadedGroups.add(name);
      if (name === 'catalog') whenIdle(() => ensure('cart', 'after-catalog'));
      flush();
    })().catch(() => {
      delete pendingGroups[name];
      const attempt = (failures[name] = (failures[name] || 0) + 1);
      if (attempt <= 4 || queued.length) setTimeout(() => ensure(name, 'retry'), Math.min(8000, 1000 * 2 ** (attempt - 1)));
    });
    return pendingGroups[name];
  };

  // A tap on a control whose group is not ready yet is held, then replayed once it is.
  document.addEventListener('click', (event) => {
    if (bypass || !(event.target instanceof Element)) return;
    const groups = missingGroups(event.target);
    if (!groups.length) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const control = event.target.closest('a, button, .offer, [data-md-trigger]') || event.target;
    if (!(control instanceof HTMLElement)) return;
    window.__lazyQueueHits += 1;
    queued.push({ control, groups: requiredGroups(event.target) });
    groups.forEach((name) => ensure(name, 'tap'));
  }, true);

  // Intent: pointer or focus over a control starts its group before the tap lands.
  const onIntent = (event) => {
    if (!(event.target instanceof Element)) return;
    missingGroups(event.target).forEach((name) => ensure(name, 'intent'));
  };
  ['pointerover', 'pointerdown', 'touchstart', 'focusin'].forEach((type) => document.addEventListener(type, onIntent, { capture: true, passive: true }));

  // Proximity: the Wi-Fi control starts its group one viewport before it reaches the screen. Product cards are made by catalog.js, so the catalog tab trigger covers them.
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      ensure('windows', 'proximity');
    }, { rootMargin: '100% 0px' });
    document.querySelectorAll('[aria-controls="wifi-sheet"]').forEach((el) => observer.observe(el));
  }

  // The intro (about 6 s) covers the page: the tab bar counts as visible only after it ends. The inline preloader gate
  // (site-body-preloader.ts) keeps html[data-intro] current: "wait" while a repeat visit decides (0.5 s), "on" once shown,
  // "run" once its CSS clock has started (start time in data-intro-at), "off" when it is gone or never played; it fires
  // nextap:intro at each change. Reading the state when this script runs was too early on a repeat visit (the gate decides
  // 0.5 s later), and a fixed 6 s from here was wrong whenever the intro's clock started late.
  const root = document.documentElement;
  const introState = () => (root && root.dataset && root.dataset.intro) || 'off';
  const whenIntro = (states, callback) => {
    if (states.includes(introState())) return callback();
    let done = false;
    window.addEventListener('nextap:intro', () => {
      if (done || !states.includes(introState())) return;
      done = true;
      callback();
    });
  };
  // Home's Top picks row (built by catalog.js) counts too: on a phone-sized page in a computer window the tab bar can sit
  // below the window, and the catalog then waited for the load event (every photo) while the row stayed empty.
  const tabs = [['.tab[data-index="1"]', 'catalog'], ['#home-offers', 'catalog'], ['.tab[data-index="2"]', 'cart']].map(([selector, group]) => [document.querySelector(selector), group]).filter(([el]) => el);
  if (tabs.length && 'IntersectionObserver' in window) {
    whenIntro(['off'], () => {
      const tabObserver = new IntersectionObserver((entries) => {
        entries.filter((entry) => entry.isIntersecting).forEach((entry) => {
          tabObserver.unobserve(entry.target);
          ensure(tabs.find(([el]) => el === entry.target)[1], 'visible');
        });
      });
      tabs.forEach(([el]) => tabObserver.observe(el));
    });
  }

  // Download ahead, run later: once the page has loaded, the groups' files are fetched into the cache at low priority
  // (during the intro on a first visit, when the network is otherwise idle). Nothing runs until a trigger above or the
  // idle fallback below, so the intro and the first scroll are not slowed, and the first tap finds the code ready.
  const download = () => {
    const urls = [assetUrl(`${base}site-overlay.css`), ...Object.values(GROUPS).flatMap((group) => group.scripts.map(scriptUrl)), ...(needsPhone() ? [scriptUrl('phone')] : [])];
    urls.forEach((href) => {
      if (document.querySelector(`link[rel="preload"][href="${href}"]`)) return;
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = href.endsWith('.css') ? 'style' : 'script';
      link.href = href;
      link.fetchPriority = 'low';
      document.head.appendChild(link);
    });
  };

  // Idle fallback: anything still missing loads when the browser is idle. On a first visit that is behind the closed
  // intro (its motion is all on the GPU), so the catalog is built before the panels open and the page answers touch
  // at once; building it as the intro ended is what kept the first swipe waiting. On repeat visits: soon after load.
  const DURING_INTRO = 1200;
  // A load event held back by one slow file (a picture on a poor connection) does not hold the groups back past 8 s.
  let fellBack = false;
  const fallback = () => {
    if (fellBack) return;
    fellBack = true;
    whenIntro(['off'], download);   // the cart and windows files wait for the end of the intro, which the first screen and Top picks need the line for
    const all = () => Object.keys(GROUPS).forEach((name) => ensure(name, 'idle'));
    whenIntro(['run', 'off'], () => {
      const since = performance.now() - Number(root && root.dataset && root.dataset.introAt);
      // Behind the intro the build starts on the timer itself: on a weak phone the running intro left the browser no idle
      // moment, so it waited the full 4 s and the catalog (Top picks) started only as the intro ended.
      if (introState() === 'run' && since >= 0) setTimeout(all, Math.max(0, DURING_INTRO - since));
      else whenIdle(all);
    });
  };
  // A first visit starts as soon as the intro starts: its files download and the catalog is built while the intro plays,
  // instead of after the page's last photo (the load event) or 8 s.
  whenIntro(['run'], fallback);
  if (document.readyState === 'complete') fallback();
  else {
    window.addEventListener('load', fallback, { once: true });
    setTimeout(fallback, 8000);
  }

  globalThis.SiteLazyLoader = Object.freeze({ ensure, pending: () => queued.length, loaded: () => [...loadedGroups] });
})();

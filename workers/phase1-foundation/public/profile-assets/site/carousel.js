/* Spring carousel for the home rows marked data-carousel: Top picks, Services, Reviews, Locations and Gallery.
   Drag or swipe moves one item at a time with a spring (rows showing several cards glide on by the flick's speed); the dots named by data-dots follow the position (Top picks and Services).
   data-autoplay advances every 3 s (or its own number of milliseconds) while the row is on screen and no finger is on it; a finger on the row
   pauses it, and it moves on again as long after the finger lifts. A row with its own number, and Top picks, move only while they are in the
   middle of the screen, so one row moves at a time; a service card that was turned over stops its row.
   Arabic (dir=rtl) runs mirrored: forward is to the left. Reduced motion snaps and never auto-advances.
   Excludes the page swipe (shell.js skips .carousel). Mirrors final-next's makeCarousel (src/app.js). */
(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const AUTOPLAY_MS = 3000;
  // Spring stiffness (k) and damping (c): taps and swipes are firm; auto-advance is softer.
  const FIRM = { k: 240, c: 22 };
  // Rows that show more than one card (Reviews, Locations, Gallery) glide: a flick carries on by its speed and comes to
  // rest on the nearest card without bouncing back, like a native scroll that snaps.
  const GLIDE = { k: 150, c: 25 };
  const GLIDE_S = 0.22;   // how far a flick carries: speed (px/s) times this many seconds
  const SOFT = { k: 70, c: 17 };

  const screenScale = () => Number(document.querySelector('.app')?.dataset.scale) || 1;

  // A drag that moves less than this, or a flick slower than FLICK px/s, keeps the current item.
  const DRAG_PX = 40;
  const FLICK = 400;

  // Which item a drag lands on. delta is the drawn position change (positive = towards the next item).
  const landingIndex = (start, delta, speed) => {
    if (delta > DRAG_PX || speed > FLICK) return start + 1;
    if (delta < -DRAG_PX || speed < -FLICK) return start - 1;
    return start;
  };

  function setupRow(row) {
    const dotsEl = row.dataset.dots ? document.getElementById(row.dataset.dots) : null;
    const hooks = { hold() {}, resume() {} };   // set by the auto-advance timer, when the row has one
    let stops = [0];      // drawn offset (px) of each item, counted forward (towards the next item)
    let maxX = 0;
    let wide = false;     // the row shows more than one card at a time
    let dir = 1;          // forward is the physical right in LTR and the physical left in Arabic (RTL)
    let index = 0;
    let x = 0;            // where the row is drawn now (px)
    let velocity = 0;
    let target = 0;
    let spring = FIRM;
    let suppressClick = false;

    const render = () => {
      const transform = `translate3d(${-dir * x}px,0,0)`;
      for (const item of row.children) item.style.transform = transform;
    };

    const markDot = () => {
      if (!dotsEl) return;
      [...dotsEl.children].forEach((dot, n) => dot.classList.toggle('is-active', n === index));
    };

    const measure = () => {
      const items = row.children;
      if (!items.length) return;
      const style = getComputedStyle(row);
      dir = style.direction === "rtl" ? -1 : 1;
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const first = items[0].offsetLeft;
      let left = Infinity, right = -Infinity;
      for (const item of items) { left = Math.min(left, item.offsetLeft); right = Math.max(right, item.offsetLeft + item.offsetWidth); }
      maxX = Math.max(0, right - left - (row.clientWidth - padding));
      stops = [...items].map((item) => Math.min(Math.max(0, dir * (item.offsetLeft - first)), maxX));
      wide = items[0].offsetWidth < (row.clientWidth - padding) * 0.7;
    };

    // A row with one item has nothing to move to: no dots, no drag, no auto-advance (one photo in the item window).
    const makeDots = () => {
      if (!dotsEl) return;
      dotsEl.replaceChildren(...Array.from(row.children.length > 1 ? row.children : [], () => {
        const dot = document.createElement('span');
        dot.className = 'dot';
        return dot;
      }));
    };

    // The spring's whole way is worked out once, when it starts, and the browser then plays it by itself: no script runs
    // while the row moves. The items already stand at the end, so nothing changes when it lands.
    let way = null, runs = [];
    const STEP = 1000 / 60;
    const stop = () => {
      if (!way) return;
      const n = Math.min(way.length - 1, Math.round((runs[0]?.currentTime ?? Infinity) / STEP));
      x = way[n];
      velocity = n < way.length - 1 ? (way[n + 1] - x) * 60 : 0;
      runs.forEach((run) => run.cancel());
      way = null;
      render();
    };

    const settle = () => {
      stop();
      if (!reduceMotion.matches && (Math.abs(x - target) >= 0.1 || Math.abs(velocity) >= 0.1)) {
        way = [];
        for (let at = x, v = velocity; way.length < 300 && (Math.abs(at - target) >= 0.1 || Math.abs(v) >= 0.1); at += v / 60) {
          way.push(at);
          v += (-spring.k * (at - target) - spring.c * v) / 60;
        }
        way.push(target);
        const frames = way.map((at) => ({ transform: `translate3d(${-dir * at}px,0,0)` }));
        runs = [...row.children].map((item) => item.animate(frames, (frames.length - 1) * STEP));
      }
      x = target;
      velocity = 0;
      render();
    };

    const go = (next, soft = false) => {
      index = Math.max(0, Math.min(stops.length - 1, next));
      target = stops[index] ?? 0;
      spring = soft ? SOFT : wide ? GLIDE : FIRM;
      markDot();
      settle();
    };

    row.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      measure();
      if (stops.length < 2) return;
      stop();
      suppressClick = false;
      // a finger resting on the row holds auto-advance too, not only one that drags
      hooks.hold();
      const drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastT: event.timeStamp,
        base: x, startIndex: index, speed: 0, moved: false, scale: screenScale() };

      const move = (e) => {
        if (e.pointerId !== drag.id) return;
        if (!drag.moved) {
          // a finger going up or down is the page's (a scroll, or a pull to refresh): the row lets it go untouched
          const dy = Math.abs(e.clientY - drag.startY);
          if (dy > 6 && dy > Math.abs(e.clientX - drag.startX)) { end(e); return; }
          if (Math.abs(e.clientX - drag.startX) < 6) return;
          // the drag starts here: the row takes over from any spring, and auto-advance pauses
          drag.moved = true;
          drag.startX = e.clientX;
          drag.base = x;
          hooks.hold();
        }
        let position = drag.base - dir * (e.clientX - drag.startX) / drag.scale;
        // past either end the row gives a little
        if (position < 0) position *= 0.35;
        else if (position > maxX) position = maxX + (position - maxX) * 0.35;
        const elapsed = Math.max(1, e.timeStamp - drag.lastT);
        const sample = -dir * (e.clientX - drag.lastX) / drag.scale / elapsed * 1000;
        drag.speed += (sample - drag.speed) * 0.5;
        drag.lastX = e.clientX;
        drag.lastT = e.timeStamp;
        x = position;
        render();
      };

      const end = (e) => {
        if (e.pointerId !== drag.id) return;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', end);
        window.removeEventListener('pointercancel', end);
        if (!drag.moved) { settle(); hooks.resume(); return; }
        suppressClick = true;
        velocity = drag.speed;
        let next = landingIndex(drag.startIndex, x - drag.base, drag.speed);
        if (wide && next !== drag.startIndex) {
          // the card nearest where the flick would carry the row, and at least one card on in the flick's direction
          const ahead = x + drag.speed * GLIDE_S;
          let nearest = 0;
          stops.forEach((stop, n) => { if (Math.abs(stop - ahead) < Math.abs(stops[nearest] - ahead)) nearest = n; });
          next = next > drag.startIndex ? Math.max(next, nearest) : Math.min(next, nearest);
        }
        go(next);
        hooks.resume();
      };

      window.addEventListener('pointermove', move, { passive: true });
      window.addEventListener('pointerup', end);
      window.addEventListener('pointercancel', end);
    }, { passive: true });

    // A drag ends with a click on the item under the finger; swallow it so a swipe does not open the item.
    row.addEventListener('click', (event) => {
      if (!suppressClick) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    }, true);

    // Measured again only when the width changes: phones fire resize while scrolling (the browser bars show and hide),
    // and each one measured every row (forcing a layout) and cut short any slide in progress.
    let width = innerWidth;
    window.addEventListener('resize', () => {
      if (innerWidth === width) return;
      width = innerWidth;
      stop();
      measure();
      x = target = stops[index] ?? 0;
      render();
    }, { passive: true });

    makeDots();
    measure();
    x = target = stops[0] ?? 0;
    render();
    markDot();

    return {
      count: () => stops.length,
      index: () => index,
      measure,
      go,
      hooks,
      row,
      // back to the first item, for when the row's items are replaced (the item window's photos on each open)
      reset() {
        stop();
        velocity = 0;
        index = 0;
        measure();
        x = target = stops[0] ?? 0;
        makeDots();
        markDot();
        render();
      },
    };
  }

  // Auto-advance: runs only while the row is on screen, the page is visible, and no finger is on the row.
  function autoplay(carousel) {
    let timer = 0;
    let holding = false;
    let inView = false;
    let direction = 1;
    let done = false;
    const every = Number(carousel.row.dataset.autoplay) || AUTOPLAY_MS;
    const home = Boolean(carousel.row.closest('.band'));

    const tick = () => {
      const count = carousel.count();
      // under an open window (or a card that is turned over) the row waits, so the card goes back to where it was
      if (count < 2 || (document.querySelector('dialog[open]') && !carousel.row.closest('dialog'))) return;
      let next = carousel.index() + direction;
      if (next >= count || next < 0) {
        direction = -direction;
        next = carousel.index() + direction;
      }
      carousel.go(next, true);
    };

    const sync = () => {
      clearInterval(timer);
      timer = inView && !holding && !done && !document.hidden ? setInterval(tick, every) : 0;
    };

    carousel.hooks.hold = () => {
      holding = true;
      sync();
    };
    // The finger lifted: the interval starts again from now, so the next move comes one interval later.
    // (It used to wait 4 s before restarting the 3 s interval, 7 s in all after the finger lifted.)
    carousel.hooks.resume = () => {
      holding = false;
      sync();
    };

    carousel.row.addEventListener('change', () => { done = true; sync(); });   // a card turned over is being read
    document.addEventListener('visibilitychange', sync);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        // held while the pages slide (shell.js afterSlide): measuring the row mid slide laid the arriving page out
        const apply = (on) => { inView = on; if (inView) carousel.measure(); sync(); };
        for (const entry of entries) {
          const on = entry.isIntersecting;
          if (window.afterSlide) window.afterSlide(carousel.row, () => apply(on));
          else apply(on);
        }
      }, home ? { rootMargin: '-42% 0px' } : { threshold: 0.4 }).observe(carousel.row);   // a sliver behind the menu's bars is not on screen
    } else {
      inView = true;
      sync();
    }
  }

  // The item window's photos (final-next's photo sheet): the same swipe and auto-advance. Its slides are filled on each
  // open, so the catalog calls window.sheetCarousel.reset() then. The track is empty at load, so it is set up here directly.
  const photoTrack = document.getElementById('photo-track');
  if (photoTrack) {
    const sheet = setupRow(photoTrack);
    window.sheetCarousel = sheet;
    if (!reduceMotion.matches) autoplay(sheet);
  }

  // The slides beside the visible one sit off screen sideways, where native lazy loading starts them late (a blank card
  // can slide in). When the row comes within a screen of view, every slide's photo is requested at once, at low priority.
  const nearRows = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.filter((entry) => entry.isIntersecting).forEach((entry) => {
      nearRows.unobserve(entry.target);
      entry.target.querySelectorAll('img[loading="lazy"]').forEach((img) => {
        img.fetchPriority = 'low';
        img.loading = 'eager';
      });
    });
  }, { rootMargin: '100% 0px' }) : null;

  const mounted = new WeakSet();
  const mount = (row) => {
    if (mounted.has(row)) return;
    mounted.add(row);
    nearRows?.observe(row);
    const carousel = setupRow(row);
    if (row.dataset.autoplay !== undefined && !reduceMotion.matches) autoplay(carousel);
  };
  // Rows filled by a lazy-loaded script (data-filled-later: the offer rows the catalog builds) are mounted by that script.
  window.SiteCarousel = { mount };

  document.querySelectorAll('[data-carousel]').forEach((row) => {
    if (row.dataset.filledLater !== undefined && row.children.length === 0) return;
    // The owner editor keeps an empty band visible so it can be filled; the public page hides it.
    if (row.children.length === 0 && !document.documentElement.dataset.nextapEditor) {
      row.closest('section')?.setAttribute('hidden', '');
      return;
    }
    mount(row);
  });

  // Gallery: a tap on a photo fills the photo window before it opens (morph-dialog.js grows it out of the photo): the
  // photo across the top, already on screen, and the card's extra photos, two to a row. The extras start downloading
  // and decoding before the tap: when a photo sits in view (unless the phone asks to save data) and again on the
  // finger's first touch, so they are drawn when the window opens. Each card keeps its loaded extras for the next open.
  const view = document.getElementById('gallery-view');
  if (view) {
    const cardOf = (t) => t.closest?.('.gallery-card[aria-controls="gallery-view"]');
    // a photo whose request failed is asked for again (twice), so the window never keeps a broken box
    const again = (img, n = 0) => img.addEventListener('error', () => { if (n < 2) setTimeout(() => { again(img, n + 1); img.src = img.getAttribute('src'); }, 1500 * (n + 1)); }, { once: true });
    const warm = (card) => card._extras || (card._extras = [...document.importNode(card.querySelector('template').content, true).children]
      .map((img) => { again(img); img.decode?.().catch(() => {}); return img; }));
    // Every card's extras start loading once the gallery section is about a screen away (unless the phone asks to save
    // data), so they are in before the visitor reaches a photo. A slow connection is not a reason to wait: that is where
    // loading at the tap took 5 s (Chrome reports a throttled 3G line as 2g, which kept this off).
    const net = navigator.connection;
    const band = view.closest('section');
    if (band && !net?.saveData && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        if (!entries.some((en) => en.isIntersecting)) return;
        io.disconnect();
        band.querySelectorAll('.gallery-card[aria-controls="gallery-view"]').forEach(warm);
      }, { rootMargin: '0px 0px 100% 0px' });
      io.observe(band);
      // And once the page has loaded, without waiting for the visitor to come near: a quick jump to the gallery found
      // the window's tiles still empty.
      const all = () => band.querySelectorAll('.gallery-card[aria-controls="gallery-view"]').forEach(warm);
      const later = () => (window.requestIdleCallback ? requestIdleCallback(all, { timeout: 2000 }) : setTimeout(all, 1000));
      if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true });
    }
    // The first card's extras start the moment the intro ends (a page with no intro: at once), ahead of the hidden catalog photos
    // (catalog.js waits for the same moment), so the first card opened after the intro finds them in.
    const introEnd = () => document.documentElement.dataset.intro === 'off' && !net?.saveData && (removeEventListener('nextap:intro', introEnd), warm(band.querySelector('.gallery-card')));
    addEventListener('nextap:intro', introEnd);
    introEnd();
    document.addEventListener('pointerdown', (e) => { const card = cardOf(e.target); if (card) warm(card); }, { capture: true, passive: true });
    document.addEventListener('click', (e) => {
      const card = cardOf(e.target);
      if (!card || view.open) return;
      const photo = card.querySelector('img'), main = view.querySelector('.gallery-main');
      main.src = photo.currentSrc || photo.src;
      main.alt = photo.alt;
      view.setAttribute('aria-label', photo.alt || view.getAttribute('aria-label'));
      view.querySelector('.gallery-grid').replaceChildren(...warm(card));
    }, true);
  }
})();

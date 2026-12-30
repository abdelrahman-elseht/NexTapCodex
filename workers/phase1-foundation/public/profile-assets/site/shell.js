
  // Work that a page coming into or out of view starts (the footer reveal, the Top picks auto-advance, the message tape)
  // waits while the pages slide and runs once they land: started mid slide, it restyled and re-laid layers in the
  // arriving page, and a Home to Cart jump, where three pages come and go, dropped a frame. The slide code below sets
  // window.__pageSlide and fires nextap:slide-end. afterSlide(key, fn) runs fn now, or keeps the latest fn per key.
  (() => {
    const held = new Map();
    window.afterSlide = (key, fn) => { if (window.__pageSlide) held.set(key, fn); else fn(); };
    document.addEventListener('nextap:slide-end', () => { const fns = [...held.values()]; held.clear(); fns.forEach(fn => fn()); });
  })();

  // One page scroller for every tap that opens something (SEE MORE, a category chip, the cart's order type, the pickup
  // picker, an FAQ answer): window.SiteGlide.by(page, px) scrolls `page` down over 750 ms with the height's own ease,
  // reading the start once and writing scrollTop once a frame; a touch or wheel on the page stops it.
  // SiteGlide.reveal(page, measure) runs measure() one frame later (after the content has opened) for the opened block's
  // { top, bottom } in screen px, and scrolls down only as far as needed for that block to sit above the navbar with a
  // 12px gap, never past its top and never up (owner, Dec 11: the customer should see what to fill in without scrolling).
  (() => {
    const GLIDE_MS = 750, GAP = 12;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let glide = null;
    const by = (page, px) => {
      if (reduce.matches) { page.scrollTop += px; return; }
      const from = page.scrollTop, token = {};
      glide = token;
      const stop = () => { if (glide === token) glide = null; };
      page.addEventListener('touchstart', stop, { passive: true, once: true });
      page.addEventListener('wheel', stop, { passive: true, once: true });
      let start = 0;
      const step = (now) => {
        if (glide !== token) return;
        if (!start) start = now;
        const t = Math.min(1, (now - start) / GLIDE_MS);
        page.scrollTop = from + px * (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
        if (t < 1) requestAnimationFrame(step);
        else { stop(); page.removeEventListener('touchstart', stop); page.removeEventListener('wheel', stop); }
      };
      requestAnimationFrame(step);
    };
    const reveal = (page, measure) => {
      if (!page) return;
      requestAnimationFrame(() => {
        const block = measure();
        if (!block) return;
        const box = page.getBoundingClientRect();
        const bar = document.querySelector('.tabbar-bar');
        const limit = bar && bar.getClientRects().length ? Math.min(box.bottom, bar.getBoundingClientRect().top) : box.bottom;
        const need = Math.min(block.bottom + GAP - limit, block.top - box.top - GAP);   // screen px
        const px = need * (page.clientHeight / box.height);   // screen px to the page's own px (zoom)
        if (px > 1) by(page, px);
      });
    };
    window.SiteGlide = { by, reveal };
  })();

  // Fit the 390px design to the screen: self.nxFit comes from the script inside .app (site-body-profile.ts appFitScript),
  // which already fitted the page before the first paint. Here it runs again as the window changes.
  (() => {
    const fit = self.nxFit || (() => {});
    fit();
    window.addEventListener('resize', fit);
    // After a turn of the phone (portrait, landscape, portrait) some browsers send resize before the new height is in,
    // which left the navbar in the middle of the screen (owner, Dec 13): fit again as the turn and the bars settle.
    const settle = () => { fit(); [120, 350, 800].forEach(ms => setTimeout(fit, ms)); };
    window.addEventListener('orientationchange', settle);
    // Safari can come back from another app with a new height and no resize event: fit again then, and once more as its bars settle.
    const refit = () => { if (!document.hidden) { fit(); setTimeout(fit, 300); } };
    window.addEventListener('pageshow', refit);
    document.addEventListener('visibilitychange', refit);
  })();

  // Keep a typed count in view above the keyboard (owner, Dec 12): on iPhone the number pad, its Done bar and Safari's
  // floating address pill cover the lower half of the screen. When a .qty-input (catalog.js editQty) gets focus on a
  // touch screen, its window (or the page, for the cart) slides up until the field's bottom is at 42% of the screen
  // height, before the keyboard opens, so it never waits on keyboard numbers that iOS reports differently by version
  // (the first try, measured against visualViewport, left the field under the pill on iOS 26). It uses the separate
  // translate property, so the window's own transform motion is left alone and nothing is laid out again; zoom is
  // handled by measuring how far a trial lift moved the field.
  // Coming back (owner, Dec 12: the cart stayed lifted after the keyboard closed, the bar colour filling the lower half):
  // editQty removes the field in its own blur handler, so a focusout after it never reached the document. The slide
  // back now runs from blur in the capture phase, before that handler. It needs no keyboard or viewport numbers, so a
  // late or missing viewport report from iOS can't leave the page up: Done, the tick, a tap outside all blur the field.
  (() => {
    let box = null, lift = 0;
    const move = (px) => {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) box.animate({ translate: [`0 ${-lift}px`, `0 ${-px}px`] }, { duration: 200, easing: 'ease-out' });
      box.style.translate = px ? `0 ${-px}px` : '';
      lift = px;
    };
    document.addEventListener('focusin', (e) => {
      const f = e.target;
      if (!f.matches('.qty-input') || !matchMedia('(pointer: coarse)').matches) return;
      box = f.closest('[data-part="surface"]') || document.querySelector('.app');
      lift = 0;
      const bottom = f.getBoundingClientRect().bottom, over = bottom - innerHeight * 0.42;
      if (over < 1) return;
      box.style.translate = '0 -100px';
      move(over * 100 / (bottom - f.getBoundingClientRect().bottom || 100));
    });
    document.addEventListener('blur', (e) => { if (box && e.target.matches?.('.qty-input')) { if (lift) move(0); box = null; } }, true);
  })();

  // The footer and the brand bar are one component each: every [data-footer] and [data-brandbar] slot gets a copy.
  // Filled here, with the first view, rather than by the lazily loaded cart script: that left the home page without its
  // footer until the cart code arrived (and for good on a page with the catalog switched off).
  (() => {
    const fill = (selector, id) => {
      const tpl = document.getElementById(id);
      if (tpl) document.querySelectorAll(selector).forEach(slot => slot.appendChild(tpl.content.cloneNode(true)));
    };
    fill('[data-footer]', 'footer-tpl');
    fill('[data-brandbar]', 'brandbar-tpl');
    // The cart's bar says what the menu's header says, logo, name and opening line (owner, Dec 30): a copy of that block, so
    // the logo's bytes are written once. open-status.js writes every [data-open-line], the copy's too.
    const who = document.querySelector('.cat-who');
    if (who) document.querySelector('[data-brandbar] .brand-name')?.replaceWith(who.cloneNode(true));
    // the footer reveal: one observer for every copy. It replays each time a footer scrolls into view; reduced motion shows it at once.
    if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const footerIo = new IntersectionObserver(es => es.forEach(e => afterSlide(e.target, () => e.target.toggleAttribute('data-in', e.isIntersecting))), { threshold: 0 });
      document.querySelectorAll('.footer').forEach(f => {
        f.setAttribute('data-fwr-js', '');
        footerIo.observe(f);   // the whole footer reveals together, when any part of it is on screen
      });
    }
  })();

  // No zoom when a field is tapped (iPhone and iPad). Safari zooms into any field whose text is under 16px, and this
  // design's fields are smaller. maximum-scale=1 stops that zoom, while iOS still lets people pinch to zoom (it ignores
  // the limit for gestures). Other phones never zoom into fields and do honour the limit, so their viewport is unchanged.
  (() => {
    const ios = /iP(?:hone|ad|od)/.test(navigator.platform || navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const viewport = document.querySelector('meta[name="viewport"]');
    if (ios && viewport && !/maximum-scale/.test(viewport.content)) viewport.content += ', maximum-scale=1';
  })();


  // Add to contacts: the tick shows and a contact card downloads as <name>.vcf, e.g. northside-coffee.vcf. The card is
  // the one written at publish (data-vcard); a page without it gets one from the name, phone and location attributes.
  (() => {
    const button = document.querySelector('.contacts-btn');
    if (!button) return;
    const esc = (text) => text.replace(/[\\;,]/g, (c) => `\\${c}`);
    button.addEventListener('click', () => {
      button.classList.add('is-added');
      const { vcardName: name = '', vcardPhone: phone = '', vcardAddress: address = '', vcard } = button.dataset;
      const card = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${esc(name)}`, `ORG:${esc(name)}`, phone && `TEL;TYPE=WORK:${esc(phone)}`, address && `ADR;TYPE=WORK:;;${esc(address)};;;;`, 'END:VCARD'];
      const url = URL.createObjectURL(new Blob([(vcard || card.filter(Boolean).join('\n')).replace(/\n/g, '\r\n')], { type: 'text/vcard' }));
      const link = Object.assign(document.createElement('a'), { href: url, download: `${name.toLowerCase().replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'contact'}.vcf` });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  })();

  // Bottom navigation motion (reads the reference video frame by frame):
  // the active bubble sinks, the bar's notch slides under it while the top edge bulges,
  // then the bubble rises on the new tab with a small overshoot.
  (() => {
    const SVG_W = 430;          // bar artwork width (Figma units)
    const PX_W = 390;           // rendered width on the screen
    const BUBBLE_CX = 71.6667;  // bubble centre inside its own 143.333 x 100 artwork
    const TAB_CX = [71.6667, 215, 358.3333];           // notch centres per tab (Figma units)
    // The bottom bar keeps the English order on Arabic pages (Home, Catalog, Cart from the left), so nothing here mirrors.
    const DURATION = 900;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const bar = document.getElementById('tabbar-shape');
    const bubbles = [...document.querySelectorAll('.tab-bubble')];
    const tabs = [...document.querySelectorAll('.tab')];
    const icons = tabs.map(t => t.querySelector('.tab-icon'));
    const navBadge = document.getElementById('cart-badge');
    if (!bar || !navBadge || !bubbles.length) return;   // no bottom navigation on this page
    const REST_BADGE = { x: 341, y: 55 };   // the cart icon's top-right corner, while another tab is open

    let active = 0;     // tab the user last chose; its page is the one sliding in
    let drawn = null;   // what the bar looks like on screen right now
    let barAnim = null;

    const clamp01 = v => Math.min(1, Math.max(0, v));
    const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const easeOut = t => 1 - Math.pow(1 - t, 3);
    const easeOutBack = t => {
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    };

    // Same command structure as the three Figma bar variants; only the notch position and depth change.
    const barPath = (cx, depth) => {
      const l = cx - 58, r = cx + 58;
      return `M22 0H${l}C${cx - 28} 0 ${cx - 38} ${depth} ${cx} ${depth}C${cx + 38} ${depth} ${cx + 28} 0 ${r} 0H408C420 0 430 10 430 22V70H0V22C0 10 10 0 22 0Z`;
    };

    const draw = ({ cx, depth, bubbleCx, scale, lift, shown, opacities }) => {
      bar.setAttribute('d', barPath(cx, depth));
      const pxLtr = bubbleCx * PX_W / SVG_W - BUBBLE_CX;
      const px = pxLtr;
      bubbles.forEach((b, i) => {
        // position on the translate property, size on transform: the tab-again wobble (the scale property, site.css) then
        // squeezes the bubble in place; with the position inside transform it also slid the Catalog and Cart bubbles sideways
        b.style.translate = `${px}px ${lift}px`;
        b.style.transform = `scale(${scale})`;
        b.style.opacity = i === shown ? 1 : 0;
      });
      // While the cart bubble is on screen, the count sits on its top-right edge (bubble centre 71.67, 43, with its lift
      // and scale). Otherwise it sits on the cart icon's corner and fades with that icon (opacities[2]).
      const onCart = shown === 2;
      const bxLtr = 71.6667 + pxLtr + 17.63 * scale;
      const by = 43 + lift - 17.7 * scale;
      // translate and transform only (left and top would lay the bar out again on every frame), split as the bubbles' are:
      // the pop when an item lands (the scale property, site.css) then grows the count in place, not sideways
      navBadge.style.translate = `calc(${onCart ? bxLtr : REST_BADGE.x}px - 50%) calc(${onCart ? by : REST_BADGE.y}px - 50%)`;
      navBadge.style.transform = `scale(${onCart ? scale : 1})`;
      navBadge.style.opacity = onCart ? 1 : opacities[2];
      if (navBadge.classList.contains('on-cart') !== onCart) navBadge.classList.toggle('on-cart', onCart);
      icons.forEach((icon, i) => { icon.style.opacity = opacities[i]; });
    };

    const restState = index => ({
      cx: TAB_CX[index], depth: 44, bubbleCx: TAB_CX[index], scale: 1, lift: 0,
      shown: index, opacities: [0, 1, 2].map(i => (i === index ? 0 : 1)),
    });

    // Pages in tab order: Home (profile), Catalog, Cart
    const pages = [document.getElementById('page-home'), document.getElementById('page-catalog'), document.getElementById('page-cart')];
    // Pages: each one is its own scroll area, so it keeps its place while hidden.
    // pos is where the pages are, in page units: 0 = Home, 1 = Catalog, 2 = Cart.
    const W = 390;
    let pos = 0;
    let k = 1;              // page travel per page unit: PEEK for taps, 1 for swipes
    let slideAnim = null;

    const setTabState = index => tabs.forEach((t, i) => {
      if (i === index) t.setAttribute('aria-current', 'page');
      else t.removeAttribute('aria-current');
    });

    // Each page is its own GPU layer (will-change in site.css) and only its translate3d changes per frame, so a slide
    // moves finished pictures instead of repainting both pages. The other styles are written only when they change.
    const shown = pages.map(() => ({}));
    const put = (page, i, key, value) => {
      if (shown[i][key] === value) return;
      shown[i][key] = value;
      page.style[key] = value;
    };
    const renderPages = moving => {
      pages.forEach((page, i) => {
        if (!page) return;
        // A page further than one width away waits right beside the stage, not two widths out: there the browser had
        // dropped its picture, so in a Home to Cart jump the page arriving was drawn from scratch in the slide's last
        // part, the stutter near the end. Beside the stage it is kept ready, as a neighbour is. On screen nothing changes:
        // a page at a distance of one width or more is fully outside the stage either way.
        const d = Math.max(-1, Math.min(1, i - pos));
        page.style.transform = d ? `translate3d(${d * W * k}px, 0, 0)` : '';
        // Every page stays visible, parked off screen beside the stage (which clips it), so a switch never has to
        // build a page's layers again: that rebuild is what made the + buttons and photos blink for a frame.
        // inert keeps the parked pages out of reach of taps, Tab and screen readers. The page being left turns inert
        // when the slide ends, not as it starts: inert restyles the whole page, and doing that for two pages in the
        // slide's first frame stalled it. On screen the pages never overlap (only parked pages share a spot), so they keep one z-index
        // (changing it half way made Safari rebuild the page layers mid slide, the freeze in the middle).
        put(page, i, 'opacity', '1');
        put(page, i, 'visibility', 'visible');
        put(page, i, 'zIndex', '1');
        const parked = i !== active;
        if (moving && parked) return;
        put(page, i, 'pointerEvents', parked ? 'none' : 'auto');
        if (page.inert !== parked) page.inert = parked;
      });
    };

    const slideEnd = () => {
      if (!window.__pageSlide) return;
      window.__pageSlide = false;
      document.dispatchEvent(new Event('nextap:slide-end'));
    };
    const slideTo = (target, mode, span) => {
      if (slideAnim) cancelAnimationFrame(slideAnim);
      window.__pageSlide = true;
      k = 1;   // taps and swipes move the pages the same way
      const from = pos;
      let t0 = performance.now();
      const dur = reduceMotion.matches ? 1 : Math.max(200, span);
      renderPages(true);   // the new page stops being inert at once, not a frame later
      const step = t => {
        const p = clamp01((t - t0) / dur);
        pos = from + (target - from) * easeInOut(p);
        const running = p < 1;
        slideAnim = running ? requestAnimationFrame(step) : null;
        renderPages(running);
        if (!running) slideEnd();
      };
      const next = pages[target];
      // A page that was fully outside first stands in its place for two frames, too faint to see: a phone draws words and
      // stickers only where they can be seen, so on opening the menu they came in after the photos (owner, Dec 29).
      const wait = next && dur > 1 && Math.abs(target - from) >= 1;
      if (wait) { put(next, target, 'opacity', '.01'); next.style.transform = ''; }
      slideAnim = requestAnimationFrame(wait ? () => { slideAnim = requestAnimationFrame((t) => step(t0 = t)); } : step);
    };

    const setActive = index => {
      active = index;
      if (slideAnim) cancelAnimationFrame(slideAnim);
      slideAnim = null;
      pos = index;
      k = 1;
      setTabState(index);
      renderPages(false);
      slideEnd();
      drawn = restState(index);
      draw(drawn);
    };

    // A tap, or a swipe that let go past the middle. The bar and the pages move together.
    // Tapping again mid-animation is fine: both turn around from where they are now.
    const animateTo = (target, mode = 'tap', span = DURATION) => {
      if (target === active) return;
      active = target;
      setTabState(target);
      slideTo(target, mode, span);

      const from = drawn;                 // start from wherever the bar is right now
      const cxTo = TAB_CX[target];
      const t0 = performance.now();
      const duration = reduceMotion.matches ? 1 : DURATION;
      if (barAnim) cancelAnimationFrame(barAnim);

      const frame = t => {
        const p = clamp01((t - t0) / duration);

        // notch slides from where it is to the new tab, with a slight bulge in the middle
        const m = easeInOut(clamp01((p - 0.12) / 0.6));
        const cx = from.cx + (cxTo - from.cx) * m;
        const depth = 44 + 6 * Math.sin(Math.PI * clamp01((p - 0.08) / 0.76));

        // bubble: sink (0 to 0.2), travel with the notch, rise with overshoot (0.7 to 1)
        let scale, lift;
        if (p < 0.7) {
          const s = easeOut(clamp01(p / 0.2));
          scale = from.scale + (0.7 - from.scale) * s;
          lift = from.lift + (16 - from.lift) * s;
        } else {
          const r = easeOutBack(clamp01((p - 0.7) / 0.3));
          scale = 0.7 + 0.3 * r;
          lift = 16 * (1 - r);
        }

        // icons: the target's icon stays hidden (the bubble carries it); any icon that was hidden
        // fades back in once the bubble has left its spot, so two icons never show at once
        const opacities = [0, 1, 2].map(i => {
          if (i === target) return 0;
          const o = from.opacities[i];
          return o + (1 - o) * clamp01((p - 0.45) / 0.15);
        });

        drawn = {
          cx, depth, bubbleCx: cx, scale, lift,
          shown: p < 0.45 ? from.shown : target,
          opacities,
        };
        draw(drawn);
        barAnim = p < 1 ? requestAnimationFrame(frame) : null;
      };
      barAnim = requestAnimationFrame(frame);
    };

    // A tap on the tab already open takes its page back to the top (it scrolls on its own, so it kept its place), and only
    // that tap gives its bubble the buttons' jelly wobble. A switch between tabs keeps the bar's own motion.
    tabs.forEach((tab, i) => tab.addEventListener('click', () => {
      if (i !== active || slideAnim) return animateTo(i);
      pages[i]?.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      const b = bubbles[i];
      if (!b || reduceMotion.matches) return;
      b.classList.remove('is-jelly');
      void getComputedStyle(b).animationName;   // restarts on a quick second tap
      b.classList.add('is-jelly');
    }));

    // Swipe: drag sideways on a page to peek at its neighbour. Let go past the middle to change page,
    // or before it to snap back. Carousels and the item window keep their own horizontal gestures.
    const stage = document.querySelector('.stage');
    const app = document.querySelector('.app');
    const SWIPE_SKIP = '.carousel, .scroll-row, .chips, .photo-track, dialog, #sections-wrap';   // the item lists swipe between categories (catalog.js)
    let drag = null;
    let suppressClick = false;

    stage.addEventListener('pointerdown', e => {
      suppressClick = false;
      if (e.button !== 0 || e.catSwipe || e.target.closest(SWIPE_SKIP)) return;   // catSwipe: the category area (catalog.js)
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, pos: pos, active: false };
    });

    stage.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.active) {
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { drag = null; return; }  // a vertical scroll
        if (Math.abs(dx) < 8) return;
        drag.active = true;
        drag.pos = pos;
        stage.setPointerCapture(e.pointerId);
        if (slideAnim) { cancelAnimationFrame(slideAnim); slideAnim = null; }
        window.__pageSlide = true;   // a finger moving the pages holds the same work; the slide that follows releases it
        k = 1;
      }
      const scale = Number(app.dataset.scale) || 1;
      pos = Math.min(2, Math.max(0, drag.pos - dx / scale / W));
      renderPages(true);
    });

    const endDrag = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const wasActive = drag.active;
      drag = null;
      if (!wasActive) return;
      suppressClick = true;
      const moved = pos - active;
      let target = active;
      if (moved > 0.3 && active < 2) target = active + 1;
      else if (moved < -0.3 && active > 0) target = active - 1;
      const span = DURATION * Math.max(0.2, Math.abs(target - pos));
      if (target === active) slideTo(active, 'swipe', span);
      else animateTo(target, 'swipe', span);
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    // The category swipe (catalog.js) hands a hard pull at its first or last category over to the pages: f is how far
    // the next tab has come in (a share of the width, following the finger); done says, on release, whether to go there.
    window.__tabPeek = (dir, f, done) => {
      if (done === undefined) {
        if (slideAnim) { cancelAnimationFrame(slideAnim); slideAnim = null; }
        window.__pageSlide = true;
        k = 1;
        pos = Math.min(2, Math.max(0, active + dir * f));
        renderPages(true);
        return;
      }
      const target = done ? Math.min(2, Math.max(0, active + dir)) : active;
      const span = DURATION * Math.max(0.2, Math.abs(target - pos));
      if (target === active) slideTo(active, 'swipe', span);
      else animateTo(target, 'swipe', span);
    };

    // a swipe that ends on a card or button should not also open it
    stage.addEventListener('click', e => {
      if (suppressClick) { e.stopPropagation(); e.preventDefault(); suppressClick = false; }
    }, true);

    setActive(+document.documentElement.dataset.tab || 0);   // the tab a refresh left open (site-page-refresh.ts)
  })();


  // Today's update tape (final-next): the message is written once; this clones it to fill the bar, so the loop is endless at any width.
  // Measures once, rebuilds on resize (debounced), pauses while the bar is off screen, and holds for 0.8 s after a tap.
  (() => {
    const tapes = [...document.querySelectorAll('.tape')];
    if (!tapes.length) return;

    // Hidden copies: not read out, and nothing in them can take focus.
    const hiddenCopy = (node) => {
      const copy = node.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      copy.inert = true;
      return copy;
    };

    const build = (tape) => {
      const track = tape.querySelector('.tape__track');
      const real = track.firstElementChild;
      // offsetWidth, not getBoundingClientRect: the page is zoomed to the screen, and the loop maths is in unscaled units.
      const groupWidth = real.offsetWidth;
      // Groups needed to cover the bar in one half of the track.
      const perHalf = Math.max(1, Math.ceil(tape.clientWidth / groupWidth));
      const frag = document.createDocumentFragment();
      for (let i = 1; i < perHalf; i++) frag.append(hiddenCopy(real)); // rest of first half
      for (let i = 0; i < perHalf; i++) frag.append(hiddenCopy(real)); // identical second half
      track.replaceChildren(real, frag);                              // one DOM write
    };

    const buildAll = () => tapes.forEach(build);
    buildAll();
    // The message font loads after the first measure; measure again once it is in.
    if (document.fonts) document.fonts.ready.then(buildAll);

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        for (const entry of entries) afterSlide(entry.target, () => entry.target.classList.toggle('is-offscreen', !entry.isIntersecting));
      });
      tapes.forEach((t) => io.observe(t));
    }

    const TAP_HOLD_MS = 800;
    tapes.forEach((tape) => {
      let resume = 0;
      tape.addEventListener('pointerdown', () => {
        tape.classList.add('is-tapped');
        clearTimeout(resume);
        resume = setTimeout(() => tape.classList.remove('is-tapped'), TAP_HOLD_MS);
      }, { passive: true });
    });

    // Rebuilt only when the width changes: phones fire resize while scrolling (the browser bars show and hide),
    // which rebuilt every tape mid-scroll for nothing.
    let timer;
    let width = innerWidth;
    window.addEventListener('resize', () => {
      if (innerWidth === width) return;
      width = innerWidth;
      clearTimeout(timer);
      timer = setTimeout(buildAll, 150);
    }, { passive: true });
  })();

  // Footer "Save contact" on a page with no card file: the same card as "Add to contacts".
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('[data-save-contact]')) return;
    e.preventDefault();
    document.querySelector('.contacts-btn')?.click();
  });

  // Footer "Share profile": the share sheet with the page address; without one, the address is copied and the label says so.
  document.addEventListener('click', async (e) => {
    const a = e.target.closest?.('[data-share-profile]');
    if (!a) return;
    e.preventDefault();
    try { await navigator.share({ title: document.title, url: location.href }); }
    catch (err) {
      if (err.name === 'AbortError') return;
      await navigator.clipboard.writeText(location.href).catch(() => {});
      const s = a.querySelector('span'), t = s.textContent;
      s.textContent = a.dataset.copied;
      setTimeout(() => { s.textContent = t; }, 1600);
    }
  });

  // Pull to refresh (owner, Dec 11): the open page itself is pulled down from the top and stretches like a rubber band;
  // the space above it is the page colour (the html background), and a sign in the middle of it (.ptr, under the page)
  // says what letting go will do: "Pull down to refresh", "Release to refresh" once past the threshold, "Release to cancel"
  // if the page is pushed back above it, then "Refreshing" with a turning arrow. The fresh page is fetched as soon as the
  // pull passes the threshold, before the finger lifts. Let go past it and the page bounces onto it, holds a moment (until
  // the fetch is done: at least .4s, at most 1.2s), and springs back; the reload starts while it is still springing, so the
  // new page comes the moment it is back. Let go before it and it springs back with nothing reloaded: the early fetch is
  // aborted and dropped, so the next pull fetches afresh. Only the open page and the sign move (their own layers), written
  // at most once a frame with no layout read. The first 8px decide the direction from anywhere at the top of a page (offer
  // cards, photo rows and chips included); only a pull down starts it, never inside a window.
  (() => {
    const app = document.querySelector('.app');
    if (!app) return;
    const MAX = 200, AT = 80;
    const ptr = app.querySelector('.ptr'), icon = ptr?.querySelector('svg'), word = ptr?.querySelector('span');
    let pull = null, page = null, busy = false, raf = 0, g = 0, ready, ctl, armed = false, state;
    const move = (v, t, s) => {
      page.style.transition = t;
      page.style.transform = v ? `translate3d(0,${v}px,0)` : '';
      if (!ptr) return;
      ptr.style.transition = t === 'none' ? t : `${t}, opacity .3s`;
      ptr.style.transform = `translate3d(0,${v / 2}px,0)`;
      ptr.style.opacity = Math.min(1, v / AT);
      if (s && ptr.dataset.state !== s) { ptr.dataset.state = s; word.textContent = ptr.dataset[s]; }
      icon.style.transform = s === 'busy' ? '' : `rotate(${Math.min(v, AT) * 3}deg)`;   // the arrow turns with the pull
    };
    const back = (then) => { move(0, 'transform .4s cubic-bezier(.3,0,.2,1)'); setTimeout(() => { page.style.transition = ''; then?.(); }, 400); };
    app.addEventListener('touchstart', (e) => {
      const p = e.target.closest('.page');
      pull = !busy && e.touches.length === 1 && p && p.scrollTop <= 0 && !e.target.closest('dialog, [role=dialog], .cf-overlay')
        ? { p, x: e.touches[0].clientX, y: e.touches[0].clientY, z: Number(app.dataset.scale) || 1 } : null;
    }, { passive: true });
    app.addEventListener('touchmove', (e) => {
      if (!pull) return;
      const dx = (e.touches[0].clientX - pull.x) / pull.z, dy = (e.touches[0].clientY - pull.y) / pull.z;
      if (!pull.on) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) || dy < 0) { pull = null; return; }
        pull.on = page = pull.p;
        armed = false;
      }
      g = MAX * (1 - Math.exp(-Math.max(0, dy - 8) / MAX));
      if (g >= AT) {
        armed = true;
        if (!ready) { ctl = new AbortController(); ready = fetch(location.href, { credentials: 'same-origin', signal: ctl.signal }).catch(() => {}); }
      }
      state = g >= AT ? 'release' : armed ? 'cancel' : 'pull';
      raf ||= requestAnimationFrame(() => { raf = 0; move(g, 'none', state); });
    }, { passive: true });
    const end = () => {
      const on = pull?.on;
      pull = null;
      if (!on) return;
      cancelAnimationFrame(raf);
      raf = 0;
      if (g < AT) {   // cancelled: drop the early fetch so nothing of it is used
        ctl?.abort();
        ready = ctl = undefined;
        return back();
      }
      busy = true;
      move(AT, 'transform .45s cubic-bezier(.3,1.5,.5,1)', 'busy');
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      // the old page stays on screen until the new one paints, so reloading 150ms into the spring lets it finish
      Promise.race([Promise.all([ready, wait(400)]), wait(1200)]).then(() => { back(); setTimeout(() => location.reload(), 150); });
    };
    app.addEventListener('touchend', end);
    app.addEventListener('touchcancel', end);
  })();


  /* SelectPill: one sliding pill for every "pick one" row (cart segments, catalog categories).
     It moves on the navbar's timing: it squeezes as it starts, travels (its width follows the target),
     then settles with a small overshoot. Each item's text and icon get a white copy, clipped to the part
     of the pill that covers it, so the colour changes as soon as the pill touches an item. */
  window.SelectPill = (() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const clamp01 = v => Math.min(1, Math.max(0, v));
    const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const easeOut = t => 1 - Math.pow(1 - t, 3);
    const easeOutBack = t => {
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    };

    // default box of an item: its own position and size inside the track
    const ownBox = (item) => ({ left: item.offsetLeft, width: item.offsetWidth });

    // track: a positioned container; items: its selectable children, in order.
    // pillBox(item): where the pill sits for an item (read live, so it follows layout changes);
    // inkHost(item): the element that gets the white copy; inkHTML(item): the copy's content;
    // inkBox(item, ink): where that copy sits, used to clip it to the pill
    function create(track, items, opts) {
      const {
        inkClass, radius, active = 0,
        pillBox = ownBox,
        inkHost = (item) => item,
        inkHTML = (item) => item.innerHTML,
        inkBox = (item) => ownBox(item),
      } = opts;

      const pill = document.createElement('span');
      pill.className = 'select-pill';
      pill.style.borderRadius = `${radius}px`;
      pill.setAttribute('aria-hidden', 'true');
      track.prepend(pill);

      const inks = items.map((item) => {
        const ink = document.createElement('span');
        ink.className = inkClass;
        ink.setAttribute('aria-hidden', 'true');
        ink.innerHTML = inkHTML(item);
        inkHost(item).appendChild(ink);
        return ink;
      });

      let index = active;
      let cur = { l: 0, w: 0 };     // the pill's resting box (before the squeeze)
      let anim = null;

      const updateInk = (left, width, boxes) => {
        const right = left + width;
        items.forEach((item, i) => {
          const b = boxes[i];
          const a = Math.max(left, b.left) - b.left;
          const z = Math.min(right, b.left + b.width) - b.left;
          inks[i].style.clipPath = z <= a ? 'inset(0px 0px 0px 100%)' : `inset(0px ${b.width - z}px 0px ${a}px)`;
        });
      };

      // l, w: the resting box; s: squeeze around its centre
      // Every position is read before anything is written: reading the copies' boxes after moving the pill forced a
      // second full layout on every frame of the move.
      const paint = (l, w, s) => {
        const boxes = items.map((item, i) => inkBox(item, inks[i]));
        pill.style.left = `${l}px`;
        pill.style.width = `${w}px`;
        pill.style.transform = `scaleX(${s})`;
        updateInk(l + w * (1 - s) / 2, w * s, boxes);
      };

      const place = () => {
        const it = items[index], b = pillBox(it);
        pill.style.top = `${it.offsetTop}px`;
        pill.style.height = `${it.offsetHeight}px`;
        cur = { l: b.left, w: b.width };
        paint(cur.l, cur.w, 1);
      };

      const move = (to) => {
        if (to === index && !anim) return;
        index = to;
        if (anim) cancelAnimationFrame(anim);
        const from = { ...cur };
        const t0 = performance.now();
        const dur = reduce.matches ? 1 : 900;
        const frame = (t) => {
          const p = clamp01((t - t0) / dur);
          const e = easeInOut(p);
          const tgt = pillBox(items[to]);       // live: the target may still be moving (chips grow)
          cur = { l: from.l + (tgt.left - from.l) * e, w: from.w + (tgt.width - from.w) * e };
          const s = p < 0.2 ? 1 - 0.08 * easeOut(p / 0.2)
            : p < 0.7 ? 0.92
            : 0.92 + 0.08 * easeOutBack(clamp01((p - 0.7) / 0.3));
          paint(cur.l, cur.w, s);
          anim = p < 1 ? requestAnimationFrame(frame) : null;
        };
        anim = requestAnimationFrame(frame);
      };

      place();
      return { place, move, pill };
    }

    return { create };
  })();

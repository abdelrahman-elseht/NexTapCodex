// The order receipt (window.SiteReceipt), one lazy file: its markup, its style and its film.
// A small printer at the bottom prints the bill, its body closes up into the buttons, and an old
// brass stamp comes down on the guest's details and leaves its ink. 2.3 s, the same for 2 items and 12, then nothing runs. The finished receipt is the plain page: the film only
// plays over it, so a film that is skipped, slow or broken changes nothing a guest needs. Only transform and opacity move.
// Owns how a receipt looks and behaves. Excludes what is on it (cart.js works that out) and sending the order.
(() => {
  const { sin, cos, exp, log, sqrt, PI, abs, max, min } = Math;
  // the film's own ms: the paper starts, the paper is out, the printer is the buttons, the stamp touches the paper; PACE makes them real
  const PRINT = 210, PRINTED = 1170, CLOSED = 1600, HIT = 1580, PACE = 1.15;
  const COUNT_FROM = CLOSED * PACE;                         // ms: the WhatsApp countdown starts, whatever the film does
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const CSS = `
.cf-overlay,.cf-overlay-off{--night:color-mix(in srgb,var(--primary) 38%,#000);--tone:color-mix(in srgb,var(--primary) 52%,#000);--foil:color-mix(in srgb,color-mix(in srgb,var(--accent) 75%,#ffd678) 55%,#fff);--paper:#faf6ec;--line:color-mix(in srgb,var(--primary) 24%,transparent);position:absolute;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;padding:var(--space-3) 0;box-sizing:border-box;overflow:hidden auto;overscroll-behavior:contain;outline:0;color:var(--white);background:radial-gradient(220px 80px at 50% calc(100% - 37px),var(--night) 60%,#0000),color-mix(in srgb,var(--tone) 86%,#0000)}
:where(.cf-overlay) :is(p,dl,dd){margin:0}
.cf-banner{margin:auto 0 0;max-width:342px;font:600 15px/1.35 Poppins,sans-serif;color:var(--foil);text-align:center;text-wrap:balance;border-radius:40px;background:var(--tone);box-shadow:0 0 40px 32px var(--tone)}
.cf-count{display:inline-block;min-width:1em;font-size:22px;line-height:1;color:var(--white);vertical-align:-2px}
.cf-aside{display:block;font:400 var(--fs-small)/1.35 'Open Sans',sans-serif;color:var(--white)}
.cf-window{position:relative;z-index:1;flex:0 1 auto;display:flex;flex-direction:column;box-sizing:border-box;width:374px;padding:var(--space-3) 16px 0;overflow:hidden}
.cf-paper{position:relative;display:flex;flex-direction:column;flex:0 1 auto;min-height:0;color:var(--primary);background:var(--paper);box-shadow:0 2px 14px #0007;font:400 13px/1.4 'Open Sans',sans-serif}
.cf-paper::before{content:"";position:absolute;inset:-4px 0 auto;height:4px;background:conic-gradient(from 135deg at 50% 0,var(--paper) 90deg,transparent 0) 0 0/7px 4px}
.cf-grain{position:absolute;top:0;left:0;z-index:-2;width:100%;pointer-events:none}
.cf-content,.cf-foot{position:relative;z-index:0;padding:var(--space-3) 18px}
.cf-content{flex:0 1 auto;min-height:0;overflow:hidden auto}
.cf-head{display:flex;align-items:center;gap:10px;padding-bottom:10px;border-bottom:1.5px solid var(--primary)}
.cf-head>div{flex:1;min-width:0}
.cf-logo{flex:none;width:38px;height:38px;border-radius:50%;object-fit:cover;background:var(--primary);color:var(--foil);font:600 18px/38px Poppins,sans-serif;text-align:center}
.cf-merchant{font:600 var(--fs-body-lg)/1.25 Poppins,sans-serif}
.cf-meta{font-size:11px;line-height:1.35}
.cf-meta,.cf-sub,.cf-hint,.cf-overlay dt,.cf-sum span{color:color-mix(in srgb,var(--small-txt) 80%,#000)}
.cf-where{flex:none!important;text-align:end}
.cf-big{font:600 21px/1.2 Poppins,sans-serif}
.cf-line{font-size:var(--fs-small)}
.cf-yours div,.cf-sums div,.cf-foot{display:flex;justify-content:space-between;gap:10px;overflow-wrap:anywhere}
.cf-item{display:grid;grid-template-columns:22px minmax(0,1fr) auto;column-gap:7px;padding:7px 0;border-bottom:1px dotted var(--line);overflow-wrap:anywhere}
.cf-sub{grid-column:2/4}
.cf-qty,.cf-name,.cf-amt{font:600 var(--fs-body)/1.4 'Open Sans',sans-serif}
.cf-amt,.cf-sums dd,.cf-sum{font-variant-numeric:tabular-nums}
.cf-amt,.cf-sums dd{white-space:nowrap}
.cf-yours{position:relative;display:flex;flex-direction:column;justify-content:center;box-sizing:border-box;min-height:98px;padding:7px 0;border-bottom:1px dotted var(--line)}
.cf-overlay .cf-yours dt{flex:none;width:42%;color:color-mix(in srgb,var(--small-txt) 45%,#000)}
.cf-yours dd,.cf-sums dd,.cf-steps b{font-weight:600}
.cf-yours dd{text-align:end}
.cf-sums{position:relative;display:grid;align-content:center;gap:3px;padding-top:var(--space-2)}
.cf-steps{padding-top:var(--space-2);font-size:var(--fs-small)}
.cf-stamp-row{position:absolute;z-index:1;top:50%;inset-inline-start:8px;width:100px;height:100px;margin-top:-50px;pointer-events:none;mix-blend-mode:multiply}
.cf-stamp-row canvas{width:100%;height:100%}
.cf-stamp{position:absolute;opacity:0}
.cf-foot{flex:none;align-items:center;min-height:36px;padding-block:9px;border-top:1.5px solid var(--primary)}
.cf-foot::before{content:"";position:absolute;inset:-8px 0 auto;height:6px;background:linear-gradient(transparent,var(--line))}
.cf-sum{display:flex;flex:1;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:0 10px}
.cf-sum strong{font:600 23px/1.25 Poppins,sans-serif}
.cf-dock{position:relative;flex:none;width:366px;margin-top:var(--space-3)}
.cf-actions{position:relative;z-index:2;display:flex;gap:var(--space-3)}
.cf-done,.cf-ghost{position:relative;flex:1;box-sizing:border-box;height:50px;padding:0;border:0;border-radius:25px;background:none;color:var(--night);font:600 var(--fs-body-lg)/50px 'Open Sans',sans-serif;text-align:center;text-decoration:none}
.cf-dock button{box-shadow:none}
.cf-ghost{flex:0 0 116px;color:var(--white)}
.cf-skin,.cf-shell{position:absolute;inset:0;border-radius:25px;background:var(--foil)}
.cf-ghost .cf-skin{background:var(--night);box-sizing:border-box;border:1.5px solid var(--foil)}
.cf-word{position:relative}
.cf-shell{background:var(--case)}
.cf-dock{--case:color-mix(in srgb,var(--foil) 40%,#fbf7ee)}
.cf-hood{inset:-32px 0 32px}
.cf-gap{position:absolute;top:-1px;inset-inline-start:91px;width:62px;height:52px}
.cf-neck{inset:0 auto;inset-inline-start:91px;width:62px;border-radius:0}
.cf-hood+.cf-shell{inset:-7px 0 25px;border-radius:0;transform-origin:50% 100%}
.cf-deck,.cf-face{position:absolute;top:-52px;left:0;width:366px;height:34px;pointer-events:none}
.cf-face{top:-32px;height:82px;transform-origin:50% 100%}
.cf-air{position:absolute;inset:0 0 auto;z-index:4;overflow:hidden;pointer-events:none}
.cf-tool,.cf-drop{position:absolute}
.cf-tool{width:110px;height:215.5px;margin:-160.5px 0 0 -55px;transform-origin:55px 160.5px}
.cf-drop{width:122px;height:122px;margin:-61px;background:radial-gradient(closest-side,#160a06 58%,#160a0600)}
@media(max-height:480px){.cf-window{flex:none}.cf-content{overflow:visible}.cf-dock{position:sticky;bottom:0;z-index:2}}
.cf-overlay :focus-visible{outline:3px solid var(--foil);outline-offset:2px}`;
  let styled = false;
  const dress = () => { if (!styled) { styled = true; document.head.append(Object.assign(document.createElement('style'), { textContent: CSS })); } };

  // ---- what is drawn on the phone ---------------------------------------------------------------------------------------------------
  // The paper, the stamp's wood and its brass are worked out once, pixel by pixel, a few ms at a time while the page is idle, from
  // the moment a guest starts on the order's details (cart.js calls ahead(); this file does, if that start came before it arrived).
  // Nothing waits for it: a receipt that opens first gets its folds when the sheet is done (late), and only ink, with no stamp
  // in the hand, if the stamp isn't made by then.
  const W = 171, H = 320, SLICE = 6;   // ms of work in one go
  let sheet, seal, work, late;
  /** Draws w by h pixels, some rows at a time; ink(x, y, data, at) writes one pixel's four numbers. */
  function* picture(w, h, ink) {
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h;
    const im = x.createImageData(w, h), data = im.data;
    for (let y = 0; y < h; y++) { for (let i = 0; i < w; i++) ink(i, y, data, (y * w + i) * 4); if (y % 6 === 5) yield; }
    x.putImageData(im, 0, 0); yield;
    return c;
  }
  const put = (data, at, r, g, b, a) => { data[at] = r; data[at + 1] = g; data[at + 2] = b; data[at + 3] = a; };
  // One sheet of real paper: folds that catch the light on one side and lose it on the other, slow waves, fine grain, at a quarter of
  // its pixels.
  function* paper() {
    let seed = 123;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, fold = new Float32Array(W * H);
    for (let i = 0; i < 22; i++) {
      const big = i < 6 ? 1 : 0.4, cx = rnd() * W, cy = rnd() * H, a = rnd() * PI, nx = sin(a), ny = cos(a), len = 95 * big * (0.6 + rnd()), wide = 26 * big * (0.5 + rnd()), bend = (rnd() - 0.5) * 0.003;
      const deep = (3.6 + 3.6 * rnd()) * (0.5 + big / 2) * (rnd() < 0.5 ? -1 : 1);
      // one row of it, only as far as it reaches
      const row = y => {
        const v = y - cy, p = cx + v * nx / ny, q = len / abs(ny), s = cx - v * ny / nx, t = (wide * 3 + abs(bend) * len * len) / abs(nx), end = min(W, p + q + 1, s + t + 1);
        for (let x = max(0, p - q | 0, s - t | 0); x < end; x++) {
          const u = (x - cx) * ny - (y - cy) * nx;
          if (abs(u) > len) continue;
          const d = (x - cx) * nx + (y - cy) * ny + bend * u * u, m = abs(d);
          if (m < wide * 3) fold[y * W + x] += deep * (1 - (u / len) ** 2) * ((d > 0 ? 0.6 : -0.6) * exp(-m / wide) + (m < 3 ? exp(-1.4 * m * m) : 0));
        }
      };
      for (let y = 0; y < H; y++) row(y);
      yield;
    }
    const folds = yield* picture(W, H, (x, y, data, at) => { const v = fold[at / 4] + 1.6 * sin(x / 31 + y / 47) + 1.4 * sin(y / 38 - x / 60 + 2); if (v > 0) put(data, at, 255, 255, 255, min(200, v * 16)); else put(data, at, 52, 34, 22, min(38, -v * 3.6)); });
    const grain = yield* picture(128, 128, (x, y, data, at) => put(data, at, 70, 48, 28, 30 * rnd() ** 3));
    sheet = { folds, grain };
    if (late) setTimeout(late);   // in its own task
    late = 0;
  }
  /** Draws the paper behind one part of the bill, w by h, once the sheet is there. The sheet goes on past its end turned over, so it has no seam. */
  const paintPaper = (el, w, h, from = 0) => {
    el.style.height = `${h}px`;
    if (!sheet) return;
    const { folds, grain } = sheet, k = 1.5, x = el.getContext('2d');
    el.width = w * k; el.height = h * k;
    x.scale(k, k);
    for (let y = -from, turn = 0; y < h; y += H * 2, turn ^= 1) { x.save(); x.translate(0, turn ? y + H * 2 : y); x.scale(1, turn ? -1 : 1); x.drawImage(folds, 0, 0, w, H * 2); x.restore(); }
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = x.createPattern(grain, 'repeat'); x.fillRect(0, 0, el.width, el.height);
  };

  // ---- the ink of the rubber stamp ---------------------------------------------------------------------------------------------------
  const TILT = -10;   // degrees
  // NexTap's N on the printer: one stroke and the same stroke turned half round
  const LETTER = 'M60-11-47-117c-48-48-146-44-146 46V79c0 72 81 85 117 38M-60 11 47 117c48 48 146 44 146-46V-79c0-72-81-85-117-38';
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  /** Old ink: the café's own colour gone dull, thin enough that the print under it still reads. */
  const inkTone = (p, a) => p.map((v, i) => Math.round(v * 0.8 + a[i] * 0.2));
  const paintInk = (el, state, word, host, gap = 20) => {   // gap: from the middle to the two rules (wider for the pager's minutes)
    const look = getComputedStyle(host), read = (name, or) => rgb((/^#[\da-f]{6}$/i.exec(look.getPropertyValue(name).trim()) || [or])[0]);
    const k = min(3, max(2, devicePixelRatio || 1)) / 1.34, x = el.getContext('2d');
    let seed = 9; const n = () => (seed = seed * 16807 % 2147483647) / 2147483647, dot = (at, y, r) => { x.beginPath(); x.arc(at, y, r, 0, 7); x.fill(); };
    el.width = el.height = 134 * k;   // drawn on 134, shown at 100
    x.scale(k, k); x.translate(67, 67); x.rotate(TILT * PI / 180);
    x.fillStyle = x.strokeStyle = `rgb(${inkTone(read('--primary', '#490f24'), read('--accent', '#d7ad58'))})`;
    x.lineCap = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = look.direction;
    const text = word.toLocaleUpperCase();
    for (let size = 33; size > 10; size--) { x.font = `600 ${size}px ${document.documentElement.lang === 'ar' ? 'Tajawal,' : ''}Poppins,sans-serif`; if (x.measureText(text).width < 109) break; }
    x.fillText(text, 0, 1.5);
    const ring = (r, line, from = 0, to = 7) => { x.lineWidth = line; x.beginPath(); x.arc(0, 0, r, from, to); x.stroke(); };
    if (state === 'pending') x.setLineDash([7, 6]);   // not settled yet: a broken ring
    ring(61, 3.4); x.setLineDash([]);
    // above and below the word: a thinner ring, a rule, and a star between two dots
    for (const turn of [0, PI]) {
      x.save(); x.rotate(turn); ring(55.5, 1.2, PI * 1.13, PI * 1.87); x.beginPath(); x.moveTo(-48, -gap); x.lineTo(48, -gap); x.stroke();
      for (const at of [-17, 17]) dot(at, -14 - gap, 1.6);
      x.translate(0, -16 - gap); x.beginPath(); for (let i = 0; i < 10; i++) x.lineTo(sin(i * PI / 5) * (i % 2 ? 2.6 : 6.4), -cos(i * PI / 5) * (i % 2 ? 2.6 : 6.4)); x.fill(); x.restore();
    }
    // a pad gone half dry and years of use: worn patches made of many specks, nicks out of the rings, one side pressed less
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 26; i++) { const a = n() * 7, far = 20 + n() * 45, wide = 5 + n() * 13; for (let j = 0; j < 46; j++) { const b = n() * 7, d = n() * wide; x.globalAlpha = 0.35 + n() * 0.6; const r = 0.2 + n() ** 3 * 1.1, at = cos(a) * far + cos(b) * d, y = sin(a) * far + sin(b) * d; if (r < 0.6) x.fillRect(at - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8); else dot(at, y, r); } }
    for (let i = 0; i < 16; i++) { const a = n() * 7; x.globalAlpha = 0.8; dot(cos(a) * 63, sin(a) * 63, 0.6 + n() * 1.3); }
    const press = x.createLinearGradient(-56, -40, 56, 40);
    press.addColorStop(0, '#0006'); press.addColorStop(0.45, '#0005'); press.addColorStop(1, '#0009');
    x.globalAlpha = 1; x.fillStyle = press; x.fillRect(-72, -72, 144, 144);
  };
  const inkMark = (o, state) => `<div class="cf-stamp-row"><canvas></canvas><span class="cf-stamp">${SiteEscape.html(o.stamps[state])}</span></div>`;
  // The printer. Its body is flat pieces in one colour that together make a rounded box: a hood shaped like the button, the
  // wall under it, and the buttons' own shells. Sliding the hood down onto the shells closes the box into the button with true
  // round corners at every moment. With two buttons, one more piece fills between them, and the space
  // that will part them (its sides are the buttons' own round ends) opens over it from a hairline, top to bottom at once: nothing
  // is ever left joining the two. What makes it a printer
  // (light, slot, cutter, lamp, the N) lies on top, shrinks with the box and fades first.
  const SHELL = '<i class="cf-shell"></i>', GAP = '<i class="cf-shell cf-neck"></i><svg class="cf-gap" viewBox="0 -1 62 52"><path style="fill:var(--night)" d="M0-1V0A25 25 0 0 1 0 50V51H62V50A25 25 0 0 1 62 0V-1z"/></svg>';
  const TEETH = '-3 4-3-4'.repeat(56);   // the cutter
  const DECK = '<svg class="cf-deck" viewBox="0 0 366 34"><defs><linearGradient id="cf-d" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".5"/><stop offset=".12" stop-color="#fff" stop-opacity=".12"/><stop offset=".5" stop-opacity=".25"/></linearGradient></defs><path style="fill:var(--primary)" d="M7 34V20A20 20 0 0 1 27 0H339a20 20 0 0 1 20 20V34z"/><path fill="url(#cf-d)" d="M7 34V20A20 20 0 0 1 27 0H339a20 20 0 0 1 20 20V34z"/><path fill="#0d0506" d="M11 34V17a6 6 0 0 1 6-6H349a6 6 0 0 1 6 6V34z"/></svg>';
  const FACE = `<svg class="cf-face" viewBox="0 0 366 82"><defs><linearGradient id="cf-l" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".95"/><stop offset=".1" stop-color="#fff" stop-opacity=".25"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".72" stop-color="#2a1408" stop-opacity=".05"/><stop offset="1" stop-color="#2a1408" stop-opacity=".34"/></linearGradient><linearGradient id="cf-s" x2="0" y2="1"><stop stop-color="#6d6a68"/><stop offset=".35" stop-color="#f4f2ef"/><stop offset="1" stop-color="#8d8985"/></linearGradient></defs><rect width="366" height="82" rx="25" fill="url(#cf-l)"/><path fill="url(#cf-s)" d="M14 0H352v5l${TEETH}h-2z"/><path d="M1 47H365" stroke="#2a1408" stroke-opacity=".22"/><path d="M1 48H365" stroke="#fff" stroke-opacity=".7"/><circle cx="30" cy="29" r="4.5" fill="#2a1408" fill-opacity=".25"/><circle cx="30" cy="29" r="3.2" fill="#58d68a"/><circle cx="29" cy="28" r="1.1" fill="#fff"/><rect x="306" y="21" width="38" height="16" rx="8" fill="#2a1408" fill-opacity=".2"/><rect x="306" y="20" width="38" height="15" rx="7.5" style="fill:var(--case)"/><rect x="306" y="20" width="38" height="15" rx="7.5" fill="url(#cf-l)"/><g fill="none" stroke-width="30" stroke-linecap="round"><path stroke="#fff" stroke-opacity=".8" transform="matrix(.07 0 0 .07 183 29)" d="${LETTER}"/><path style="stroke:var(--primary)" transform="matrix(.07 0 0 .07 183 28)" d="${LETTER}"/></g></svg>`;

  // ---- the stamp in the hand -----------------------------------------------------------------------------------------------------------
  // An old seal stamp held upright: a handle turned from dark wood on a round brass head, worked out like the paper, pixel by pixel
  // from its real shape, once. It is one flat picture, so nothing in it can come apart while it moves.
  function* tool() {
    let seed = 77;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, grain = Array.from({ length: 252 }, rnd);
    const egg = (y, m, up, down, r) => r * sqrt(max(0, 1 - ((y - m) / (y < m ? up : down)) ** 2)) / 9;
    // the handle's radius, from its top (nearest to the eye, so a little larger): a long pear, a neck, a ball, the brass collar
    const radius = y => y > 374 ? 38 : log(exp(egg(y, 96, 95, 206, 91)) + exp(egg(y, 324, 60, 62, 61)) - (y < 262)) * 9;
    let r, slope;   // of this row
    const wood = yield* picture(188, 400, (i, y, data, at) => {
      if (!i) { r = radius(y); slope = (radius(y + 1.5) - radius(y - 1.5)) / 3; }
      const u = (i - 93.5) / r;
      if (!(abs(u) < 1)) return;
      const z = sqrt(1 - u * u), n = 1 / sqrt(1 + slope * slope), nx = u * n, ny = -slope * n, nz = z * n, metal = y > 374;
      const shine = max(0, 0.93 * nz - 0.27 * nx - 0.24 * ny), gloss = 200 * shine ** 60 + 34 * shine ** 9, light = 0.2 + 0.95 * max(0, 0.74 * nz - 0.5 * nx - 0.45 * ny);
      const a = Math.asin(u) * 13 + 40 + 1.1 * sin(y / 83 + u * 2) + 0.25 * sin(y / 23), g = grain[a | 0] * (1 - a % 1) + grain[(a | 0) + 1] * (a % 1);
      const vein = (0.62 + 0.38 * g) * (0.91 + 0.09 * sin(a * 1.7 + 3 * g)) * (rnd() < 0.06 ? 0.86 : 1);
      put(data, at, (metal ? 232 : 150 * vein) * light + gloss, (metal ? 196 : 66 * vein) * light + gloss, (metal ? 120 : 38 * vein) * light + gloss, min(1, (1 - abs(u)) * r) * 255);
    });
    const S = 252, head = yield* picture(S, S, (i, j, data, at) => {
      const x = i - S / 2 + 0.5, y = j - S / 2 + 0.5, r = sqrt(x * x + y * y), k = r / (S / 2), lit = v => (x * cos(v) + y * sin(v)) / r;
      if (k >= 1) return;
      // turned on a lathe: light runs across it in two fans, over fine rings; a raised rim, a groove inside it, old marks here and there
      const fan = abs(lit(0.9)) ** 5 * 0.42 + lit(-0.35) ** 22 * 0.2, edge = lit(-2.3), old = 0.05 * sin(i / 17 + 2 * sin(j / 23)) * sin(j / 13 + 1);
      const l = 0.62 + fan + old + 0.07 * (grain[r | 0] - 0.5) + (k > 0.95 ? 0.3 * edge : k > 0.89 ? 0.1 : k > 0.86 ? -0.36 * edge - 0.12 : k > 0.84 ? 0.24 * edge : 0) - 0.5 * exp(-(((k - 0.24) / 0.12) ** 2));
      put(data, at, 222 * l + 14, 181 * l + 8, 104 * l, min(1, S / 2 - r) * 255);
    });
    // put together, looked at from 24 degrees off its axis: the head's edge, its top, the handle rising from the middle
    const c = document.createElement('canvas'), x = c.getContext('2d'), side = x.createLinearGradient(4, 0, 144, 0);
    c.width = 370; c.height = 725; x.scale(2.5, 2.5);
    ['#5d431b', '#f6dc98', '#a87d38', '#ecca7e', '#59401a'].forEach((ink, i) => side.addColorStop([0, 0.24, 0.46, 0.78, 1][i], ink));
    x.fillStyle = side;
    for (let y = 218; y > 211; y -= 0.5) { x.beginPath(); x.ellipse(74, y, 70, 64, 0, 0, 7); x.fill(); }
    x.drawImage(head, 4, 147, 140, 128); x.drawImage(wood, 21, 2, 106, 210);
    c.className = 'cf-tool';
    seal = c;
  }
  const idle = self.requestIdleCallback ? f => requestIdleCallback(f) : f => setTimeout(f, 30);
  /** Starts on all of it, once. */
  const ahead = () => {
    window.SitePaperSound?.();   // paper-sound.js: what is heard is worked out ahead too
    if (work) return;
    dress();
    work = (function* () { yield* paper(); yield* tool(); })();
    const go = () => { const end = performance.now() + SLICE; try { while (!work.next().done) if (performance.now() >= end) return idle(go); } catch { /* plain paper then, or ink with no stamp */ } };
    idle(go);
  };

  // ---- the film ----------------------------------------------------------------------------------------------------------------------
  const player = () => {
    const playing = [];
    return { playing, play: (el, frames, duration, delay = 0, easing = 'linear', fill = 'both') => { const a = el.animate(frames, { duration: duration * PACE, delay: delay * PACE, easing, fill }); playing.push(a); return a; } };
  };
  const feed = (list, unit) => list.map(([offset, y]) => ({ offset, transform: `translateY(${y}${unit})`, easing: 'cubic-bezier(.4,0,.3,1)' }));
  const PULLS = [[0, 1], [0.1, 0.87], [0.14, 0.87], [0.28, 0.66], [0.32, 0.66], [0.46, 0.43], [0.5, 0.43], [0.65, 0.2], [0.69, 0.2], [0.88, -0.012], [1, 0]];
  const print = (q, play) => {
    const from = PRINTED - 40, close = 'cubic-bezier(.45,0,.35,1)', shut = CLOSED - from;
    play(q('.cf-banner'), [{ opacity: 0 }, { opacity: 1 }], 340, 230);
    // line feeds: short pulls with a breath between them, the last one a little too far, then the cut. In the paper's own height and
    // a little more, so nothing is measured before the first picture is on the screen
    play(q('.cf-paper'), feed(PULLS.map(([t, y]) => [t, (y * 103).toFixed(1)]), '%'), PRINTED - PRINT, PRINT);
    // up from below, then a hum while it prints
    for (const s of ['.cf-actions', '.cf-deck']) play(q(s), [{ transform: 'translateY(150px)', easing: 'cubic-bezier(.2,.9,.3,1)' }, { transform: 'none', offset: 0.2 }, ...Array.from({ length: 15 }, (_, i) => ({ transform: `translateY(${i % 2 ? 0 : 0.8}px)` })), { transform: 'none' }], from);
    // the body closes on one curve: back in, details off, hood and wall down onto the buttons' own shells, where the hood is exactly
    // the buttons' outline. Then the space between two buttons opens, and each takes its own colour, Cancel its dark one, together
    const all = (s, frames, at, end, easing = close, fill) => q('.cf-dock').querySelectorAll(s).forEach(el => play(el, frames, shut * (end - at), from + shut * at, easing, fill));
    all('.cf-deck', [{ transform: 'none', opacity: 1 }, { transform: 'translateY(60px)', opacity: 1, offset: 0.999 }, { transform: 'translateY(60px)', opacity: 0 }], 0, 0.52, close, 'forwards');
    all('.cf-face', [{ transform: 'none', opacity: 1 }, { opacity: 0, offset: 0.8 }, { transform: `scaleY(${50 / 82})`, opacity: 0 }], 0, 0.52);
    all('.cf-hood', [{ transform: 'none' }, { transform: 'translateY(32px)' }], 0, 0.52);
    all('.cf-hood+.cf-shell', [{ transform: 'none' }, { transform: 'scaleY(0)' }], 0, 0.52);
    all('.cf-gap', [{ transform: 'scaleX(0)' }, { transform: 'none' }], 0.45, 0.68, 'cubic-bezier(.4,0,.4,1)');
    all('.cf-skin', [{ opacity: 0 }, { opacity: 1 }], 0.58, 0.88, 'ease-in-out');
    all('.cf-hood,.cf-neck,.cf-ghost .cf-shell', [{ opacity: 1 }, { opacity: 0 }], 0.88, 1);   // out of sight by now
    all('.cf-word', [{ opacity: 0 }, { opacity: 1 }], 0.62, 1, 'ease-in-out');
  };
  /** Where an element sits in the receipt, from the page's layout alone: a paper that is still moving can't mislead it. */
  const spot = (el, host) => { let x = 0, y = 0; for (; el && el !== host; el = el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; } return [x, y]; };
  /** The stamp comes in upright over the order, waits a blink, presses on the ink's own place at `hit` ms, and lifts away. */
  const press = (host, q, play, hit, landed) => {
    const [x, y] = spot(q('.cf-stamp-row'), host), all = host.scrollHeight, down = 780, away = 440, tool = seal, side = x > host.offsetWidth / 2 ? -1 : 1;   // it leans towards the middle of the paper, in Arabic too
    host.insertAdjacentHTML('beforeend', '<div class="cf-air" aria-hidden="true"><i class="cf-drop"></i></div>');
    q('.cf-air').style.height = `${all}px`;   // a very short screen scrolls
    q('.cf-air').append(tool);
    const drop = q('.cf-drop');
    for (const el of [tool, drop]) { el.style.left = `${x + 50}px`; el.style.top = `${y + 50 - q('.cf-content').scrollTop}px`; }
    const at = (offset, x, y, size, lean, easing, opacity = 1) => ({ offset, opacity, transform: `translate(${x * side}px,${y}px) scale(${size}) rotate(${lean * side}deg)`, ...easing && { easing } });
    const swing = 'cubic-bezier(.2,.7,.3,1)', fall = 'cubic-bezier(.6,0,.9,.5)';
    play(tool, [at(0, 150, -300, 1.3, 34, swing, 0), at(0.08, 122, -240, 1.28, 31, swing), at(0.52, 16, -48, 1.18, 17, 'ease-in-out'), at(0.84, 9, -54, 1.19, 15, fall), at(1, 0, 0, 1, 10)], down, hit - down).finished.then(landed, () => {});
    play(tool, [at(0, 0, 0, 1, 10), at(0.12, 0, 0, 0.975, 10), at(0.3, 0, 0, 0.985, 10, 'cubic-bezier(.5,0,.8,.6)'), at(0.85, 62, -208, 1.24, 24), at(1, 90, -300, 1.3, 30, '', 0)], away, hit, 'linear', 'forwards');
    play(drop, [{ opacity: 0, transform: 'translate(60px,76px) scale(1.3)' }, { opacity: 0.2, transform: 'translate(31px,42px) scale(1.15)', offset: 0.5 }, { opacity: 0.22, transform: 'translate(26px,40px) scale(1.12)', offset: 0.84, easing: fall }, { opacity: 0.55, transform: 'translate(3px,5px) scale(1)' }], down, hit - down);
    play(drop, [{ opacity: 0.55, transform: 'translate(3px,5px) scale(1)' }, { opacity: 0.55, transform: 'translate(3px,5px) scale(1)', offset: 0.3 }, { opacity: 0, transform: 'translate(50px,66px) scale(1.3)' }], away, hit, 'linear', 'forwards');
    play(q('.cf-window'), [{ transform: 'none' }, { transform: 'translateY(4px) scale(.992)', offset: 0.25 }, { transform: 'translateY(-1px) scale(1)', offset: 0.65 }, { transform: 'none' }], 340, hit, 'ease-out');
  };

  const rows = (list, name) => list.length ? `<dl class="${SiteEscape.html(name)}">${list.map(([k, v, ltr]) => `<div><dt>${SiteEscape.html(k)}${ltr ? ` <span dir="ltr">${SiteEscape.html(ltr)}</span>` : ''}</dt><dd dir="auto">${SiteEscape.html(v)}</dd></div>`).join('')}</dl>` : '';
  /** The paper itself, for the receipt and for the order pager (pager-show.js), which puts its ring in the middle (o.middle) in place of the guest's details. */
  const bill = (o, esc = SiteEscape.html) => `<article class="cf-paper"><div class="cf-content" tabindex="0"><canvas class="cf-grain"></canvas>
<header class="cf-head">${o.logo ? `<img class="cf-logo" src="${esc(o.logo)}" alt="">` : `<span class="cf-logo" aria-hidden="true">${esc([...o.shop.trim()][0] || '')}</span>`}<div><p class="cf-merchant">${esc(o.shop)}</p><p class="cf-meta">${o.area ? `${esc(o.area)}<br>` : ''}${esc(o.when)}</p></div><div class="cf-where"><p class="cf-big">${esc(o.big)}</p><p class="cf-line">${esc(o.line)}</p></div></header>
${o.middle || `<div class="cf-yours">${rows(o.guest, 'cf-guest')}${inkMark(o, o.state)}</div>`}
${o.items.map(it => `<div class="cf-item"><span class="cf-qty">${it.qty}×</span><p class="cf-name">${esc(it.name)}</p><p class="cf-amt">${esc(it.amt)}</p>${it.sub ? `<p class="cf-sub">${esc(it.sub)}</p>` : ''}</div>`).join('')}
${rows(o.sums, 'cf-sums')}
${o.text ? `<p class="cf-steps"><b>${esc(o.title)}</b> <span class="cf-hint">${esc(o.text)}</span></p>` : ''}</div>
<footer class="cf-foot"><canvas class="cf-grain"></canvas><p class="cf-total cf-sum"><span>${esc(o.totalLabel)}</span> <strong>${esc(o.total)}</strong></p></footer></article>`;

  /**
   * Opens a receipt in o.app and returns { host, skip(), close() }. host.confirm(): staff confirmed its order.
   * o: state ('sent' | 'notSent' | 'pending' | 'confirmed'), stamps (the word for each), label, shop, area, when, logo, big, line,
   * items [{ qty, name, sub, amt }], guest [[label, value]] (above the items, under the ink: name, place, notes),
   * sums [[label, value]], totalLabel, total, title and text (what to do with it), note (above the paper) and aside (under note).
   * On site: done, and where the waiter must scan the order (not sent, or it rang no phone) code (the main button's word) and onCode;
   * unsent: the cart page keeps a card with the same words and button once the receipt is closed. WhatsApp: wa (address), before, after, cancel, open, seconds, and
   * gone() (true: the pickup time has passed, nothing may be sent), leave() (Open was tapped), go() (the countdown is over).
   */
  window.SiteReceipt = Object.assign(o => {
    const esc = SiteEscape.html, viaWA = !!o.wa;
    dress();
    const host = document.createElement('div'), q = s => host.querySelector(s), back = document.activeElement;
    const word = text => `<i class="cf-skin"></i><span class="cf-word">${esc(text)}</span>`;
    host.className = 'cf-overlay'; host.tabIndex = -1;
    host.setAttribute('role', 'dialog'); host.setAttribute('aria-label', o.label);
    host.innerHTML = `<p class="cf-banner" role="status" aria-live="polite">${viaWA ? `${esc(o.before)} <b class="cf-count" data-cf-count value="${esc(o.seconds)}">${esc(o.seconds)}</b> ${esc(o.after)}` : esc(o.note)}${o.aside ? ` <span class="cf-aside">${esc(o.aside)}</span>` : ''}</p>
<div class="cf-window">${bill(o)}</div>
<div class="cf-dock"><div class="cf-actions">${viaWA ? `<button class="cf-ghost" type="button" data-cf-cancel>${word(o.cancel)}</button><a class="cf-done" href="${esc(o.wa)}" target="_blank" rel="noopener">${word(o.open)}</a>` : o.onCode ? `<button class="cf-ghost" type="button">${word(o.done)}</button><button class="cf-done" type="button" data-cf-code>${word(o.code)}</button>` : `<button class="cf-done" type="button">${word(o.done)}</button>`}</div></div>`;
    o.app.append(host);

    let playing = [], landing = 0, start = 0, ticking = 0, next = 0, rest = 0, leaving, hush, closed = false;
    // how it goes when it is closed (receipt-away.js): the paper crumples and is thrown off the page. Without that file it is simply gone
    const away = () => leaving ??= !calm.matches && window.SiteReceiptAway?.(host);
    const opened = performance.now(), now = () => (performance.now() - opened) / PACE;   // the film's own ms
    const landed = () => { landing && landing(); landing = 0; };
    const over = () => { const list = playing; playing = []; clearTimeout(next); clearTimeout(rest); hush?.(); hush = null; list.forEach(a => a.cancel()); host.querySelectorAll('.cf-shell,.cf-gap,.cf-face,.cf-deck,.cf-air').forEach(el => el.remove()); landed(); if (!closed) rest = setTimeout(() => { try { if (!playing.length) (away() || 0).ready?.(); } catch { /* it closes without */ } }, 300); };   // the still keeps no spare layer
    const run = list => { playing = list; Promise.all(list.map(a => a.finished)).then(() => playing === list && over(), () => {}); };
    const stop = () => { clearTimeout(start); clearInterval(ticking); };
    const close = () => {
      if (closed) return;
      closed = true; stop(); over(); beside.disconnect(); document.removeEventListener('keydown', key);
      let thrown = false; try { thrown = away() && leaving.go(); } catch { /* gone, then */ }
      if (!thrown) { host.querySelectorAll('canvas').forEach(c => { c.width = 0; }); host.remove(); }   // their pixels go now, not at some later clean-up
      back?.focus?.({ preventScroll: true });
      if (o.unsent) {
        const list = document.querySelector('#cart-orders');
        list.insertAdjacentHTML('afterbegin', `<section class="cart-card" id="cart-unsent"><h2 class="cart-heading">${esc(o.note)}</h2><p class="pay-note">${esc(o.aside)}</p><p class="so-actions"><button class="so-btn" type="button">${esc(o.code)}</button></p></section>`);
        list.querySelector('button').onclick = o.onCode;
      }
    };
    // "Your order is ready" (order-ready.js) can come over the receipt: its button is then part of the same round of Tab stops,
    // and a screen reader may leave the receipt for it. The order code's window and the stamp's film (stamp-card.js) take their own keys.
    const alone = () => host.setAttribute('aria-modal', !document.querySelector('body>.or-top')), beside = new MutationObserver(alone);
    alone(); beside.observe(document.body, { childList: true });
    const key = e => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape') close();
      const at = document.activeElement, stops = [...host.querySelectorAll('a,button,[tabindex="0"]'), ...document.querySelectorAll('.or-top :is(a,button)')], i = stops.indexOf(at);
      if (e.key !== 'Tab' || (i < 0 && at !== host)) return;
      e.preventDefault(); stops.at(e.shiftKey ? max(i, 0) - 1 : (i + 1) % stops.length).focus();
    };
    document.addEventListener('keydown', key);
    // a short screen scrolls the whole receipt: whoever scrolls wants the lines now, and the ones still to print come only with the still
    host.addEventListener('scroll', () => { if (playing.length && matchMedia('(max-height:480px)').matches) over(); }, { passive: true });
    // heard on the way down, before phone.js's own listener on the link: a pickup time that has passed must not send the order
    host.addEventListener('click', e => {
      const on = e.target, control = on.closest('a,button');
      if (playing.length && e.detail && now() < PRINTED) { e.preventDefault(); over(); }   // a finger on a button that can't be seen yet
      else if (on.closest('[data-cf-code]')) o.onCode();
      else if (on.closest('a.cf-done')) { if (o.gone()) e.preventDefault(); else { stop(); o.leave(); } }
      else if (control) close();
      else if (playing.length) over();             // a tap during the film goes to the still, and closes nothing
      else if (on === host) close();
    }, true);
    const inkIn = state => paintInk(q('.cf-stamp-row canvas'), state, o.stamps[state], host);
    // Everything below may fail or be left out: the receipt above is already whole. The film starts with what needs no measuring; the
    // paper's folds, the ink and the stamp come one by one after the first picture is on the screen, while the printer rises.
    const later = steps => { const go = () => { if (closed) return; try { steps.shift()(); } catch { over(); } if (steps.length) setTimeout(go, 16); }; requestAnimationFrame(() => setTimeout(go)); };
    const texture = () => {
      const foot = q('.cf-foot').offsetHeight, { offsetWidth: w, scrollHeight: all } = q('.cf-content'), [body, end] = host.querySelectorAll('.cf-grain');
      q('.cf-window').style.minHeight = `${foot + min(all, 200) + 12}px`;   // a very short screen scrolls the whole receipt instead
      const coat = () => { paintPaper(body, w, all); paintPaper(end, w, foot, 130); };
      coat();
      // no sheet yet: it comes in softly on the sizes already set, unless the receipt has been closed by then
      if (!sheet) late = () => { try { if (closed) return; coat(); if (!calm.matches) for (const c of [body, end]) c.animate([{ opacity: 0 }, { opacity: 1 }], 300); } catch { /* plain paper */ } };
    };
    const mark = q('.cf-stamp-row').style;
    try {
      ahead();
      if (calm.matches) later([() => inkIn(o.state), texture]);
      else {
        const { play, playing: list } = player();
        q('.cf-actions').insertAdjacentHTML('beforebegin', DECK);
        q('.cf-actions').insertAdjacentHTML('afterbegin', '<i class="cf-shell cf-hood"></i>' + SHELL + (viaWA || o.onCode ? GAP : ''));
        q('.cf-actions').insertAdjacentHTML('beforeend', FACE);
        host.querySelectorAll('.cf-skin').forEach(el => el.insertAdjacentHTML('beforebegin', SHELL));
        mark.visibility = 'hidden'; landing = () => { mark.visibility = ''; };
        print(q, play); playing = list; hush = window.SitePaperSound?.('print');   // it follows the pulls by itself
        // the stamp comes in when it has been made; if it still isn't when it should be on its way, only its ink appears
        const hand = () => {
          if (playing !== list) return;
          if (!seal && now() < HIT - 790) { next = setTimeout(hand, 40); return; }
          if (seal) press(host, q, play, HIT - now(), () => { landed(); window.SitePaperSound?.('stamp'); });
          else play(q('.cf-stamp-row'), [{ opacity: 0 }, { opacity: 1 }], 120, HIT - now()).finished.then(landed, () => {});
          run(list);
        };
        later([texture, () => inkIn(o.state), hand]);
      }
    } catch { over(); }
    // Staff confirmed this order: sent-order.js calls confirm() on the receipt whose element has its id (from cart.js). Once the
    // guest can see the receipt, with its film over and no window on it, the stamp comes down again with that word, stays to be
    // read (about 1.2 s after the ink lands), and the receipt closes as Done does.
    const whenSeen = run => { if (closed) return; if (playing.length || document.hidden || document.querySelector('dialog[open]')) setTimeout(whenSeen, 200, run); else run(); };
    host.confirm = () => { host.confirm = o.unsent = null; whenSeen(() => {
      q('.cf-banner').textContent = q('.cf-stamp').textContent = o.stamps.confirmed;
      try {
        landing = () => inkIn('confirmed');
        if (calm.matches || !seal) landed();
        else {
          const { play, playing: list } = player();
          q('.cf-content').scrollTop = 0;   // the ink's place is at the top
          press(host, q, play, 800, () => { landed(); window.SitePaperSound?.('stamp'); }); run(list);
        }
      } catch { over(); }
      setTimeout(whenSeen, 2100, close);
    }); };
    host.focus({ preventScroll: true });
    if (viaWA) {
      const count = q('[data-cf-count]');
      let left = o.seconds;
      start = setTimeout(() => {
        ticking = setInterval(() => {
          left -= 1;
          // asked at 1 as well: phone.js sends the order to staff phones as the count shows 1
          if (left < 2 && o.gone()) return;
          if (left <= 0) { stop(); o.go(); return; }
          count.setAttribute('value', count.textContent = left);
          try { if (!calm.matches) count.animate([{ transform: 'scale(1.4)' }, { transform: 'none' }], { duration: 260, easing: 'ease-out' }); } catch { /* the number is enough */ }
        }, 1000);
      }, COUNT_FROM);
    }
    return { host, skip: over, close };
  }, { ahead, kit: { dress, bill, PULLS, feed, press, player, paintPaper, paintInk, FACE, PACE, get seal() { return seal; }, get sheet() { return sheet; } } });
  // A touch on the details or summary came before this file did (cart.js asked for receipt-away.js with it): the drawing starts
  // now. Not under an open plain slip, which the receipt's style would change.
  if (!document.querySelector('.cf-overlay') && document.querySelector('script[src*=receipt-away]')) ahead();
})();

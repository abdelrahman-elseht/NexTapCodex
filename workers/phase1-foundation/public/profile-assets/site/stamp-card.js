/* The film a guest sees for every new stamp, and what it shares with the free item's chest (last-stamp.js), the QR code included. Loaded
   only when there is a new stamp to show (stamps.js). Made in the "Last stamp treasure box" task (owner, Dec 22): the first half draws the
   card, the code and the short film on a canvas, the second half is the overlay, its words and its clock. Exposes window.StampCard.play(options). */
(() => {
"use strict";
// The short film, for every new stamp: the card arrives, the stamp lands, the places still to collect stay in view.
// It also owns what both films share: time, colour, the painted sprites, the overlay and its clock. The treasure chest
// (chest.js, built to last-stamp.js) is a second file that only a finished card asks for.
// Units are 1/360 of a narrow phone's width, with 0,0 at the middle of the screen.
const { PI, sin, cos, min, max, abs, round, floor, exp } = Math, TAU = PI * 2;
// The N as two round strokes along its own centre lines, 28 wide on its 413 x 322 field (fitted to apps/shared/qr/n-logo.ts, within 2% of its area).
const N_MARK = "M278.5 40.5C295 25 308.5 15 328 15C364 15 399 41 399 90V238C399 271 364.5 308 317 308C289.5 308 272 298 254 283.5L135 165.5M131.5 279C115 296.5 101.5 302.5 78 302.5C46 302.5 14 271 14 235.5V87.5C14 49 42.5 14 95.5 14C114 14 137 21.5 150 35L267 151";

// ---- time ----------------------------------------------------------------------------------------------------------
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const seg = (t, a, b) => clamp((t - a) / (b - a));
const mix = (a, b, k) => a + (b - a) * k;
const inQ = (k) => k * k * k, outQ = (k) => 1 - (1 - k) ** 3;
const inOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (2 - 2 * k) ** 3 / 2);
const outBack = (k, s = 1.7) => 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2;
const rnd = (i, s = 1) => { const x = sin(i * 127.1 + s * 311.7) * 43758.5453; return x - floor(x); };

// ---- colour --------------------------------------------------------------------------------------------------------
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const blend = (a, b, k) => a.map((v, i) => round(mix(v, b[i], k)));
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
const lum = (c) => (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;

/** Everything is derived from the café's two colours. */
function palette(primary, accent) {
  const p = rgb(primary), g = rgb(accent), warm = blend(g, [255, 214, 120], 0.25);
  const ink = blend(p, BLACK, 0.3);
  const gm = blend(g, BLACK, 0.14), line = blend(gm, p, clamp((lum(gm) - 0.55) * 2.4)); // line: the empty places, clear on the light card also when the accent is pale
  return { p, g, line, shineBy: mix(1, 0.6, seg(lum(g), 0.72, 1)), deep: blend(p, BLACK, 0.62), night: blend(p, BLACK, 0.8), qr: lum(p) > 0.3 ? blend(p, BLACK, 0.3) : p, lift: blend(p, WHITE, 0.16), ink,
    sheen: blend(p.map((v) => min(255, v * 2.1 + 26)), g, 0.06),
    gd: blend(blend(g, p, 0.25), BLACK, 0.42), gm, gl: blend(warm, WHITE, 0.5), hi: blend(warm, WHITE, 0.8), paper: [252, 247, 236] };
}


// ---- QR: one size, for the one-time code of 44 characters (domain/loyalty-win.ts) ---------------------------------------
// Version 5, level H as NexTap's own codes, so the N can sit in the middle: 37 squares, 44 bytes, 4 blocks of 22 check bytes.
function qrMatrix(text) {
  const data = [...new TextEncoder().encode(text)], n = 37, q = [data.length, ...data, 0]; if (!data[0] || data.length > 44) return null;
  const bytes = q.map((v, i) => ((i ? q[i - 1] : 4) << 4 | v >> 4) & 255); for (let p = 236; bytes.length < 46; p ^= 253) bytes.push(p);
  const mul = (x, y) => { let z = 0; for (let i = 8; i--;) z = z << 1 ^ (z >> 7) * 285 ^ (y >> i & 1) * x; return z; };
  const gen = Array(22).fill(0); gen[21] = 1; for (let i = 0, r = 1; i < 22; i++, r = mul(r, 2)) for (let j = 0; j < 22; j++) gen[j] = mul(gen[j], r) ^ (gen[j + 1] || 0);
  const parts = [0, 11, 22, 34].map((a, i) => bytes.slice(a, a + (i < 2 ? 11 : 12))), checks = parts.map((d) => { const r = Array(22).fill(0); for (const b of d) { const f = b ^ r.shift(); r.push(0); gen.forEach((c, j) => { r[j] ^= mul(c, f); }); } return r; }), code = [];
  for (const list of [parts, checks]) for (let i = 0; i < 22; i++) for (const d of list) if (i < d.length) code.push(d[i]);
  const m = Array.from({ length: n }, () => Array(n)), set = (x, y, d) => { if (m[y] && x >= 0 && x < n) m[y][x] = +d; };
  const rings = (cx, cy, r) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = max(abs(x), abs(y)); set(cx + x, cy + y, r > 2 ? d !== 2 && d !== 4 : d !== 1); } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  rings(3, 3, 4); rings(n - 4, 3, 4); rings(3, n - 4, 4); rings(30, 30, 2);
  for (let i = 0; i < 15; i++) { const d = 6608 >> i & 1; set(8, i < 6 ? i : i < 8 ? i + 1 : n - 15 + i, d); set(i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i, 8, d); } set(8, n - 8, 1);
  for (let r = n - 1, k = 0; r > 0; r -= 2) { if (r === 6) r = 5; for (let j = 0; j < n; j++) for (const x of [r, r - 1]) { const y = r + 1 & 2 ? j : n - 1 - j; if (m[y][x] === undefined) { m[y][x] = code[k >> 3] >> 7 - (k & 7) & 1 ^ !((x + y) % 3); k++; } } }
  return m;
}

// ---- what both films are painted with --------------------------------------------------------------------------------
const CARD_Y = -36, SLAM = 1, LIFT = 1.75, REST = 2.7, EACH = 0.17;
/** mk(w, h) makes a canvas. o: { W, H, S, cx, cy, px, dpr, goal, stamps, added, title, font, rtl, colors } */
function makeStage(mk, o) {
  const C = palette(o.colors.primary, o.colors.accent), { W, H, S } = o, vw = W / S, vh = H / S, res = o.px * S, mark = new globalThis.Path2D(N_MARK);
  let X; // the context being painted
  const sprite = (w, h, scale, paint) => { const c = mk(Math.ceil(w * scale), Math.ceil(h * scale)), x = c.getContext("2d"); x.scale(scale, scale); paint(x); return c; };
  const stops = (g, list) => { list.forEach(([a, c]) => g.addColorStop(a, c)); return g; };
  const c = { gd: css(C.gd), gm: css(C.gm), g: css(C.g), gl: css(C.gl), hi: css(C.hi), p: css(C.p), deep: css(C.deep), night: css(C.night), lift: css(C.lift), paper: css(C.paper), line: css(C.line) };
  const FOIL = [[0, c.gd], [0.17, c.gm], [0.34, c.gl], [0.49, c.g], [0.65, c.hi], [0.82, c.gm], [1, c.gl]];
  const foil = (x, x0, y0, x1, y1) => stops(x.createLinearGradient(x0, y0, x1, y1), FOIL);
  const disc = (x, cx, cy, r, f) => { x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fillStyle = f; x.fill(); };
  const drawMark = (x, cx, cy, w, fill) => { x.save(); x.translate(cx - w / 2, cy - w * 0.39); x.scale(w / 413, w / 413); x.strokeStyle = fill; x.lineWidth = 28; x.lineCap = x.lineJoin = "round"; x.setLineDash([]); x.stroke(mark); x.restore(); };
  /** A scalloped gold rim round enamel in the café's colour; face(x, cx, cy, r) paints something else than the N. */
  const seal = (x, cx, cy, r, face) => {
    const teeth = 28; x.beginPath();
    for (let i = 0; i <= teeth * 6; i++) { const a = (i / teeth / 6) * TAU, q = r * (0.965 + 0.035 * cos(a * teeth)); x.lineTo(cx + cos(a) * q, cy + sin(a) * q); }
    x.fillStyle = foil(x, cx - r, cy - r, cx + r, cy + r); x.fill(); x.strokeStyle = c.line; x.lineWidth = r * 0.03; x.stroke();
    const inner = face ? 0.81 : 0.735;
    disc(x, cx, cy, r * (inner + 0.135), c.gd); disc(x, cx, cy, r * (inner + 0.115), foil(x, cx + r, cy - r, cx - r, cy + r)); disc(x, cx, cy, r * (inner + 0.025), c.gd);
    disc(x, cx, cy, r * inner, stops(x.createRadialGradient(cx - r * 0.25, cy - r * 0.35, 0, cx, cy, r * 0.8), [[0, c.lift], [0.45, c.p], [1, c.deep]]));
    if (face) return face(x, cx, cy, r * inner);
    drawMark(x, cx + r * 0.012, cy + r * 0.03, r * 0.86, c.night); drawMark(x, cx, cy, r * 0.86, foil(x, 0, 0, 413, 322));
  };
  const sealS = sprite(2, 2, 90 * min(2, res), (x) => seal(x, 1, 1, 0.99));
  const radial = (size, list) => sprite(size, size, 1, (x) => { x.fillStyle = stops(x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2), list); x.fillRect(0, 0, size, size); });
  const glowS = radial(128, [[0, C.hi, 0.95], [0.18, C.gl, 0.62], [0.45, C.g, 0.22], [0.75, C.g, 0.05], [1, C.g, 0]].map(([a, v, q]) => [a, css(v, q * C.shineBy)]));
  const sparkS = sprite(64, 64, 1, (x) => { // a four-point glint
    x.fillStyle = stops(x.createRadialGradient(32, 32, 0, 32, 32, 20), [[0, css(C.hi, 0.9)], [0.3, css(C.gl, 0.35)], [1, css(C.g, 0)]]); x.fillRect(0, 0, 64, 64);
    x.fillStyle = css(WHITE, 0.95); x.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * PI) / 4, r = i % 2 ? 2.4 : i % 4 ? 19 : 31; x.lineTo(32 + sin(a) * r, 32 - cos(a) * r); } x.fill(); });
  const backS = sprite(W, H, 0.5, (x) => {
    x.translate(o.cx, o.cy); x.scale(S, S);
    x.fillStyle = stops(x.createRadialGradient(0, -40, 0, 0, -40, max(vw * 0.75, vh * 0.62)), [[0, css(blend(C.p, C.lift, 0.55))], [0.42, c.p], [0.78, c.deep], [1, c.night]]);
    x.fillRect(-vw, -vh * 1.5, vw * 2, vh * 3);
  });
  const type = (x, size, weight = 600) => { x.font = `${weight} ${size}px ${o.font}`; x.textAlign = "center"; x.direction = o.rtl ? "rtl" : "ltr"; };
  const cells = o.qr ? qrMatrix(o.qr) : null;
  /** The code alone, plain, in a gold frame: a full card ends with it when the chest (which draws it in NexTap's own style) did not come. */
  const plate = () => { const s = S * o.dpr; return sprite(312, 312, s, (x) => {
    x.fillStyle = foil(x, 0, 0, 312, 312); x.fillRect(0, 0, 312, 312); x.fillStyle = "#fff"; x.fillRect(12, 12, 288, 288); x.fillStyle = css(C.ink); x.setTransform(1, 0, 0, 1, 0, 0);
    const y = 288 * s / 41, p = (i) => round(12 * s + (i + 2) * y); cells.forEach((row, b) => row.forEach((on, a) => on && x.fillRect(p(a), p(b), p(a + 1) - p(a), p(b + 1) - p(b)))); }); };

  // light and dust
  const at = (img, x, y, w, h = w, a = 1) => { if (a <= 0.004 || w <= 0) return; X.globalAlpha = min(1, a); X.drawImage(img, x - w / 2, y - h / 2, w, h); };
  const add = (on) => { X.globalCompositeOperation = on ? "lighter" : "source-over"; };
  const glint = (x, y, s, a) => at(sparkS, x, y, s, s, a);
  /** Sparks thrown from a point: closed form with drag and gravity, so any moment can be drawn on its own. */
  const burst = (t, x, y, count, seed, speed, life, up = 0) => {
    if (t <= 0 || t > life * 1.35) return;
    for (const glow of [0, 1]) { add(glow); for (let i = 0; i < count; i++) {
      if (glow === (i % 3 ? 0 : 1)) continue;
      const l = life * (0.6 + rnd(i, seed) * 0.75), k = t / l; if (k >= 1) continue;
      const a = up ? -PI / 2 + (rnd(i, seed + 1) - 0.5) * up : rnd(i, seed + 1) * TAU, v = speed * (0.35 + rnd(i, seed + 2) * 0.9), d = (1 - exp(-2.6 * t)) / 2.6;
      const px = x + cos(a) * v * d, py = y + sin(a) * v * d + 95 * t * t * (0.6 + rnd(i, seed + 3)) * (up ? 1 : 0.35), fade = min(1, (1 - k) * 2.2);
      if (glow) glint(px, py, (10 + rnd(i, seed + 5) * 24) * (1 - k * 0.5), fade * (0.55 + 0.45 * sin(t * (9 + rnd(i, seed + 4) * 14) + i)));
      else { const f = cos(t * (6 + (i % 5)) + i), h = 9.6 * abs(f) + 0.8; X.globalAlpha = fade; X.fillStyle = f > 0.55 ? c.hi : f > -0.2 ? c.g : c.gm; X.save(); X.translate(px, py); X.rotate(i + t * 3); X.fillRect(-3.4, -h / 2, 6.8, h); X.restore(); }
    } }
    add(1);
  };
  const DUST = 34;
  const dust = (t, a, few) => { for (let i = 0; i < DUST; i += few ? 2 : 1) { const x = (rnd(i, 31) - 0.5) * vw, y = vh / 2 - ((rnd(i, 32) + t * (0.018 + rnd(i, 33) * 0.03)) % 1) * vh; glint(x + sin(t * 0.7 + i) * 7, y, 5 + rnd(i, 34) * 13, a * (0.25 + 0.75 * (0.5 + 0.5 * sin(t * 2.2 + i * 1.9)))); } };
  const halo = (x, y, r, a, w) => { if (a <= 0) return; X.globalAlpha = a; X.strokeStyle = c.gl; X.lineWidth = w; X.beginPath(); X.arc(x, y, r, 0, TAU); X.stroke(); };

  /** Clears the frame to the background and sets the units; shake moves the whole picture. */
  const begin = (ctx, shake = 0) => {
    X = ctx; X.setTransform(1, 0, 0, 1, 0, 0); X.globalAlpha = 1; add(0); X.drawImage(backS, 0, 0, X.canvas.width, X.canvas.height);
    const px = X.canvas.width / W, z = px * S; X.setTransform(z, 0, 0, z, o.cx * px, o.cy * px + shake * z);
  };

  // -- the card and its places --------------------------------------------------------------------------------------------
  const n = o.goal, k = min(o.stamps, n), first = k - min(max(1, o.added), k), cols = n <= 5 ? n : n <= 10 ? Math.ceil(n / 2) : n <= 14 ? 7 : Math.ceil(n / 3), rows = Math.ceil(n / cols);
  const pitch = min(58, 268 / cols), slotR = pitch * 0.42, cardH = 84 + rows * pitch;
  const lands = (i) => SLAM + min(i - first, 4) * EACH, shift = min(k - first - 1, 4) * EACH; // several stamps at once land one after another
  const slot = (i) => { const r = floor(i / cols), inRow = min(cols, n - r * cols), q = (i % cols) - (inRow - 1) / 2; return [(o.rtl ? -q : q) * pitch, -cardH / 2 + 62 + (r + 0.5) * pitch]; };
  const chestMark = (x, cx, cy, r) => { // the last place holds what the card is for
    x.save(); x.translate(cx, cy); x.scale(r / 10, r / 10); x.strokeStyle = c.line; x.lineWidth = 1; x.lineJoin = "round"; x.beginPath();
    x.moveTo(-5.4, -0.6); x.lineTo(-5.4, 4.6); x.lineTo(5.4, 4.6); x.lineTo(5.4, -0.6); x.closePath(); x.moveTo(-5.4, -0.6); x.bezierCurveTo(-5.4, -5.8, 5.4, -5.8, 5.4, -0.6); x.stroke(); disc(x, 0, -0.2, 1.5, c.line); x.restore(); };
  const cardS = sprite(376, cardH + 76, min(2, res), (x) => {
    x.translate(188, cardH / 2 + 28); x.shadowColor = "rgba(0,0,0,.45)"; x.shadowBlur = 22 * min(2, res); x.shadowOffsetY = 9 * min(2, res);
    const box = (i, r) => { const a = 150 - i, b = cardH / 2 - i; x.beginPath(); x.moveTo(-a + r, -b); x.arcTo(a, -b, a, b, r); x.arcTo(a, b, -a, b, r); x.arcTo(-a, b, -a, -b, r); x.arcTo(-a, -b, a, -b, r); x.closePath(); };
    box(0, 20); x.fillStyle = stops(x.createLinearGradient(-150, -cardH / 2, 150, cardH / 2), [[0, "#fffdf6"], [1, css(blend(C.paper, C.g, 0.2))]]); x.fill(); x.shadowColor = "transparent";
    box(7, 14); x.strokeStyle = css(C.g, 0.75); x.lineWidth = 1; x.stroke();
    type(x, o.title.length > 26 ? 14 : 17); x.fillStyle = css(C.ink); x.fillText(o.title, 0, -cardH / 2 + 40, 256);
    for (let i = 0; i < n; i++) { const [a, b] = slot(i); disc(x, a, b, slotR, css(C.line, 0.1)); x.strokeStyle = c.line; x.lineWidth = 1.5; x.setLineDash([slotR * 0.24, slotR * 0.2]); x.stroke(); x.setLineDash([]); if (i === n - 1) chestMark(x, a, b, slotR); }
  });
  /** The card with its stamps at time t. go (0 to 1) takes the card away; hide leaves the stamps to someone else. */
  const card = (t, go = 0, hide = false, few = false) => {
    const rise = outBack(seg(t, 0.12, 0.62), 1.1), cy = CARD_Y + (1 - rise) * 130; let hit = 0;
    for (let i = first; i < k; i++) { const h = t - lands(i); if (h > 0) hit += exp(-h * 7) * sin(h * 26); }
    if (go < 1) { X.save(); X.translate(0, cy + hit * 5 + go * 60); X.rotate(hit * 0.012); X.scale(1 - go * 0.45, 1 - go * 0.6); X.globalAlpha = seg(t, 0.12, 0.4) * (1 - go); X.drawImage(cardS, -188, -cardH / 2 - 28, 376, cardH + 76); X.restore(); }
    for (let i = 0; i < k && !hide; i++) {
      const fresh = i >= first, land = fresh ? seg(t, lands(i) - 0.24, lands(i)) : 1; if (!land) continue;
      const [a, b] = slot(i), r = slotR * 1.12 * mix(4.2 * min(1.6, 24 / slotR), 1, inQ(land));
      X.save(); X.translate(a, cy + hit * 5 + b); X.rotate((1 - land) * -0.7); X.globalAlpha = (fresh ? min(1, land * 2) : 1) * seg(t, 0.2, 0.45); X.drawImage(sealS, -r, -r, r * 2, r * 2); X.restore();
    }
    add(1);
    for (let i = first; i < k; i++) { const h = t - lands(i), [a, b] = slot(i), y = CARD_Y + b, q = min(1, h / 0.55); if (h <= 0 || h > 1.4) continue; halo(a, y, slotR + outQ(q) * 90, (1 - q) * 0.9, 3); at(glowS, a, y, 190, 190, exp(-h * 6)); burst(h, a, y, k - first > 1 || few ? 14 : 26, 41 + i, 330, 0.8); }
    add(0);
    return { cy, hit };
  };
  /** Shows every sprite to the graphics chip once, a pixel each, so its first real use costs nothing. */
  const warm = (list) => { X.globalAlpha = 0.01; for (const i of list) X.drawImage(i, 0, 0, 1, 1); X.globalAlpha = 1; };
  const shake = (t) => { let s = 0; for (let i = first; i < k; i++) { const h = t - lands(i); if (h > 0 && h < 0.4) s += exp(-h * 11) * 5 * sin(h * 70); } return s; };

  /** One moment of the short film. It ends on a still: the new stamp shining, the empty places clear. */
  const draw = (ctx, t, { few = false, wait = 0, bare = false } = {}) => {
    begin(ctx, shake(t)); const s = t - shift, lit = outQ(seg(s, SLAM, 2)), rest = seg(s, 2.1, REST);
    add(1); at(glowS, 0, CARD_Y, 620, cardH * 2.6, lit * 0.42); dust(t + wait, 0.3 + 0.35 * lit, few); if (wait) at(glowS, 0, CARD_Y, 700, cardH * 3, 0.25 - 0.25 * cos(wait * 3)); add(0);
    if (bare) { add(1); at(glowS, 0, 50, 700, 700, 0.5); for (const [x, y, z] of [[-157, -92, 40], [160, 40, 34], [-160, 176, 24]]) glint(x, y, z, 1); add(0); return; } // the page shows the code here instead of the card
    card(t, 0, false, few);
    if (s > SLAM + 0.3) {
      // a light runs over the places still to collect, one after another, and stays a little on the next one
      add(1); for (let i = k; i < n; i++) { const [a, b] = slot(i), w = seg(s, 1.35 + ((i - k) / max(1, n - k)) * 0.55, 1.95 + ((i - k) / max(1, n - k)) * 0.55), y = CARD_Y + b; halo(a, y, slotR * (1 + 0.16 * sin(w * PI)), sin(w * PI) * 0.9, 2.5); at(glowS, a, y, slotR * 4, slotR * 4, sin(w * PI) * 0.55); }
      add(0); const sweep = seg(s, 1.45, 2.15);
      if (sweep > 0 && sweep < 1) { X.save(); X.beginPath(); X.rect(-143, CARD_Y - cardH / 2 + 7, 286, cardH - 14); X.clip(); X.globalAlpha = 0.7 * sin(sweep * PI); const x = mix(-260, 260, sweep) * (o.rtl ? -1 : 1); X.fillStyle = stops(X.createLinearGradient(x - 50, -30, x + 50, 30), [[0, css(WHITE, 0)], [0.5, css(WHITE, 0.9)], [1, css(WHITE, 0)]]); X.fillRect(-150, CARD_Y - cardH / 2, 300, cardH); X.restore(); }
      if (k < n) { X.globalAlpha = rest; const [a, b] = slot(k); X.strokeStyle = c.line; X.lineWidth = 2.4; X.beginPath(); X.arc(a, CARD_Y + b, slotR, 0, TAU); X.stroke(); }
      add(1); const [a, b] = slot(k - 1); for (const [x, y, z] of [[a + slotR * 0.72, CARD_Y + b - slotR * 0.72, 34], [a - slotR * 0.8, CARD_Y + b + slotR * 0.62, 18], [-146, CARD_Y - cardH / 2 + 8, 26], [141, CARD_Y + cardH / 2 - 12, 20]]) glint(x, y, z * outBack(rest), rest);
    }
    add(0); X.globalAlpha = 1;
  };
  return { C, c, o, vw, vh, res, sprite, stops, foil, disc, drawMark, seal, sealS, glowS, sparkS, type, at, add, glint, burst, dust, halo, begin, slot, slotR, card, shake, shift, k, cardH, cells, plate, warm, sprites: [glowS, sparkS, sealS, cardS], draw, end: REST + shift };
}
// ---- the page side ---------------------------------------------------------------------------------------------------
// One overlay in its own shadow root and a clock that runs only while the film does. The last picture then stays with no
// work behind it. No fetches of its own, no libraries.
const some = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n < 11 ? few : many);
const WORDS = {
  en: { title: "Your stamp card", fresh: "New stamp!", last: "Your last stamp!", line: "{n} of {of} stamps", skip: "Skip", done: "Done",
    more: (n, r) => `${n} more ${n === 1 ? "stamp" : "stamps"} for ${r.replace(/^[A-Z](?=[a-z]*(\s|$))/, (c) => c.toLowerCase())}`, ready: (r) => `${r} is ready`, how: "Show this code to the cashier", noCode: "Tell the cashier your number", code: "QR code for the cashier" },
  ar: { title: "بطاقة أختامك", fresh: "ختم جديد!", last: "آخر ختم!", line: "الأختام: {n} من {of}", skip: "تخطي", done: "تم",
    more: (n, r) => `باقي لك ${some(n, "ختم واحد", "ختمان", `${n} أختام`, `${n} ختمًا`)} للحصول على ${r}`, ready: (r) => `هديتك جاهزة: ${r}`, how: "اعرض هذا الكود على الكاشير", noCode: "أخبر الكاشير برقمك", code: "كود للكاشير" },
};
// Set on the overlay by build() and layout(): --s: pixels per unit; --f: the page's font; --c: text; --b: background; --g: gold;
// --t: where the card's top edge is; --e: where the words under the picture start.
const SHEET = `:host{all:initial}*{box-sizing:border-box}
.r{position:absolute;inset:0;overflow:hidden;opacity:0;transition:opacity .3s;font:500 calc(var(--s)*16px)/1.35 var(--f);color:var(--c);background:var(--b);text-align:center;outline:0;-webkit-user-select:none;user-select:none;touch-action:manipulation}
.r.in{opacity:1}canvas{position:absolute;display:block}.film{inset:0;width:100%;height:100%}.stamp{visibility:hidden;opacity:0;transition:opacity .3s}[data-at=done] .stamp{visibility:visible;opacity:1}
h2,p{margin:0;text-wrap:balance}.last{position:absolute;inset-inline:16px;bottom:calc(100% - var(--t));font:600 calc(var(--s)*30px)/1.15 var(--f);color:var(--g);opacity:0;transform:translateY(14px);transition:opacity .3s,transform .5s cubic-bezier(.2,1.3,.4,1)}
[data-at=card] .last,.short[data-at=done] .last,.plate[data-at=done] .last{opacity:1;transform:none}
.end{position:absolute;inset-inline:16px;top:var(--e);display:grid;justify-items:center;gap:calc(var(--s)*9px);visibility:hidden;opacity:0;transform:translateY(10px);transition:opacity .35s,transform .35s}
.short .end{font-size:calc(var(--s)*19px);gap:calc(var(--s)*18px)}[data-at=done] .end{visibility:visible;opacity:1;transform:none}
.wide:not(.short) .end{top:50%;inset-inline:auto 20px;width:calc(50% - var(--s)*156px - 36px);transform:translateY(-50%)}
button{font:600 max(15px,calc(var(--s)*16px))/1 var(--f);min-height:44px;padding:0 26px;border:0;border-radius:24px;cursor:pointer;background:var(--g);color:var(--b)}
.skip{position:absolute;top:max(10px,env(safe-area-inset-top));inset-inline-end:10px;padding:0 16px;background:none;color:var(--c)}[data-at=near] .skip,[data-at=done] .skip{visibility:hidden}
button:focus-visible{outline:3px solid var(--c);outline-offset:3px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media(prefers-reduced-motion:reduce){.last,.end,.stamp{transition:none}}`;

/**
 * play({ host, lang, stamps, goal, added, reward, qr, logo, name, colors: { primary, accent }, font, words, chest, still, onEnd, onClose })
 * stamps: on the card now, the new ones included. added: how many are new (1). chest: () => a promise that loads
 * last-stamp.js, asked for only when stamps reaches goal. The sounds, when stamp-sound.js is on the page: window.SiteStampSound
 * is called with every picture (seconds, stage, the chest once it is there). logo: the page's own <img> (no new request) or an address.
 * still: open on the last picture, with no film (the guest asks to see the code again).
 * colors and font: read from the page (--primary, --accent, the body's font) when left out.
 * Returns { skip, replay, close, seek(seconds), stats(), finished }.
 */
function play(opts) {
  const { host = null, lang = "en", goal = 5, added = 1, reward = "", qr = "", name = "", onEnd, onClose } = opts, stamps = min(max(1, opts.stamps), goal), won = stamps >= goal, rtl = lang === "ar", w = { ...WORDS[rtl ? "ar" : "en"], ...opts.words };
  const look = getComputedStyle(document.body), font = opts.font || look.fontFamily, line = w.line.replace("{n}", stamps).replace("{of}", goal), back = document.activeElement;
  // The café's palette, as its page already shows it (site-palette.ts sets these two on the html tag, made readable).
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v?.trim()) ? v.trim() : d), colors = { primary: hex(opts.colors?.primary ?? look.getPropertyValue("--primary"), "#490f24"), accent: hex(opts.colors?.accent ?? look.getPropertyValue("--accent"), "#d7ad58") };
  const box = document.createElement("div"), root = box.attachShadow({ mode: "open" });
  box.style.cssText = `position:${host ? "absolute" : "fixed"};inset:0;z-index:2147483000`;
  try { const s = new CSSStyleSheet(); s.replaceSync(SHEET); root.adoptedStyleSheets = [s]; } catch { const s = document.createElement("style"); s.textContent = SHEET; root.append(s); }
  const el = (tag, cls, text, to) => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; to.append(e); return e; };
  const r = el("div", "r", "", root), film = el("canvas", "film", "", r), head = won ? w.last : w.fresh; film.setAttribute("aria-hidden", "true");
  Object.entries({ role: "dialog", "aria-modal": "true", "aria-label": head, lang, dir: rtl ? "rtl" : "ltr", tabindex: "-1", style: "--b:" + css(palette(colors.primary, colors.accent).deep) }).forEach(([k, v]) => r.setAttribute(k, v));
  const el2 = el("h2", "last", head, r); el2.setAttribute("aria-hidden", "true");
  const say = el("p", "sr", "", r); say.setAttribute("role", "status");
  const skipB = el("button", "skip", w.skip, r), end = el("div", "end", "", r), how = el("p", "", "", end), doneB = el("button", "", w.done, end); skipB.type = doneB.type = "button";
  (host || document.body).append(box);

  const calm = opts.still || matchMedia("(prefers-reduced-motion:reduce)").matches, mk = (a, b) => { const c = document.createElement("canvas"); c.width = a; c.height = b; return c; };
  let stage, scene, ctx, t = 0, last = 0, raf = 0, few = true, times = [], slow = 0, state = "", closed = false, W, H, S, cy, picture, settled, felt = 0, logo = null, want = won && !!(opts.chest || kit.chest), held = 0, steps = null, plate = false;
  const finished = new Promise((ok) => { settled = ok; });
  const at = (s) => { if (s !== state) r.dataset.at = state = s; };

  // the café's logo: the page's own picture if it is given, so nothing is downloaded twice
  const img = typeof opts.logo === "string" ? Object.assign(new Image(), { src: opts.logo }) : opts.logo;
  const gotLogo = () => { if (!img?.naturalWidth || logo) return; logo = { img, w: img.naturalWidth, h: img.naturalHeight }; if (stage) stage.o.logo = logo; scene?.ink?.(); };
  if (img) { if (img.complete) gotLogo(); else img.addEventListener("load", gotLogo, { once: true }); }

  const build = () => {
    W = box.clientWidth; H = box.clientHeight; const wide = H < 520 && W > H, dpr = min(3, devicePixelRatio || 1), cx = W / 2, px = min(2, max(1, dpr)), tells = navigator.deviceMemory;
    S = min(1.6, wide ? H / (won ? 530 : 430) : min(W / 360, H / 640)); cy = H / 2 + (wide ? (won ? 50 : 36) * S : 0);
    // Neither the memory nor the number of cores says how fast a phone is: cheap ones have 8 slow cores. So every phone but
    // Safari's starts at 1.5 pixels a unit, and its own frames decide the rest (see tick). The sprites are always sharp.
    best = px; least = min(px, tells ? 1 : 1.5); go = min(px, go || (tells ? 1.5 : 2)); fit(go); ctx ||= film.getContext("2d", { alpha: false });
    stage = makeStage(mk, { W, H, S, cx, cy, px, dpr, stamps, goal, added, reward, line, title: name || w.title, name, initial: Array.from(name.trim())[0] || "", colors, qr, logo, font, rtl }); scene = steps = null; plate = false;
    r.classList.toggle("wide", wide);
    for (const [k, v] of Object.entries({ s: S, f: font, c: css(stage.C.paper), g: css(stage.C.gl) })) r.style.setProperty(`--${k}`, v);
    warm = stage.sprites; if (state === "done" || calm) chestIn(true); layout();
  };
  let warm = [], cut = 0, go = 0, best, least;
  /** Gives the film p pixels a unit. That empties it, so a paint has to follow. */
  const fit = (p) => { const a = round(W * p), b = round(H * p); if (film.width === a && film.height === b) return; film.width = a; film.height = b; return true; };
  /** What the guest reads under the picture. A full card with a code always ends with the code, chest or not. */
  const layout = () => {
    r.classList.toggle("short", !scene && !plate); r.classList.toggle("plate", plate); r.style.setProperty("--t", `${cy + ((plate ? -106 : CARD_Y - stage.cardH / 2) - 26) * S}px`); how.textContent = scene || plate ? (stage.cells ? w.how : w.noCode) : won ? `${w.ready(reward)}. ${w.noCode}` : reward ? w.more(goal - stamps, reward) : line;
    const low = scene ? scene.size.y + scene.size.h / 2 : plate ? 206 : CARD_Y + stage.cardH / 2 + 21; r.style.setProperty("--e", `${cy + (low + 9) * S}px`);
  };
  /** Puts a finished picture on the page, w units wide with its top at y, hidden until the end. */
  const hang = (pic, wide, y) => {
    const { cx, dpr } = stage.o, snap = (v) => round(v * dpr) / dpr; picture?.remove(); picture = pic; pic.className = "stamp"; pic.setAttribute("role", "img"); pic.setAttribute("aria-label", `${reward}. ${line}. ${stage.cells ? w.code : ""}`);
    pic.style.cssText = `width:${pic.width / dpr}px;height:${pic.height / dpr}px;left:${snap(cx - (wide / 2) * S)}px;top:${snap(cy + y * S)}px`; film.after(pic);
  };
  /** Paints the chest's sprites, one step a call, or all of them at once. */
  const chestIn = (all) => {
    if (scene || plate || !want || !kit.chest || !stage) return;
    steps ||= kit.chest(stage);
    for (let s; ;) { s = steps.next(); if (s.done) { scene = s.value; hang(scene.stamp, scene.size.w, scene.size.y - scene.size.h / 2); return layout(); } if (s.value) warm.push(s.value); if (!all) return; }
  };
  const now = () => scene || stage;
  const finish = () => {
    cancelAnimationFrame(raf); raf = 0; chestIn(true);
    if (won && !scene && !plate && stage.cells) { plate = true; hang(stage.plate(), 312, -106); el2.textContent = w.ready(reward); } // no chest: the code all the same
    if (!scene) fit(best); /* the last still is the sharp one */ t = now().end; globalThis.SiteStampSound?.(t, stage, scene); now().draw(ctx, t, { few, bare: plate }); layout(); const first = state !== "done"; at("done"); if (!first) return; say.textContent = `${scene || plate ? reward : line}. ${how.textContent}`; doneB.focus({ preventScroll: true }); settled(); onEnd?.(); };
  const paint = () => {
    globalThis.SiteStampSound?.(t, stage, scene);
    now().draw(ctx, t, { few, wait: held / 1000 }); if (warm.length) { stage.warm(warm); warm = []; }
    const s = t - stage.shift, next = scene && s > 5.85 ? "near" : t > SLAM - 0.1 && (!scene || s < LIFT + 0.45) ? "card" : "film"; if (next === "near" && state !== next) r.focus({ preventScroll: true }); at(next); // Skip leaves before the stamp comes near
  };
  const buzz = (n, p) => { if (felt < n) { felt = n; if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(p); // before a first tap the browser refuses it, and says so in the console
    } };
  const tick = (time) => {
    const gap = time - (last || time); last = time; if (gap) times.push(gap);
    t += min(gap, 60) / 1000; // a stall slows the film for a moment; it never jumps over a beat
    if (want && !scene) { const hold = LIFT + stage.shift; if (t > hold) { t = hold; held += gap; if (held > 4000 && !steps) want = false; } chestIn(); } // the chest is still on its way: the full card waits for it, then ends on its own
    if (t >= now().end) return finish();
    if (t > SLAM) buzz(1, 14); if (scene && t > 3.95 + stage.shift) buzz(2, [22, 50, 34]);
    paint(); raf = requestAnimationFrame(tick);
    // Every phone starts with the lighter film. One that never stumbles over the card gets all the sparks for the
    // chest; one that does gets fewer pixels, a quarter less at a time.
    const n = times.length, slowly = (x) => x > 25;
    if (few && !slow && scene && t > LIFT + stage.shift && t < 2 + stage.shift && !times.slice(20).some(slowly)) few = false;
    if (go > least && n - cut > 12 && times.slice(-12).filter(slowly).length > 3) { cut = n; slow++; few = true; fit(go = max(least, go * 0.75)); paint(); }
  };
  const start = () => { cancelAnimationFrame(raf); if (kit.chest) want = won; if (plate) { plate = false; picture.remove(); picture = null; el2.textContent = head; } layout(); t = last = felt = held = cut = 0; times = []; if (fit(go)) paint(); warm = [...stage.sprites]; say.textContent = head; if (calm) return want && !kit.chest || finish(); at("film"); skipB.focus({ preventScroll: true }); raf = requestAnimationFrame(tick); };
  const close = () => { if (closed) return; closed = true; cancelAnimationFrame(raf); watch.disconnect(); r.classList.remove("in"); setTimeout(() => { box.remove(); film.width = 0; }, 300); back?.focus?.({ preventScroll: true }); settled(); onClose?.(); };
  const watch = new ResizeObserver(() => { if (!stage || closed) return; const a = box.clientWidth, b = box.clientHeight; if (a === W && abs(b - H) < (raf ? 140 : 1)) return; build(); if (raf) paint(); else finish(); });
  skipB.onclick = () => finish(); doneB.onclick = close;
  r.addEventListener("keydown", (e) => { if (e.key === "Tab") e.preventDefault(); if (e.key === "Escape") { e.stopPropagation(); if (state === "done") close(); else if (stage) finish(); } });
  // The curtain fades in (compositor only) while the sprites are painted; the site's fonts get a moment to arrive first.
  requestAnimationFrame(() => r.classList.add("in"));
  const fonts = Promise.race([Promise.all([600, 500].map((x) => document.fonts.load(`${x} 20px ${font}`, reward + line))).catch(() => 0), new Promise((ok) => setTimeout(ok, 500))]);
  fonts.then(() => { if (closed) return; build(); start(); watch.observe(box); });
  // The chest: asked for at once, once more if it fails. A still opens on the code alone if it is not here in 1.5 s.
  if (want && !kit.chest) {
    const ask = () => Promise.resolve().then(opts.chest);
    Promise.race([ask().catch(ask).catch(() => {}), new Promise((ok) => calm && setTimeout(ok, 1500))]).then(() => { if (!kit.chest) want = false; if (calm && !closed && stage && state !== "done") finish(); });
  }
  return { skip: () => stage && finish(), replay: () => stage && start(), close, finished,
    /** For tests: stop the clock and show one moment. */ seek: (s) => { cancelAnimationFrame(raf); raf = 0; t = s; if (s >= now().end) finish(); else paint(); },
    /** For tests: frame gaps in ms, and whether it had to lighten itself. */ stats: () => ({ frames: times.length, gaps: times, lightened: slow, few, film: [film.width, film.height], stamp: scene && [picture.width, picture.height], running: !!raf, end: stage && now().end }) };
}
const kit = { clamp, seg, mix, inQ, outQ, inOut, outBack, rnd, blend, css, WHITE, BLACK, CARD_Y, SLAM, LIFT, makeStage };
window.StampCard = { play, kit, set chest(f) { kit.chest = f; } };
})();

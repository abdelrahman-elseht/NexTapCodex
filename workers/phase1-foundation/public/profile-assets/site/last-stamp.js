/* The chest that opens when a stamp completes the card, and the stamp with the one-time QR code that comes out of it. Loaded by
   stamp-card.js only then (stamps.js passes the loader). Registers itself as window.StampCard.chest. */
(() => {
"use strict";
// The treasure chest, for the stamp that completes a card. Built to last-stamp.js; needs stamp-card.js (core.js) on the page.
// scene(K) gets the stage the short film was painted on and returns the rest: draw(t) paints any moment, so it can be
// sought, skipped and stopped dead.
const { PI, sin, cos, min, max, abs, round, floor, exp } = Math, TAU = PI * 2;
const { clamp, seg, mix, inQ, outQ, inOut, outBack, rnd, blend, css, WHITE, BLACK, CARD_Y, SLAM, LIFT } = globalThis.StampCard.kit;
// The wave (owner, Dec 22): once the card is full, every stamp hops up and down, one right after the other, before they gather. STEP apart, closer
// on a card of many, so that it never takes long. Everything after it comes that much later: B counts without the wave.
const HOP = 0.34, stepOf = (n) => min(0.13, 0.95 / max(1, n - 1)), waveOf = (n) => stepOf(n) * (n - 1) + 0.26;
// Something in the closed chest plays: the chest jumps with every one of these (stamp-sound.js plays a muffled note on each).
const KNOCKS = [2.8, 3.04, 3.26, 3.45, 3.61, 3.74, 3.85];
const B = { gather: LIFT, box: 2.34, tremble: 3.0, open: 3.95, grow: 5.85, settle: 6.75, end: 7.8 };

// ---- the stamp's size and place at the end --------------------------------------------------------------------------
const STAMP = { w: 312, h: 512, y: -50 }, ART = 188;
const QR = { x: 12, y: 212, w: 288 }; // the code's square panel

/** A generator: each step paints one sprite, so the film goes on meanwhile; it returns the scene. K: the stage (core.js). K.o also carries reward, line, qr, name and logo ({ img, w, h } once it has loaded, else null). */
function* scene(K) {
  const { C, c, o, vw, vh, res, sprite, stops, foil, disc, drawMark, seal, sealS, glowS, type, at, add, glint, burst, dust, slot, slotR, cells, k: n } = K, { S } = o;
  let X; // the context being painted
  const SEG = 14, turn = (img, x, y, w, r, a) => { if (a <= 0.004) return; X.save(); X.translate(x, y); X.rotate(r); X.globalAlpha = min(1, a); X.drawImage(img, -w / 2, -w / 2, w, w); X.restore(); };

  const coinS = sprite(2, 2, 40, (x) => { const d = (r, f) => disc(x, 1, 1, r, f);
    d(0.98, foil(x, 0, 0, 2, 2)); d(0.8, c.gm); d(0.76, foil(x, 2, 0, 0, 2)); drawMark(x, 1, 1.02, 0.95, c.gd); });
  yield coinS;
  const shadeS = sprite(128, 128, 1, (x) => { x.fillStyle = stops(x.createRadialGradient(64, 64, 0, 64, 64, 64), [[0, "rgba(0,0,0,.6)"], [0.5, "rgba(0,0,0,.3)"], [1, "rgba(0,0,0,0)"]]); x.fillRect(0, 0, 128, 128); });
  const rays = (seed) => sprite(512, 512, 1, (x) => { // shafts of light that fade out before the edge
    x.translate(256, 256);
    for (let i = 0; i < 26; i++) { const a = ((i + rnd(i, seed) * 0.9) / 26) * TAU, w = 0.018 + rnd(i, seed + 1) * 0.075, r = 150 + rnd(i, seed + 2) * 105;
      x.fillStyle = stops(x.createRadialGradient(0, 0, 0, 0, 0, r), [[0, css(C.gl, 0.6)], [0.35, css(C.g, 0.28 + rnd(i, seed + 3) * 0.2)], [1, css(C.g, 0)]]);
      x.beginPath(); x.moveTo(0, 0); x.lineTo(cos(a - w) * r, sin(a - w) * r); x.lineTo(cos(a + w) * r, sin(a + w) * r); x.fill(); } });
  yield shadeS;
  const raysA = rays(3); yield raysA; const raysB = rays(17); yield raysB;
  const shaftS = sprite(256, 256, 1, (x) => { for (let i = -24; i < 24; i++) { const k = 1 - abs(i + 0.5) / 24; x.fillStyle = stops(x.createLinearGradient(0, 256, 0, 0), [[0, css(C.hi, k * k * 0.9 * C.shineBy)], [0.3, css(C.gl, k * k * 0.5 * C.shineBy)], [1, css(C.g, 0)]]);
    x.beginPath(); x.moveTo(128 + i * 2.6, 256); x.lineTo(128 + (i + 1) * 2.6, 256); x.lineTo(128 + (i + 1) * 5.3, 0); x.lineTo(128 + i * 5.3, 0); x.fill(); } });
  yield shaftS;
  // -- the stamp: a perforated postage stamp, art above and the QR below ---------------------------------------------------
  const outline = (x) => {
    const { w, h } = STAMP, r = 4.6, nx = 20, ny = 33, px = w / nx, py = h / ny; x.beginPath(); x.moveTo(0, 0);
    for (let i = 0; i < nx; i++) x.arc((i + 0.5) * px, 0, r, PI, 0, true); x.lineTo(w, 0);
    for (let i = 0; i < ny; i++) x.arc(w, (i + 0.5) * py, r, -PI / 2, PI / 2, true); x.lineTo(w, h);
    for (let i = nx - 1; i >= 0; i--) x.arc((i + 0.5) * px, h, r, 0, PI, true); x.lineTo(0, h);
    for (let i = ny - 1; i >= 0; i--) x.arc(0, (i + 0.5) * py, r, PI / 2, -PI / 2, true); x.closePath();
  };
  /** The largest of the sizes that fits the text on two lines; the last one is cut with an ellipsis if it has to be. */
  const lay = (x, text, w, sizes) => {
    const words = text.trim().split(/\s+/);
    for (const size of sizes) {
      type(x, size); let lines = [""];
      for (const word of words) { const last = lines[lines.length - 1], next = last ? `${last} ${word}` : word; if (last && x.measureText(next).width > w) lines.push(word); else lines[lines.length - 1] = next; }
      const fits = lines.every((l) => x.measureText(l).width <= w) && lines.length < 3;
      if (fits) return { size, lines };
      if (size === sizes[sizes.length - 1]) return { size, lines: lines.slice(0, 2).map((l, i) => { const more = i === 1 && lines.length > 2; if (!more && x.measureText(l).width <= w) return l; while (l && x.measureText(l + "…").width > w) l = l.slice(0, -1); return l.trim() + "…"; }) };
    }
  };

  /** NexTap's own code, as gold-qr-swarm.js leaves it once settled: rounded dots with a hair between them, square eyes, a
   * diagonal gradient and the N in the middle, on white. The same rule for its colours too: gold for the template's own
   * pair, the café's colours for any other. The gold is one step deeper: on white the shipped one fades out in a camera's glare (test/cam.py). */
  const own = !/^#49(0f|10)24$/i.test(o.colors.primary) || o.colors.accent.toLowerCase() !== "#d7ad58";
  const INK = own ? [css(C.qr), css(blend(C.qr, BLACK, 0.38)), css(C.qr)] : ["#6E4C14", "#A77A28", "#7F5D1C"];
  const CODE = 288, QUIET = 2; // its panel, and its white border in squares
  /** The white panel with the code, its corner at px, py; scale is device pixels per unit. */
  const drawQr = (x, px, py, scale) => {
    x.fillStyle = "#fff"; x.fillRect(px, py, CODE, CODE); x.strokeStyle = c.gd; x.lineWidth = 1; x.strokeRect(px - 0.5, py - 0.5, CODE + 1, CODE + 1); if (!cells) return;
    // The code fills its panel exactly, so neighbouring squares may differ by one device pixel.
    const m = cells.length, y = (CODE * scale) / (m + QUIET * 2), side = m * y, gap = max(1, round(y * 0.12)), r = (y - gap) * 0.32;
    const box = (a, b, w, h, q) => (x.roundRect ? x.roundRect(a, b, w, h, q) : x.rect(a, b, w, h)), grad = (a, b, w, h) => stops(x.createLinearGradient(a, b, a + w, b + h), INK.map((v, i) => [i / 2, v]));
    const lw = (m + 4) * y * 0.22, lh = lw * 0.78, mid = side / 2, eye = (a, b) => (a < 7 && b < 7) || (a > m - 8 && b < 7) || (a < 7 && b > m - 8);
    const under = (a, b) => a * y < mid + lw / 2 && (a + 1) * y - gap > mid - lw / 2 && b * y < mid + lh / 2 && (b + 1) * y - gap > mid - lh / 2;
    const cell = (a, b, n, q) => { const u = round(a * y), v = round(b * y); box(u, v, round((a + n) * y) - gap - u, round((b + n) * y) - gap - v, q); };
    x.save(); x.setTransform(1, 0, 0, 1, round(px * scale + QUIET * y + gap / 2), round(py * scale + QUIET * y + gap / 2)); x.fillStyle = grad(0, 0, side, side); x.beginPath();
    cells.forEach((row, b) => row.forEach((on, a) => { if (on && !eye(a, b) && !under(a, b)) cell(a, b, 1, r); }));
    x.fill();
    for (const [a, b] of [[0, 0], [m - 7, 0], [0, m - 7]]) { x.beginPath(); cell(a, b, 7, 0); const u = round((a + 1) * y), v = round((b + 1) * y); x.rect(u, v, round((a + 6) * y) - gap - u, round((b + 6) * y) - gap - v); x.fill("evenodd"); x.beginPath(); cell(a + 2, b + 2, 3, r); x.fill(); }
    drawMark(x, mid, mid, lw, own ? grad(0, 0, 413, 322) : foil(x, 0, 0, 413, 322)); x.restore();
  };
  /** The circle above the code: the café's own logo; its first letter until (or unless) the picture is there; the N without a name. */
  const logoFace = !o.logo && !o.name ? null : (x, cx, cy, r) => {
    if (!o.logo) { type(x, r * 1.15); x.fillStyle = foil(x, cx - r, cy - r, cx + r, cy + r); const m = x.measureText(o.initial); x.fillText(o.initial, cx, cy + ((m.actualBoundingBoxAscent || r * 0.8) - (m.actualBoundingBoxDescent || 0)) / 2); return; }
    const { img, w, h } = o.logo, { ground, clear } = groundOf(img);
    x.save(); x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fillStyle = ground; x.fill(); x.clip(); x.imageSmoothingQuality = "high";
    // near-square pictures fill the circle, as on the café's page; see-through ones are shown whole inside it
    const ratio = w / h, square = ratio > 0.8 && ratio < 1.25, f = square && !clear ? (2 * r) / min(w, h) : (2 * r * (clear && square ? 1.12 : 0.94)) / Math.hypot(w, h);
    x.drawImage(img, cx - (w * f) / 2, cy - (h * f) / 2, w * f, h * f); x.restore();
  };
  /** A wide logo: its name would be too small in a circle, so it gets a gold plate of its own shape. */
  const plaque = (x, cx, cy) => {
    const { img, w, h } = o.logo, f = min(216 / w, 92 / h), a = w * f, b = h * f, { ground } = groundOf(img), box = (p, q, fill) => { x.beginPath(); if (x.roundRect) x.roundRect(cx - a / 2 - p, cy - b / 2 - p, a + 2 * p, b + 2 * p, q); else x.rect(cx - a / 2 - p, cy - b / 2 - p, a + 2 * p, b + 2 * p); x.fillStyle = fill; x.fill(); };
    x.drawImage(shadeS, cx - a * 0.72, cy - b * 0.9, a * 1.44, b * 2 + 16);
    box(17, 17, c.gd); box(16, 16, foil(x, cx - a / 2, cy - b, cx + a / 2, cy + b)); box(10.5, 11, c.gd); box(9.5, 10, ground); x.imageSmoothingQuality = "high"; x.drawImage(img, cx - a / 2, cy - b / 2, a, b);
  };
  /** What goes behind a logo: is it see-through or solid, light or dark? A white mark on clear needs the café's colour. */
  function groundOf(img) {
    let ground = c.paper, clear = false;
    try {
      const s = sprite(16, 16, 1, (q) => q.drawImage(img, 0, 0, 16, 16)), d = s.getContext("2d").getImageData(0, 0, 16, 16).data; let a = 0, l = 0;
      for (let i = 0; i < 1024; i += 4) { a += d[i + 3]; l += d[i + 3] * (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11); }
      clear = d[3] < 128 && d[63] < 128; if (clear && l / a > 185) ground = c.p; else if (!clear) ground = css([d[0], d[1], d[2]]);
    } catch { /* a picture from elsewhere can be drawn but not read: it gets the paper */ }
    return { ground, clear };
  }
  function* paintStamp(x) { // in parts, so no single one holds a frame up
    const { w, h } = STAMP, aw = w - 24, cy = 74, base = 12 + ART;
    outline(x); x.fillStyle = foil(x, 0, 0, w, h); x.fill(); yield stampS; x.strokeStyle = c.gd; x.lineWidth = 0.8; x.stroke();
    // art panel: engraved rays and rings in the café's colour
    x.save(); x.beginPath(); x.rect(12, 12, aw, ART); x.clip();
    x.fillStyle = stops(x.createRadialGradient(w / 2, cy, 0, w / 2, cy, 185), [[0, css(blend(C.p, WHITE, 0.2))], [0.4, c.p], [1, c.deep]]); x.fillRect(12, 12, aw, ART);
    x.strokeStyle = css(C.g, 0.34); x.lineWidth = 0.7;
    x.beginPath(); for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU; x.moveTo(w / 2 + cos(a) * 70, cy + sin(a) * 70); x.lineTo(w / 2 + cos(a) * 200, cy + sin(a) * 200); } x.stroke(); yield stampS;
    x.strokeStyle = css(C.gl, 0.4);
    for (let k = 0; k < 2; k++) { x.beginPath(); for (let i = 0; i <= 240; i++) { const a = (i / 240) * TAU, r = 68 + 4 * sin(a * 24 + k * PI); x.lineTo(w / 2 + cos(a) * r, cy + sin(a) * r); } x.stroke(); }
    x.drawImage(glowS, w / 2 - 115, cy - 115, 230, 230);
    x.fillStyle = stops(x.createLinearGradient(0, base - 82, 0, base), [[0, css(C.deep, 0)], [0.42, css(C.deep, 0.9)], [1, c.deep]]); x.fillRect(12, base - 82, aw, 82);
    x.restore(); yield stampS;
    x.strokeStyle = c.gd; x.lineWidth = 1; x.strokeRect(12, 12, aw, ART); x.strokeStyle = foil(x, 12, 12, w - 12, base); x.lineWidth = 0.7; x.strokeRect(17, 17, aw - 10, ART - 10);
    if (o.logo && o.logo.w / o.logo.h > 1.7) plaque(x, w / 2, cy); else { x.drawImage(shadeS, w / 2 - 70, cy - 60, 140, 140); seal(x, w / 2, cy, 54, logoFace); }
    const t = lay(x, o.reward, aw - 34, [25, 22, 19, 17, 15]), two = t.lines.length > 1;
    t.lines.forEach((l, i) => { x.fillStyle = c.gl; type(x, t.size); x.fillText(l, w / 2, (two ? 151 : 163) + i * t.size * 1.16); });
    x.fillStyle = css(C.paper, 0.86); type(x, 12.5, 500); if (!two) x.fillText(o.line, w / 2, 184);
  }
  const panel = (x) => { if (cells) drawQr(x, QR.x, QR.y, stampScale); else { x.fillStyle = c.paper; x.fillRect(QR.x, QR.y, QR.w, QR.w); x.fillStyle = foil(x, QR.x, QR.y, QR.w, QR.y + QR.w); x.globalAlpha = 0.28; x.fillRect(QR.x, QR.y, QR.w, QR.w); x.globalAlpha = 1; seal(x, STAMP.w / 2, QR.y + QR.w / 2, 92); } };
  const stampScale = S * o.dpr;
  const stampS = sprite(STAMP.w, STAMP.h, stampScale, () => {}), smallS = sprite(STAMP.w, STAMP.h, 0.6, () => {}), big = stampS.getContext("2d"), tiny = smallS.getContext("2d");
  const shrink = () => { tiny.clearRect(0, 0, STAMP.w, STAMP.h); tiny.imageSmoothingQuality = "high"; tiny.drawImage(stampS, 0, 0, STAMP.w, STAMP.h); };
  /** Paints the finished stamp again, in place, when the logo arrives late. */
  const ink = () => { big.clearRect(0, 0, STAMP.w, STAMP.h); Array.from(paintStamp(big)); panel(big); shrink(); };
  yield* paintStamp(big); yield stampS; panel(big); yield stampS; shrink(); yield smallS;
  const goldS = sprite(STAMP.w, STAMP.h, 0.6, (x) => { // its back, and the pure light it is born from
    outline(x); x.fillStyle = foil(x, 0, 0, STAMP.w, STAMP.h); x.fill(); x.strokeStyle = c.gd; x.lineWidth = 3; x.strokeRect(16, 16, STAMP.w - 32, STAMP.h - 32); drawMark(x, STAMP.w / 2, STAMP.h / 2, 170, c.gd); });
  yield goldS;
  const lightS = sprite(STAMP.w, STAMP.h, 0.6, (x) => { outline(x); x.fillStyle = c.gl; x.fill(); });
  yield lightS;

  // ---- the box in three dimensions ------------------------------------------------------------------------------------
  const bw = 96, bh = 90, bd = 66, skirt = 20, vault = 40, D = 860, pitchA = 0.36, ca = cos(pitchA), sa = sin(pitchA);
  let cb = 1, sb = 0, ox = 0, oy = 0, k3 = 1, sy3 = 1, th = 0, ct = 1, st = 0; // yaw, place, scale, squash, lid angle
  const P = (x, y, z) => { y *= sy3; const a = x * cb + z * sb, b = z * cb - x * sb, u = y * ca - b * sa, v = b * ca + y * sa, k = (k3 * D) / (D - v); return [ox + a * k, oy - u * k]; };
  const lid = (x, y, z) => { const dy = y - bh, dz = z + bd; return P(x, bh + dy * ct + dz * st, -bd + dz * ct - dy * st); };
  const facing = (q) => (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) < 0;
  const trace = (q) => { X.beginPath(); X.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) X.lineTo(q[i][0], q[i][1]); X.closePath(); };
  const LAC = Array.from({ length: 65 }, (_, i) => { const k = i / 64; return css(k < 0.5 ? blend(C.night, C.p, k * 2) : blend(C.p, C.sheen, k * 2 - 1)); });
  const lac = (k) => LAC[round(clamp(k) * 64)];
  const shine = (x, y, z) => { const a = x * cb + z * sb, b = z * cb - x * sb; return max(0, -0.42 * a + 0.72 * y + 0.55 * b); };
  const between = (a, b, list) => stops(X.createLinearGradient(a[0], a[1], b[0] + 0.01, b[1]), list);
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  /** A lacquered quad (corners anticlockwise from outside, bottom edge first), lit from k0 at the bottom to k1 at the top. */
  const lacquer = (q, k0, k1) => { trace(q); X.fillStyle = between(mid(q[0], q[1]), mid(q[2], q[3]), [[0, lac(k0)], [1, lac(k1)]]); X.fill(); };
  /** A strip of gold along its first edge, with a highlight that slides as the box turns. */
  const gild = (q, at, dim = 0) => { trace(q); const h = clamp(at, 0.12, 0.88); X.fillStyle = between(q[0], q[1], [[0, c.gd], [h - 0.12, c.gm], [h, c.hi], [h + 0.12, c.g], [1, dim ? c.gd : c.gm]]); X.fill(); };
  const SIDES = [[-bw, bd, bw, bd, 0, 1], [bw, bd, bw, -bd, 1, 0], [bw, -bd, -bw, -bd, 0, -1], [-bw, -bd, -bw, bd, -1, 0]];
  const wall = (T, s, y0, y1, isLid) => {
    const [xa, za, xb, zb, nx, nz] = s, g = isLid ? 1.035 : 1, q = (u, y) => T(mix(xa, xb, u) * g, y, mix(za, zb, u) * g), strip = (u0, u1, a, b) => [q(u0, a), q(u1, a), q(u1, b), q(u0, b)];
    const f = strip(0, 1, y0, y1); if (!facing(f)) return;
    const l = shine(nx, 0, nz), wide = nx === 0, e = wide ? 0.05 : 0.075, at = 0.5 + sb * 0.7 * (nz || nx);
    lacquer(f, 0.2 + l * 0.32, 0.3 + l * 0.6);
    if (wide) for (const u of [0.24, 0.7]) { const v = strip(u, u + 0.06, y0, y1); gild([v[1], v[2], v[3], v[0]], isLid ? 0.4 : 0.72); }
    for (const u of [0, 1 - e]) { const v = strip(u, u + e, y0, y1); gild([v[1], v[2], v[3], v[0]], 0.7); }
    gild(strip(0, 1, y0, y0 + (isLid ? 6 : 9)), at); if (!isLid) { gild(strip(0, 1, y1 - 7, y1), at + 0.12);
      X.fillStyle = c.hi; for (const u of wide ? [0.025, 0.27, 0.73, 0.975] : [0.037, 0.963]) { const p = q(u, y0 + 4.5); X.beginPath(); X.arc(p[0], p[1], 1.7 * k3, 0, TAU); X.fill(); } }
  };
  const ARC = Array.from({ length: SEG + 1 }, (_, i) => { const a = (i / SEG) * PI; return [bh + skirt + vault * sin(a), bd * 1.035 * cos(a), sin(a), cos(a)]; });
  const drawLid = (glow) => {
    const g = bw * 1.035, order = th > 1.2;
    const inside = () => { // the lining, lit from the box
      const q = [lid(-g, bh, bd), lid(-g, bh, -bd), lid(g, bh, -bd), lid(g, bh, bd)]; if (!facing(q) || th < 0.5) return;
      X.save(); trace(q); X.fillStyle = c.gd; X.fill(); X.clip();
      for (let i = 0; i < SEG; i++) { const a = ARC[i], b = ARC[i + 1], r = 0.93; trace([lid(-g * r, a[0] - 3, a[1] * r), lid(g * r, a[0] - 3, a[1] * r), lid(g * r, b[0] - 3, b[1] * r), lid(-g * r, b[0] - 3, b[1] * r)]);
        const q0 = lid(0, a[0] - 3, a[1] * r), q1 = lid(0, b[0] - 3, b[1] * r), tone = (v) => css(blend(blend(C.gd, C.p, 0.25), C.g, clamp(0.1 + glow * (0.15 + 0.06 * v)))); X.fillStyle = X.strokeStyle = between(q0, q1, [[0, tone(i)], [1, tone(i + 1)]]); X.fill(); X.stroke(); }
      X.restore(); trace(q); X.lineWidth = 5 * k3; X.strokeStyle = between(q[0], q[2], [[0, c.gm], [0.5, c.hi], [1, c.g]]); X.lineJoin = "round"; X.stroke();
    };
    for (const s of SIDES) wall(lid, s, bh, bh + skirt, 1);
    for (const e of [-1, 1]) { const q = ARC.map((a) => lid(g * e, a[0], a[1])); if (e > 0) q.reverse(); if (!facing(q)) continue;
      trace(q); const l = shine(e, 0, 0); X.fillStyle = between(mid(q[0], q[SEG]), q[SEG / 2], [[0, lac(0.12 + l * 0.6)], [1, lac(0.25 + l * 0.9)]]); X.fill(); X.lineWidth = 6 * k3; X.strokeStyle = between(q[0], q[SEG], [[0, c.gm], [0.45, c.hi], [1, c.gd]]); X.lineJoin = "round"; X.stroke(); }
    for (let i = 0; i < SEG; i++) {
      const a = ARC[i], b = ARC[i + 1], cut = (u0, u1) => [lid(u0 * g, a[0], a[1]), lid(u1 * g, a[0], a[1]), lid(u1 * g, b[0], b[1]), lid(u0 * g, b[0], b[1])], f = cut(-1, 1); if (!facing(f)) continue;
      const li = (p) => { const y = p[2] * ct + p[3] * st, z = p[3] * ct - p[2] * st, l = shine(0, y, z); return 0.2 + l * 0.42 + l ** 12 * 0.5; }, la = li(a), lb = li(b);
      lacquer(f, la, lb); X.lineWidth = 0.6; X.strokeStyle = X.fillStyle; X.stroke();
      const lm = (la + lb) / 2, gold = lm < 0.55 ? blend(C.gd, C.g, clamp(lm / 0.55)) : blend(C.g, C.hi, clamp((lm - 0.55) * 2.1)); X.fillStyle = X.strokeStyle = css(gold);
      for (const u of [-1, -0.52, 0.4, 0.9]) { trace(cut(u, u + (abs(u) > 0.8 ? 0.1 : 0.12))); X.fill(); X.stroke(); }
    }
    { const z = bd * 1.035 + 2, y = bh + 3, o0 = lid(0, y, z), u = lid(27, y, z), v = lid(0, y - 27, z), a = u[0] - o0[0], b = u[1] - o0[1], d = v[0] - o0[0], e = v[1] - o0[1];
      if (a * e - b * d > 0) { X.save(); X.transform(a, b, d, e, o0[0], o0[1]); X.drawImage(shadeS, -1.25, -1.15, 2.5, 2.6); X.drawImage(sealS, -1, -1, 2, 2); X.restore(); } }
    if (order || th > 0.5) inside();
  };
  const COINS = Array.from({ length: 46 }, (_, i) => { const x = (rnd(i, 1) * 2 - 1) * 74, z = (rnd(i, 2) * 2 - 1) * 46, h = 34 * (1 - (x / 92) ** 2) * (1 - (z / 80) ** 2); return { x, z, y: bh - 6 + h * (0.5 + rnd(i, 3) * 0.6), a: rnd(i, 4) * TAU, tilt: 0.15 + rnd(i, 5) * 0.75, r: 14 + rnd(i, 6) * 5 }; }).sort((a, b) => a.z - b.z);
  const drawInside = (glow) => {
    const i = 7, q = [P(-bw + i, bh, bd - i), P(bw - i, bh, bd - i), P(bw - i, bh, -bd + i), P(-bw + i, bh, -bd + i)], r = [P(-bw, bh, bd), P(bw, bh, bd), P(bw, bh, -bd), P(-bw, bh, -bd)];
    trace(r); X.fillStyle = between(r[0], r[2], [[0, c.gm], [0.5, c.hi], [1, c.gm]]); X.fill();
    trace(q); X.fillStyle = between(mid(q[2], q[3]), mid(q[0], q[1]), [[0, css(blend(C.gd, C.gm, glow))], [1, css(blend(C.gm, C.gl, glow))]]); X.fill();
    if (th < 0.25) return;
    for (const k of COINS) { // tilted discs: two axes of the coin, projected
      const p = P(k.x, k.y, k.z), u = P(k.x + cos(k.a) * k.r, k.y, k.z + sin(k.a) * k.r), v = P(k.x - sin(k.a) * k.r * cos(k.tilt), k.y - sin(k.tilt) * k.r, k.z + cos(k.a) * k.r * cos(k.tilt));
      const a = u[0] - p[0], b = u[1] - p[1], d = v[0] - p[0], e = v[1] - p[1];
      X.fillStyle = c.gd; for (const dy of [0, 2.4]) { X.save(); X.transform(a, b, d, e, p[0], p[1] - dy * k3); if (dy) X.drawImage(coinS, -1, -1, 2, 2); else { X.beginPath(); X.arc(0, 0, 1, 0, TAU); X.fill(); } X.restore(); }
    }
  };
  const drawBody = () => { for (const s of SIDES) wall(P, s, 0, bh, 0); };

  // ---- one moment -----------------------------------------------------------------------------------------------------
  const BOX_Y = 214, HOVER = -128, first = K.shift, step = stepOf(n), wave = waveOf(n);
  K.shift = first + wave; // from here on the page counts the wave too (the words, Skip, the vibration, the sounds)
  /** How hard the chest shakes: a jump with every knock from inside, each a little harder, dying away before the next. */
  const shiver = (t) => { let f = 0; if (t < B.open + 0.2) for (let i = 0; i < KNOCKS.length; i++) { const s = t - KNOCKS[i]; if (s > 0) f = max(f, min(1, s * 40) * exp(-s * 8) * (0.45 + 0.09 * i)); } return f; };
  /** Paints time t (seconds) into ctx. few: fewer sparks. At the end the page fades the sharp stamp in over this one. */
  function draw(ctx, t, { few = false } = {}) {
    const now = t - first, m = few ? 0.5 : 1;
    t = now > LIFT ? max(LIFT, now - wave) : now; // the wave holds the rest of the film back
    const jolt = t > B.open && t < B.open + 0.4 ? exp(-(t - B.open) * 11) * 7 * sin((t - B.open) * 70) : 0;
    X = ctx; K.begin(ctx, K.shake(now + first) + jolt);
    const grow = inOut(seg(t, B.grow, B.settle)), born = seg(t, B.open + 0.22, B.open + 1.15), opened = seg(t, B.open, B.open + 0.42);
    const settle = seg(t, B.settle - 0.1, B.end);

    // the box: gathers out of the stamps, turns to face the guest, shivers, opens, then sinks away
    const boxIn = seg(t, B.box, B.box + 0.62), showBox = t > B.box && grow < 1;
    if (showBox) {
      const k = outBack(boxIn, 1.4), fear = shiver(t), yaw = mix(-3.6, -0.42, outQ(seg(t, B.box, B.box + 0.95))) + 0.16 * inOut(seg(t, B.tremble, B.grow)) + sin(t * 47) * 0.036 * fear;
      const breath = seg(t, B.open - 0.16, B.open), kick = t > B.open ? exp(-(t - B.open) * 6) * sin((t - B.open) * 22) : 0;
      cb = cos(yaw); sb = sin(yaw); k3 = max(0.001, k) * (1.2 + grow * 0.4); ox = sin(t * 61) * 2.2 * fear; oy = mix(CARD_Y + 60, BOX_Y, outQ(boxIn)) + inQ(grow) * (vh / 2 + 90) + grow * 40 - 7 * fear;
      sy3 = 1 - 0.09 * breath * (t < B.open) + 0.1 * kick; th = opened ? 1.92 * outBack(opened, 1.1) : 0.07 * fear; ct = cos(th); st = sin(th);
    }
    const mouth = showBox ? P(0, bh, 0) : [0, vh / 2 + 60];
    const small = mix(0.035, 0.2, outQ(born)), scale = mix(small, 1, grow), sy = mix(mix(mouth[1] + 6, HOVER, outQ(born)) + sin((t - B.open) * 2.6) * 3 * (1 - grow) * born, STAMP.y, grow), shown = t > B.open + 0.2;
    const lit = opened * (1 - grow * 0.6);

    // light behind everything
    add(1);
    const src = shown ? [0, mix(mouth[1], sy, max(grow, born * 0.55))] : mouth, power = max(inQ(seg(t, B.tremble, B.open)) * 0.35, opened) * (1 - 0.45 * settle), spread = mix(560, max(vw, vh) * 1.5, grow);
    if (power) { add(0); turn(raysA, src[0], src[1], spread, t * 0.16, power * 0.62); if (!few) turn(raysB, src[0], src[1], spread * 0.86, -t * 0.23, power * (0.42 + 0.12 * sin(t * 5) * (1 - settle))); add(1); at(glowS, src[0], src[1], mix(300, 640, grow), mix(300, 760, grow), power * 0.6); }
    if (grow) at(glowS, 0, vh / 2 + 70, vw * 1.7, 420, grow * 0.8); // the box still shines from below
    dust(now, 0.3 + 0.4 * opened, few);
    add(0);

    // the card and its last stamp
    if (t < B.box + 0.15) {
      const go = inQ(seg(t, B.gather + 0.05, B.box)), gone = now > LIFT, { cy, hit } = K.card(now + first, go, gone, few);
      for (let i = 0; i < n && gone; i++) { // they leave the card one after another and spiral into one
        const [a, b] = slot(i), d = (i / n) * 0.2, fly = seg(t, B.gather + d, B.box + 0.02 + d * 0.4), f = inOut(fly); if (fly >= 1) continue;
        const h = sin(seg(now, LIFT + i * step, LIFT + i * step + HOP) * PI); // its hop: up and back down, bright at the top
        const ang = f * 3.4, hx = a * (1 - f), hy = b * (1 - f), x = hx * cos(ang) - hy * sin(ang) * 0.8, y = cy + hit * 5 + hy * cos(ang) + hx * sin(ang) * 0.8 + mix(0, 78, f) - sin(f * PI) * 46 - h * slotR * 1.15, r = mix(slotR * 1.12, 18, f) * (1 + 0.14 * h);
        if (h) { X.globalAlpha = h * 0.55; X.drawImage(shadeS, a - r, cy + b + slotR * 0.72, r * 2, r * 0.7); add(1); at(glowS, x, y, r * 4.6, r * 4.6, h * 0.55); add(0); }
        if (fly) { add(1); at(glowS, x, y, r * 5, r * 5, sin(fly * PI) * 0.8); add(0); }
        X.save(); X.translate(x, y); X.rotate(f * 5 + h * 0.16); X.globalAlpha = 1; X.drawImage(sealS, -r, -r, r * 2, r * 2); X.restore();
        if (h) { add(1); glint(x + r * 0.62, y - r * 0.62, r * 1.5 * h, h); add(0); }
      }
    }

    { const k = inOut(seg(t, 1.95, 2.4)) * (1 - inOut(seg(t, 2.5, 3))); if (k) { add(1); at(glowS, 0, CARD_Y + 78, 120 + 420 * k, 120 + 420 * k, k); at(glowS, 0, CARD_Y + 78, 90 + 90 * k, 90 + 90 * k, k); add(0); turn(raysA, 0, CARD_Y + 78, 520 * k, t * 0.5, k * 0.8); add(1); if (!few) for (let i = 0; i < 14; i++) { const a = i * 2.4 + t * 2, r = (1 - ((t * 1.6 + rnd(i, 91)) % 1)) * 150; glint(cos(a) * r, CARD_Y + 78 + sin(a) * r, 8 + rnd(i, 92) * 14, k); } add(0); X.globalAlpha = 1; } }
    if (showBox) {
      X.globalAlpha = 0.9 * boxIn * (1 - grow); X.drawImage(shadeS, ox - 165, oy - 30, 330, 74); X.globalAlpha = 1;
      add(1); at(glowS, ox, oy + 6, 420, 110, lit * 0.6); add(0); X.globalAlpha = 1;
      const lidBehind = th > 1.3; if (lidBehind) drawLid(lit);
      drawInside(max(lit, seg(t, B.tremble, B.open)));
      if (lidBehind) { // the shaft of light
        add(1); for (const [w, h, k] of [[430, 420, 0.6], [250, 520, 0.55]]) { X.save(); X.translate(mouth[0], mouth[1]); X.rotate(sin(t * 1.3 + w) * 0.05); X.globalAlpha = lit * (1 - grow) * k; X.drawImage(shaftS, -w / 2, -h, w, h); X.restore(); }
        at(glowS, mouth[0], mouth[1] - 40, 330, 190, lit * 0.5); add(0); X.globalAlpha = 1;
      }
    }

    // the treasure: born as light, spinning, small, wrapped in gold; then it comes to the guest
    const stamp = () => {
      const spin = TAU * 3 * (1 - outQ(seg(t, B.open + 0.2, B.settle - 0.05))), cs = cos(spin), w = STAMP.w * scale, h = STAMP.h * scale;
      const sparks = (front) => { if (grow >= 1) return; add(1);
        for (let j = 0; j < 36 * m; j++) { const q = j % 2, i = floor(j / 2) / m, tt = t - i * 0.02, a = tt * 5.4 + q * PI; if (sin(a) > 0 !== front) continue; const r = mix(58, 230, grow), d = (24 - i * 1.1) * (1 + grow); at(glowS, cos(a) * r, sy + sin(a) * r * 0.24 + sin(tt * 2.1 + q * PI) * mix(52, 200, grow), d, d, born * (1 - grow) * (1 - i / 19)); if (!i) glint(cos(a) * r, sy + sin(a) * r * 0.24 + sin(tt * 2.1 + q * PI) * mix(52, 200, grow), 44, born * (1 - grow)); }
        for (let i = 0; i < 40 * m; i++) { const a = i * 2.4 + t * (2.6 + rnd(i, 51) * 1.6), z = sin(a); if (z > 0 !== front) continue; const v = (rnd(i, 52) + t * 0.34) % 1, r = mix(46, 210, grow) * (0.72 + rnd(i, 53) * 0.6) * born;
        glint(cos(a) * r, sy + (0.5 - v) * mix(150, 640, grow), (7 + rnd(i, 54) * 15) * (0.8 + 0.4 * z) * (1 + grow), born * (1 - grow) * sin(v * PI) * (0.45 + 0.55 * abs(sin(t * 6 + i)))); } add(0); };
      add(1); at(glowS, 0, sy, mix(300, 700, grow) * (1 + 0.06 * sin(t * 9) * (1 - grow)), mix(340, 900, grow), born * (1 - 0.5 * grow)); add(0);
      sparks(false);
      if (grow > 0.3) { X.globalAlpha = (grow - 0.3) * 0.9; X.drawImage(shadeS, -w * 0.72, sy - h * 0.6 + 16, w * 1.44, h * 1.24); }
      X.globalAlpha = 1; X.save(); X.translate(0, sy); X.transform((cs < 0 ? min(cs, -0.03) : max(cs, 0.03)) * scale, sin(spin) * 0.07 * scale, 0, scale, 0, 0);
      X.drawImage(cs < 0 ? goldS : scale > 0.45 ? stampS : smallS, -STAMP.w / 2, -STAMP.h / 2, STAMP.w, STAMP.h);
      const veil = (a) => { if (a > 0.01) { X.globalAlpha = a; X.drawImage(lightS, -STAMP.w / 2, -STAMP.h / 2, STAMP.w, STAMP.h); } };
      veil((1 - born) * 0.95); add(1); veil(max(abs(cs) ** 20 * 0.55 * (1 - seg(t, B.grow - 0.3, B.grow + 0.3)), 0.4 * sin(clamp(grow * 1.4) * PI))); add(0);
      const sweep = seg(t, B.settle, B.settle + 0.62); // one pass of light across the finished stamp
      if (sweep > 0 && sweep < 1) { X.beginPath(); X.rect(-STAMP.w / 2 + 5, -STAMP.h / 2 + 5, STAMP.w - 10, STAMP.h - 10); X.clip(); X.globalAlpha = 0.75 * sin(sweep * PI); const x = mix(-330, 330, sweep); X.fillStyle = stops(X.createLinearGradient(x - 70, -40, x + 70, 40), [[0, "rgba(255,255,255,0)"], [0.5, "rgba(255,255,255,.95)"], [1, "rgba(255,255,255,0)"]]); X.fillRect(-160, -250, 320, 500); }
      X.restore(); X.globalAlpha = 1; sparks(true);
    };
    if (shown && !grow) stamp();

    X.globalAlpha = 1;
    if (showBox) {
      drawBody(); if (th <= 1.3) drawLid(0);
      const leak = min(1, shiver(t) * 1.1) * (1 - opened);
      if (leak) { add(1); const a = P(-bw, bh, bd), b = P(bw, bh, bd), d = P(-bw, bh, -bd); for (const [p, q] of [[a, b], [a, d]]) for (let i = 0; i <= 8; i++) at(glowS, mix(p[0], q[0], i / 8), mix(p[1], q[1], i / 8) - 1, 46, 13, leak * (0.6 + 0.4 * sin(t * 40 + i * 2))); add(0); }
      if (lit) { add(1); at(glowS, mouth[0], P(0, bh, bd)[1] + 4, 260, 60, lit * 0.55); add(0); }
      const f = t - B.box; if (f < 0.5) { add(1); at(glowS, 0, oy - 60 * k3, 460, 460, exp(-f * 7)); burst(f, 0, CARD_Y + 78, 22 * m, 61, 380, 0.7); add(0); }
    }
    add(1); if (t > B.open) burst(t - B.open, 0, 86, 110 * m, 71, 760, 1.8, 1.5); add(0);
    if (shown && grow) stamp();
    add(1); if (t > B.settle - 0.18) burst(t - B.settle + 0.18, 0, STAMP.y, 40 * m, 81, 620, 0.95); 
    const flash = t > B.open ? exp(-(t - B.open) * 9) * 0.9 : 0; if (flash > 0.01) { at(glowS, 0, 60, vh * 2.6, vh * 2.6, flash); at(glowS, 0, 60, vh * 1.2, vh * 1.2, flash); }
    // resting glints round the stamp's edge
    if (settle) for (const [x, y, s] of [[-157, -262, 40], [161, -196, 26], [158, 120, 38], [-161, 60, 24], [-158, 196, 22], [118, -310, 22]]) glint(x, y, s * outBack(settle), settle);
    add(0); X.globalAlpha = 1;
  }
  return { draw, stamp: stampS, size: STAMP, ink, end: B.end + K.shift, step, knocks: KNOCKS };
}
globalThis.StampCard.chest = scene;
})();

/* The film a guest sees for every new stamp, and what it shares with the free item's chest (last-stamp.js). Loaded only when there is
   a new stamp to show (stamps.js). Made in the "Last stamp treasure box" task (owner, Dec 22): the first half draws the card and the
   short film on a canvas, the second half is the overlay, its words and its clock. Exposes window.StampCard.play(options). */
(() => {
"use strict";
// The short film, for every new stamp: the card arrives, the stamp lands, the places still to collect stay in view.
// It also owns what both films share: time, colour, the painted sprites, the overlay and its clock. The treasure chest
// (chest.js, built to last-stamp.js) is a second file that only a finished card asks for.
// Units are 1/360 of a narrow phone's width, with 0,0 at the middle of the screen.
const { PI, sin, cos, min, max, abs, round, floor, exp } = Math, TAU = PI * 2;
const N_MARK = "M313 4C316 3 320 2 322 2C323 2 328 2 334 2C340 2 346 3 351 4C354 5 361 7 365 9C369 11 374 14 376 15C378 17 382 20 385 23C388 25 393 30 396 34C398 38 402 45 405 49C407 53 409 60 413 74V245L411 254C409 258 407 265 406 268C404 271 402 275 400 278C399 280 395 285 392 288C390 292 384 297 381 300C377 302 372 307 368 309C364 311 358 314 352 316C346 318 339 320 333 320C326 322 320 322 312 321C306 321 298 320 294 319C290 319 284 317 280 316C276 314 270 311 266 310C263 308 257 304 254 302C250 299 221 271 186 236C138 188 124 173 122 170C121 167 121 165 121 162C122 160 123 158 124 156C125 155 127 154 129 153C132 152 134 151 136 152C138 152 140 153 141 153C142 154 171 182 205 215C247 257 269 278 272 280C275 282 280 285 284 287C286 288 292 290 297 291C301 292 307 293 311 294C314 294 320 294 324 293C328 293 334 292 337 291C340 290 346 288 351 285C357 282 362 279 366 275C369 272 374 267 376 263C378 260 381 254 385 243L385 159C385 77 385 75 383 70C382 67 380 62 378 58C376 54 372 50 367 45C362 40 358 37 354 35C351 34 347 32 344 31C341 30 335 30 331 30C327 30 322 30 319 30C317 31 311 33 307 35C302 38 298 40 293 46C289 49 284 53 283 54C282 54 280 54 278 54C276 54 274 54 273 53C271 53 269 51 268 49C267 48 265 46 265 44C265 42 265 39 266 37C266 34 268 32 274 26C277 22 284 17 287 15C291 12 297 9 301 7C304 6 310 4 313 4Z M72 2C76 1 81 0 83 0C86 0 91 0 96 0C101 0 108 1 112 2C116 2 121 4 124 5C128 6 133 8 136 10C140 11 146 15 150 17C156 21 168 33 217 82C258 123 277 142 278 145C279 147 280 149 280 151C280 152 280 155 279 157C278 158 276 161 274 162C272 163 270 164 267 164C265 164 262 163 260 163C259 162 231 135 198 102C159 63 138 42 134 40C131 38 126 35 124 34C121 33 116 31 113 30C107 29 104 28 93 28C83 28 78 29 74 30C71 31 65 33 61 35C56 38 51 41 47 44C44 47 39 52 37 56C35 59 33 63 32 65C31 67 30 71 29 75C28 80 28 90 28 160C28 238 28 240 30 247C30 250 33 256 34 259C36 262 39 266 40 269C42 271 46 274 48 277C51 279 56 282 59 284C62 285 68 287 71 288C76 289 80 289 85 289C89 288 94 288 98 286C101 285 107 282 110 280C114 278 118 274 120 272C122 270 125 267 126 266C128 266 131 265 132 265C134 265 136 266 138 267C140 267 142 269 143 271C144 273 145 275 145 278C145 280 144 283 144 285C143 286 139 290 135 295C130 299 124 304 121 306C117 308 112 310 109 312C106 313 100 314 97 315C93 316 86 316 81 316C76 316 70 316 65 315C61 314 54 312 51 311C47 309 42 306 38 304C34 301 29 297 26 294C22 290 18 285 16 282C14 279 10 273 8 268C6 264 3 257 0 245V74L2 67C3 63 5 57 6 54C8 51 11 45 13 42C15 38 20 32 24 28C27 24 33 20 36 17C40 15 45 12 48 10C51 9 56 7 59 5C62 4 68 3 72 2Z";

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
  const drawMark = (x, cx, cy, w, fill) => { x.save(); x.translate(cx - w / 2, cy - w * 0.39); x.scale(w / 413, w / 413); x.fillStyle = fill; x.fill(mark); x.restore(); };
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
  const type = (x, size, weight = 600) => { x.font = `${weight} ${size}px ${o.font}`; x.textAlign = "center"; x.textBaseline = "alphabetic"; try { x.direction = o.rtl ? "rtl" : "ltr"; } catch { /* old canvas */ } };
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
    const t = lay(x, o.title, 256, [17, 15, 13]); x.fillStyle = css(C.ink); x.fillText(t.lines.length > 1 ? t.lines[0] + "…" : t.lines[0], 0, -cardH / 2 + 40);
    for (let i = 0; i < n; i++) { const [a, b] = slot(i); disc(x, a, b, slotR, css(C.line, 0.1)); x.strokeStyle = c.line; x.lineWidth = 1.5; x.setLineDash([slotR * 0.24, slotR * 0.2]); x.stroke(); x.setLineDash([]); if (i === n - 1) chestMark(x, a, b, slotR); }
  });
  /** The card with its stamps at time t. go (0 to 1) takes the card away; hide leaves the stamps to someone else. */
  const card = (t, go = 0, hide = false) => {
    const rise = outBack(seg(t, 0.12, 0.62), 1.1), cy = CARD_Y + (1 - rise) * 130; let hit = 0;
    for (let i = first; i < k; i++) { const h = t - lands(i); if (h > 0) hit += exp(-h * 7) * sin(h * 26); }
    if (go < 1) { X.save(); X.translate(0, cy + hit * 5 + go * 60); X.rotate(hit * 0.012); X.scale(1 - go * 0.45, 1 - go * 0.6); X.globalAlpha = seg(t, 0.12, 0.4) * (1 - go); X.drawImage(cardS, -188, -cardH / 2 - 28, 376, cardH + 76); X.restore(); }
    for (let i = 0; i < k && !hide; i++) {
      const fresh = i >= first, land = fresh ? seg(t, lands(i) - 0.24, lands(i)) : 1; if (!land) continue;
      const [a, b] = slot(i), r = slotR * 1.12 * mix(4.2 * min(1.6, 24 / slotR), 1, inQ(land));
      X.save(); X.translate(a, cy + hit * 5 + b); X.rotate((1 - land) * -0.7); X.globalAlpha = (fresh ? min(1, land * 2) : 1) * seg(t, 0.2, 0.45); X.drawImage(sealS, -r, -r, r * 2, r * 2); X.restore();
    }
    add(1);
    for (let i = first; i < k; i++) { const h = t - lands(i), [a, b] = slot(i), y = CARD_Y + b, q = min(1, h / 0.55); if (h <= 0 || h > 1.4) continue; halo(a, y, slotR + outQ(q) * 90, (1 - q) * 0.9, 3); at(glowS, a, y, 190, 190, exp(-h * 6)); burst(h, a, y, k - first > 1 ? 14 : 26, 41 + i, 330, 0.8); }
    add(0);
    return { cy, hit };
  };
  const shake = (t) => { let s = 0; for (let i = first; i < k; i++) { const h = t - lands(i); if (h > 0 && h < 0.4) s += exp(-h * 11) * 5 * sin(h * 70); } return s; };

  /** One moment of the short film. It ends on a still: the new stamp shining, the empty places clear. */
  const draw = (ctx, t, { few = false } = {}) => {
    begin(ctx, shake(t)); const s = t - shift, warm = outQ(seg(s, SLAM, 2)), rest = seg(s, 2.1, REST);
    add(1); at(glowS, 0, CARD_Y, 620, cardH * 2.6, warm * 0.42); dust(t, 0.3 + 0.35 * warm, few); add(0);
    card(t);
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
  return { C, c, o, vw, vh, res, sprite, stops, foil, disc, drawMark, seal, sealS, glowS, sparkS, type, lay, at, add, glint, burst, dust, halo, begin, slot, slotR, card, shake, shift, k, cardH, draw, end: REST + shift };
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
.r.in{opacity:1}canvas{position:absolute;display:block}.film{inset:0;width:100%;height:100%}.stamp{visibility:hidden}[data-at=done] .stamp{visibility:visible}
h2,p{margin:0;text-wrap:balance}.last{position:absolute;inset-inline:16px;bottom:calc(100% - var(--t));font:600 calc(var(--s)*30px)/1.15 var(--f);color:var(--g);opacity:0;transform:translateY(14px);transition:opacity .3s,transform .5s cubic-bezier(.2,1.3,.4,1)}
[data-at=card] .last,.short[data-at=done] .last{opacity:1;transform:none}
.end{position:absolute;inset-inline:16px;top:var(--e);display:grid;justify-items:center;gap:calc(var(--s)*9px);visibility:hidden;opacity:0;transform:translateY(10px);transition:opacity .35s,transform .35s}
.short .end{font-size:calc(var(--s)*19px);gap:calc(var(--s)*18px)}
[data-at=done] .end{visibility:visible;opacity:1;transform:none}
.wide:not(.short) .end{top:50%;inset-inline:auto 20px;width:calc(50% - var(--s)*156px - 36px);transform:translateY(-50%)}
button{font:600 max(15px,calc(var(--s)*16px))/1 var(--f);min-height:44px;min-width:44px;padding:0 26px;border:0;border-radius:24px;cursor:pointer;background:var(--g);color:var(--b)}
.skip{position:absolute;top:max(10px,env(safe-area-inset-top));inset-inline-end:10px;padding:0 16px;background:none;color:var(--c)}[data-at=done] .skip{visibility:hidden}
button:focus-visible{outline:3px solid var(--c);outline-offset:3px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media(prefers-reduced-motion:reduce){.last,.end{transition:none}}`;

/**
 * play({ host, lang, stamps, goal, added, reward, qr, logo, name, colors: { primary, accent }, font, words, chest, still, onEnd, onClose })
 * stamps: on the card now, the new ones included. added: how many are new (1). chest: () => a promise that loads
 * last-stamp.js, asked for only when stamps reaches goal. logo: the page's own <img> (no new request) or an address.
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
  Object.entries({ role: "dialog", "aria-modal": "true", "aria-label": head, lang, dir: rtl ? "rtl" : "ltr", tabindex: "-1" }).forEach(([k, v]) => r.setAttribute(k, v));
  el("h2", "last", head, r).setAttribute("aria-hidden", "true");
  const say = el("p", "sr", "", r); say.setAttribute("role", "status");
  const skipB = el("button", "skip", w.skip, r), end = el("div", "end", "", r), how = el("p", "", "", end), doneB = el("button", "", w.done, end); skipB.type = doneB.type = "button";
  (host || document.body).append(box);

  const calm = opts.still || matchMedia("(prefers-reduced-motion:reduce)").matches, mk = (a, b) => { const c = document.createElement("canvas"); c.width = a; c.height = b; return c; };
  let stage, scene, ctx, t = 0, last = 0, raf = 0, few = false, times = [], slow = 0, state = "", closed = false, W, H, S, cy, picture, settled, felt = 0, logo = null, want = won && !!(opts.chest || kit.chest), held = 0;
  const finished = new Promise((ok) => { settled = ok; });
  const at = (s) => { if (s !== state) r.dataset.at = state = s; };

  // the café's logo: the page's own picture if it is given, so nothing is downloaded twice
  const img = typeof opts.logo === "string" ? Object.assign(new Image(), { src: opts.logo }) : opts.logo;
  const gotLogo = () => { if (!img?.naturalWidth || logo) return; logo = { img, w: img.naturalWidth, h: img.naturalHeight }; if (stage) stage.o.logo = logo; scene?.ink?.(); };
  if (img) { if (img.complete) gotLogo(); else img.addEventListener("load", gotLogo, { once: true }); }

  const build = () => {
    W = box.clientWidth; H = box.clientHeight; const wide = H < 520 && W > H, dpr = min(3, devicePixelRatio || 1), cx = W / 2, weak = (navigator.hardwareConcurrency || 8) < 5 || (navigator.deviceMemory || 8) < 3, px = min(weak ? 1.5 : 2, max(1, dpr));
    S = min(1.6, wide ? H / (won ? 530 : 430) : min(W / 360, H / 640)); cy = H / 2 + (wide ? (won ? 50 : 36) * S : 0); few = few || weak;
    film.width = round(W * px); film.height = round(H * px); ctx = film.getContext("2d", { alpha: false });
    stage = makeStage(mk, { W, H, S, cx, cy, px, dpr, stamps, goal, added, reward, line, title: name || w.title, name, initial: Array.from(name.trim())[0] || "", colors, qr, logo, font, rtl }); scene = null;
    r.classList.toggle("wide", wide);
    for (const [k, v] of Object.entries({ s: S, t: `${cy + (CARD_Y - stage.cardH / 2 - 26) * S}px`, f: font, c: css(stage.C.paper), b: css(stage.C.deep), g: css(stage.C.gl) })) r.style.setProperty(`--${k}`, v);
    chestIn(); layout();
  };
  const layout = () => { r.classList.toggle("short", !scene); how.textContent = scene ? (qr ? w.how : w.noCode) : won ? w.ready(reward) : reward ? w.more(goal - stamps, reward) : line; r.style.setProperty("--e", `${cy + (scene ? scene.size.y + scene.size.h / 2 + 9 : CARD_Y + stage.cardH / 2 + 30) * S}px`); };
  const chestIn = () => {
    if (scene || !want || !kit.chest || !stage) return;
    const { W: _w, cx, dpr } = stage.o; void _w; scene = kit.chest(stage); picture?.remove(); picture = scene.stamp; picture.className = "stamp"; picture.setAttribute("role", "img"); picture.setAttribute("aria-label", `${reward}. ${line}.${qr ? ` ${w.code}.` : ""}`);
    const snap = (v) => round(v * dpr) / dpr; picture.style.cssText = `width:${picture.width / dpr}px;height:${picture.height / dpr}px;left:${snap(cx - (scene.size.w / 2) * S)}px;top:${snap(cy + (scene.size.y - scene.size.h / 2) * S)}px`;
    film.after(picture);
  };
  const now = () => scene || stage;
  const finish = () => { cancelAnimationFrame(raf); raf = 0; t = now().end; now().draw(ctx, t, { few, still: true }); layout(); const first = state !== "done"; at("done"); if (!first) return; say.textContent = `${scene ? reward : line}. ${how.textContent}`; doneB.focus({ preventScroll: true }); settled(); onEnd?.(); };
  const paint = () => { now().draw(ctx, t, { few }); at(t > SLAM - 0.1 && (!scene || t < LIFT + 0.45 + stage.shift) ? "card" : "film"); };
  const buzz = (n, p) => { if (felt < n) { felt = n; try { navigator.vibrate?.(p); } catch { /* not allowed here */ } } };
  const tick = (time) => {
    const gap = time - (last || time); last = time; if (gap) times.push(gap);
    t += min(gap, 60) / 1000; // a stall slows the film for a moment; it never jumps over a beat
    if (want && !scene) { const hold = LIFT + stage.shift; if (t > hold) { t = hold; held += gap; if (held > 5000) want = false; } } // the chest is still on its way: the full card waits for it, then ends on its own
    if (t >= now().end) return finish();
    if (t > SLAM) buzz(1, 14); if (scene && t > 3.95 + stage.shift) buzz(2, [22, 50, 34]);
    paint(); raf = requestAnimationFrame(tick);
    // Too slow for this phone: fewer pixels and sparks from here on, twice at most.
    if (times.length % 16 === 0 && slow < 2) { const a = times.slice(-14); if (a.reduce((x, y) => x + y, 0) / a.length > 25) { slow++; few = true; film.width = round(film.width * 0.72); film.height = round(film.height * 0.72); paint(); } }
  };
  const start = () => { cancelAnimationFrame(raf); if (kit.chest) { want = won; chestIn(); layout(); } t = last = felt = held = 0; times = []; say.textContent = head; if (calm) { if (!want || scene) finish(); return; } at("film"); skipB.focus({ preventScroll: true }); raf = requestAnimationFrame(tick); };
  const close = () => { if (closed) return; closed = true; cancelAnimationFrame(raf); watch.disconnect(); r.classList.remove("in"); setTimeout(() => { box.remove(); film.width = 0; }, 300); back?.focus?.({ preventScroll: true }); settled(); onClose?.(); };
  const watch = new ResizeObserver(() => { if (!stage || closed) return; const a = box.clientWidth, b = box.clientHeight; if (a === W && abs(b - H) < (raf ? 140 : 1)) return; build(); if (raf) paint(); else finish(); });
  skipB.onclick = () => finish(); doneB.onclick = close;
  r.addEventListener("keydown", (e) => { if (e.key === "Tab") e.preventDefault(); if (e.key === "Escape") { e.stopPropagation(); if (state === "done") close(); else if (stage) finish(); } });
  // The curtain fades in (compositor only) while the sprites are painted; the site's fonts get a moment to arrive first.
  requestAnimationFrame(() => r.classList.add("in"));
  const fonts = Promise.race([Promise.all([600, 500].map((x) => document.fonts.load(`${x} 20px ${font}`, reward + line))).catch(() => 0), new Promise((ok) => setTimeout(ok, 500))]);
  fonts.then(() => { if (closed) return; build(); start(); watch.observe(box); });
  if (want && !kit.chest) Promise.resolve(opts.chest()).catch(() => {}).then(() => { if (!kit.chest) want = false; const over = state === "done"; if (closed || !stage) return; if (!over) chestIn(); if (calm && !over) finish(); });
  return { skip: () => stage && finish(), replay: () => stage && start(), close, finished,
    /** For tests: stop the clock and show one moment. */ seek: (s) => { cancelAnimationFrame(raf); raf = 0; t = s; if (s >= now().end) finish(); else paint(); },
    /** For tests: frame gaps in ms, and whether it had to lighten itself. */ stats: () => ({ frames: times.length, gaps: times, lightened: slow, few, film: [film.width, film.height], stamp: scene && [picture.width, picture.height], running: !!raf, end: stage && now().end }) };
}
const kit = { clamp, seg, mix, inQ, outQ, inOut, outBack, rnd, blend, css, WHITE, BLACK, CARD_Y, SLAM, LIFT, makeStage };
globalThis.StampCard = { play, kit, set chest(f) { kit.chest = f; } };
})();

/* The receipt crumpled into a ball, worked out on the phone (owner, Dec 22). A sheet of small triangles that keep their size is pressed into a
   shrinking ball, so it buckles as paper does; each of its N moments is drawn once, lit from above, into one long strip. That is done a few
   ms at a time while the page is idle, long before the tap. The tap then only slides the strip (transform), so a slow phone plays it whole.
   The receipt and the pager both use window.SiteBall, at the end of this file, which plays it, with paper-sound.js for its sound where that is loaded.
   How the paper folds depends only on its size, so it is worked out once and kept: a second ball of the same paper (torn, or its ring in another
   colour) is only painted. The numbers and their order are part of the look: a sum done in another order folds the paper elsewhere.
   Where the browser allows it all but the first moment is drawn on a second thread (this same file, as its own Worker), so the page does nothing
   for it; without one, or if it fails, the page draws the rest itself, a slice at a time.
   The ball is thrown high, and a small bin on wheels rushes in from the side of the screen, darts right and left under it, catches it at the last
   moment, spins its wheels on the spot and shoots out again; taken back, it hurries in and gives the ball up (owner, Dec 22). The bin is painted
   once, in the café's colours, and then only moved (transform, opacity). It is there for 1.55 s, and nothing of it is left after.
   One time in three, and never the first on this phone, it misses: the ball lies on the ground, the bin leans for it, can't reach it, gives up, and a
   broom comes and sweeps it out (3.9 s in all; the page behind is free as always). The phone draws the lot itself, and the broom only for this.
   Exposes also window.SiteCrumple(picture, w, h): a generator that yields between slices and returns (and gives at each yield) { strip, cell, frames: [zoom...], n }, n of its moments drawn so far. */
(() => {
  const { sin, cos, sqrt, abs, min, max, floor, ceil, hypot, PI } = Math, N = 16, A = 21, B = 24, CELL = 256, n = A * B, STEPS = 10, n3 = n * 3;
  let kept;   // the last size's folds: { w, h, rest, P: where every point is at each moment }
  /** The sheet's points and how they fold, for a paper w by h. f(i): moment i, worked out when it is first asked for. */
  const folding = (w, h) => {
    if (kept?.w === w && kept.h === h) return kept;
    let seed = 41; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const p = new Float32Array(n3), v = new Float32Array(n3), rest = new Float32Array(n * 2), ball = min(62, 0.13 * max(w, h));
    // the sheet, its corners a little uneven inside, so no two folds are alike
    for (let j = 0, i = 0; j < B; j++) for (let a = 0; a < A; a++, i++) { const in_ = a && j && a < A - 1 && j < B - 1 ? 0.62 : 0; rest[i * 2] = (a / (A - 1) - 0.5 + (rnd() - 0.5) * in_ / A) * w; rest[i * 2 + 1] = (j / (B - 1) - 0.5 + (rnd() - 0.5) * in_ / B) * h; p[i * 3] = rest[i * 2]; p[i * 3 + 1] = rest[i * 2 + 1]; p[i * 3 + 2] = (rnd() - 0.5) * 3; }
    // which points hold each other (la, lb: where their numbers start), how far apart (len) and how stiffly (hold)
    const la = [], lb = [], long = [], stiff = [], link = (a, b, s) => { la.push(a * 3); lb.push(b * 3); long.push(hypot(rest[a * 2] - rest[b * 2], rest[a * 2 + 1] - rest[b * 2 + 1])); stiff.push(s); };
    for (let j = 0; j < B; j++) for (let a = 0; a < A; a++) {
      const i = j * A + a; if (a < A - 1) link(i, i + 1, 0.5); if (j < B - 1) link(i, i + A, 0.5); if (a < A - 2) link(i, i + 2, 0.09); if (j < B - 2) link(i, i + 2 * A, 0.09);
      if (a < A - 1 && j < B - 1) { link(i, i + A + 1, 0.4); link(i + 1, i + A, 0.4); }
    }
    const L = la.length, from = Uint16Array.from(la), to = Uint16Array.from(lb), len = Float64Array.from(long), hold = Float64Array.from(stiff);
    // dents that push the sheet out of its plane first, some towards the eye, some away: [point, push] in their own order
    const dents = Array.from({ length: 9 }, () => [(rnd() - 0.5) * w * 0.9, (rnd() - 0.5) * h * 0.9, (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd()), 30 + rnd() * 50]), push = [], first = new Uint16Array(n + 1), loose = new Float64Array(n);
    for (let i = 0; i < n; i++) { loose[i] = 0.93 + 0.14 * sin(i * 7.3); for (const [dx, dy, d, r] of dents) { const u = hypot(rest[i * 2] - dx, rest[i * 2 + 1] - dy) / r; if (u < 1) push.push(d * (1 - u) * 1.5); } first[i + 1] = push.length; }
    const far = hypot(w, h) / 2, P = [p.slice()];
    const step = (f, s) => {
      const t = ((f - 1) * STEPS + s + 1) / ((N - 1) * STEPS), e = t < 0.8 ? 1 - (1 - t / 0.8) ** 1.7 : 1, R = far + (ball - far) * e, spin = 0.005 * t, c = cos(spin), q = sin(spin), soft = t < 0.4;
      let cx = 0, cy = 0, cz = 0;
      for (let i = 0, o = 0; i < n; i++, o += 3) {
        let x = p[o] + v[o] * 0.72, y = p[o + 1] + v[o + 1] * 0.72, m = p[o + 2] + v[o + 2] * 0.72;
        if (soft) for (let d = first[i]; d < first[i + 1]; d++) m += push[d];
        const l = sqrt(x * x + y * y + m * m), lim = R * loose[i]; if (l > lim) { const g = lim / l; x *= g; y *= g; m *= g; }
        const x2 = x * c + m * q, m2 = m * c - x * q, y2 = y * c - m2 * q * 0.6, m3 = m2 * c + y * q * 0.6;
        v[o] = x2 - p[o]; v[o + 1] = y2 - p[o + 1]; v[o + 2] = m3 - p[o + 2]; p[o] = x2; p[o + 1] = y2; p[o + 2] = m3;
      }
      for (let i = 0; i < n3; i += 3) { cx += p[i]; cy += p[i + 1]; cz += p[i + 2]; }   // it stays in the hand's middle
      cx /= n; cy /= n; cz /= n; for (let i = 0; i < n3; i += 3) { p[i] -= cx; p[i + 1] -= cy; p[i + 2] -= cz; }
      for (let r = 0; r < 4; r++) for (let k = 0; k < L; k++) { const i = from[k], j = to[k], x = p[j] - p[i], y = p[j + 1] - p[i + 1], m = p[j + 2] - p[i + 2], l = sqrt(x * x + y * y + m * m) || 1, g = (l - len[k]) / l * hold[k] * 0.5, gx = x * g, gy = y * g, gm = m * g; p[i] += gx; p[i + 1] += gy; p[i + 2] += gm; p[j] -= gx; p[j + 1] -= gy; p[j + 2] -= gm; }
    };
    return kept = { w, h, rest, P, step, keep: () => P.push(p.slice()) };
  };
  // the triangles, the same for every paper: three corners each
  const tri = []; for (let j = 0; j < B - 1; j++) for (let a = 0; a < A - 1; a++) { const i = j * A + a; (a + j) % 2 ? tri.push(i, i + 1, i + A, i + 1, i + A + 1, i + A) : tri.push(i, i + 1, i + A + 1, i, i + A + 1, i + A); }
  const M = tri.length, T = M / 3, HALF = CELL / 2, BESIDE = [-1, 1, -CELL, CELL];

  /** Draws the ball's moments one after another, first of them the flat sheet, from the paper's pixels (tex, tw by th). Yields nothing between
      slices, and [pixels, zoom] when a moment is done; the pixels are used again for the next one. */
  const moments = function* (tex, tw, th, w, h, from = 0) {
    const paper = folding(w, h), { rest, P } = paper, k = CELL / max(w, h), z = new Float32Array(CELL * CELL), norm = new Float32Array(n3), face = new Float64Array(M);
    const own = new Uint16Array(CELL * CELL), d = new Uint8ClampedArray(CELL * CELL * 4), whole = new Uint32Array(d.buffer), deep = new Float32Array(T), order = new Uint16Array(T), nearer = (a, b) => deep[b] - deep[a];
    // where each point lies on the picture
    const U = new Float64Array(n), V = new Float64Array(n); for (let i = 0; i < n; i++) { U[i] = (rest[i * 2] / w + 0.5) * tw; V[i] = (rest[i * 2 + 1] / h + 0.5) * th; }
    let p, ext, zoom, flat;   // of the moment being drawn
    /** One triangle: every pixel of it that nothing nearer covers. */
    const facet = t => {
      const a = tri[t], b = tri[t + 1], c = tri[t + 2], X0 = p[a * 3] * zoom + HALF, Y0 = p[a * 3 + 1] * zoom + HALF, Z0 = p[a * 3 + 2], ux = p[b * 3] * zoom + HALF - X0, uy = p[b * 3 + 1] * zoom + HALF - Y0, uz = p[b * 3 + 2] - Z0, wx = p[c * 3] * zoom + HALF - X0, wy = p[c * 3 + 1] * zoom + HALF - Y0, wz = p[c * 3 + 2] - Z0;
      const area = ux * wy - uy * wx; if (abs(area) < 0.02) return; const front = area > 0, side = front ? 1 : -1;
      const lit = i => { const o = i * 3, x = side * (face[t] + norm[o] * 0.14), y = side * (face[t + 1] + norm[o + 1] * 0.14), m = side * (face[t + 2] + norm[o + 2] * 0.14), g = hypot(x, y, m) || 1; return Math.fround(0.5 + 0.62 * max(0, (-0.42 * x - 0.55 * y + 0.72 * m) / g) + 0.12 * p[o + 2] / ext); };
      const l0 = flat ? 1 : lit(a), l1 = flat ? 0 : lit(b) - l0, l2 = flat ? 0 : lit(c) - l0, u0 = U[a], v0 = V[a], u1 = (rest[b * 2] - rest[a * 2]) / w * tw, v1 = (rest[b * 2 + 1] - rest[a * 2 + 1]) / h * th, u2 = (rest[c * 2] - rest[a * 2]) / w * tw, v2 = (rest[c * 2 + 1] - rest[a * 2 + 1]) / h * th;
      const x1 = min(CELL - 1, X0 + max(0, ux, wx)), y1 = min(CELL - 1, Y0 + max(0, uy, wy)), left = max(0, floor(X0 + min(0, ux, wx)));
      // along a row q, r and q + r each go straight up or down: the row is walked only where all three can be inside
      const qx = wy / area, rx = -uy / area, sum = qx + rx, mx = uz * qx + wz * rx, umax = tw - 1, vmax = th - 1;
      for (let y = max(0, floor(Y0 + min(0, uy, wy))); y <= y1; y++) {
        const dy = y - Y0, q0 = -dy * wx / area, r0 = dy * ux / area, over = 1.02 - q0 - r0; let lo = left - X0, hi = x1 - X0;
        if (qx > 0) lo = max(lo, (-0.02 - q0) / qx); else if (qx < 0) hi = min(hi, (-0.02 - q0) / qx);
        if (rx > 0) lo = max(lo, (-0.02 - r0) / rx); else if (rx < 0) hi = min(hi, (-0.02 - r0) / rx);
        if (sum > 0) hi = min(hi, over / sum); else if (sum < 0) lo = max(lo, over / sum);
        const m0 = Z0 + uz * q0 + wz * r0 - mx * X0 + 0.001, last = min(x1, ceil(X0 + hi));
        for (let x = max(left, floor(X0 + lo)), at = y * CELL + x; x <= last; x++, at++) {
          if (m0 + mx * x < z[at]) continue;   // clearly behind
          const dx = x - X0, q = (dx * wy - dy * wx) / area, r = (dy * ux - dx * uy) / area; if (q < -0.02 || r < -0.02 || q + r > 1.02) continue;
          const m = Z0 + uz * q + wz * r; if (m < z[at] || (m === z[at] && t < own[at])) continue;
          const tv = v0 + v1 * q + v2 * r, tu = u0 + u1 * q + u2 * r, g = (((tv > 0 ? tv < vmax ? tv : vmax : 0) | 0) * tw + ((tu > 0 ? tu < umax ? tu : umax : 0) | 0)) * 4; if (tex[g + 3] < 128) continue;
          z[at] = m; own[at] = t; const l = l0 + l1 * q + l2 * r, o = at * 4, warm = l < 1 ? 1 - l : 0;   // shade on cream paper is warm, not grey
          d[o] = (front ? tex[g] : 247) * (l + warm * 0.16); d[o + 1] = (front ? tex[g + 1] : 242) * (l + warm * 0.07); d[o + 2] = (front ? tex[g + 2] : 230) * l; d[o + 3] = 255;
        }
      }
    };
    for (let f = 0; f < N; f++) {
      if (!P[f]) { for (let s = 0; s < STEPS; s++) { paper.step(f, s); if (s % 4 === 3) yield; } paper.keep(); }
      p = P[f]; flat = !f;
      // as large as it fits, so the ball is as sharp as the sheet
      ext = 1; for (let i = 0; i < n3; i += 3) ext = max(ext, abs(p[i]), abs(p[i + 1])); zoom = f ? min(CELL / 2 / (ext + 1), max(2.1, 3.2 * k)) : k; if (f < from) continue;
      d.fill(0); z.fill(-1e9);
      // each fold's light, softened a little by its neighbours', as thin paper lets light through
      norm.fill(0);
      for (let t = 0; t < M; t += 3) {
        const i = tri[t] * 3, j = tri[t + 1] * 3, l = tri[t + 2] * 3, ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2], wx = p[l] - p[i], wy = p[l + 1] - p[i + 1], wz = p[l + 2] - p[i + 2];
        let x = uy * wz - uz * wy, y = uz * wx - ux * wz, m = ux * wy - uy * wx; const g = hypot(x, y, m) || 1; face[t] = x /= g; face[t + 1] = y /= g; face[t + 2] = m /= g;
        norm[i] += x; norm[i + 1] += y; norm[i + 2] += m; norm[j] += x; norm[j + 1] += y; norm[j + 2] += m; norm[l] += x; norm[l + 1] += y; norm[l + 2] += m;
      }
      // the nearest folds first, so what lies behind them is passed over quickly
      for (let i = 0; i < T; i++) { deep[i] = p[tri[i * 3] * 3 + 2] + p[tri[i * 3 + 1] * 3 + 2] + p[tri[i * 3 + 2] * 3 + 2]; order[i] = i; } order.sort(nearer);
      for (let i = 0; i < T; i++) { facet(order[i] * 3); if (i % 240 === 239) yield; }
      // a soft edge
      if (f) for (let i = CELL, end = CELL * CELL - CELL; i < end; i++) if (!whole[i] && (whole[i - 1] || whole[i + 1] || whole[i - CELL] || whole[i + CELL])) {
        let near = 0, o = 0; for (let g = 0; g < 4; g++) { const e = i + BESIDE[g]; if (d[e * 4 + 3] === 255) { near++; o = e; } }
        if (near) { d[i * 4] = d[o * 4]; d[i * 4 + 1] = d[o * 4 + 1]; d[i * 4 + 2] = d[o * 4 + 2]; d[i * 4 + 3] = near * 55; }
      }
      yield [d, zoom];
    }
  };

  // The same file is its own helper: on a second thread there is no page, and it only draws the moments it is asked for.
  if (!self.document) { onmessage = ({ data: [id, ...of] }) => { for (const s of moments(...of, 1)) if (s) { const d = s[0].slice(); postMessage([id, d, s[1]], [d.buffer]); } }; return; }
  const here = document.currentScript?.src, asked = new Map(); let helper, bye, ids = 0;
  /** Has the helper draw the rest: each(pixels, zoom) for every moment after the first, lost() if there is no helper. */
  const far = (of, each, lost) => {
    const fail = () => { const all = [...asked.values()]; asked.clear(); helper = null; for (const a of all) a[1](); };
    try {
      if (!helper) { if (!here) return lost(); helper = new Worker(here); helper.onerror = fail; helper.onmessage = ({ data: [id, d, zoom] }) => asked.get(id)?.[0](d, zoom); }
      const id = ids++; let left = N - 1; asked.set(id, [(d, zoom) => { if (!--left) { asked.delete(id); if (!asked.size) bye = setTimeout(() => { helper?.terminate(); helper = null; }, 6e4); } each(d, zoom); }, lost]); clearTimeout(bye); helper.postMessage([id, ...of]);
    } catch { fail(); lost(); }
  };

  window.SiteCrumple = function* (picture, w, h) {
    const k = CELL / max(w, h), src = document.createElement('canvas'); src.width = ceil(w * k); src.height = ceil(h * k); const sx = src.getContext('2d', { willReadFrequently: true }); sx.drawImage(picture, 0, 0, src.width, src.height);
    const of = [sx.getImageData(0, 0, src.width, src.height).data, src.width, src.height, w, h]; src.width = 0;
    const strip = document.createElement('canvas'), out = strip.getContext('2d'); strip.width = CELL * N; strip.height = CELL;
    const all = { strip, cell: CELL, frames: [], n: 0, of, add: (d, zoom) => { all.frames.push(zoom); const im = out.createImageData(CELL, CELL); im.data.set(d); out.putImageData(im, all.n++ * CELL, 0); } }; yield all;
    for (const s of moments(...of)) { if (s) all.add(...s); yield s && all; }
    return all;
  };

  const SPIN = 30, still = matchMedia('(prefers-reduced-motion: reduce)'), px = v => `${v.toFixed(1)}px`;
  /** Runs step() a little at a time while the page is idle, for as long as it says there is more. Safari has no such moment to offer: a short pause there. */
  const idle = step => { const next = self.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 2e3 }) : f => setTimeout(f, 12), go = () => { let more; try { more = step(); } catch { /* left out: it is worked out at the tap then */ } if (more) next(go); }; next(go); };
  let styled; const dress = () => { if (!styled) styled = document.body.appendChild(Object.assign(document.createElement('style'), { textContent: '.rp-clip{position:absolute;inset:0;z-index:1;overflow:hidden}.rp-ball{position:absolute;width:0;height:0}.rp-hand{position:absolute;width:0;height:0}.rp-eye{position:absolute;left:-128px;top:-128px;width:256px;height:256px;overflow:hidden}.rp-eye canvas{position:absolute;left:0;top:0;max-width:none}.rp-cast{position:absolute;left:-58px;top:34px;width:116px;height:34px;border-radius:50%;background:radial-gradient(closest-side,rgb(var(--g-base)/.75),rgb(var(--g-base)/0))}.rp-bin{position:absolute;width:96px;height:128px;transform-origin:50% 92%}.rp-bin+.rp-ball~.rp-bin{z-index:2}.rp-bin canvas{position:absolute;left:0;top:0;width:96px;height:128px;transform-origin:var(--hinge) 40px}.rp-bin .rp-wheel{width:19px;height:19px;top:100px;transform-origin:50%}.rp-broom{position:absolute;width:72px;height:200px;transform-origin:50% 98%;z-index:3}.rp-bin .rp-puff{width:40px;height:40px;top:88px;transform-origin:50% 80%;opacity:0}' })); };

  // ---- the bin: 96 by 128, its mouth's middle at 48, 40 and its foot at 118 --------------------------------------------------------------
  const MOUTH = 79, CHASE = 900;   // the mouth is this far over the floor; from the bin's first move to the ball's landing (ms)
  let painted;
  /** The café's two colours. */
  const tints = () => { const css = getComputedStyle(document.documentElement); return [['--primary', '#444'], ['--accent', '#c9a45c']].map(([n, or]) => css.getPropertyValue(n).trim() || or); };
  const copy = (p, cls = '') => { const c = document.createElement('canvas'); c.className = cls; c.width = p.width; c.height = p.height; c.getContext('2d').drawImage(p, 0, 0); return c; }, free = c => { c.width = c.height = 0; };
  /** One film for an element: [ms, transform (or more), easing] from its start. */
  const film = (e, list) => { const all = list.at(-1)[0]; return e.animate(list.map(([t, v, easing = 'linear']) => ({ offset: t / all, easing, ...(v.at ? { transform: v } : v) })), { duration: all, fill: 'both' }); };
  /** Its three pictures, painted once for the page: what is behind the ball (the dark inside), what is before it (the body with the café's mark), the lid, a wheel and a puff of dust. */
  const paint = logo => {
    if (painted) return painted; const [base, brass] = tints(), Z = 3;
    const leaf = (f, w = 96, h = 128) => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w * Z; c.height = h * Z; x.scale(Z, Z); f(x); return c; };
    const across = (x, a, b, list) => { const g = x.createLinearGradient(a, 0, b, 0); list.forEach(([at, v]) => g.addColorStop(at, v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`)); return g; };
    const ROUND = [[0, -0.5], [0.13, -0.16], [0.3, 0.3], [0.42, 0.06], [0.7, -0.14], [0.93, -0.5], [1, -0.36]], fill = (x, shape, colour, a, b, light = ROUND) => { x.beginPath(); shape(); x.fillStyle = colour; x.fill(); x.fillStyle = across(x, a, b, light); x.fill(); };
    const ring = (x, y, rx, ry, deep) => { fill(x, () => { x.ellipse(48, y, rx, ry, 0, 0, PI); x.ellipse(48, y + deep, rx - deep * 0.08, ry, 0, PI, 0, true); x.closePath(); }, brass, 48 - rx, 48 + rx); };
    return painted = [
      leaf(x => {
        const g = x.createRadialGradient(48, 118, 4, 48, 118, 40); g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.save(); x.translate(0, 100); x.scale(1, 0.155); x.fillStyle = g; x.fillRect(0, 60, 96, 120); x.restore();
        x.beginPath(); x.ellipse(48, 40, 34, 9, 0, 0, 7); x.fillStyle = base; x.fill(); const d = x.createLinearGradient(0, 31, 0, 49); d.addColorStop(0, 'rgba(0,0,0,.62)'); d.addColorStop(1, 'rgba(0,0,0,.86)'); x.fillStyle = d; x.fill();
        x.lineWidth = 2.4; x.strokeStyle = brass; x.beginPath(); x.ellipse(48, 40, 33.6, 8.8, 0, PI, 0); x.stroke(); x.strokeStyle = 'rgba(0,0,0,.28)'; x.stroke();
      }),
      leaf(x => {
        const body = () => { x.moveTo(14, 40); x.ellipse(48, 40, 34, 9, 0, PI, 0, true); x.lineTo(75, 103); x.ellipse(48, 103, 27, 7, 0, 0, PI); x.closePath(); };
        fill(x, body, base, 14, 82); x.save(); x.beginPath(); body(); x.clip();
        // pressed ribs, closer together towards the sides as on anything round
        for (let i = -5; i <= 5; i++) { const s = sin(i * PI / 12), c = cos(i * PI / 12); x.lineWidth = 1.1; for (const [o, v] of [[0, 'rgba(0,0,0,.26)'], [1, 'rgba(255,255,255,.13)']]) { x.strokeStyle = v; x.beginPath(); x.moveTo(48 + s * 34 + o, 48 + c * 9); x.lineTo(48 + s * 27 + o, 103 + c * 7); x.stroke(); } }
        const low = x.createLinearGradient(0, 78, 0, 111); low.addColorStop(0, 'rgba(0,0,0,0)'); low.addColorStop(1, 'rgba(0,0,0,.34)'); x.fillStyle = low; x.fillRect(0, 78, 96, 40); x.restore();
        ring(x, 96, 27.8, 7, 5); ring(x, 39.6, 35, 9.2, 5);
        // the café's own mark, as on its receipt
        const y = 73, r = 13.5; x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = 9; x.shadowOffsetY = 3; x.beginPath(); x.arc(48, y, r + 2, 0, 7); x.fillStyle = brass; x.fill(); x.shadowColor = 'transparent'; x.save(); x.beginPath(); x.arc(48, y, r, 0, 7); x.fillStyle = base; x.fill(); x.clip();
        const w = logo?.naturalWidth, h = logo?.naturalHeight, m = min(w, h); if (m) x.drawImage(logo, (w - m) / 2, (h - m) / 2, m, m, 48 - r, y - r, r * 2, r * 2); x.restore();
        x.beginPath(); x.arc(48, y, r + 2, 0, 7); x.fillStyle = across(x, 32, 64, [[0, -0.22], [0.35, 0.12], [1, -0.26]]); x.fill();
      }),
      leaf(x => {
        x.beginPath(); x.arc(48, 17.5, 5, 0, 7); x.fillStyle = brass; x.fill(); const k = x.createRadialGradient(46, 15, 0.5, 48, 17.5, 5.5); k.addColorStop(0, 'rgba(255,255,255,.75)'); k.addColorStop(0.5, 'rgba(255,255,255,0)'); k.addColorStop(1, 'rgba(0,0,0,.45)'); x.fillStyle = k; x.fill();
        const dome = () => { x.moveTo(12.6, 39); x.bezierCurveTo(15, 25, 33, 21, 48, 21); x.bezierCurveTo(63, 21, 81, 25, 83.4, 39); x.ellipse(48, 39, 35.4, 9.6, 0, 0, PI); };
        fill(x, dome, base, 12, 84); const top = x.createLinearGradient(0, 20, 0, 46); top.addColorStop(0, 'rgba(255,255,255,.2)'); top.addColorStop(1, 'rgba(0,0,0,.2)'); x.fillStyle = top; x.beginPath(); dome(); x.fill(); ring(x, 38.4, 35.6, 9.4, 3.4);
      }),
      leaf(x => {
        const disc = (r, f) => { x.beginPath(); x.arc(8, 8, r, 0, 7); x.fillStyle = f; x.fill(); }; disc(7.8, '#17130f'); disc(5, brass); x.strokeStyle = '#17130f'; x.lineWidth = 1.5; for (let i = 0; i < 3; i++) { const a = i * PI / 3; x.beginPath(); x.moveTo(8 - cos(a) * 5, 8 - sin(a) * 5); x.lineTo(8 + cos(a) * 5, 8 + sin(a) * 5); x.stroke(); } disc(1.7, brass);
      }, 16, 16),
      leaf(x => { for (const [a, b, r] of [[12, 27, 11], [24, 24, 13], [30, 31, 8]]) { const g = x.createRadialGradient(a, b, 1, a, b, r); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.5, 'rgba(176,160,138,.6)'); g.addColorStop(1, 'rgba(176,160,138,0)'); x.fillStyle = g; x.fillRect(0, 0, 40, 40); } }, 40, 40),
    ];
  };
  /** One bin on the layer over, its mouth at x, y where it takes the ball; edge: the side it comes from, -1 left. take(at): it is in at that many ms from now,
      chases, catches and drives off. miss(at): the same, but the ball lands beside it. give(): it hurries in, lets the ball out and leaves. off(): it leaves at once. From wherever it is just then.
      .then(): called when it is gone. */
  const bin = (over, ball, x, y, edge, logo) => {
    const [behind, body, top, round, dust] = paint(logo);
    const back = document.createElement('div'), front = back.cloneNode(), lid = copy(top), wheels = [copy(round, 'rp-wheel'), copy(round, 'rp-wheel')], puff = copy(dust, 'rp-puff'), boxes = [back, front];
    for (const e of boxes) { e.className = 'rp-bin'; e.style.cssText = `left:${px(x - 48)};top:${px(y - 40)};--hinge:${edge < 0 ? 14 : 82}px`; } wheels.forEach((w, i) => { w.style.left = `${23 + i * 31}px`; }); puff.style.left = `${edge < 0 ? 58 : -2}px`;
    back.append(copy(behind)); front.append(puff, ...wheels, copy(body), lid); ball.before(back); ball.after(front);
    let films = [], gone; const wide = `rotate(${edge * 104}deg)`, half = `rotate(${edge * 78}deg)`, at = e => films.length && getComputedStyle(e).transform;
    // way: [ms, how far in from its place (px), lean towards the middle (deg), easing, wider, lower, wheels' own turns]
    const drive = (all, way, lids, dusty) => {
      const now = at(front), tilt = at(lid) || 'none', steps = way.map(([t, far, lean = 0, easing, w = 1, h = 1]) => [t, `translateX(${far * -edge}px) rotate(${lean * -edge}deg) scale(${w},${h})`, easing]); if (now) steps[0][1] = now;
      const old = films; films = [...boxes.map(e => film(e, steps)), film(lid, [[0, tilt], ...lids]), ...wheels.map(e => film(e, way.map(([t, far, , easing, , , spin = 0]) => [t, `rotate(${Math.round((far * 7.2 + spin * 360) * -edge)}deg)`, easing])))];
      if (dusty) films.push(film(puff, [[0, { opacity: 0, transform: 'scale(.3)' }], [dusty, { opacity: 0, transform: 'scale(.3)' }, 'ease-out'], [dusty + 110, { opacity: 0.9, transform: `translateX(${edge * -8}px) scale(.8)` }], [min(dusty + 380, all), { opacity: 0, transform: `translateX(${edge * -26}px) scale(1.5)` }], [all, { opacity: 0, transform: 'scale(1)' }]]));
      old.forEach(f => f.cancel()); films[0].onfinish = drop;
    };
    const drop = () => { if (gone) return; gone = 1; for (const e of boxes) { [...e.children].forEach(free); e.remove(); } me.then?.(); };
    const RUSH = 'cubic-bezier(.2,.8,.4,1)', DART = 'cubic-bezier(.5,0,.3,1)', GO = 'cubic-bezier(.7,0,1,.7)';
    const chase = s => [[0, -170, 0], [s, -170, -8, RUSH], [s + 220, 52, 8, 'ease-out'], [s + 280, 54, -2, DART], [s + 450, -40, -9, 'ease-out'], [s + 510, -42, 2, DART], [s + 670, 38, 9, 'ease-out'], [s + 725, 40, -2, DART]], flap = s => [[s + 120, 'none', RUSH], [s + 270, wide], [s + 450, half], [s + 670, wide], [s + 760, half]];
    const me = {
      // too late: it stands beside the ball, leans for it twice, sighs and goes home
      miss: s => { const L = s + CHASE, M = 'ease-in-out'; drive(L + 1850, [...chase(s), [L - 30, -14, -11, 'ease-out'], [L + 60, -14, 5, 'ease-out', 0.97, 1.04], [L + 150, -14, 0], [L + 280, -14, 0, M], [L + 480, -9, 25, M], [L + 560, -9, 21, M], [L + 720, -14, -2, M], [L + 800, -14, 0, M], [L + 980, -5, 31, M], [L + 1050, -5, 26, M], [L + 1120, -4, 32, M], [L + 1280, -14, 0, M], [L + 1390, -14, 0, M, 1.06, 0.9], [L + 1510, -14, -3, GO, 1, 1], [L + 1850, -200, 9]],
        [...flap(s), [L - 60, wide], [L + 60, half, M], [L + 280, half], [L + 480, wide, M], [L + 720, half], [L + 980, wide, M], [L + 1280, half, 'ease-in'], [L + 1410, 'none'], [L + 1850, 'none']]); },
      take: s => { const L = s + CHASE; drive(L + 650,
        [...chase(s), [L - 25, 0, -8, 'ease-out'], [L + 45, 0, 0, 'ease-out', 1.07, 0.91], [L + 130, 0, 0, 'ease-in-out', 0.97, 1.03], [L + 190, 0, 3, 'linear', 1.02, 0.97, 0],
          [L + 240, 1.5, 4, 'linear', 1.02, 0.96, -0.5], [L + 290, 0, 3, 'linear', 1.02, 0.97, -1.2], [L + 340, 1.5, 5, 'linear', 1.02, 0.96, -2], [L + 400, 0, 5, GO, 1.02, 0.96, -3], [L + 650, -190, 13, 'linear', 1, 1, -4.4]],
        [...flap(s), [L - 60, wide], [L + 40, wide, 'ease-in'], [L + 140, 'none'], [L + 650, 'none']], L + 200); },
      give: () => drive(1040, [[0, -170, -8, RUSH], [190, 10, 7, 'ease-out'], [250, 0, 0, 'ease-out', 1.05, 0.94], [340, 0, 0, 'ease-in-out', 0.97, 1.04], [430, 0], [690, 0, 0, 'linear', 1.02, 0.97], [800, 0, 5, GO, 1.02, 0.96, -1.3], [1040, -190, 13, 'linear', 1, 1, -2.6]],
        [[70, 'none', RUSH], [220, wide], [560, wide, 'ease-in'], [680, 'none'], [1040, 'none']], 700),
      off: () => { if (!gone) films.length ? drive(300, [[0, 0, 0, GO], [300, -190, 12, 'linear', 1, 1, -1]], [[150, 'none'], [300, 'none']]) : drop(); },
      get gone() { return gone; },
    };
    return me;
  };
  let straw;
  /** The broom's picture: a turned handle, the café's colour where it holds the straw. */
  const sweeper = () => {
    if (straw) return straw; const [base, brass] = tints(), c = straw = document.createElement('canvas'), x = c.getContext('2d'); c.width = 216; c.height = 600; x.scale(3, 3);
    const shade = (a, b, l) => { const g = x.createLinearGradient(a, 0, b, 0); g.addColorStop(0, `rgba(0,0,0,${l})`); g.addColorStop(0.35, 'rgba(255,255,255,.28)'); g.addColorStop(1, `rgba(0,0,0,${l * 1.2})`); return g; }, part = (colour, a, b, l, shape) => { x.beginPath(); shape(); x.fillStyle = colour; x.fill(); x.fillStyle = shade(a, b, l); x.fill(); };
    // canvas has no roundRect before iOS 16
    const slab = (a, b, w, h, r) => { for (let i = 0; i < 4; i++) x.arc(i % 3 ? a + w - r : a + r, i < 2 ? b + r : b + h - r, r, (i / 2 + 1) * PI, (i / 2 + 1.5) * PI); x.closePath(); };
    // the straw first, each stem its own shade
    for (let i = 0; i < 46; i++) { const u = i / 45 - 0.5, w = sin(i * 12.9) * 0.5; x.beginPath(); x.moveTo(36 + u * 34, 142); x.quadraticCurveTo(36 + u * 46, 168, 36 + u * 60 + w * 3, 194 + w * 5 - abs(u) * 5); x.lineWidth = 2.2; x.strokeStyle = ['#c99b4e', '#e2bd72', '#b98a40', '#d8ae60'][i % 4]; x.stroke(); }
    const dim = x.createLinearGradient(0, 142, 0, 198); dim.addColorStop(0, 'rgba(60,30,5,.4)'); dim.addColorStop(0.35, 'rgba(60,30,5,0)'); dim.addColorStop(1, 'rgba(60,30,5,.2)'); x.globalCompositeOperation = 'source-atop'; x.fillStyle = dim; x.fillRect(0, 138, 72, 62); x.globalCompositeOperation = 'source-over';
    x.strokeStyle = base; x.lineWidth = 1.8; for (const y of [156, 162]) { x.beginPath(); x.moveTo(36 - 20.5 - (y - 156) * 0.35, y); x.quadraticCurveTo(36, y + 4, 36 + 20.5 + (y - 156) * 0.35, y); x.stroke(); }
    part('#a9743a', 32.5, 39.5, 0.34, () => slab(32.6, 6, 6.8, 118, 3.4)); part(brass, 32, 40, 0.3, () => slab(32, 3, 8, 9, 4));
    part(base, 16, 56, 0.4, () => { x.moveTo(31, 118); x.lineTo(41, 118); x.quadraticCurveTo(44, 130, 54, 145); x.quadraticCurveTo(36, 150, 18, 145); x.quadraticCurveTo(28, 130, 31, 118); }); part(brass, 30, 42, 0.3, () => slab(30, 114, 12, 6, 3));
    return c;
  };
  /** A broom whose straw stands at x, floor, where the ball lies; edge as for the bin. sweep(at): in over the ball, two strokes, and out with it.
      bring(): it pushes the ball back in. off() and .then() as the bin's. */
  const broom = (over, x, floor, edge) => {
    const c = copy(sweeper(), 'rp-broom'); c.style.left = px(x - 36); c.style.top = px(floor - 198); over.append(c); let run, gone;
    // way: [ms, how far in from the ball (px), up (px), lean towards the middle (deg), easing]
    const play = way => { const now = run && getComputedStyle(c).transform, old = run, list = way.map(([t, far, up, lean, easing]) => [t, `translate(${far * -edge}px,${-up}px) rotate(${lean * -edge}deg)`, easing]); if (now) list[0][1] = now; run = film(c, list); old?.cancel(); run.onfinish = drop; };
    const drop = () => { if (gone) return; gone = 1; c.remove(); free(c); me.then?.(); };
    const me = {
      sweep: b => play([[0, -250, 70, 20], [b, -250, 70, 20, 'cubic-bezier(.2,.7,.4,1)'], [b + 230, 60, 74, -12, 'ease-in'], [b + 310, 60, 0, -15], [b + 350, 60, 0, -15, 'cubic-bezier(.4,0,.4,1)'], [b + 530, 14, 0, 17, 'ease-out'], [b + 630, 22, 16, -6, 'ease-in'], [b + 710, 20, 0, -13, 'cubic-bezier(.5,0,.8,.7)'], [b + 950, -250, 0, 24]]),
      bring: () => play([[0, -330, 0, -16, 'cubic-bezier(.2,.7,.4,1)'], [300, -56, 0, 14, 'ease-in'], [560, -330, 20, -4]]),
      off: () => { if (!gone) run ? play([[0, 0, 0, 0, 'ease-in'], [240, -330, 40, 10]]) : drop(); },
      get gone() { return gone; },
    };
    return me;
  };
  /**
   * A paper that can be crumpled: the pager's, and the order receipt's when it closes. sheet: its element; draw(): a canvas with the paper as it stands,
   * as large as the paper in px; hide(on): puts the element itself out of sight, or back. Returns
   * ahead(as, done): works the ball out while the page is idle; again only when as (whatever names how the paper looks) is a new one: true if it is there already;
   * crumple(over, { x, y, floor }, then, end): at once, on the layer over, around that point; then() when what is behind may move (0.45 s; never over
   * 0.9 s). floor: how far down that layer the bin may stand; without it there is no bin. end(): all of it is over and the bin is gone (1.9 s, or 3.9 s when it misses); not when it is taken back;
   * undo({ x, y }, end): the bin gives the ball back and it opens into the paper again, there; end(): over, and the bin is gone; drop(): gives its memory back, when the paper is gone for good.
   * logo(): the café's mark for the bin, an img that has loaded, if there is one.
   */
  window.SiteBall = ({ sheet, draw, hide, logo }) => {
    const side = document.documentElement.dir === 'rtl' ? 1 : -1, el = (cls, to) => { const e = document.createElement('div'); e.className = cls; to.append(e); return e; };
    let ready, made, job, away, wait, clear, hush, gone, can, brush, miss, ending;
    // go(ms) does a little of the work and says whether it is done; ball grows as it goes
    const work = as => {
      const flat = draw(), g = window.SiteCrumple(flat, flat.width, flat.height), w = { as }, end = () => { flat.width = flat.height = 0; const old = ready; ready = w.ball; made = as; if (job === w) job = null; if (old && old !== ready) old.strip.width = old.strip.height = 0; return true; };
      w.go = ms => {
        if (w.far) return w.ball.n === N;   // the helper is on it
        const until = performance.now() + ms;
        do {
          let s; try { s = g.next(); if (s.done && !w.ball) throw 0; } catch (e) { made = as; if (job === w) job = null; throw e; } w.ball = s.value || w.ball; if (s.done) return end();
          if (w.ball?.n === 1 && w.far !== 0) { w.far = 1; far(w.ball.of, (d, zoom) => { if (gone) return; w.ball.add(d, zoom); if (w.ball.n === N) { end(); w.done?.(); } }, () => { w.far = 0; if (!gone && w.done) idle(() => { if (w.go(6)) { w.done(); return 0; } return 1; }); }); if (w.far) return false; }
        } while (performance.now() < until); return false;
      };
      return w;
    };
    // what undo's caller waits for: once the bin or the broom is gone
    const finish = () => { const f = ending, last = [brush, can].find(t => t && !t.gone); ending = 0; if (f) last ? last.then = f : f(); }, leave = () => { can?.off(); brush?.off(); };
    // how it will end, settled ahead: SiteBall.miss says so on the page that shows both
    const fate = () => miss ??= window.SiteBall.miss ?? (() => { try { return Boolean(localStorage.getItem('nextap:bin')) && Math.random() < 1 / 3; } catch { return false; } })();
    return {
      ahead: (as, done) => {
        if (made === as) return true; if (still.matches || gone || away || job?.on) return; if (job?.as !== as) job = work(as); const mine = job; job.on = 1; window.SitePaperSound?.();
        idle(() => { if (mine !== job || gone || away) return (mine.on = 0); if (!painted) { paint(logo?.()); return 1; } if (fate() && !straw) { sweeper(); return 1; } if (mine.go(6)) { done?.(); return 0; } if (mine.far) { mine.done = done; return 0; } return 1; });
      },
      crumple: (over, at, then, end) => {
        const soon = ms => { wait = setTimeout(then, ms); }; clear?.(); clear = null; clearTimeout(wait); dress(); finish(); leave(); can = brush = null;
        if (still.matches) { hide(1); away = () => hide(0); then(); return end?.(); }
        hush = window.SitePaperSound?.('crumple');
        const flat = () => { const a = sheet.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(.16) rotate(-24deg)', opacity: 0 }], { duration: 300, easing: 'ease-in', fill: 'forwards' }); away = () => a.cancel(); soon(280); if (end) a.onfinish = end; };
        // tapped before the ball was ready: it is worked out now, and each of its moments shows as soon as it is drawn
        let r = ready, live; if (!r) { try { live = job ||= work(''); while (!live.ball?.n) live.go(4); r = live.ball; } catch { job = null; return flat(); } }
        const ms = N * SPIN, C = r.cell, clip = el('rp-clip', over), ball = el('rp-ball', clip), cast = el('rp-cast', ball), eye = el('rp-eye', el('rp-hand', ball)); eye.append(r.strip); ball.style.left = px(at.x); ball.style.top = px(at.y);
        for (const a of r.strip.getAnimations?.() || []) a.cancel();   // what is left of its last time
        const step = f => Array.from({ length: N + 1 }, (_, i) => ({ transform: f(min(i, N - 1)), easing: 'step-end' })), size = i => `scale(${(1 / r.frames[i]).toFixed(4)})`, slide = i => `translateX(${-i * C}px)`, o = back => ({ duration: ms * (back ? 0.62 : 1), direction: back ? 'reverse' : 'normal', fill: 'both' });
        // at: how far it had got, 0 to 1, when it is played back from the middle
        const run = (back, at = 1) => { const all = [eye.animate(step(size), o(back)), cast.animate([{ opacity: 0, transform: 'scale(3)' }, { opacity: 0.5, transform: 'none' }], o(back)), r.strip.animate(step(slide), o(back))]; if (at < 1) for (const a of all) a.currentTime = ms * 0.62 * (1 - at); return all[2]; };
        // the bin stands clear of the button, near the side the ball flies to; a long receipt is gathered up to where the eye is
        const has = at.floor > 0, W = over.clientWidth || innerWidth, mx = (side > 0 ? 92 : W - 92) - at.x, my = at.floor - MOUTH - at.y, lift = min(0, (has ? min(290, at.floor - MOUTH - 130) : 290) - at.y);
        if (has) clip.style.bottom = px(over.clientHeight - at.floor - 8);   // a long receipt goes on under the button, as it does on the page
        const began = performance.now(); let toss, land = 1 / 0, thud; if (has) { can = bin(over, clip, at.x + mx, at.y + my, -side, logo?.()); can.then = end; }
        // the ball on the ground beside the bin, gx and gy; far: how much nearer the middle, up: over the ground
        const lost = has && fate(), gx = mx + side * 62, gy = my + 50, lies = (far, up = 0) => `translate(${px(gx + side * far)},${px(gy - up)}) rotate(${Math.round(far * 2.3 * side - 256 * side)}deg) scale(.46)`; let shade, swept = 1 / 0;
        miss = undefined; if (has) try { localStorage.setItem('nextap:bin', 1); } catch { /* it catches every time then */ }
        const fly = held => {
          const start = max(0, held - 120), L = has ? start + CHASE : held + 520, B = L + 1650, all = lost ? B + 930 : has ? L + 60 : L, high = has ? max(66 - at.y, lift - 150) : lift - 40, up = { transform: `translateY(${lift}px)`, opacity: 1 }, top = held + (L - held) * (has ? 0.42 : 0.36);
          const on = (t, transform, opacity = 1, easing = 'linear') => ({ offset: t / all, transform, opacity, easing });
          toss = ball.animate([{ transform: held ? 'none' : up.transform, opacity: 1, easing: 'ease-in-out' }, ...(held ? [{ ...up, offset: held / all, easing: 'cubic-bezier(.2,.7,.5,1)' }] : []), on(top, `translate(${has ? px((lost ? gx : mx) * 0.55) : `${-24 * side}px`},${high}px) rotate(${-46 * side}deg) scale(1)`, 1, `cubic-bezier(.5,0,${has ? '.8,.6' : '.9,.5'})`),
            ...(lost ? [on(L, lies(-14), 1, 'ease-out'), on(L + 110, lies(-8, 27), 1, 'ease-in'), on(L + 220, lies(-3), 1, 'ease-out'), on(L + 285, lies(-1, 8), 1, 'ease-in'), on(L + 350, lies(0)), on(B + 385, lies(0), 1, 'ease-out'), on(B + 560, lies(-42)), on(B + 745, lies(-42), 1, 'ease-in'), on(B + 929, lies(-230)), on(all, lies(-230), 0)]
              : has ? [on(L - 20, `translate(${px(mx)},${px(my - 8)}) rotate(${-240 * side}deg) scale(.5)`), on(all - 0.1, `translate(${px(mx)},${px(my + 42)}) rotate(${-256 * side}deg) scale(.46)`), on(all, `translate(${px(mx)},${px(my + 42)}) rotate(${-256 * side}deg) scale(.46)`, 0)] : [on(all, `translate(${-150 * side}px,${lift + 330}px) rotate(${-280 * side}deg) scale(.7)`, 0)])], { duration: all, fill: 'both' });
          cast.animate([{ opacity: 0.5 }, { opacity: 0 }], { duration: 160, delay: held, fill: 'forwards' });   // its shadow stays behind on the page
          land = performance.now() + L; if (has) {
            const say = (name, t) => window.SitePaperSound?.(name, t / 1e3), heard = [hush, ...(lost ? [say('drop', L), say('sweep', B + 350)] : [say('bin', L), say('skid', L + 190)])];
            if (lost) {
              can.miss(start); can.then = null; brush = broom(over, at.x + gx, at.floor, -side); brush.sweep(B); brush.then = end; swept = land + B - L + 900;
              const slip = far => `translateX(${side * far}px) scale(.52)`; shade = el('rp-cast', over); shade.style.cssText = `left:${px(at.x + gx - 58)};top:${px(at.floor - 21)};z-index:0`; clip.before(shade); shade.animate([on(0, slip(-14), 0), on(L - 160, slip(-14), 0), on(L, slip(-14), 0.6), on(L + 350, slip(0), 0.6), on(B + 385, slip(0), 0.6, 'ease-out'), on(B + 560, slip(-42), 0.6), on(B + 745, slip(-42), 0.6, 'ease-in'), on(all, slip(-230), 0.6)], { duration: all, fill: 'both' });
            } else can.take(start);
            hush = () => heard.forEach(f => f?.());
          } else toss.onfinish = () => { if (away === back) end?.(); };
        };
        const back = to => {
          for (const t of [can, brush]) if (t) t.then = null; shade?.remove();
          const t = performance.now(), outside = lost && t >= swept, inside = has && !lost && t >= land, now = inside || outside || (!has && t > began + ms) ? 0 : getComputedStyle(ball).transform, got = min(1, (t - began) / ms); toss?.cancel(); ball.getAnimations?.().forEach(a => a.cancel());
          if (r.n < N) { clip.remove(); leave(); hide(0); sheet.animate([{ opacity: 0 }, { opacity: 1 }], 420); return finish(); }
          eye.style.transform = r.strip.style.transform = ''; ball.style.left = px(to.x); ball.style.top = px(to.y); const own = clear = () => { clip.remove(); clear = null; };
          // the ball stands where the eye is, as when it was gathered, and opens as it goes down to the paper's own place: a long one has its middle far below
          const eyeY = max(150, min(290, to.y)) - to.y, home = `translate(0,${px(eyeY)})`;
          const unfold = (part, where) => { if (clear !== own) return; if (has) clip.style.bottom = px(over.clientHeight - at.floor + 40); const a = run(1, part); ball.animate([{ transform: where || home, easing: 'ease-in-out' }, { transform: 'none' }], { duration: ms * 0.62 * (part || 1), fill: 'both' }); a.onfinish = () => { if (clear === own) { clear(); hide(0); finish(); } }; };
          // still at its last moment, a ball, on its way back: out of the bin, or from where it is in the air
          const rest = () => { eye.style.transform = size(N - 1); r.strip.style.transform = slide(N - 1); }, dx = at.x - to.x, dy = at.y - to.y, from = `translate(${px(dx)},${px(dy)})`;
          if (inside) {
            if (can.gone) can = bin(over, clip, at.x + mx, at.y + my, -side, logo?.()); can.then = null; can.give(); rest(); const X = dx + mx, Y = dy + my;
            ball.animate([{ transform: `translate(${px(X)},${px(Y + 42)}) scale(.46)`, opacity: 0 }, { transform: `translate(${px(X)},${px(Y + 42)}) scale(.46)`, opacity: 1, offset: 0.4, easing: 'cubic-bezier(.2,.7,.5,1)' }, { transform: `translate(${px(X * 0.62)},${px(max(62 - to.y, min(Y, eyeY) - 60))}) rotate(${150 * side}deg) scale(.8)`, opacity: 1, offset: 0.72, easing: 'cubic-bezier(.45,0,.6,1)' }, { transform: `translate(0,${px(eyeY)}) rotate(${360 * side}deg) scale(1)`, opacity: 1 }], { duration: 560, fill: 'both' }).onfinish = () => unfold();
          } else if (outside) {
            // the broom pushes it in again, and it hops up from there
            leave(); brush = broom(over, at.x + gx, at.floor, -side); brush.bring(); rest();
            ball.animate([{ transform: `${from} ${lies(-250)}`, easing: 'cubic-bezier(.2,.7,.4,1)' }, { transform: `${from} ${lies(0)}`, offset: 0.52, easing: 'cubic-bezier(.3,.1,.3,1)' }, { transform: `translate(0,${px(eyeY)}) translate(0,0) rotate(0) scale(1)` }], { duration: 560, fill: 'both' }).onfinish = () => unfold();
          } else {
            leave(); const here = now && `${from} ${now === 'none' ? '' : now}`; if (got < 1 || !now) return unfold(got, here);   // still being crumpled: it opens again from there
            rest(); ball.animate([{ transform: here, easing: 'cubic-bezier(.3,.1,.3,1)' }, { transform: home }], { duration: 260, fill: 'both' }).onfinish = () => unfold();
          }
        };
        away = back; hide(1); clear = () => { clip.remove(); shade?.remove(); clear = null; };
        if (!live) { run(0); fly(ms); return soon(ms - 30); }
        const from = performance.now(), gather = ball.animate([{ transform: 'none' }, { transform: `translateY(${lift}px)` }], { duration: ms, easing: 'ease-in-out', fill: 'both' }); let at_ = -1;
        const turn = () => {
          if (away !== back) return; const t = performance.now() - from; try { if (r.n < N) live.go(12); } catch { r.n = N; }
          const f = min(r.frames.length - 1, r.n - 1, floor(t / SPIN)); if (f > at_) { at_ = f; eye.style.transform = size(f); r.strip.style.transform = slide(f); cast.style.opacity = 0.5 * f / N; }
          if (f < N - 1 && t < 900) return void setTimeout(turn, 8); gather.cancel(); fly(0); then();
        };
        turn();
      },
      undo: (at, end) => { clearTimeout(wait); hush?.(); const f = away; away = null; ending = end; f?.(at); if (!clear) finish(); },
      drop: () => { gone = 1; clearTimeout(wait); for (const c of [ready?.strip, job?.ball?.strip]) if (c) c.width = c.height = 0; },
    };
  };
})();

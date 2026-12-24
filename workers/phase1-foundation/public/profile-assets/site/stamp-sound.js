/* The soft sounds of the stamp films (owner, Dec 22), worked out on the phone: no sound file is downloaded.
   A normal stamp has one: a small padded tap with a bell tone in it, higher as the card fills up ('land').
   The stamp that completes the card has a piece of its own, in five parts that run into each other, as the owner chose and described them:
   'last' (1.0 s) a gold coin lands on wood; 'wave' (1.75 s) a harp run, one note for each stamp as it hops; then, after the wave, 'swirl' (1.75 s) they
   circle into one, and the harp goes round with them; 'near' (1.75 s) the stamps gather, the chest is put down, and the harp plays faintly inside it, a note with every jump of the chest; 'open' (3.9 s) the lid opens
   and the same run comes out in full; 'gift' (6.6 s) a small choir for the free item. Parts and not one long sound, so that it stays with the
   picture when the film waits for the chest or a slow phone falls behind. last-stamp.js has the same stepOf and KNOCKS: change both.
   The page's own rules for sound: it only plays where the page's sound is open already (a tap opens it, see INPUTS.md), it follows an iPhone's
   silent switch, and it never touches the guest's music. It shares the page's one sound (window.SiteAudio) with the ring and the paper sounds.
   A sound that cannot start on its moment is left out: late, it would be out of step.
   Loaded beside stamp-card.js; the film never waits for it. Exposes window.SiteStampSound:
   SiteStampSound(t, stage, chest) is called by stamp-card.js with every picture of the film; SiteStampSound.play(name, place) plays one alone,
   inside a tap, and returns stop(). place: 0 to 5 for 'land', how many stamps for 'wave'. */
(() => {
  const RATE = 24000, STEP = 9000, { exp, sin, cos, floor, min, max, PI } = Math, TAU = 2 * PI, made = {}, SCALE = [523.25, 587.33, 659.26, 783.99, 880, 1046.5];
  const START = { last: 1, wave: 1.76, swirl: 1.76, near: 1.76, open: 3.9, gift: 6.6 };

  // ---- a normal stamp ---------------------------------------------------------------------------------------------------
  /** A struck bar: its tone and two short overtones, each a turning pair of numbers (no sine to work out per step). */
  const bell = function* (out, from, pitch, loud, ring) {
    for (const [up, much, dies] of [[1, 1, 1], [2.76, 0.16, 0.3], [5.4, 0.05, 0.12]]) {
      const w = 2 * PI * pitch * up / RATE, k = 2 * Math.cos(w), fall = exp(-1 / (ring * dies * RATE)); let a = 0, b = -sin(w), v = loud * much;
      for (let i = floor(from * RATE), n = 0; i < out.length && v > 1e-4; i++, n++) { out[i] += a * v * min(1, n / 40); const c = k * a - b; b = a; a = c; v *= fall; }
      yield;
    }
  };
  let seed = 11; const noise = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1, some = (a, b) => a + (b - a) * (noise() + 1) / 2;
  /** The tap: a tone that drops as it lands, with a little of the paper's own dullness on it. */
  const tap = (out, much = 1) => { let turn = 0, low = 0; for (let i = 0; i < 0.045 * 7 * RATE; i++) { const s = i / RATE; turn += (190 + (430 - 190) * exp(-s / 0.018)) / RATE; low += (noise() - low) * 0.22; out[i] += exp(-s / 0.045) * min(1, i / 24) * much * (sin(2 * PI * turn) + low * 1.6 * exp(-s / 0.012)); } };
  const level = function* (out, loudest) {
    let top = 0; const n = out.length; out.forEach(v => { top = max(top, v, -v); }); yield;
    out.forEach((v, i) => { out[i] = v * (loudest / top * min(1, (n - i) / 2400)); });
  };
  const land = function* (place) { const out = new Float32Array(floor(0.62 * RATE)); seed = 11; tap(out); yield; yield* bell(out, 0.012, SCALE[place], 0.42, 0.16); yield* level(out, 0.3348); return out; };

  // ---- what the last stamp's piece is made of ----------------------------------------------------------------------------
  // a body: its overtones as [times the pitch, how loud, how long]
  const PAD = [[0.9985, 0.7, 1], [1.0035, 0.3, 1], [2.001, 0.16, 0.8]], WOOD = [[1, 1, 1], [2.42, 0.55, 0.6], [4.1, 0.25, 0.35]];
  const COIN = [[1, 1, 1], [1.506, 0.55, 0.7], [2.31, 0.4, 0.45], [3.42, 0.16, 0.25]], HARP = [[1, 1, 1], [2, 0.5, 0.6], [3, 0.26, 0.42], [4, 0.12, 0.3], [5.01, 0.06, 0.2]], GLASS = [[1, 1, 1], [2.32, 0.18, 0.5]];
  /** The work of one overtone, in a function of its own: phones run a generator's own loops slowly. */
  const hum = (out, i, w, v, fall, rise) => { const k = 2 * cos(w), n = out.length; let a = 0, b = -sin(w), g = 0; for (; i < n && v > 4e-4; i++) { g += (1 - g) * rise; out[i] += a * v * g; const c = k * a - b; b = a; a = c; v *= fall; } };
  /** One struck or swelling tone. soft: seconds until it is all there. */
  const tone = function* (out, body, from, pitch, loud, ring, soft = 0.003) {
    for (const [up, much, dies] of body) {
      if (pitch * up > 9500) continue;
      hum(out, floor(from * RATE), TAU * pitch * up / RATE, loud * much, exp(-1 / (ring * dies * RATE)), 1 - exp(-3 / (soft * RATE)));
      if (ring > 0.12) yield;
    }
  };
  /** The room around it: four echoes that feed each other, darker every time. */
  const room = function* (out, wet, long = 0.72) {
    const [A, B, C, D] = [1259, 1523, 1801, 2087].map(n => new Float32Array(n)), now = new Float64Array(5);
    const run = (i, n) => {
      let [j, k, l, m, e] = now;
      for (; i < n; i++) {
        const p = i % 1259, q = i % 1523, r = i % 1801, s = i % 2087, a = A[p], b = B[q], c = C[r], f = D[s], h = (a + b + c + f) / 2, x = out[i];
        j += (a - h - j) * 0.55; k += (b - h - k) * 0.55; l += (c - h - l) * 0.5; m += (f - h - m) * 0.5;
        A[p] = x + j * long; B[q] = x + k * long; C[r] = x + l * long; D[s] = x + m * long;
        e += (a + b - c - f - e) * 0.6; out[i] = x + e * wet;
      }
      now.set([j, k, l, m, e]);
    };
    for (let i = 0; i < out.length; i += STEP) { run(i, min(i + STEP, out.length)); yield; }
  };
  /** Voices: a few singers on each pitch, each a little off and wavering in its own way, through a mouth that moves from one vowel to another
      (0 hum, 1 "oo", 2 "ah"). */
  const VOWEL = [[250, 900, 2100, 0.12, 0.02], [320, 860, 2250, 0.3, 0.05], [680, 1130, 2600, 0.6, 0.16]];
  const choir = function* (out, from, long, pitches, loud, shape, before, after) {
    const people = pitches.flatMap(p => [0.9965, 1.0015, 1.005].map(d => ({ p: p * d, at: some(0, 1), w: some(0, 6), s: some(4.6, 5.8) }))), n = floor(long * RATE), at = floor(from * RATE), z = new Float64Array(6), mouth = new Float64Array(5), hum = new Float64Array(64); let breath = 0;
    /** 64 steps: first every singer's part of all of them, then the mouth they share. */
    const some64 = i => {
      const q = before + (after - before) * min(1, i / n * 1.6), m = min(1, floor(q)), r = q - m; for (let h = 0; h < 5; h++) mouth[h] = VOWEL[m][h] * (1 - r) + VOWEL[m + 1][h] * r;
      hum.fill(0); for (const v of people) { const d = v.p * (1 + 0.0045 * sin(v.w + TAU * v.s * i / RATE)) / RATE; let e = v.at; for (let j = 0; j < 64; j++) { e += d; if (e >= 1) e -= 1; hum[j] += e < 0.5 ? 16 * e * (0.5 - e) : 0.35 * (e - 1) * 2 * (e - 0.5) * 8; } v.at = e; } // the throat: open and shut, more overtones than a pure tone
      for (let j = 0; j < 64 && i < n; j++, i++) {
        breath += (noise() - breath) * 0.5; const x = hum[j] / people.length + breath * 0.05; let y = 0;
        for (let h = 0; h < 3; h++) { const f = TAU * mouth[h] / RATE; z[h] += f * z[h + 3]; const c = x - z[h] - (h ? 0.12 : 0.22) * z[h + 3]; z[h + 3] += f * c; y += z[h + 3] * (h ? mouth[h + 2] : 1); }
        out[at + i] += y * loud * shape(i / n);
      }
    };
    for (let i = 0; i < n; i += 64) { some64(i); if (i % 4096 === 0) yield; }
    yield;
  };
  /** Notes one after another on one body: [when, pitch, loud]. */
  const notes = function* (out, body, list, ring, soft) { for (const [t, p, v] of list) yield* tone(out, body, t, p, v, ring, soft); };

  // ---- the last stamp's piece. All in C: the coin and the wave lean on G, the chest opens on C, the free item rests there. ----
  // [how long (s), how loud (its peak), what it plays], times from the part's own start. The owner set how loud each one is, by ear, on an iPhone.
  const C4 = 261.63, E4 = 329.63, G4 = 392, B4 = 493.88, C5 = 523.25, D5 = 587.33, E5 = 659.26, G5 = 783.99, A5 = 880, C6 = 1046.5, D6 = 1174.66, E6 = 1318.5, G6 = 1567.98;
  // The run in the chest, first heard through its walls (KNOCKS), then in full; and the wave's notes: a chord for a card of up to nine, a scale for more.
  const RUN = [C4, G4, C5, D5, E5, G5, A5, C6, D6, E6, G6], KNOCKS = [2.8, 3.04, 3.26, 3.45, 3.61, 3.74, 3.85], stepOf = n => min(0.13, 0.95 / max(1, n - 1));
  const CHORD = [D5 / 2, G4, B4, D5, G5, B4 * 2, D6, G6, B4 * 4], SCALE_G = [D5 / 4, E4 / 2, G4 / 2, A5 / 4, B4 / 2], scaleAt = i => SCALE_G[i % 5] * 2 ** floor(i / 5);
  const hold = u => min(1, u * 7) * min(1, (1 - u) * 2.2) ** 1.4;
  // ---- the stamps circle into one ----
  /** How they really turn (last-stamp.js, `fly`): for a card of n, how far round they are on average, 0 to 1, at every sample. */
  const LAP = 0.61, way = (n, t) => { let u = 0; const m = min(n, 12); for (let j = 0; j < m; j++) { const d = j / m * 0.2, k = max(0, min(1, (t - d) / (LAP - d * 0.6))); u += k < 0.5 ? 4 * k * k * k : 1 - (2 - 2 * k) ** 3 / 2; } return u / m; };
  const turning = n => {
    const far = new Float32Array(floor(0.86 * RATE)); for (let i = 0; i < far.length; i += 48) far[i] = way(n, i / RATE);
    for (let i = 0; i < far.length; i++) { const a = i - i % 48, b = min(a + 48, far.length - far.length % 48 - (far.length % 48 ? 0 : 48)); far[i] = far[a] + (far[b] - far[a]) * (i - a) / 48; }
    return far;
  };
  /** When they have gone a given part of the way round, in seconds. */
  const whenAt = (far, u) => { let i = 0; while (i < far.length - 1 && far[i] < u) i++; return i / RATE; };
  const PIECE = {
    last: [1.9, 0.4403, function* (o) { tap(o); yield* tone(o, WOOD, 0, 212, 0.7, 0.06); let v = 0.34; for (const t of [0.02, 0.2, 0.33, 0.42, 0.485, 0.53, 0.56]) { yield* tone(o, COIN, t, G6 * some(0.995, 1.005), v, 0.3 * (0.35 + v * 2)); v *= 0.62; } yield* tone(o, PAD, 0, G4, 0.2, 0.5, 0.06); yield* room(o, 0.16); }],
    wave: [2.4, 0.2748, function* (o, n) { const from = min(n < 5 ? 1 : 0, 9 - min(n, 9)), low = max(0, min(5, 20 - n)); for (let i = 0; i < n; i++) yield* tone(o, HARP, 0.01 + i * stepOf(n), n > 9 ? scaleAt(min(19, low + i)) : CHORD[from + i], 0.36 + 0.1 * i / n, 0.42); yield* room(o, 0.24); }],
    // a figure that goes round and round, its notes as close as the turning is quick, a step higher each time round
    swirl: [1.5, 0.2076, function* (o, n) { const far = turning(n); yield; const ring = [G4, B4, D5, B4, D5, G5, D5, G5, B4 * 2, G5, B4 * 2, D6, G6]; for (let i = 0; i < ring.length; i++) yield* tone(o, HARP, whenAt(far, 0.015 + 0.97 * i / (ring.length - 1)), ring[i], 0.26 + 0.012 * i, i === ring.length - 1 ? 0.3 : 0.13); yield* room(o, 0.16, 0.6); }],
    near: [2.7, 0.1842, function* (o) {
      // inside the box: high notes hardly get through its walls, and it hums a little along
      for (let i = 0; i < KNOCKS.length; i++) { const at = KNOCKS[i] - 1.75, v = 0.5 + 0.09 * i; yield* tone(o, HARP, at, RUN[i], v, 0.3); yield* tone(o, HARP, at + 0.06, RUN[i + 1], v * 0.6, 0.25); }
      let a = 0, b = 0, c = 0; o.forEach((x, i) => { a += (x - a) * 0.1; b += (a - b) * 0.1; c += (b - c) * 0.1; o[i] = c * 0.62; }); yield;
      for (let i = 0; i < KNOCKS.length; i++) yield* tone(o, WOOD, KNOCKS[i] - 1.75, 205, 0.035 + 0.006 * i, 0.03);
      for (const [p, v] of [[G4 / 2, 0.24], [G4, 0.3], [D5, 0.24]]) yield* tone(o, PAD, 0, p, v, 0.5, 0.5);   // the stamps gather
      yield* tone(o, WOOD, 0.93, 176, 0.32, 0.07); yield* tone(o, WOOD, 0.95, 262, 0.18, 0.05);   // the box is put down
      yield* room(o, 0.14); }],
    open: [3.7, 0.1332, function* (o) { yield* notes(o, HARP, RUN.map((p, i) => [0.05 + i * 0.062, p, 0.42 - i * 0.018]), 0.75); yield* notes(o, HARP, [[1.1, C6, 0.2], [1.4, A5, 0.2], [1.7, G5, 0.22], [2, E5, 0.22], [2.3, D5, 0.2]], 0.7); yield* tone(o, PAD, 0.05, C4, 0.16, 1.3, 0.3); yield* room(o, 0.3); }],
    gift: [3, 0.2556, function* (o) { yield* choir(o, 0.04, 2.4, [C4, G4, C5, E5], 1.2, hold, 2, 1); yield* tone(o, GLASS, 0.05, C6, 0.035, 0.8, 0.02); yield* room(o, 0.32); }],
  };
  const keyOf = (name, place) => name + (/land|wave|swirl/.test(name) ? place : '');
  const draw = function* (key, name, place) {
    if (name === 'land') { made[key] = yield* land(place); return; }
    const [long, loudest, run] = PIECE[name], out = new Float32Array(floor(long * RATE)); seed = 11; yield* run(out, place); yield* level(out, loudest); made[key] = out;
  };
  // This same file, started as a worker, does nothing but work sounds out: that keeps it off the film.
  if (!self.document) { onmessage = ({ data: [key, name, place] }) => { for (const g = draw(key, name, place); !g.next().done;); postMessage([key, made[key]], [made[key].buffer]); }; return; }
  const file = document.currentScript?.src; let jobs = [], busy, helper, waiting = {};
  const own = () => { helper?.terminate(); helper = 0; for (const j of Object.values(waiting)) jobs.push(j); waiting = {}; work(); };   // no worker here: a piece at a time on the page
  /** Gets a sound ready ahead of its moment, in the worker or, without one, in small pieces while the page has nothing else to do. */
  const ready = (name, place = 0) => {
    const key = keyOf(name, place); if (made[key] || waiting[key] || jobs.some(j => j.key === key)) return;
    const job = { key, run: draw(key, name, place) };
    if (helper === undefined) try { helper = new Worker(file); helper.onerror = own; helper.onmessage = ({ data: [k, wave] }) => { made[k] = wave; delete waiting[k]; if (!Object.keys(waiting).length) { helper.terminate(); helper = undefined; } }; } catch { helper = 0; }
    if (helper) { waiting[key] = job; helper.postMessage([key, name, place]); } else { jobs.push(job); work(); }
  };
  const work = () => { if (busy || !jobs.length) return; busy = 1; (self.requestIdleCallback || (f => setTimeout(f, 16)))(d => { busy = 0; const from = performance.now(); do if (jobs[0].run.next().done) jobs.shift(); while (jobs.length && (performance.now() - from < 3 || d?.timeRemaining?.() > 4)); work(); }, { timeout: 40 }); };
  /** They circle: left and right with every time round, less as they close in. One speaker plays both, and the sound itself tells the rest. */
  const round = (audio, wait) => {
    const side = audio.createStereoPanner?.(); if (!side) return audio.destination;
    side.pan.setValueCurveAtTime(Float32Array.from({ length: 64 }, (_, i) => { const u = way(5, i / 63 * LAP); return sin(TAU * 3 * u) * 0.85 * (1 - u ** 3); }), audio.currentTime + (wait || 0), LAP);
    side.connect(audio.destination); return side;
  };
  const play = (name, place, wait) => {
    const audio = window.SiteAudio, wave = made[keyOf(name, place)];
    if (audio?.state !== 'running' || !wave) return;
    try {
      const box = audio.createBuffer(1, wave.length, RATE), from = audio.createBufferSource(), level = audio.createGain(); box.getChannelData(0).set(wave); from.buffer = box; from.connect(level).connect(name === 'swirl' ? round(audio, wait) : audio.destination); from.start(wait ? audio.currentTime + wait : 0); window.SiteStampEnd = max(window.SiteStampEnd || 0, performance.now() + (wave.length / RATE + (wait || 0)) * 1e3);
      return () => { try { level.gain.setTargetAtTime(0, audio.currentTime, 0.03); from.stop(audio.currentTime + 0.2); } catch { /* it had ended */ } };
    } catch { /* no sound here */ }
  };
  // The page's sound: made where a tap allows it, one for the whole page. Where order-ready.js is on the page it also wakes it (its own tap
  // listeners run too, and only it ever suspends); this one only opens it, so a page without that file has sound.
  const open = () => { try { const a = window.SiteAudio ||= new (window.AudioContext || window.webkitAudioContext)(); if (a.state !== 'running') a.resume().catch(() => {}); } catch { /* no sound here */ } };
  for (const type of ['touchend', 'click']) document.addEventListener(type, open, { capture: true, passive: true });
  if (navigator.userActivation?.hasBeenActive) open();   // Android: a tap earlier on the page is enough; an iPhone waits for the next one
  let last = 9, had, at, on = [];
  const hush = () => { for (const stop of on) stop?.(); on = []; };
  /** Plays what the film has just passed. A jump (Skip, a still) plays nothing and lets what sounds fade. */
  const cue = (t, { k, shift, o }, chest) => {
    if (t < last || !had !== !chest) {
      if (t < last) { hush(); last = 0; } had = chest; at = [];   // [when, name, place]: as many taps as stamps that land one by one
      // how much later the last one lands when several stamps are new; the stage's own shift counts the wave too once the chest is there
      const more = min(min(max(1, o.added || 1), k) - 1, 4), lands = more * 0.17;
      for (let i = more, j = 0; i >= 0; i--, j++) at.push(i || k < o.goal ? [1 + j * 0.17, 'land', Math.round((k - i) / o.goal * 5)] : [1 + lands, 'last', 0]);
      for (const [, name, place] of at) ready(name, place);
      if (k >= o.goal) for (const name of ['wave', 'swirl', 'near', 'open', 'gift']) { const place = name === 'wave' || name === 'swirl' ? k : 0; ready(name, place); if (chest) at.push([START[name] + (name === 'wave' ? lands : shift), name, place]); }
    }
    if (t - last > 0.2) hush(); else for (const [when, name, place] of at) if (last < when && t >= when) on.push(play(name, place));
    last = t;
  };
  // whatever goes wrong with a sound, the film and its code go on
  window.SiteStampSound = Object.assign((...a) => { try { cue(...a); } catch { /* no sound this time */ } }, { play: (name, place = name === 'land' ? 5 : 0, wait) => { open(); const key = keyOf(name, place); if (!made[key]) for (const g = draw(key, name, place); !g.next().done;); return play(name, place, wait) || (() => {}); }, made, PIECE, KNOCKS, stepOf });
})();

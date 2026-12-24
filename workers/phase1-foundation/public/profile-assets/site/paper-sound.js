/* The sounds of the paper pager and of the receipt, worked out on the phone (owner, Dec 22): no sound file is downloaded. Each was picked by the
   owner out of five (choices/ in the source folder): paper sliding out of the printer, an inked stamp, a kitchen timer's tick, a marimba for Ready,
   thin paper torn, paper crumpled that lands in a bin, and a feather-light broom.
   They follow the pictures: the printing the receipt's own pulls (receipt.js PULLS, as fast as the paper moves), the tear its pulls (paper.js,
   1180 ms), the crumple the ball (crumple.js). The tick is one 4 s sound that the phone repeats by itself, so nothing runs on the page for it.
   The page's own rules for sound: only after the guest has touched the page once (a browser allows none before), quiet with an iPhone's silent
   switch on, and never over the guest's music (the audio session is not touched here). It shares order-ready.js's sound (window.SiteAudio), as an
   iPhone allows a page few of them. A sound that cannot start at once is left out: late, it would be out of step.
   Exposes window.SitePaperSound(name, later) for 'print' (called as the printing film starts; the paper moves 0.24 s later), 'stamp', 'ring', 'tear',
   'crumple', 'bin' (the ball lands), 'skid' (the bin drives off), 'drop' (it lands on the ground) or 'sweep', later: in so many seconds, which returns stop(), or nothing for a ring that isn't ready yet; with no name it
   gets them all ready (on a second thread; without one, while the page is idle), and called so inside a tap it also opens the page's sound for later. .clock(since) keeps the tick
   going, on the whole seconds after since (ms); .clock() stops it; .aside(s) silences it for s seconds, for a sound not from here. */
(() => {
  const RATE = 24000, { exp, sin, floor, min, max, PI } = Math, made = {};
  let out, rnd;   // the sound being made, and its own chance numbers: the same on every phone
  /** A struck thing: notes [Hz, how long it rings (s), how strong], with a little noise as it is hit. */
  const hit = (from, size, notes, noise = 0, soft = 0.0004) => {
    const at = floor(from * RATE), n = min(out.length - at, floor(RATE * 7 * max(noise ? 0.002 : 0, ...notes.map(a => a[1])))); let l = 0;
    for (let k = 0; k < n; k++) { const t = k / RATE; let v = 0; for (const [f, d, a] of notes) v += a * sin(2 * PI * f * t) * exp(-t / d); l += (rnd() * 2 - 1 - l) * 0.7; out[at + k] += size * min(1, t / soft) * (v + noise * l * exp(-t / 0.0015)) * min(1, (n - k) / 60); }
  };
  /** Paper sliding: a hush between two moments, dim to lit (0 dark, 1 bright), rough: how uneven. */
  const hush = (from, to, loud, dim, lit, rough = 0, bell = 1, high = 0.12) => {
    let a = 0, b = 0, slow = 1, s = 1; const i = floor(from * RATE), n = min(out.length, floor(to * RATE)) - i;
    for (let k = 0; k < n; k++) { const u = k / n, c = dim + (lit - dim) * u; if (k % 110 === 0) slow = 1 - rough + rough * 1.6 * rnd() ** 2; s += (slow - s) * 0.02; a += (rnd() * 2 - 1 - a) * c; b += (a - b) * high; out[i + k] += (a - b) * loud * s * (bell ? sin(PI * u) ** 0.8 || 0 : min(1, k / 200, (n - k) / 400)); }
  };
  /** Fibres giving way, in many tiny snaps: count of them between two moments; short to long (s) is how long each lasts. */
  const snaps = function* (from, to, count, loud, dim, lit, short = 0.0006, long = 0.0038, high = 0.1) {
    for (let s = 0; s < count; s++) {
      const u = (s + rnd()) / count, big = min(1, 0.09 / (0.03 + rnd())), c = min(0.98, (dim + (lit - dim) * u) * (0.7 + 0.6 * rnd())), fall = (short + (long - short) * rnd() * big) * RATE, at = floor((from + (to - from) * u) * RATE); let l = 0, h = 0;
      for (let k = 0, n = min(out.length - at, floor(fall * 6)); k < n; k++) { l += (rnd() * 2 - 1 - l) * c; h += (l - h) * high; out[at + k] += (l - h) * loud * big * exp(-k / fall) * min(1, (k + 1) / 4); }
      if (s % 80 === 79) yield;
    }
  };
  /** The room around it: a few quick echoes that thicken and fade in long seconds. */
  const room = function* (wet, long) {
    const sum = new Float32Array(out.length), line = ms => new Float32Array(floor(ms * RATE / 1e3));
    for (const ms of [11.3, 14.9, 18.7, 23.1]) { const l = line(ms), n = l.length, back = 10 ** (-3 * ms / 1e3 / long); let low = 0; for (let i = 0; i < out.length; i++) { const v = l[i % n]; low += (v - low) * 0.55; l[i % n] = out[i] + low * back; sum[i] += v / 4; } yield; }
    for (const ms of [5.1, 1.7]) { const l = line(ms), n = l.length; for (let i = 0; i < out.length; i++) { const v = l[i % n], w = sum[i] + v * 0.6; l[i % n] = w; sum[i] = v - w * 0.6; } }
    for (let i = 0; i < out.length; i++) out[i] += sum[i] * wet * 2;
  };
  // the pulls, in seconds from the start of the film: [from, to]
  const PULLS = [[0, 0.1], [0.14, 0.28], [0.32, 0.46], [0.5, 0.65], [0.69, 0.88]].map(p => p.map(v => 0.2415 + v * 1.104));
  // [seconds, how much it is rounded off, how loud, its chance numbers' start, how it is made], the most needed first
  const SOUND = {
    // a small run upwards on a marimba, twice, the second time to the top
    ring: [1.5, 1.1657, 0.3532, 14, function* () { for (const [t, f, v = 0.9] of [[0.04, 880], [0.15, 1108.7], [0.26, 1318.5], [0.56, 880], [0.67, 1108.7], [0.78, 1318.5], [0.89, 1760, 1.15]]) { hit(t, v, [[f, 0.1, 1], [f * 2, 0.05, 0.4], [f * 3.93, 0.018, 0.35]], 0.25, 0.001); yield; } yield* room(0.14, 0.14); }],
    // good paper slides out of the printer, and flicks as each pull stops
    print: [1.5, 2.6433, 0.0913, 14, function* () { let i = 0; for (const [a, b] of PULLS) { hush(a - 0.01, b + 0.035, 1, 0.22, 0.42 + i++ * 0.03, 0.3, 1, 0.07); hush(a, b, 0.35, 0.8, 0.9, 0.8, 1, 0.4); yield* snaps(b - 0.004, b + 0.014, 5, 0.5, 0.45, 0.55, 0.0008, 0.0026); hit(b, 0.12, [[310, 0.012, 1]], 0, 0.001); yield; } yield* room(0.14, 0.09); }],
    // a soft pat, then the sticky ink letting go of the paper
    stamp: [0.45, 2.6009, 0.0972, 14, function* () { hush(0, 0.055, 1.6, 0.16, 0.1, 0, 0, 0.03); hit(0, 0.6, [[260, 0.02, 1], [520, 0.01, 0.3]], 0, 0.002); yield* snaps(0.14, 0.24, 46, 0.7, 0.2, 0.65, 0.0008, 0.0035); hush(0.13, 0.25, 0.16, 0.25, 0.7, 0.6); yield* room(0.14, 0.09); }],
    // two ticks a second, each a small double click
    tick: [4, 1.4952, 0.0531, 14, function* () { for (let i = 0; i < 8; i++) { const t = i / 2 + 0.012, s = 0.85 + rnd() * 0.3; hit(t, 0.55 * s, [[1900, 0.0015, 1]], 0.7); hit(t + 0.021, s, [[1150, 0.003, 1], [2400, 0.0015, 0.5]], 0.7); if (i % 2) yield; } }],
    // thin paper: two short pulls, then all the way across
    tear: [1.12, 3.627, 0.5338, 13, function* () { for (const [a, b, n, v] of [[0.02, 0.16, 34, 0.3], [0.27, 0.49, 120, 0.4], [0.49, 0.62, 90, 0.5], [0.62, 0.95, 620, 1], [0.95, 1.06, 16, 0.2]]) { yield* snaps(a, b, n, v, 0.85, 0.98, 0.0003, 0.0012, 0.45); hush(a, b, v * 0.12, 0.8, 0.95, 0.8, 0, 0.45); yield; } }],
    // squeezed in one go
    crumple: [0.47, 2.7049, 0.7236, 15, function* () { yield* snaps(0, 0.3, 190, 1, 0.75, 0.4); hush(0, 0.3, 0.2, 0.6, 0.4, 0.9); yield; yield* snaps(0.3, 0.44, 14, 0.4, 0.4, 0.35); }],
    // the ball lands in the bin, and the lid shuts
    bin: [0.37, 2.7049, 0.7236, 15, function* () { for (const [t, v] of [[0, 0.8], [0.14, 0.3]]) { hit(t, v, [[260, 0.022, 0.9], [540, 0.012, 0.4]], 0.2, 0.001); yield* snaps(t, t + 0.03, 9, v * 0.6, 0.35, 0.3); } }],
    // the bin's little wheels spin on the spot and squeak, higher as it takes off
    skid: [0.5, 1.4, 0.0875, 12, function* () { let p = 0, l = 0; for (let k = 0; k < out.length; k++) { const t = k / RATE, u = t / 0.5, f = 1750 + 500 * u + 900 * max(0, u - 0.45) + 130 * sin(2 * PI * 23 * t); p += f / RATE; l += (rnd() * 2 - 1 - l) * 0.3; out[k] = (sin(2 * PI * p) + 0.22 * sin(4 * PI * p) + 0.3 * l) * (0.55 + 0.45 * sin(2 * PI * 23 * t + 1)) * min(1, t / 0.03) * (1 - u) ** 0.7; } }],
    // or it lands beside the bin: paper on the ground, and twice more, smaller
    drop: [0.5, 1, 0.95, 15, function* () { for (const [t, v] of [[0, 0.8], [0.22, 0.36], [0.35, 0.14]]) { hit(t, v * 0.6, [[310, 0.016, 0.9], [660, 0.009, 0.4]], 0.2, 0.001); yield* snaps(t, t + 0.045, 18, v, 0.55, 0.35); } }],
    // the broom's two strokes, light as a feather duster: high air, the second one all the way out
    sweep: [0.75, 1.11139397, 0.1094, 34, function* () {
      for (const [from, long, loud] of [[0.01, 0.21, 0.75], [0.37, 0.34, 1]]) {
        let a = 0, b = 0, slow = 1, s = 1; const at = floor(from * RATE), n = min(out.length - at, floor(long * RATE));
        for (let k = 0; k < n; k++) { const u = k / n, f = 2 * sin(PI * (3800 + 1800 * u) / RATE / 2), w = rnd() * 2 - 1; if (k % 90 === 0) slow = 0.85 + 0.255 * rnd() ** 2; s += (slow - s) * 0.03; for (let i = 0; i < 2; i++) { a += f * b; b += f * (w - a - 0.9 * b); } out[at + k] += b * loud * s * sin(PI * min(1, u * 1.04)) ** 0.8 || 0; }
        yield;
      }
    }],
  };
  const draw = function* (name) {
    const [long, round, loud, from, make] = SOUND[name], mine = new Float32Array(floor(long * RATE)); let seed = from; const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const work = make(); ;) { out = mine; rnd = chance; if (work.next().done) break; yield; }   // another sound may have been made in between
    // the loudest moments are rounded off; it starts and ends at nothing
    for (let i = 0, n = mine.length; i < n; i++) { const v = mine[i] * round; mine[i] = v / (1 + (v < 0 ? -v : v)) * loud * min(1, (i + 1) / 12, (n - i) / 100); }
    return made[name] ||= mine;
  };
  const now = name => { if (!made[name]) for (const g = draw(name); !g.next().done;); return made[name]; };
  // This same file is its own helper (as stamp-sound.js): on a second thread there is no page, and it makes every sound and hands each one over.
  if (!self.document) { for (const name in SOUND) postMessage({ [name]: now(name) }); return; }
  const file = document.currentScript?.src;
  // without a helper: a piece at a time while the page has nothing else to do
  const pieces = () => { const next = self.requestIdleCallback || (f => setTimeout(f, 20)); let g; const go = () => { if (!g || g.next().done) { const left = Object.keys(SOUND).find(n => !made[n]); if (!left) return; g = draw(left); } next(go); }; next(go); };
  // Getting the sounds ready starts the helper. Silent for 3 s (all handed over, or stuck), failed, or not to be had: it is closed, and from
  // then on the page makes whatever is still missing itself.
  let helper, quiet, ready = () => {
    ready = () => {};   // nothing more to do while the helper is at it
    try { helper = new Worker(file); helper.onerror = own; helper.onmessage = heard; heard(); } catch { own(); }
  };
  const own = () => { clearTimeout(quiet); helper?.terminate(); (ready = pieces)(); };
  const heard = e => { Object.assign(made, e?.data); clearTimeout(quiet); quiet = setTimeout(own, 3000); };
  const sound = () => window.SiteAudio ||= new (window.AudioContext || window.webkitAudioContext)();
  const source = (audio, name) => { const wave = now(name), box = audio.createBuffer(1, wave.length, RATE), from = audio.createBufferSource(); box.getChannelData(0).set(wave); from.buffer = box; return from; };
  // the clock: one 4 s sound repeated by the phone, its loudness turned down while another plays
  let clock, busy = 0;
  const aside = s => { busy = max(busy, performance.now() + s * 1e3); if (clock) { const { audio, gain } = clock, t = audio.currentTime; gain.cancelScheduledValues(t); gain.setTargetAtTime(0, t, 0.02); gain.setTargetAtTime(1, t + (busy - performance.now()) / 1e3 + 0.2, 0.15); } };
  window.SitePaperSound = (name, later = 0) => {
    // with no name, in a tap: a soundless sample too, for a first order's page (order-ready.js, which wakes the sound, comes after the send)
    if (!name) { try { if (navigator.userActivation?.isActive !== false) { const audio = sound(), from = audio.createBufferSource(); from.buffer = audio.createBuffer(1, 1, RATE); from.connect(audio.destination); from.start(); audio.resume().catch(() => {}); } } catch { /* no sound here */ } ready(); return () => {}; }
    if (!made[name]) { if (name === 'ring') return; if (/print|stamp|skid|sweep/.test(name)) return () => {}; }   // not worked out yet: a light sound isn't worth a late film, and the ring has its own plain tune
    let from, off;
    try {
      const audio = sound(), called = performance.now();
      const start = () => { if (off || audio.state !== 'running' || performance.now() - called > 150) return; from = source(audio, name); from.connect(audio.destination); from.start(later && audio.currentTime + later); aside(later + SOUND[name][0]); };
      audio.state === 'running' ? start() : audio.resume().then(start, () => {});
    } catch { /* no sound here */ }
    return () => { off = 1; try { if (from) { from.stop(); busy = 0; aside(0); } } catch { /* it had ended */ } };
  };
  window.SitePaperSound.aside = aside;
  // is a sound of these, or of stamp-sound.js, being heard? order-ready.js wakes the sound output only when not. The clock's tick is not
  // counted (owner, Dec 24): the wake may leave one tiny gap in it
  window.SitePaperSound.on = () => performance.now() < max(busy, window.SiteStampEnd || 0);
  window.SitePaperSound.clock = since => {
    try {
      if (since == null) { if (clock) { const { audio, gain, from } = clock; clock = null; gain.cancelScheduledValues(audio.currentTime); gain.setTargetAtTime(0, audio.currentTime, 0.02); from.stop(audio.currentTime + 0.15); } return; }
      const audio = window.SiteAudio; if (clock || !made.tick || audio?.state !== 'running') return;
      const from = source(audio, 'tick'), out = audio.createGain(), { gain } = out; gain.setValueAtTime(0, audio.currentTime); from.loop = true; from.connect(out).connect(audio.destination); from.start(0, (Date.now() - since) / 1e3 % 4); clock = { audio, gain, from }; aside(0);
    } catch { clock = null; }
  };
})();

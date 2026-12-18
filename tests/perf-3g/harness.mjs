// Ownership: in-page measurement for the 3G/weak-CPU review (tests/perf-3g). `instrument` is added as an init script
// before any page script runs; it records long tasks, long animation frames (with script attribution), layout shifts,
// event timing (taps, keys), LCP/FCP, every animation frame, DOM changes and CSS animation/transition events.
// `begin` and `settle` run in the page around one interaction and return its numbers. Harness stubs (test-only, stated in
// the review): a link that would leave the page or open another app is recorded and not followed, and window.open is
// recorded and returns a dummy window, so the run stays on the page. The page's own handlers run unchanged first.

export function instrument() {
  if (window.__perf) return;
  const P = (window.__perf = { lt: [], loaf: [], ls: [], ev: [], lcp: [], fcp: null, frames: [], mut: [], anim: [], nav: [], opens: [], intro: [], ready: {}, touched: new WeakSet() });
  const desc = (el) => {
    if (!el || !el.tagName) return el && el.nodeName ? el.nodeName.toLowerCase() : "";
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    const c = typeof el.className === "string" ? el.className : el.getAttribute && el.getAttribute("class");
    if (c) s += `.${String(c).trim().split(/\s+/).slice(0, 2).join(".")}`;
    return s;
  };
  P.desc = desc;
  const obs = (type, fn, extra = {}) => {
    try { new PerformanceObserver((list) => list.getEntries().forEach(fn)).observe({ type, buffered: true, ...extra }); } catch { /* not supported */ }
  };
  obs("longtask", (e) => P.lt.push({ s: e.startTime, d: e.duration }));
  obs("long-animation-frame", (e) => P.loaf.push({
    s: e.startTime, d: e.duration, block: e.blockingDuration || 0,
    scripts: (e.scripts || []).slice(0, 4).map((x) => ({ src: String(x.sourceURL || "").split("/").pop().split("?")[0], fn: x.sourceFunctionName || "", inv: String(x.invoker || "").slice(0, 60), d: Math.round(x.duration) })),
  }));
  obs("layout-shift", (e) => P.ls.push({ s: e.startTime, v: e.value, r: e.hadRecentInput, src: (e.sources || []).slice(0, 3).map((x) => desc(x.node)) }));
  obs("event", (e) => P.ev.push({ n: e.name, s: e.startTime, d: e.duration, ps: e.processingStart, pe: e.processingEnd, id: e.interactionId || 0, t: desc(e.target) }), { durationThreshold: 16 });
  obs("largest-contentful-paint", (e) => P.lcp.push({ s: e.startTime, size: e.size, el: desc(e.element), url: String(e.url || "").split("/").pop() }));
  obs("paint", (e) => { if (e.name === "first-contentful-paint") P.fcp = e.startTime; });
  const tick = (t) => { P.frames.push(t); if (P.frames.length > 40000) P.frames.splice(0, 20000); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  new MutationObserver((list) => {
    const t = performance.now();
    for (let i = 0; i < list.length && i < 60; i += 1) {
      const m = list[i];
      if (m.attributeName && m.attributeName.startsWith("data-perf")) continue;
      P.mut.push({ t, el: desc(m.target.nodeType === 1 ? m.target : m.target.parentElement), a: m.attributeName || m.type[0] });
    }
    if (P.mut.length > 30000) P.mut.splice(0, 15000);
    const intro = document.documentElement && document.documentElement.dataset.intro;
    if (intro && (!P.intro.length || P.intro[P.intro.length - 1].v !== intro)) P.intro.push({ v: intro, t });
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  for (const type of ["animationstart", "animationend", "transitionrun", "transitionend", "transitioncancel", "animationcancel"]) {
    document.addEventListener(type, (e) => {
      if (P.anim.length > 30000) P.anim.splice(0, 15000);
      P.anim.push({ t: performance.now(), k: type, name: e.animationName || e.propertyName || "", el: desc(e.target), el2: desc(e.target && e.target.parentElement) });
    }, true);
  }
  const readyChecks = { catalogCards: "#page-catalog .product-photo", cartReady: ".cart-confirm, .cart-browse", topPicks: "[data-carousel] img" };
  const poll = setInterval(() => {
    for (const [k, sel] of Object.entries(readyChecks)) if (!P.ready[k] && document.querySelector(sel)) P.ready[k] = performance.now();
    if (Object.keys(P.ready).length === Object.keys(readyChecks).length || performance.now() > 180000) clearInterval(poll);
  }, 100);
  window.addEventListener("pointerdown", (e) => {
    const hit = e.target && e.target.closest && e.target.closest("a,button,input,select,textarea,label,summary,[role],[tabindex],[data-md-trigger]");
    if (hit) P.touched.add(hit);
  }, true);
  window.addEventListener("click", (e) => {
    const a = e.target && e.target.closest && e.target.closest("a[href]");
    if (!a || e.defaultPrevented || a.hasAttribute("download")) return;
    const url = new URL(a.href, location.href);
    if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search) return;
    P.nav.push({ t: performance.now(), href: a.getAttribute("href").slice(0, 80), el: desc(a) });
    if (!window.__perfAllowNav) e.preventDefault();
  });
  window.open = (u) => { P.opens.push({ t: performance.now(), href: String(u).slice(0, 80) }); return { closed: false, close() {}, focus() {}, location: { href: "" }, document: { write() {}, close() {} } }; };
}

// Runs in the page before an action: remembers what was already moving (ambient: auto-advancing rows, the update tape)
// so that it does not count as the tap's response.
export function begin() {
  const P = window.__perf;
  const now = performance.now();
  const ambient = new Set(P.mut.filter((m) => m.t > now - 2500).map((m) => m.el));
  P.anim.filter((a) => a.t > now - 2500).forEach((a) => ambient.add(`anim:${a.el}`));
  P.cur = { t0: now, ambient: [...ambient], lazy: window.__lazyQueueHits || 0, nav: P.nav.length, opens: P.opens.length };
  return now;
}

// Runs in the page after an action: waits until nothing new moves for quietMs (or maxMs), then returns the numbers.
export async function settle({ quietMs = 500, maxMs = 8000, minMs = 300 }) {
  const P = window.__perf;
  const { t0, ambient } = P.cur;
  const amb = new Set(ambient);
  const lastActivity = () => {
    let last = t0;
    for (let i = P.mut.length - 1; i >= 0 && P.mut[i].t >= t0; i -= 1) if (!amb.has(P.mut[i].el)) { last = Math.max(last, P.mut[i].t); break; }
    for (let i = P.anim.length - 1; i >= 0 && P.anim[i].t >= t0; i -= 1) if (!amb.has(`anim:${P.anim[i].el}`)) { last = Math.max(last, P.anim[i].t); break; }
    for (let i = P.lt.length - 1; i >= 0 && P.lt[i].s + P.lt[i].d >= t0; i -= 1) { last = Math.max(last, P.lt[i].s + P.lt[i].d); break; }
    const running = document.getAnimations().some((a) => {
      if (a.playState !== "running") return false;
      const timing = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
      if (!timing || timing.endTime === Infinity || timing.iterations === Infinity) return false;
      return !amb.has(`anim:${P.desc(a.effect.target)}`);
    });
    return running ? performance.now() : last;
  };
  // Photos on the screen that are not drawn yet (no file, or still loading), sampled every 100 ms while the step runs: the
  // owner's rule is that a category or an item window never opens on a photo still loading.
  const unready = new Map();
  const samplePhotos = () => {
    for (const img of document.images) {
      if (img.complete && img.naturalWidth) continue;
      if (!img.getAttribute("src") && !img.dataset.src) continue;
      const r = img.getBoundingClientRect();
      if (r.width < 8 || r.height < 8 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
      if (img.checkVisibility && !img.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const key = (img.dataset.src || img.getAttribute("src")).split("/").pop();
      const seen = unready.get(key) || { first: performance.now(), last: 0 };
      seen.last = performance.now();
      unready.set(key, seen);
    }
  };
  let settled = false;
  for (;;) {
    await new Promise((r) => setTimeout(r, 100));
    samplePhotos();
    const now = performance.now();
    if (now - t0 >= minMs && now - lastActivity() >= quietMs) { settled = true; break; }
    if (now - t0 >= maxMs) break;
  }
  const end = lastActivity();
  const events = P.ev.filter((e) => e.s >= t0 - 5 && e.s <= end + 50);
  const firstInput = events.filter((e) => /pointerdown|touchstart|mousedown|keydown|click|pointerup/.test(e.n)).sort((a, b) => a.s - b.s)[0];
  const tIn = firstInput ? firstInput.s : t0;
  const interactions = events.filter((e) => e.id > 0);
  const eventMs = interactions.length ? Math.max(...interactions.map((e) => e.d)) : events.length ? Math.max(...events.map((e) => e.d)) : null;
  const worstEvent = interactions.sort((a, b) => b.d - a.d)[0] || null;
  const changes = P.mut.filter((m) => m.t >= tIn && !amb.has(m.el)).map((m) => m.t)
    .concat(P.anim.filter((a) => a.t >= tIn && !amb.has(`anim:${a.el}`) && /start|run/.test(a.k)).map((a) => a.t));
  const firstChange = changes.length ? Math.min(...changes) : null;
  const frameAfter = firstChange === null ? null : P.frames.find((f) => f >= firstChange);
  const visualMs = frameAfter === undefined || frameAfter === null ? null : frameAfter + 16.7 - tIn;
  const winEnd = Math.max(end, tIn + 100);
  const frames = P.frames.filter((f) => f >= tIn && f <= winEnd);
  let dropped = 0; let worstGap = 0;
  for (let i = 1; i < frames.length; i += 1) {
    const gap = frames[i] - frames[i - 1];
    worstGap = Math.max(worstGap, gap);
    dropped += Math.max(0, Math.round(gap / 16.7) - 1);
  }
  const longTasks = P.lt.filter((l) => l.s + l.d >= tIn && l.s <= winEnd);
  const loaf = P.loaf.filter((l) => l.s + l.d >= tIn && l.s <= winEnd).sort((a, b) => b.d - a.d).slice(0, 3);
  const shifts = P.ls.filter((l) => l.s >= tIn && l.s <= winEnd);
  const anims = {};
  P.anim.filter((a) => a.t >= tIn && a.t <= winEnd + 50 && /start|run/.test(a.k)).forEach((a) => { const k = `${a.name} @ ${a.el}`; anims[k] = (anims[k] || 0) + 1; });
  return {
    photosNotReady: unready.size, photosNotReadyMs: Math.round(Math.max(0, ...[...unready.values()].map((u) => u.last - u.first + 100))),
    photosNotReadyFiles: [...unready.keys()].slice(0, 4),
    settled, inputLagMs: firstInput ? Math.round(firstInput.ps - firstInput.s) : null,
    eventMs: eventMs === null ? null : Math.round(eventMs), worstEvent: worstEvent ? `${worstEvent.n} on ${worstEvent.t}` : null,
    visualMs: visualMs === null ? null : Math.round(visualMs), settleMs: Math.round(end - tIn),
    frames: frames.length, expectedFrames: Math.max(1, Math.round((winEnd - tIn) / 16.7)), dropped, worstFrameGapMs: Math.round(worstGap),
    longTasks: longTasks.length, longTaskMs: Math.round(longTasks.reduce((s, l) => s + l.d, 0)), longestTaskMs: Math.round(Math.max(0, ...longTasks.map((l) => l.d))),
    loaf: loaf.map((l) => ({ d: Math.round(l.d), block: Math.round(l.block), scripts: l.scripts })),
    cls: +shifts.reduce((s, l) => s + l.v, 0).toFixed(4), clsUnexpected: +shifts.filter((l) => !l.r).reduce((s, l) => s + l.v, 0).toFixed(4),
    shiftSources: [...new Set(shifts.flatMap((l) => l.src))].slice(0, 4),
    animations: anims,
    lazyQueueHits: (window.__lazyQueueHits || 0) - P.cur.lazy,
    leftPage: P.nav.slice(P.cur.nav).map((n) => n.href), opened: P.opens.slice(P.cur.opens).map((o) => o.href),
    openDialogs: [...document.querySelectorAll("dialog[open]")].map((d) => d.id),
    activeTab: (document.querySelector('.tabbar .tab[aria-current="page"]') || {}).dataset?.index ?? null,
  };
}

// Load metrics after a cold or repeat navigation: LCP, FCP, CLS (largest 5 s session window, no-input shifts), TBT
// (sum of long-task time over 50 ms from FCP until the page has had 5 s with no long task), intro timing, readiness.
export function loadMetrics() {
  const P = window.__perf;
  const nav = performance.getEntriesByType("navigation")[0] || {};
  const fcp = P.fcp;
  const lts = P.lt.filter((l) => fcp !== null && l.s >= fcp);
  let quietAt = fcp || 0;
  for (const l of lts) { if (l.s - quietAt >= 5000) break; quietAt = l.s + l.d; }
  const tbt = lts.filter((l) => l.s < quietAt).reduce((s, l) => s + Math.max(0, l.d - 50), 0);
  let cls = 0; let win = 0; let winStart = -1; let prev = -1;
  for (const l of P.ls.filter((x) => !x.r)) {
    if (prev < 0 || l.s - prev > 1000 || l.s - winStart > 5000) { win = 0; winStart = l.s; }
    win += l.v; prev = l.s; cls = Math.max(cls, win);
  }
  const lcp = P.lcp[P.lcp.length - 1] || null;
  const res = performance.getEntriesByType("resource");
  return {
    ttfb: Math.round(nav.responseStart || 0), domContentLoaded: Math.round(nav.domContentLoadedEventEnd || 0), load: Math.round(nav.loadEventEnd || 0),
    fcp: fcp === null ? null : Math.round(fcp), lcp: lcp ? Math.round(lcp.s) : null, lcpElement: lcp ? `${lcp.el} ${lcp.url}` : null,
    cls: +cls.toFixed(4), clsAll: +P.ls.reduce((s, l) => s + l.v, 0).toFixed(4), shiftSources: [...new Set(P.ls.flatMap((l) => l.src))].slice(0, 6),
    tbt: Math.round(tbt), tbtWindowEnd: Math.round(quietAt), longTasks: P.lt.length, longestTask: Math.round(Math.max(0, ...P.lt.map((l) => l.d))),
    loafTop: P.loaf.slice().sort((a, b) => b.d - a.d).slice(0, 5).map((l) => ({ at: Math.round(l.s), d: Math.round(l.d), scripts: l.scripts })),
    intro: P.intro.map((i) => ({ v: i.v, t: Math.round(i.t) })), ready: Object.fromEntries(Object.entries(P.ready).map(([k, v]) => [k, Math.round(v)])),
    // Repeat-visit proof: sw.js marks a page it answered from its saved copy, and navigator.serviceWorker.controller is set when the worker controls this page.
    savedCopy: document.documentElement.hasAttribute("data-saved-copy"), swControlled: Boolean(navigator.serviceWorker?.controller),
    lazyLog: (window.__lazyLog || []).slice(0, 20), resourcesSeen: res.length,
    transferFromTiming: res.reduce((s, r) => s + (r.transferSize || 0), 0) + (nav.transferSize || 0),
  };
}

// Every control a finger could reach, with whether a pointer already went down on it. Each gets data-perf-id so the
// sweep can tap it again from Node.
export function inventory(startId) {
  const P = window.__perf;
  const sel = "a[href],button,input,select,textarea,label,summary,[role=button],[role=radio],[role=tab],[role=switch],[role=checkbox],[tabindex]:not([tabindex='-1']),[data-md-trigger]";
  const seen = new Set();
  const out = [];
  let id = startId;
  const all = [...document.querySelectorAll(sel)];
  document.querySelectorAll("body *").forEach((el) => { if (!seen.has(el) && getComputedStyle(el).cursor === "pointer" && !el.closest(sel)) all.push(el); });
  for (const el of all) {
    if (seen.has(el)) continue;
    seen.add(el);
    if (el.closest("[inert]") && !el.closest(".page")) continue;
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    const page = el.closest(".page");
    if (!el.dataset.perfId) el.dataset.perfId = String(id++);
    out.push({
      perfId: el.dataset.perfId, el: P.desc(el), label: (el.getAttribute("aria-label") || el.textContent || el.getAttribute("href") || "").replace(/\s+/g, " ").trim().slice(0, 50),
      page: page ? page.id : (el.closest("dialog") ? `dialog#${el.closest("dialog").id}` : "chrome"), inDialog: Boolean(el.closest("dialog")),
      size: `${Math.round(r.width)}x${Math.round(r.height)}`, smallTarget: r.width > 0 && (r.width < 44 || r.height < 44) && r.width * r.height < 44 * 44,
      hidden: st.display === "none" || st.visibility === "hidden" || r.width === 0 || el.closest("[hidden]") !== null,
      disabled: Boolean(el.disabled) || el.getAttribute("aria-disabled") === "true", touched: P.touched.has(el),
      href: el.getAttribute("href") || "", type: el.getAttribute("type") || "",
    });
  }
  return out;
}

// Keyframes the page's stylesheets define, and every animation/transition seen so far, for the coverage table.
export function animationCoverage() {
  const P = window.__perf;
  const defined = new Set();
  for (const sheet of document.styleSheets) {
    let rules = [];
    try { rules = [...sheet.cssRules]; } catch { continue; }
    const walk = (list) => list.forEach((r) => { if (r.type === 7) defined.add(r.name); else if (r.cssRules) walk([...r.cssRules]); });
    walk(rules);
  }
  const seen = {};
  P.anim.filter((a) => /start|run/.test(a.k)).forEach((a) => { const k = `${a.name} @ ${a.el}`; seen[k] = (seen[k] || 0) + 1; });
  return { defined: [...defined].sort(), seen };
}

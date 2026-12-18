/* Services. Book now needs no script: its link (WhatsApp, call, SMS, email or a web link, with the message filled in) is
   built when the page is published (workers/phase1-foundation/src/profile-ui/site/site-cta.ts). */

/* Flip hint (owner, Dec 11): a services card in view tips over about 30 degrees and back, as if peeking at its back,
   so visitors learn the cards turn. The first comes 2 seconds after the page opens, then it repeats every 2.5 seconds while
   a card is on screen and nobody is touching or scrolling, waits while the page is hidden or the cards are off screen, and
   stops for the rest of the visit once the visitor turns a card. It isn't saved on the phone: a saved stop meant a visitor
   (or the owner testing) who had turned a card once never saw the hint again. Timers only: nothing runs between hints,
   and the hint itself is one CSS animation. */
(() => {
  const cards = [...document.querySelectorAll(".flip")];
  if (!cards.length || !globalThis.IntersectionObserver || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const inView = new Set();
  let timer = 0, quiet = 0, shown = 0;
  const schedule = () => {
    clearTimeout(timer);
    if (inView.size && !document.hidden) timer = setTimeout(peek, shown ? 2500 : 2000 - performance.now());   // first 2s after the page opens, then every 2.5s (owner)
  };
  const peek = () => {
    if (performance.now() - quiet < 1200) { timer = setTimeout(peek, 1200); return; }   // the visitor is busy: wait
    const card = [...inView].find((c) => !c.querySelector(".flip-toggle").checked)?.querySelector(".flip-card");
    if (card) {
      card.classList.add("is-peek");
      card.addEventListener("animationend", () => card.classList.remove("is-peek"), { once: true });
      shown++;
    }
    schedule();
  };
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => (e.isIntersecting ? inView.add(e.target) : inView.delete(e.target)));
    schedule();
  }, { threshold: 0.6 });
  const busy = () => { quiet = performance.now(); };
  const stop = () => {
    clearTimeout(timer);
    io.disconnect();
    document.removeEventListener("touchstart", busy, true);
    document.removeEventListener("scroll", busy, true);
  };
  cards.forEach((c) => { io.observe(c); c.querySelector(".flip-toggle")?.addEventListener("change", stop, { once: true }); });
  document.addEventListener("touchstart", busy, { capture: true, passive: true });
  document.addEventListener("scroll", busy, { capture: true, passive: true });
  document.addEventListener("visibilitychange", schedule);
})();

/* Photos (owner, 2026-12-18): a published photo is AVIF with a WebP twin at the same address with .webp. A phone that cannot
   show AVIF (iOS 15 and older) gets the twin: the markup's photos through <picture>, and the scripts' photos through
   SitePhoto(url), which follows the browser's own <picture> choice (a page photo's, else a probe's; unknown: the AVIF).
   Lives here, a small first-view script, so every later script has it. On such a phone it also gives the twin to the
   photos the markup holds for later: the gallery extras in their inert templates (carousel.js) and the larger logo
   (data-md-src, morph-dialog.js), and tells the service worker to save the twins, not the AVIF files, for offline
   (sw.js "photos-webp", sent before sw-register.js's warm-up message). Nothing changes on a phone that shows AVIF. */
(() => {
  const probe = document.createElement("picture");
  probe.innerHTML = '<source type="image/avif" srcset="data:,a"><img alt="" src="data:,b">';
  const chosen = () => [document.querySelector("picture > img"), probe.lastChild].find((img) => img?.currentSrc);
  const noAvif = (img = chosen()) => !!img && img.currentSrc === img.src;
  const pick = (globalThis.SitePhoto = (url) => (typeof url === "string" && /^\/media\/[^?#]+\.avif$/.test(url) && noAvif() ? url.slice(0, -4) + "webp" : url));
  // The browser picks a <picture>'s file just after this script runs (the probe's, in a microtask): read before that, the
  // choice was still unknown, so on a first visit the twins and the worker's message were skipped (3G review, Dec 18).
  // The microtask still runs before sw-register.js.
  const twins = (tries) => {
    if (!chosen() && tries) return setTimeout(twins, 25, tries - 1);
    if (!noAvif()) return;
    navigator.serviceWorker?.ready.then((registration) => registration.active?.postMessage({ type: "photos-webp" }));
    for (const img of document.querySelectorAll(".gallery-card template")) img.content.querySelectorAll("img").forEach((extra) => extra.setAttribute("src", pick(extra.getAttribute("src"))));
    for (const img of document.querySelectorAll("img[data-md-src]")) img.dataset.mdSrc = pick(img.dataset.mdSrc);
  };
  queueMicrotask(() => twins(40));
})();

/* Preloader gate: decides whether the prototype intro (the #preloader markup, hidden by default) plays on this load, and when it stops.
   Ported from the older runtime (components/preloader.js); only the gating is kept. The intro's look and timing are in site.css.
   It plays once per tab session, never with reduced motion, and never in the owner's editor preview. */
(() => {
  const el = document.getElementById("preloader");
  if (!el) return;
  const root = document.documentElement;
  const remove = () => el.remove();
  const KEY = "nextap:intro-seen";
  const CAP = 7500;  // the prototype's total length: the intro never runs longer
  const FAST = 400;  // a page that loads this quickly does not need the intro
  const seen = (() => { try { return sessionStorage.getItem(KEY) === "1"; } catch (_) { return false; } })();
  if (root.dataset.nextapEditor !== undefined || matchMedia("(prefers-reduced-motion: reduce)").matches || seen) { remove(); return; }
  try { sessionStorage.setItem(KEY, "1"); } catch (_) { /* storage may be blocked; the intro then plays on each load */ }
  el.hidden = false;
  const stop = setTimeout(remove, CAP);
  const ready = () => {
    clearTimeout(stop);
    // performance.now() counts from navigation start, so a slow document or stylesheet still plays the intro.
    if (performance.now() < FAST) { remove(); return; }
    root.classList.add("is-leaving");   // the opening starts now instead of at the end of the counter
    setTimeout(remove, 1300);
  };
  if (document.readyState === "complete") ready();
  else addEventListener("load", ready, { once: true });
})();

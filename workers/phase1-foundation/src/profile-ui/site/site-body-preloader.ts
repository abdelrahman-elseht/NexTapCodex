// Prototype preloader markup (the letter-roll intro), verbatim from the owner prototype, with its CSS inline in front
// (site-preloader-style.ts). Shared by the bound profile body and the raw comparison page. Excludes the page sections and page CSS/JS.
import { sitePreloaderStyle } from "./site-preloader-style";

export const sitePreloaderMarkup = sitePreloaderStyle + String.raw`
<div id="preloader" dir="ltr">
    <p>
        <span class="pl-col pl-letter" style="--i:0"><span class="pl-lift"><span class="pl-rows"><i></i><i>w</i><i></i></span></span></span>
        <span class="pl-col pl-letter" style="--i:1"><span class="pl-lift"><span class="pl-rows"><i></i><i>e</i><i></i></span></span></span>
        <span class="pl-col pl-hundreds" style="--i:2"><span class="pl-lift"><span class="pl-rows"><i>0</i><i>1</i><i>l</i><i></i></span></span></span>
        <span class="pl-col pl-tens" style="--i:3"><span class="pl-lift"><span class="pl-rows"><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>c</i><i></i></span></span></span>
        <span class="pl-col pl-ones" style="--i:4"><span class="pl-lift"><span class="pl-rows"><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>1</i><i>2</i><i>3</i><i>4</i><i>5</i><i>6</i><i>7</i><i>8</i><i>9</i><i>0</i><i>o</i><i></i></span></span></span>
        <span class="pl-col pl-letter" style="--i:5"><span class="pl-lift"><span class="pl-rows"><i></i><i>m</i><i></i></span></span></span>
        <span class="pl-col pl-letter" style="--i:6"><span class="pl-lift"><span class="pl-rows"><i></i><i>e</i><i></i></span></span></span>
    </p>
    <span class="pl-rule"></span>
    <span class="pl-shade pl-up" aria-hidden="true"></span>
    <span class="pl-shade pl-down" aria-hidden="true"></span>
    <span class="pl-shade pl-left" aria-hidden="true"></span>
    <span class="pl-shade pl-right" aria-hidden="true"></span>
</div>

`;

// Preloader gate: decides whether the intro (the #preloader markup, hidden by default) plays on this load.
// The timeline is CSS (inline with the markup, site-preloader-style.ts; final-next's timing): the whole timeline is final-next's x 0.8: the four panels open from 4.48 s for 1.04 s, and #preloader hides at 6 s.
// It plays in full on the visitor's first visit to the site (a per-site localStorage flag; with storage blocked every load is a first visit).
// On a later visit it plays only when the visitor would otherwise wait (owner, 2026-12-11: files missing): the page stays
// covered in the bar colour (the first-paint gate, and html[data-loading] while the gate holds it) until its first view is
// whole: site.css applied, no web font still loading (the first-view faces are font-display: block, so their text is blank
// until they arrive) and the hero logo, cover, quick-action icons and tab bar pictures loaded or failed. If that has not
// happened within REPLAY_AFTER ms the files are being downloaded (a cleared cache, a site update or a slow connection), so
// the intro plays over the wait (owner, 2026-12-11: a refresh with no intro showed the page without its text and logo).
// A load whose files are on hand shows the page whole with no intro. The style check reads the stylesheet's --app-css, so
// it works with or without the service worker.
// Once shown, the intro always runs to its end. Its CSS is inline with the markup, so its clock starts at the first paint,
// before site.css (a separate request) has arrived. The panels must not open onto an unstyled page, so if site.css has not
// applied by 4.3 s the gate pauses every intro animation at its last pre-open frame (clamped to 4.47 s) and resumes them
// the moment site.css applies, or 6 s later at most (owner, 2026-12-19), opening onto the page colour. The touch timer and the removal fallback count from the intro's first animation, not from play(),
// and the fallback also waits while the hold is on or any intro animation still runs (a hidden tab pauses them).
// html[data-intro] tells lazy-loader.js where the intro stands: "wait" (deciding), "on" (shown, clock not started), "run"
// (running, start time in data-intro-at) or "off" (gone or never shown), with a nextap:intro event on window at each change.
// A page stylesheet or picture whose request fails (a dropped connection) is asked for once more, a second later for a picture,
// so one lost request does not leave the page unstyled or a photo blank until a reload. lazy-loader.js retries its own files.
// It never plays with reduced motion, and never in the owner's editor preview (the editor renders no #preloader markup, so the gate exits there).
// The intro is always left-to-right (dir="ltr" on the markup), so the welcome letters and the counter read the same in Arabic.
// The markup is removed after the hide animation ends (animationend of pl-hide on #preloader), with a timer as a fallback.
export const sitePreloaderGateScript = String.raw`(() => {
  const el = document.getElementById("preloader");
  if (!el) return;
  const root = document.documentElement;
  const retryUrl = (url) => url + (url.includes("?") ? "&" : "?") + "retry=1";
  document.addEventListener("error", (event) => {
    const t = event.target;
    if (t instanceof HTMLLinkElement && t.rel === "stylesheet" && !t.dataset.retried && !t.dataset.lazyOverlay) {
      const again = t.cloneNode();
      again.dataset.retried = "1";
      again.href = retryUrl(t.href);
      t.after(again);
    } else if (t instanceof HTMLImageElement && !t.dataset.retried) {
      const src = t.getAttribute("src"), set = t.getAttribute("srcset");
      if (!src || /^(data|blob):/.test(src)) return;
      t.dataset.retried = "1";
      setTimeout(() => {
        if (!t.isConnected || t.getAttribute("src") !== src || t.getAttribute("srcset") !== set) return;
        if (set) t.srcset = set.split(",").map((c) => c.trim().replace(/^\S+/, retryUrl)).join(", ");
        t.src = retryUrl(src);
      }, 1000);
    }
  }, true);
  const REPLAY_AFTER = 500;
  const key = "nextap:intro-seen:" + location.host + location.pathname;
  // data-look marks what a guest sees first (firstScreenLook in site-body-profile.ts); a visit after it changed plays the
  // intro once more. "1" is the mark stored before looks existed, taken as unchanged.
  const look = el.dataset.look || "1";
  let stored = null;
  try { stored = localStorage.getItem(key); } catch (_) { /* storage blocked: the intro plays on each load */ }
  const seen = stored === look || (stored === "1" && look !== "1");
  if (seen && stored !== look) try { localStorage.setItem(key, look); } catch (_) { /* see above */ }
  if (root.dataset.nextapEditor !== undefined || matchMedia("(prefers-reduced-motion: reduce)").matches) { el.remove(); return; }
  const state = (value) => { root.dataset.intro = value; dispatchEvent(new Event("nextap:intro")); };
  // Read until site.css has applied, then remembered: it runs on every file's load event in the first seconds, and each
  // read made the browser work out the page's styles again (idea 7.11).
  let css = false;
  const styled = () => css || (css = getComputedStyle(root).getPropertyValue("--app-css").trim() !== "");
  const remove = () => { if (el.isConnected) { el.remove(); state("off"); } };
  const play = () => {
    try { localStorage.setItem(key, look); } catch (_) { /* see above */ }
    el.hidden = false;
    state("on");
    el.addEventListener("animationend", (event) => { if (event.target === el && event.animationName === "pl-hide") remove(); });
    const running = () => Boolean(el.getAnimations) && el.getAnimations({ subtree: true }).some((a) => a.playState === "running");
    const fallback = () => { if (held || running()) setTimeout(fallback, 500); else remove(); };
    let started = false;
    let held = false;
    let paused = [];
    // Pause before the panels open (4.48 s) when site.css has not applied; sheetIn resumes the intro when it does, or
    // HOLD_MAX later at most (owner, 2026-12-19: the intro is bound by time). The panels then open onto the page colour
    // (the first-paint gate keeps the unstyled page hidden until site.css applies), never onto an unstyled page.
    const HOLD_MAX = 6000;
    const hold = () => {
      if (styled() || !el.isConnected) return;
      held = true;
      paused = el.getAnimations({ subtree: true }).filter((a) => a.playState === "running");
      paused.forEach((a) => {
        a.pause();
        if (Number(a.currentTime) > 4470) a.currentTime = 4470;
      });
      setTimeout(resume, HOLD_MAX);
    };
    const resume = () => {
      if (!held) return;
      held = false;
      el.style.pointerEvents = "none";
      paused.forEach((a) => a.play());
    };
    const start = () => {
      if (started) return;
      started = true;
      root.dataset.introAt = String(Math.round(performance.now()));
      state("run");
      // Touch reaches the page the moment the panels start opening (4.48 s), not when the hidden intro is removed at 6 s.
      setTimeout(() => { if (!held) el.style.pointerEvents = "none"; }, 4480);
      setTimeout(fallback, 6500); // fallback only: the hide ends at 6 s
      setTimeout(hold, 4300);
    };
    // The rule and the counter animate from 0 s, so the first animationstart inside the intro is its start.
    el.addEventListener("animationstart", start);
    // Safety net if that event never comes: one second after site.css applies.
    const sheetIn = () => {
      if (!styled()) return;
      document.removeEventListener("load", sheetIn, true);
      resume();
      setTimeout(start, 1000);
    };
    document.addEventListener("load", sheetIn, true);
    sheetIn();
  };
  if (!seen) { play(); return; }
  // Repeat visit: the page stays hidden (data-loading; see the first-paint style in render-site-page.ts) until its
  // first view is whole: site.css applied, the markup parsed, no web font still loading (their text is invisible
  // until then) and the top pictures loaded or failed. A page whole within REPLAY_AFTER shows with no intro; one
  // still loading by then gets the intro instead, so a visitor never sees it half drawn.
  const fontsIn = () => {
    const fonts = document.fonts;
    if (!fonts || !fonts.forEach) return true;
    let loaded = false;
    fonts.forEach((face) => { if (face.status === "loaded") loaded = true; });
    return fonts.status === "loaded" && loaded;
  };
  // Only <img> elements: an inline <svg> (the Call and Wi-Fi tiles, the tab bar) has no .complete, which would read as
  // "still loading" and hold every repeat visit until REPLAY_AFTER plays the intro.
  const picturesIn = () => Array.from(document.querySelectorAll("img.site-hero-logo, .site-hero-cover img, img.qa-icon")).every((img) => img.complete);
  const ready = () => styled() && document.readyState !== "loading" && fontsIn() && picturesIn();
  const holding = () => root.dataset.loading !== undefined;
  const check = () => { if (holding() && ready()) { release(); remove(); } };
  const release = () => {
    delete root.dataset.loading;
    document.removeEventListener("load", check, true);
    document.removeEventListener("readystatechange", check);
    if (document.fonts && document.fonts.removeEventListener) document.fonts.removeEventListener("loadingdone", check);
  };
  root.dataset.loading = "";
  state("wait");
  document.addEventListener("load", check, true);
  document.addEventListener("readystatechange", check);
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", check);
  setTimeout(() => {
    if (!holding()) return;
    const whole = ready();
    release();
    if (whole) remove();
    else play();
  }, REPLAY_AFTER);
})();`;

/** The gate runs inline after the markup, before deferred page scripts and content paint. */
export const sitePreloaderGatedMarkup = sitePreloaderMarkup.replace('<div id="preloader"', '<div id="preloader" hidden')
  + `\n<script>${sitePreloaderGateScript}</script>\n`;

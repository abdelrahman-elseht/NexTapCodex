// Prototype preloader markup (the letter-roll intro), verbatim from the owner prototype.
// Shared by the bound profile body and the raw comparison page. Excludes the page sections and CSS/JS.

export const sitePreloaderMarkup = String.raw`
<div id="preloader">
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
</div>

`;

// Preloader gate: decides whether the intro (the #preloader markup, hidden by default) plays on this load, and when it opens.
// Ported from the older runtime (components/preloader.js). The intro's look and timing are in site.css.
// It plays in full on the visitor's first visit to the site (a per-site localStorage flag), then never again on later visits; with storage blocked it plays on each load.
// It never plays with reduced motion, and never in the owner's editor preview (the editor renders no #preloader markup, so the gate exits there).
// The letters roll for 7.5 s (site.css). The opening starts at the later of 5.6 s (final-next's timing) and page readiness: readiness waits for the stylesheet (--app-css), fonts and pictures in the first viewport, capped at 3 s so a stalled file or slow network cannot hold it.
// The gate adds html.is-leaving (site.css starts the opening with it) at 5.6 s, or later when the page is not ready by then.
export const sitePreloaderGateScript = String.raw`(() => {
  const el = document.getElementById("preloader");
  if (!el) return;
  const root = document.documentElement;
  const remove = () => el.remove();
  const key = "nextap:intro-seen:" + location.host + location.pathname;
  let seen = false;
  try { seen = localStorage.getItem(key) === "1"; } catch (_) { /* storage blocked: the intro plays on each load */ }
  if (root.dataset.nextapEditor !== undefined || matchMedia("(prefers-reduced-motion: reduce)").matches || seen) { remove(); return; }
  try { localStorage.setItem(key, "1"); } catch (_) { /* see above */ }
  el.hidden = false;
  const shown = performance.now();   // the roll starts here, so the 5.6 s is counted from this point
  // final-next: the opening runs 1.3 s from 5.6 s into the roll; the intro is removed when it ends.
  const OPEN_AT = 5600;
  const OPEN_MS = 1300;
  const ready = () => {
    const wait = Math.max(0, OPEN_AT - (performance.now() - shown));
    setTimeout(() => {
      root.classList.add("is-leaving");
      setTimeout(remove, OPEN_MS);
    }, wait);
  };
  const styled = () => new Promise((done) => {
    const deadline = performance.now() + 3000;
    const check = () => {
      if (/visible/.test(getComputedStyle(root).getPropertyValue("--app-css")) || performance.now() >= deadline) { done(); return; }
      setTimeout(check, 30);
    };
    check();
  });
  const pictures = () => Promise.all([...document.images].filter((img) => {
    const box = img.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.top < innerHeight;
  }).map((img) => img.decode().catch(() => {})));
  const go = () => {
    if (document.readyState === "loading") return;
    document.removeEventListener("readystatechange", go);
    Promise.race([Promise.all([styled(), document.fonts.ready, pictures()]), new Promise((done) => setTimeout(done, 3000))]).then(ready);
  };
  document.addEventListener("readystatechange", go);
  go();
})();`;

/** The gate runs inline after the markup, before deferred page scripts and content paint. */
export const sitePreloaderGatedMarkup = sitePreloaderMarkup.replace('<div id="preloader">', '<div id="preloader" hidden>')
  + `\n<script>${sitePreloaderGateScript}</script>\n`;

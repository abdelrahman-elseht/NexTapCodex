// Prototype preloader markup (the letter-roll intro), verbatim from the owner prototype.
// Shared by the bound profile body and the raw comparison page. Excludes the page sections and CSS/JS.

export const sitePreloaderMarkup = String.raw`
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
// The timeline is CSS (site.css, final-next's timing): the whole timeline is final-next's x 0.8: the four panels open from 4.48 s for 1.04 s, and #preloader hides at 6 s.
// It plays in full on the visitor's first visit to the site (a per-site localStorage flag), then never again on later visits; with storage blocked it plays on each load.
// It never plays with reduced motion, and never in the owner's editor preview (the editor renders no #preloader markup, so the gate exits there).
// The intro is always left-to-right (dir="ltr" on the markup), so the welcome letters and the counter read the same in Arabic.
// The markup is removed only after the hide animation ends (animationend of pl-hide on #preloader), with a timer as a fallback.
export const sitePreloaderGateScript = String.raw`(() => {
  const el = document.getElementById("preloader");
  if (!el) return;
  const key = "nextap:intro-seen:" + location.host + location.pathname;
  let seen = false;
  try { seen = localStorage.getItem(key) === "1"; } catch (_) { /* storage blocked: the intro plays on each load */ }
  if (document.documentElement.dataset.nextapEditor !== undefined || matchMedia("(prefers-reduced-motion: reduce)").matches || seen) { el.remove(); return; }
  try { localStorage.setItem(key, "1"); } catch (_) { /* see above */ }
  el.hidden = false;
  const remove = () => el.remove();
  el.addEventListener("animationend", (event) => { if (event.target === el && event.animationName === "pl-hide") remove(); });
  setTimeout(remove, 6500); // fallback only: the hide ends at 6 s
})();`;

/** The gate runs inline after the markup, before deferred page scripts and content paint. */
export const sitePreloaderGatedMarkup = sitePreloaderMarkup.replace('<div id="preloader"', '<div id="preloader" hidden')
  + `\n<script>${sitePreloaderGateScript}</script>\n`;

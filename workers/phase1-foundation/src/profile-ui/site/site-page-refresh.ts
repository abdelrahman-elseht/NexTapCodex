// What a refresh of the guest page keeps and how it comes back (owner, Dec 30): the open tab, its scroll place and the menu's
// open category, held in sessionStorage (this tab alone) as the page is left. Inline, ahead of the intro gate
// (site-body-preloader.ts), which hands a refresh over to it. Excludes the intro, the tab motion (shell.js) and loading
// the menu and cart (lazy-loader.js).
//
// Only a reload puts a place back, and only one under 30 minutes old: a link, a QR scan or a new tab starts at Home, and a
// hash (a group cart's #gc=) wins. Open windows stay shut. A guest who has seen the intro never gets it on a reload: the
// page stays unseen, and deaf to taps, until the view is whole (at most 4 s, then what there is) and fades in over 150 ms
// (not with reduced motion). A guest who has not seen the intro (or this look of the page) gets it as on any visit, with
// the place put back under it. With storage blocked, and with reduced motion and nothing to put back, nothing changes.
// Nothing here asks the server for anything.
// - html[data-tab] tells shell.js which tab to open on, so it is drawn there first: no Home, no slide.
// - The menu or cart it opens on is asked for at once, the saved category is pressed and its turn finished in the same
//   frame, then the scroll is set. A category that is gone gives the one in its place; a shorter page, its end. A tab the
//   café has since taken off gives Home. The menu's category on another tab is pressed as the menu arrives.
// - Top picks whose offers all ended since the page was published (data-until) are hidden before the page scripts run.
export const sitePageRefreshScript = String.raw`(() => {
  const root = document.documentElement;
  if (root.dataset.nextapEditor !== undefined) return; // the owner's preview: nothing is kept or put back
  const key = "nextap:place:" + location.pathname;
  const ids = ["page-home", "page-catalog", "page-cart"];
  let reload = false, place = null, parsed = false;
  try { reload = performance.getEntriesByType("navigation")[0].type === "reload"; } catch (_) {}
  if (reload && !location.hash) try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved && ids[saved.tab] && Date.now() - saved.t < 18e5) place = saved;
  } catch (_) { /* storage blocked or an old value: Home, as a first visit */ }
  if (place) { root.dataset.tab = place.tab; try { history.scrollRestoration = "manual"; } catch (_) {} }
  // the cart adds files by name as it opens (a sent order's card, the stamps): the ones that have arrived
  const arrived = new WeakSet();
  if (place) ["load", "error"].forEach((kind) => document.addEventListener(kind, (event) => arrived.add(event.target), true));
  const chips = () => Array.from(document.querySelectorAll("#chips .chip"));
  const name = (chip) => chip?.querySelector(".chip-text")?.textContent;
  const save = () => {
    if (place) return; // still being put back: what is stored stays
    const tab = Number(document.querySelector('.tab[aria-current="page"]')?.dataset.index);
    const page = document.getElementById(ids[tab]);
    if (!page) return;
    const all = chips(), at = all.findIndex((c) => c.getAttribute("aria-pressed") === "true");
    try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), tab, y: Math.round(page.scrollTop), at, chip: name(all[at]) })); } catch (_) {}
  };
  addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") save(); });
  // the first change is "interactive": the page is parsed and its deferred scripts have not run yet
  document.addEventListener("readystatechange", () => {
    const picks = document.getElementById("home-picks");
    if (picks && Date.now() >= picks.dataset.until) picks.hidden = true;
    const tab = place && document.querySelector('.tab[data-index="' + place.tab + '"]');
    if (place && (!tab || tab.hidden)) { place = { tab: 0, y: 0 }; delete root.dataset.tab; } // taken off the page since
  }, { once: true });
  document.addEventListener("DOMContentLoaded", () => { parsed = true; });

  // presses the saved category and finishes only the turn that press started, not the page's own CSS animations
  const press = ({ at, chip: label }) => {
    const all = chips(), chip = at > 0 && (all.find((c) => name(c) === label) || all[Math.min(at, all.length - 1)]);
    if (!chip || chip.getAttribute("aria-pressed") === "true") return;
    const menu = document.getElementById(ids[1]), running = () => menu.getAnimations?.({ subtree: true }) || [];
    const had = new Set(running());
    chip.click();
    running().forEach((a) => { if (!had.has(a) && !a.animationName && !a.transitionProperty) a.finish(); });
  };

  // true once a refresh is handled here. whole: the gate's check of the first view; state: its html[data-intro] writer;
  // under: the intro is playing over the page, which then only gets its place back.
  globalThis.nxRefresh = (whole, state, under, reduced) => {
    if (!reload || (reduced && !place)) return false;
    // a tap on the page while it is unseen does nothing (the press below is the script's own, so it passes)
    const eat = (event) => { if (event.isTrusted) { event.stopPropagation(); event.preventDefault(); } };
    if (!under) { root.dataset.loading = ""; state("wait"); addEventListener("click", eat, true); }
    const end = performance.now() + (under ? 8000 : 4000);
    let asked = false, pressed = false, short = 0;
    const placed = () => {
      const page = place && document.getElementById(ids[place.tab]);
      if (!page) return true;
      page.scrollTop = place.y;
      const picks = document.getElementById("home-picks"); // its cards are catalog.js's: waited for only when on screen
      const group = place.tab === 2 ? "cart"
        : place.tab === 1 || (picks && !picks.hidden && picks.getBoundingClientRect().top < innerHeight) ? "catalog" : "";
      if (group && !globalThis.SiteLazyLoader?.loaded().includes(group)) {
        if (!asked && !under) { asked = true; globalThis.SiteLazyLoader?.ensure(group, "refresh"); }
        return false;
      }
      if (place.tab === 1 && !pressed) { pressed = true; press(place); return false; }
      if (page.querySelector(".is-leaving")) return false;
      // a long category fills in over a few idle moments; a page that is shorter now stays at its end
      if (Math.abs(page.scrollTop - place.y) > 2 && ++short < 30) return false;
      // the cart's cards that come by their own files are on the page before it is shown
      if (place.tab === 2 && !Array.from(document.querySelectorAll("body script[src]")).every((script) => arrived.has(script))) return false;
      return Array.from(page.querySelectorAll("img")).every((img) => {
        const box = img.getBoundingClientRect();
        return !box.width || box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth
          || (img.complete && Boolean(img.getAttribute("src") || !img.dataset.src));
      });
    };
    const step = () => {
      const late = performance.now() >= end;
      // the page scripts must have run either way (parsed): before that the three pages lie on one another
      if (!parsed || !(late || (placed() && (under || whole())))) return requestAnimationFrame(step);
      const saved = place, page = saved && document.getElementById(ids[saved.tab]);
      if (late && page) page.scrollTop = saved.y;
      place = null;
      // the menu's category, when another tab is the open one: put back as the menu arrives, with nothing waiting on it
      if (saved && saved.tab !== 1 && saved.at > 0) globalThis.SiteLazyLoader?.ensure("catalog", "refresh").then(() => press(saved));
      if (under) return;
      removeEventListener("click", eat, true);
      delete root.dataset.loading;
      if (!reduced) Array.from(document.body.children).forEach((c) => { if (c.id !== "preloader") c.animate?.([{ opacity: 0 }, { opacity: 1 }], 150); });
      state("off");
    };
    requestAnimationFrame(step);
    return true;
  };
})();`;


  /* Decode the pictures of the first screen while the preloader still covers the page. Otherwise the browser decodes each
     one only when the reveal first shows it, and a blank box flashes for a moment. Only pictures on or just below the first
     screen: decoding every picture on the page (dozens, most of them far down or on the other tabs) at load took memory and
     work at the moment the intro ends, for pictures nobody sees then. Nothing waits on these promises. */
  window.addEventListener('load', () => {
    const below = window.innerHeight * 1.5;
    document.querySelectorAll('img').forEach((img) => {
      if (!img.decode) return;
      const box = img.getBoundingClientRect();
      if (box.bottom > 0 && box.top < below && box.right > 0 && box.left < window.innerWidth) img.decode().catch(() => {});
    });
  });

  // A photo whose request failed (a dropped connection on a weak network) is asked for again, twice, a moment apart;
  // before, it stayed a broken box until the next reload. Errors that came before this script ran are found by the scan.
  // Not a photo services.js's SitePhoto would swap: on a phone that cannot show AVIF, a /media/ AVIF still on the page has no
  // WebP twin (the others were swapped before they loaded), so it fails to draw however often it comes, and asking again
  // only downloaded it 3 times (owner OK for the 429 B budget, 2026-12-19).
  (() => {
    const tries = new WeakMap();
    const retry = (img) => {
      const src = img.getAttribute('src'), n = tries.get(img) || 0;
      if (n >= 2 || !src || /^(data|blob):/.test(src) || (self.SitePhoto || String)(src) != src) return;
      tries.set(img, n + 1);
      // a new address, as the page gate's own first retry does, so no browser serves the failure again from its cache
      const again = src.replace(/([?&])retry=\d+$/, '$1') ;
      const url = again + (/[?&]$/.test(again) ? '' : again.includes('?') ? '&' : '?') + 'retry=' + (n + 2);
      setTimeout(() => { if (img.getAttribute('src') === src) img.src = url; }, 1500 * (n + 1));
    };
    document.addEventListener('error', (e) => { if (e.target instanceof HTMLImageElement) retry(e.target); }, true);
    document.querySelectorAll('img[src]').forEach((img) => {
      if (img.complete && img.naturalWidth === 0 && !/\.svg(\?|$)/.test(img.getAttribute('src'))) retry(img);
    });
  })();

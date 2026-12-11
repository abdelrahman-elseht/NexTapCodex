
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


  /* Decode the pictures while the preloader still covers the page. Otherwise the browser decodes each one only when the
     reveal first shows it, and a blank box flashes for a moment. */
  window.addEventListener('load', () => {
    document.querySelectorAll('img').forEach((img) => { if (img.decode) img.decode().catch(() => {}); });
  });

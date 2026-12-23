  // Owner preview only (not part of the public page). Seeds one sample cart line before cart.js restores the saved cart, so the
  // order type and charge screens show in the editor: its taps open editors, so the cart cannot be filled by hand.
  // The seed is removed when the preview is left, so the public cart never sees it. A saved cart is never replaced.
  (() => {
    const data = JSON.parse(document.getElementById('nextap-site-data').textContent);
    const key = `nextap:cart:${data.catalog.pageId}`;
    const product = window.SiteCatalogData.embedded().PRODUCTS[0];
    if (!product || localStorage.getItem(key)) return;
    // a pick for each required group, so the sample line is a valid one
    const line = { productId: product.id, name: product.name, quantity: 1, options: product.options.filter((group) => group.required).map((group) => ({ name: group.label, value: group.choices[0].id })), priceMinor: Math.round(product.price * 100) };
    localStorage.setItem(key, JSON.stringify({ updatedAt: Date.now(), lines: [line] }));
    addEventListener('pagehide', () => localStorage.removeItem(key));
  })();

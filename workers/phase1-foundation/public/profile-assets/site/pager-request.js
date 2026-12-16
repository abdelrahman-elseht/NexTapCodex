/* Builds the public guest pager request body. Also counts a wait down. Excludes transport and cart persistence. Exposes window.SitePagerRequest. */
(() => {
  const limit = (value, max) => Array.from(String(value ?? '').trim()).slice(0, max).join('');
  const line = (value, max) => limit(String(value ?? '').replace(/[\s\u0000-\u001f\u007f]+/g, ' '), max);
  const body = ({ tableNumber, customerName, items, note, idempotencyKey = crypto.randomUUID() }) => ({
    idempotencyKey,
    tableNumber: String(tableNumber ?? '').trim(),
    // the guest's name, one line, at most 40 characters (the server takes the same)
    customerName: line(customerName, 40),
    // the guest's special instructions, one line, at most 100 characters (the server takes the same; empty is ignored)
    note: line(note, 100),
    // the cart's lines as the order carries them: the item's id (the server prices the order from the published menu by it,
    // domain/order-pricing.ts), its name for staff and the waiter's code, and each choice as "Group: Choice"
    items: items.slice(0, 40).map((item) => ({
      id: item.productId,
      name: limit(item.name, 60),
      quantity: Math.max(1, Math.min(99, item.qty | 0)),
      ...(item.options?.length ? { options: item.options.slice(0, 8).map((option) => limit(`${option.name}: ${option.value}`, 60)) } : {}),
    })).filter((item) => item.name),
  });
  const endpoint = (siteData) => siteData?.publicPageSlug
    ? `/api/pager/${encodeURIComponent(siteData.publicPageSlug)}`
    : null;

  // A wait counted down on this phone with no request: show(left) now and once a second, then done() when it reaches 0.
  // Returns a function that stops it.
  const countdown = (left, show, done) => {
    const tick = () => (left > 0 ? show(left--) : (clearInterval(timer), done()));
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  };

  globalThis.SitePagerRequest = Object.freeze({ body, endpoint, line, countdown });
})();

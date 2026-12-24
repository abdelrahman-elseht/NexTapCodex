/* Builds the public guest pager request body. Also counts a wait down. Excludes transport and cart persistence. Exposes window.SitePagerRequest. */
{
  const limit = (value, max) => Array.from(String(value ?? '').trim()).slice(0, max).join('');
  const line = (value, max) => limit(String(value ?? '').replace(/[\s\u0000-\u001f\u007f]+/g, ' '), max);
  // Every line is kept: a cart over 40 lines (the order route's limit) is never cut short here without a word (Job 8 item 4).
  // cart.js refuses such an order with its 40-item line before any body is built, and group-cart.js draws no waiter's
  // code for one; a body that still got through is refused by the server (400), never priced on 40 of its lines.
  const body = ({ tableNumber, customerName, items, note, idempotencyKey = crypto.randomUUID() }) => ({
    idempotencyKey,
    tableNumber: String(tableNumber ?? '').trim(),
    // the guest's name, one line, at most 40 characters (the server takes the same)
    customerName: line(customerName, 40),
    // the guest's special instructions, one line, at most 100 characters (the server takes the same; empty is ignored)
    note: line(note, 100),
    // the cart's lines as the order carries them: the item's id (the server prices the order from the published menu by it,
    // domain/order-pricing.ts), its name for staff and the waiter's code (80 characters, the server's limit), and each
    // choice as "Group: Choice" (60). A line whose item is sold out (cart.js out) gets no name, so it is not sent.
    items: items.map((item) => ({
      id: item.productId,
      name: !item.out && limit(item.name, 80),
      quantity: Math.max(1, Math.min(99, item.qty | 0)),
      ...(item.options?.length ? { options: item.options.slice(0, 8).map((option) => limit(`${option.name}: ${option.value}`, 60)) } : {}),
    })).filter((item) => item.name),
  });
  // a script block, not a function, and the two below written into the object: the smallest form (the file's byte limit)
  globalThis.SitePagerRequest = {
    body, line,
    // the order's address; t=1: this page understands a "closed" refusal; l: the language of its words
    endpoint: (siteData) => siteData?.publicPageSlug
      ? `/api/pager/${encodeURIComponent(siteData.publicPageSlug)}?t=1&l=${document.documentElement.lang}`
      : null,
    // A wait counted down on this phone with no request: show(left) now and once a second, then done() when it reaches 0.
    // Returns a function that stops it.
    countdown: (left, show, done) => {
      const tick = () => (left > 0 ? show(left--) : (clearInterval(timer), done()));
      const timer = setInterval(tick, 1000);
      tick();
      return () => clearInterval(timer);
    },
  };
}

/* Builds the public guest pager request body. Excludes transport and cart persistence. Exposes window.SitePagerRequest. */
(() => {
  const limit = (value, max) => Array.from(String(value ?? '').trim()).slice(0, max).join('');
  const body = ({ tableNumber, customerName, items, idempotencyKey = crypto.randomUUID() }) => ({
    idempotencyKey,
    tableNumber: String(tableNumber ?? '').trim(),
    // the guest's name, one line, at most 40 characters (the server takes the same)
    customerName: limit(String(customerName ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' '), 40),
    items: items.slice(0, 40).map((item) => ({
      name: limit(item.name, 60),
      quantity: Math.max(1, Math.min(99, Math.trunc(Number(item.quantity) || 1))),
      ...(item.options?.length ? { options: item.options.slice(0, 8).map((option) => limit(option, 60)).filter(Boolean) } : {}),
    })).filter((item) => item.name),
  });
  const endpoint = (siteData) => siteData?.publicPageSlug
    ? `/api/pager/${encodeURIComponent(siteData.publicPageSlug)}`
    : null;

  globalThis.SitePagerRequest = Object.freeze({ body, endpoint });
})();

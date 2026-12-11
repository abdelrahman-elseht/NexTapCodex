/* Owner pager notifications only. This worker never handles fetch events. */
/* global self, URL, TextEncoder, btoa */
self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = {}; }
  const isTest = payload.kind === "test";
  const table = String(payload.table ?? "");
  const name = typeof payload.name === "string" ? payload.name : "";
  const items = Array.isArray(payload.items) ? payload.items : [];
  const summary = items.map((item) => `${item.q ?? 1} × ${item.n ?? ""}${Array.isArray(item.o) && item.o.length ? ` (${item.o.join(", ")})` : ""}`).join("; ");
  // Words follow the phone's language: Arabic phones get Arabic, every other phone English.
  const ar = String(self.navigator?.language ?? "").toLowerCase().startsWith("ar");
  const words = ar ? { test: "اختبار الرنين", table: "طاولة", order: "طلب جديد" } : { test: "Test ring", table: "Table", order: "New order" };
  const body = isTest ? words.test : [summary, payload.note].filter(Boolean).join(" · ");
  // A tap opens this order on the page that sent it. Ids are checked so the address stays inside the owner app.
  const safeId = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(value);
  const pagePath = safeId(payload.b) && safeId(payload.p)
    ? `/owner/businesses/${payload.b}/pages/${payload.p}/pager-devices` : "/owner/";
  const order = isTest ? null : { table, name, items: items.slice(0, 40), note: typeof payload.note === "string" ? payload.note : "", truncated: Number(payload.truncated) || 0, receivedAt: Date.now() };
  event.waitUntil(self.registration.showNotification(isTest ? words.test : `${words.table} ${table}${name ? ` · ${name}` : ""}`, {
    body: body || words.order,
    dir: ar ? "rtl" : "auto",
    lang: ar ? "ar" : "en",
    icon: "/icon-192.png",
    // one notification per request: two orders from the same table must not replace each other
    tag: `pager-${table || "test"}-${Date.now()}`,
    renotify: true,
    vibrate: [250, 100, 250, 100, 500],
    requireInteraction: true,
    data: { url: pagePath, order },
  }));
});

// The order travels only inside the notification: it is put in the address after `#`, which never reaches a server,
// and the owner app shows it only once the owner's own sign-in and access to that page are confirmed.
function orderUrl(data) {
  const base = new URL(data?.url || "/owner/", self.location.origin);
  if (!base.pathname.startsWith("/owner/")) return new URL("/owner/", self.location.origin).href;
  if (data?.order) {
    const bytes = new TextEncoder().encode(JSON.stringify(data.order));
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    base.hash = `order=${btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  }
  return base.href;
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = orderUrl(event.notification.data);
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(new URL("/owner/", self.location.origin).href) && "focus" in client) {
        // An open owner app moves to the order itself; it stays signed in, so no new sign-in is asked.
        client.postMessage({ type: "nextap-pager-open", url: target });
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

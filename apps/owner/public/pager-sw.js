/* Owner pager notifications only. This worker never handles fetch events. */
/* global self, URL */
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
    data: { url: "/owner/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(event.notification.data?.url || "/owner/", self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(new URL("/owner/", self.location.origin).href) && "focus" in client) {
        await client.focus();
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

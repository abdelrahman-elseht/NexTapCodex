// What runs inside each real cashier page (added before the app's own scripts): the watcher that records, on the page's
// clock (the same machine as the driver, so the same Date.now()), what the cashier's screen shows, plus the few test-only
// switches: going offline, and ignoring one order's connection messages (--pages-drop). Excludes the clicks (screens.mjs).
export function watchPage() {
  localStorage.setItem("nextap-counter-mode", "1");
  localStorage.setItem("nextap.owner.counterRing", "1");
  const events = [], push = (e) => events.push({ t: Date.now(), ...e });
  const lt = window.__lt = { events, offline: false, drop: new Set(), sockets: new Set(), counts: { new: 0, making: 0, ready: 0 } };

  // no push service in a test browser: subscribing "works", so the app does not show alerts as failed
  const subscription = { endpoint: "https://loadtest.invalid/push", toJSON: () => ({ endpoint: "https://loadtest.invalid/push", keys: { p256dh: "x", auth: "x" } }), unsubscribe: async () => true };
  if (window.PushManager) { PushManager.prototype.subscribe = async () => subscription; PushManager.prototype.getSubscription = async () => subscription; }

  const Real = window.WebSocket, onmessage = Object.getOwnPropertyDescriptor(Real.prototype, "onmessage");
  window.WebSocket = class extends Real {
    constructor(url, protocols) {
      if (lt.offline) throw new Error("loadtest: offline");
      super(url, protocols);
      lt.sockets.add(this);
    }
    set onmessage(handler) {
      onmessage.set.call(this, handler && ((event) => {
        if (typeof event.data !== "string" || ![...lt.drop].some((id) => event.data.includes(id))) { handler.call(this, event); return; }
        // the lists of a catch-up keep their other orders
        const message = JSON.parse(event.data);
        if (message.type !== "hello" && message.type !== "missed") return;
        const list = message.type === "hello" ? "waiting" : "orders";
        message[list] = message[list]?.filter((one) => !lt.drop.has(one.id));
        handler.call(this, new MessageEvent("message", { data: JSON.stringify(message) }));
      }));
    }
    get onmessage() { return onmessage.get.call(this); }
  };

  const muted = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "muted");
  Object.defineProperty(HTMLMediaElement.prototype, "muted", { configurable: true, get: muted.get, set(value) { push({ e: "sound", on: !value }); muted.set.call(this, value); } });

  const painted = (e) => requestAnimationFrame(() => setTimeout(() => push({ ...e, painted: Date.now() }), 0));
  const text = (node) => (node?.textContent ?? "").replace(/\s+/g, " ").trim();
  const money = (node) => node ? Math.round(Number(text(node).replace(/[^\d.]/g, "")) * 100) : null;

  /** The order as the open order in New, or the red screen, shows it. */
  const openItems = (article) => [...(article.querySelector("ul")?.children ?? [])].map((li) => ({ line: text(li.querySelector("p > span")), o: [...li.querySelectorAll("ul li")].map(text) }));
  const ringItems = (box) => [...box.querySelectorAll("[data-ring-item]")].map((li) => ({ line: `${text(li.querySelector(":scope > div > span"))} ${text(li.querySelector(":scope > div > div > p"))}`, o: [...li.querySelectorAll("ul li")].map(text) }));
  const titleOf = (node) => text(node.querySelector(node.dataset.testid === "order-row" ? "span > span" : "h2"));
  const ringName = () => { const box = document.querySelector('[data-testid="ring-order"]'); return box ? text(box.querySelector('p[dir="auto"]')) : ""; };

  const shown = { new: new Set(), making: new Set() };
  let ring = new Set(), ringOpen = false, leaving = null, switching = null, selected, newCount = 0;
  const marked = new Set(), once = (key, e) => { if (!marked.has(key)) { marked.add(key); push(e); } };

  function scan() {
    const tabs = [...document.querySelectorAll('[role="tab"][data-tab]')];
    for (const tab of tabs) { const name = tab.dataset.tab; if (name in lt.counts) lt.counts[name] = Number(/\d+/.exec(tab.textContent)?.[0] ?? 0); }
    const tab = tabs.find((one) => one.getAttribute("aria-selected") === "true")?.dataset.tab;
    if (tab && tab !== selected) { selected = tab; push({ e: "selected", tab }); }
    // New's count rises before any card when another tab is open
    if (lt.counts.new > newCount) push({ e: "count", by: lt.counts.new - newCount });
    newCount = lt.counts.new;
    if (switching && tab === switching.tab) { painted({ e: "tab", tab, from: switching.t, open: lt.counts.new + lt.counts.making }); switching = null; }
    if (tab === "new" || tab === "making") {
      const now = new Map(), wide = innerWidth >= 900;
      for (const node of document.querySelectorAll("#orders-panel [data-order-key]")) {
        if (node.closest(".nx-row-out")) continue;
        const key = node.dataset.orderKey, nodes = now.get(key) ?? [];
        if (nodes.some((other) => !wide || other.dataset.testid === node.dataset.testid)) once(`dup:${tab}:${key}`, { e: "dup", key, where: tab });
        now.set(key, [...nodes, node]);
      }
      for (const [key, nodes] of now) {
        if (!shown[tab].has(key)) {
          const node = nodes.find((one) => one.dataset.testid === "order-row") ?? nodes[0];
          push({ e: "in", tab, key, title: titleOf(node), ...(node.dataset.testid === "order-row" ? { summary: text(node.querySelector(".line-clamp-2")) } : {}) });
        }
        if (tab !== "new") continue;
        if (nodes.some((node) => node.querySelector('[data-testid="late-badge"]'))) once(`late:${key}`, { e: "late", key });
        if (nodes.some((node) => /cancelled this order/.test((node.dataset.testid === "order-row" ? node.parentElement : node).textContent))) once(`cancel:${key}`, { e: "cancelled", key });
      }
      for (const key of shown[tab]) if (!now.has(key)) {
        push({ e: "out", tab, key });
        if (leaving && leaving.key === key) { painted({ e: "left", action: leaving.action, key, from: leaving.t, open: leaving.open }); leaving = null; }
      }
      shown[tab] = new Set(now.keys());
    }
    const dialog = document.querySelector('[role="alertdialog"]');
    if (Boolean(dialog) !== ringOpen) { ringOpen = Boolean(dialog); push({ e: "ringScreen", on: ringOpen }); }
    const names = [];
    if (dialog) {
      const open = ringName();
      if (open) names.push(open);
      for (const line of dialog.querySelectorAll('[data-testid="ring-line"]')) names.push(text(line.querySelector("span > span > span:nth-child(2)")));
      for (const name of names) if (name && names.indexOf(name) !== names.lastIndexOf(name)) once(`ringdup:${name}`, { e: "dup", name, where: "ring" });
      if (open && dialog.querySelector('[data-testid="ring-order"] [data-testid="late-badge"]')) once(`ringlate:${open}`, { e: "late", name: open, ring: true });
      if (open && dialog.querySelector('[data-testid="ring-cancelled"]')) once(`ringcancel:${open}`, { e: "cancelled", name: open, ring: true });
    }
    for (const name of names) if (name && !ring.has(name)) push({ e: "ring", name });
    // the red screen's confirm: the order has left when it is no longer listed there (New underneath records its own)
    ring = new Set(names);
  }
  new MutationObserver(scan).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["aria-selected", "class"] });

  document.addEventListener("click", (event) => {
    const target = event.target.closest?.("button");
    if (!target) return;
    const t = Date.now(), id = target.dataset.testid, open = lt.counts.new + lt.counts.making;
    if (target.dataset.tab) switching = { tab: target.dataset.tab, t };
    if (id === "confirm-order" || id === "cashier-ready") {
      const article = target.closest("[data-order-key]"), key = article.dataset.orderKey;
      leaving = { key, t, open, action: id === "confirm-order" ? "confirm" : "ready" };
      push({ e: "tap", action: leaving.action, key, ...(id === "confirm-order" ? { title: text(article.querySelector("h2")), items: openItems(article), total: money(target.querySelector("bdi")) } : {}) });
    }
    if (id === "ring-confirm") {
      const box = document.querySelector('[data-testid="ring-order"]'), name = ringName();
      push({ e: "tap", action: "confirm", name, items: ringItems(box), total: money(target.querySelector("bdi")) });
      // the same tap takes the order out of New underneath
      const card = [...document.querySelectorAll("#orders-panel [data-order-key]")].find((node) => titleOf(node).endsWith(`· ${name}`));
      if (card) leaving = { key: card.dataset.orderKey, t, open, action: "confirm" };
    }
  }, true);

  const seenNotes = new Set();
  setInterval(async () => {
    try {
      const registration = await navigator.serviceWorker.getRegistration("/owner/");
      for (const note of (await registration?.getNotifications()) ?? []) if (!seenNotes.has(note.tag)) {
        seenNotes.add(note.tag);
        const id = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.exec(note.tag)?.[0];
        if (id) push({ e: "note", key: id, cancel: note.tag.startsWith("nextap-cancel-") });
      }
    } catch { /* no worker yet */ }
  }, 200);
  new PerformanceObserver((list) => { for (const entry of list.getEntries()) push({ e: "long", ms: entry.duration, open: lt.counts.new + lt.counts.making }); }).observe({ type: "longtask", buffered: true });
}

/** What the cashier can press now; also hands over the events recorded since the last look. */
export function lookAtPage() {
  const lt = window.__lt, one = (selector) => document.querySelector(selector);
  const dialog = one('[role="alertdialog"]');
  const main = dialog?.querySelector('[data-testid="ring-confirm"],[data-testid="ring-open"],[data-testid="ring-stop"],[data-testid="ring-next"]');
  const box = dialog?.querySelector('[data-testid="ring-order"]');
  const tab = one('[role="tab"][aria-selected="true"]')?.dataset.tab;
  return { events: lt.events.splice(0), tab, counts: { ...lt.counts }, window: Boolean(one('[role="dialog"]')),
    ring: dialog && main ? { button: main.dataset.testid, disabled: main.disabled, name: (box?.querySelector('p[dir="auto"]')?.textContent ?? "").trim() } : null,
    openKey: one('[data-testid="open-order"]')?.dataset.orderKey ?? null };
}

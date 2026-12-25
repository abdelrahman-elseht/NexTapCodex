/* Owner preview editor bridge: the page as guests see it, on which a press changes or picks a part, plus parent messaging.
   On Home a pressed band is framed, the rest fades, and a bar at the bottom moves or hides it; a hidden band leaves a strip
   with Show. Everything else (the top of the page, Menu, Cart) opens its editor at once. Loaded only when
   html[data-nextap-editor]; it never changes profile data. The markers it reads are set by
   src/profile-ui/site/site-editor-marks.ts (server) and public/profile-assets/site/editor-marks.js (catalog).
   Message contract: apps/owner/screens/live-editor/bridge-messages.ts (do not change without the owner app). */
/* global document, parent, location, window, innerHeight, addEventListener, requestAnimationFrame, getComputedStyle, matchMedia, MutationObserver, performance, URLSearchParams */
(() => {
  "use strict";
  // The owner's own app language (the Edit frame's ?ui=en|ar), not the page's: an Arabic owner editing an English page
  // still reads Arabic words. Without it (an old link), the page language decides.
  const ui = new URLSearchParams(location.search).get("ui");
  const ar = (ui === "ar" || ui === "en" ? ui : document.documentElement.lang) === "ar";
  const labels = ar
    ? { change: "تغيير", close: "إغلاق", up: "تحريك لأعلى", down: "تحريك لأسفل", hide: "إخفاء", show: "إظهار", hidden: "مخفي عن العملاء: {part}" }
    : { change: "Change", close: "Close", up: "Move up", down: "Move down", hide: "Hide", show: "Show", hidden: "{part} is hidden from guests" };
  // Human names for the bar and the hidden strips; a raw section id must never show to the owner.
  const sectionNames = ar
    ? { "profile-hero": "بيانات النشاط", "add-contact": "زر حفظ جهة الاتصال", "contact-actions": "أزرار التواصل", update: "شريط التحديث", services: "الخدمات", "top-picks": "الاختيارات المميزة", reviews: "التقييمات", about: "نبذة عنا", gallery: "معرض الصور", "social-links": "روابط التواصل", "opening-hours": "ساعات العمل", branches: "الفروع", faq: "الأسئلة", "payment-options": "طرق الدفع", "profile-footer": "شعار التذييل", wifi: "الواي فاي", "order-charges": "الرسوم والعروض", "order-modes": "نوع الطلب", "visitor-messages": "رسائل الأزرار", "catalog-products": "المنتجات", "catalog-categories": "الفئات", "catalog-offers": "العروض" }
    : { "profile-hero": "Business details", "add-contact": "Save contact button", "contact-actions": "Contact buttons", update: "Update banner", services: "Services", "top-picks": "Top picks", reviews: "Reviews", about: "About", gallery: "Gallery", "social-links": "Social links", "opening-hours": "Opening hours", branches: "Locations", faq: "Questions", "payment-options": "Payment options", "profile-footer": "Footer logo", wifi: "Wi-Fi", "order-charges": "Charges and offers", "order-modes": "Order type", "visitor-messages": "Button messages", "catalog-products": "Products", "catalog-categories": "Categories", "catalog-offers": "Offers" };
  // The bands of Home, the parts that can move and be hidden on the page guests see (site-profile-bands.ts). The parts of
  // the top (contacts, news, quick buttons) and the footer have a fixed place: a press changes them.
  const movable = new Set(["services", "top-picks", "reviews", "about", "gallery", "social-links", "opening-hours", "branches", "faq", "payment-options"]);
  // Tab index to panel name, as the bottom navigation orders them (shell.js).
  const panels = ["home", "catalog", "cart"];
  const arrowUp = "M12 19V5M6 11l6-6 6 6";
  const arrowDown = "M12 5v14M6 13l6 6 6-6";
  const eyeOff = "M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.9 3.7M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2";
  const cross = "M6 6l12 12M18 6L6 18";
  const send = (message) => parent.postMessage(message, location.origin);
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Preview reloads must not restore an old horizontal page offset: the 390px prototype canvas can
  // temporarily widen the document during a dialog morph.
  if ("scrollRestoration" in globalThis.history) globalThis.history.scrollRestoration = "manual";
  globalThis.scrollTo(0, globalThis.scrollY);
  const root = document.documentElement;
  root.dataset.arrange = "true";

  // The pressed band: framed by one fixed box whose shadow fades everything else, with the bar over the bottom of the page.
  let picked = null;
  let pickedItem = null;
  let frame = 0;
  let following = 0;
  let followUntil = 0;

  const veil = document.createElement("div");
  veil.className = "nextap-arrange-frame";
  veil.hidden = true;
  const toolbar = document.createElement("div");
  toolbar.className = "nextap-editor-toolbar";
  toolbar.dir = ar ? "rtl" : "ltr";
  toolbar.hidden = true;
  document.body.append(veil, toolbar);

  function svgIcon(path, size) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function button(label, onClick, path) {
    const made = document.createElement("button");
    made.type = "button";
    if (path) made.innerHTML = svgIcon(path, 22);
    const text = document.createElement("span");
    text.textContent = label;
    made.append(text);
    made.addEventListener("click", onClick);
    return made;
  }

  // The cart's confirm button is drawn by cart.js after the page loads, so it is tagged here: a tap on it edits the words
  // of the WhatsApp messages (Book now and the order). The empty cart's "Browse the menu" button is not it.
  const tagLate = () => {
    for (const button of document.querySelectorAll("#cart-summary .cart-confirm:not(.cart-browse):not([data-edit-section])")) button.dataset.editSection = "visitor-messages";
  };
  const targets = () => { tagLate(); return [...document.querySelectorAll("[data-edit-section]")]; };
  const sectionOf = (node) => node?.closest?.("[data-edit-section]");
  // Catalog product sections open the add window by default (a product is added to a category).
  const primaryAction = (name) => (name === "catalog-products" ? "add" : "edit");

  // editor-marks.js puts an example offer on a menu with none; guests see no offers there, so the band goes again, as
  // catalog.js leaves it.
  const exampleOffer = document.querySelector(".offer.nextap-editor-sample");
  if (exampleOffer && root.dataset.editReal === "true") {
    const offers = exampleOffer.parentElement;
    offers.replaceChildren();
    offers.parentElement.style.display = "none";
    const hero = offers.closest(".hero");
    if (hero) hero.style.height = "auto";
  }

  const isHidden = (band) => band.dataset.editHidden === "true";
  /** The bands of Home the owner can see on this page, in their order: drawn ones and hidden ones (as their strips). */
  const bands = () => [...document.querySelectorAll("#page-home .band[data-edit-section]")].filter((band) => movable.has(band.dataset.editSection));
  const seen = () => bands().filter((band) => isHidden(band) || !band.hidden);
  const stripOf = (name) => document.querySelector(`.nextap-arrange-strip[data-strip="${name}"]`);

  // A hidden band keeps its place as a strip only the owner sees.
  function syncStrips() {
    for (const band of bands()) {
      const name = band.dataset.editSection;
      let strip = stripOf(name);
      if (!isHidden(band)) { strip?.remove(); continue; }
      if (!strip) {
        strip = document.createElement("div");
        strip.className = "nextap-arrange-strip";
        strip.dataset.strip = name;
        strip.dir = ar ? "rtl" : "ltr";
        const box = document.createElement("div");
        box.innerHTML = svgIcon(eyeOff, 18);
        const text = document.createElement("span");
        text.textContent = labels.hidden.replace("{part}", sectionNames[name] || name);
        box.append(text, button(labels.show, () => send({ type: "nextap-editor:section", section: name, action: "show" })));
        strip.append(box);
      }
      if (strip.nextElementSibling !== band) band.before(strip);
    }
  }

  // A section is not shown when it sits in a hidden element or in a bottom-navigation page that is not the open one.
  function isShown(node) {
    if (node.closest("[hidden]")) return false;
    const page = node.closest(".page");
    return !page || getComputedStyle(page).visibility !== "hidden";
  }

  // Wrapper sections use display: contents, so their box is the union of their children.
  function rectOf(node) {
    const rect = node.getBoundingClientRect();
    if (rect.width && rect.height) return rect;
    const boxes = [...node.children].map((child) => child.getBoundingClientRect()).filter((box) => box.width && box.height);
    if (!boxes.length) return rect;
    const left = Math.min(...boxes.map((box) => box.left));
    const top = Math.min(...boxes.map((box) => box.top));
    const right = Math.max(...boxes.map((box) => box.right));
    const bottom = Math.max(...boxes.map((box) => box.bottom));
    return { left, top, right, bottom, x: left, y: top, width: right - left, height: bottom - top };
  }

  // The frame follows its band while the page scrolls or the band moves.
  function refresh() {
    frame = 0;
    if (picked && (!picked.isConnected || !isShown(picked) || isHidden(picked))) unpick();
    if (!picked) return;
    const rect = rectOf(picked);
    Object.assign(veil.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(refresh);
  }

  // A bottom-navigation switch, a move and a scroll take up to about a second; the frame follows until they settle.
  function follow(ms) {
    followUntil = Math.max(followUntil, performance.now() + ms);
    const step = () => {
      schedule();
      if (performance.now() < followUntil) following = requestAnimationFrame(step);
      else following = 0;
    };
    if (!following) following = requestAnimationFrame(step);
  }

  // The section's own context (the category of a catalog product section), or the context of an add card.
  function contextOf(node) {
    const raw = node?.dataset?.editContext;
    if (!raw) return null;
    try {
      const value = JSON.parse(raw);
      return value && typeof value.category === "string" ? { category: value.category } : null;
    } catch {
      return null;
    }
  }

  function choose(section, item, action, targetNode, context) {
    if (!section) return;
    const name = section.dataset.editSection;
    const match = item === null ? null : [...section.querySelectorAll("[data-edit-item]")].find((node) => node.dataset.editItem === String(item));
    const rect = rectOf(targetNode || match || section);
    // Catalog ids are strings; profile list indexes are numbers (bridge-messages.ts).
    const itemValue = item === null ? null : name.startsWith("catalog-") ? String(item) : Number(item);
    send({ type: "nextap-editor:select", section: name, item: itemValue, action, context: context ?? null, rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height } });
  }

  function unpick() {
    if (!picked) return;
    picked = null;
    veil.hidden = true;
    toolbar.hidden = true;
  }

  // The bar: the part's name between Close and Change, then Move up, Move down and Hide. It covers the bottom navigation,
  // so Close (or a second press on the part) brings that back.
  function drawBar() {
    const name = picked.dataset.editSection;
    const order = seen();
    const at = order.indexOf(picked);
    const move = (step, action) => () => {
      const past = seen()[seen().indexOf(picked) + step];
      if (past) send({ type: "nextap-editor:section", section: name, action, past: past.dataset.editSection });
    };
    const label = document.createElement("span");
    label.className = "nextap-editor-toolbar-label";
    label.textContent = sectionNames[name] || name;
    const change = button(labels.change, () => choose(picked, pickedItem, "edit", null, contextOf(picked)));
    change.className = "nextap-editor-change";
    const up = button(labels.up, move(-1, "move-up"), arrowUp);
    const down = button(labels.down, move(1, "move-down"), arrowDown);
    up.disabled = at <= 0;
    down.disabled = at >= order.length - 1;
    const close = button("", unpick, cross);
    close.className = "nextap-editor-close";
    close.setAttribute("aria-label", labels.close);
    // A keyboard user's place in the bar is kept when it is drawn again.
    const focused = document.hasFocus() ? [...toolbar.children].indexOf(document.activeElement) : -1;
    // The help lessons find the first four by their order (apps/owner/help/tour/preview.ts).
    toolbar.replaceChildren(label, change, up, down, button(labels.hide, () => send({ type: "nextap-editor:section", section: name, action: "hide" }), eyeOff), close);
    const again = toolbar.children[focused];
    if (again) (again.disabled ? toolbar.children[focused === 2 ? 3 : 2] : again).focus();
  }

  // Scrolls the page so the pressed or moved band shows between the top of the page and the bar.
  function reveal(band) {
    const page = band.closest(".page");
    if (!page) return;
    const box = page.getBoundingClientRect();
    const rect = rectOf(band);
    // Room under the band for the bar and the owner app's Undo line.
    const bottom = innerHeight - toolbar.offsetHeight - 64;
    const need = rect.top < box.top ? rect.top - box.top : rect.bottom > bottom ? Math.min(rect.bottom - bottom, rect.top - box.top) : 0;
    if (Math.abs(need) < 2 || !box.height) return;
    const px = need * (page.clientHeight / box.height);
    if (window.SiteGlide) window.SiteGlide.by(page, px);
    else page.scrollTop += px;
    follow(900);
  }

  function pick(band, item) {
    if (picked === band && pickedItem === item) return unpick();
    picked = band;
    pickedItem = item;
    drawBar();
    toolbar.hidden = false;
    veil.hidden = false;
    refresh();
    reveal(band);
  }

  // The owner app holds the order and what is hidden (after a move, hide, show or undo). The bands are put that way at once,
  // each gliding from where it was, so nothing loads again.
  function arrange(order, hidden) {
    const current = bands();
    if (!current.length) return;
    const movers = () => [...bands(), ...document.querySelectorAll(".nextap-arrange-strip")];
    const before = new Map(movers().map((node) => [node, node.getBoundingClientRect().top]));
    const sorted = order.map((name) => current.find((band) => band.dataset.editSection === name)).filter(Boolean);
    const rest = current.filter((band) => !sorted.includes(band));
    const after = current[current.length - 1].nextSibling;
    const parentNode = current[0].parentNode;
    const next = [...sorted, ...rest];
    if (next.some((band, index) => band !== current[index])) for (const band of next) parentNode.insertBefore(band, after);
    for (const band of next) {
      if (hidden.includes(band.dataset.editSection)) band.dataset.editHidden = "true";
      else delete band.dataset.editHidden;
    }
    syncStrips();
    // Measured before the parts start sliding, so it reads where the moved part ends up.
    if (picked && !isHidden(picked)) {
      drawBar();
      reveal(picked);
    }
    if (!still()) for (const node of movers()) {
      const box = node.getBoundingClientRect();
      // getBoundingClientRect is in screen pixels, translate in the zoomed page's own.
      const scale = node.offsetWidth ? box.width / node.offsetWidth : 1;
      const from = before.has(node) ? (before.get(node) - box.top) / scale : 0;
      if (from) node.animate?.({ translate: [`0 ${from}px`, "0 0"] }, { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
      else if (!before.has(node)) node.animate?.({ opacity: [0, 1] }, { duration: 200 });
    }
    follow(400);
  }

  // Panel switch through the bottom navigation: the tab buttons carry data-index (shell.js).
  const activePanel = () => panels[Number(document.querySelector(".tab[aria-current=page]")?.dataset.index ?? 0)] || "home";

  function showPanel(panel) {
    const tab = document.querySelector(`.tab[data-index="${panels.indexOf(panel)}"]`);
    if (tab && activePanel() !== panel) tab.click();
    follow(1000);
  }

  addEventListener("scroll", schedule, true);
  addEventListener("resize", schedule);
  // The prototype scrolls inside .stage and its pages (capture catches them). Tab switches slide the pages, so the frame
  // follows for a moment.
  document.addEventListener("click", (event) => {
    if (!event.target.closest?.(".tab")) return;
    unpick();
    follow(1000);
  });
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  // The owner app's line above the page names the open tab: a tap or a swipe changes it.
  let panel = activePanel();
  const tabs = new MutationObserver(() => {
    if (activePanel() === panel) return;
    panel = activePanel();
    unpick();
    send({ type: "nextap-editor:panel", panel });
  });
  for (const tab of document.querySelectorAll(".tab")) tabs.observe(tab, { attributes: true, attributeFilter: ["aria-current"] });

  // Taps: section clicks and their items. Controls that keep their normal behaviour pass through: the order type
  // segment and the customer inputs, SEE MORE, and the bottom navigation (not inside a section, so it is never intercepted).
  document.addEventListener("click", (event) => {
    if (event.target.closest?.(".nextap-editor-toolbar,.nextap-arrange-strip,.tabbar")) return;
    if (event.target.closest?.("input,textarea,select,.cart-seg,.see-more,[data-see-more]")) return;
    const section = sectionOf(event.target);
    if (!section) return unpick();
    const add = event.target.closest?.("[data-editor-action=add]");
    const item = event.target.closest?.("[data-edit-item]");
    event.preventDefault();
    event.stopImmediatePropagation();
    if (add && section.contains(add)) {
      choose(section, null, "add", add, contextOf(add) ?? contextOf(section));
      return;
    }
    if (movable.has(section.dataset.editSection) && section.matches("#page-home .band")) {
      pick(section, item && section.contains(item) ? item.dataset.editItem : null);
      return;
    }
    unpick();
    if (item && section.contains(item)) {
      choose(section, item.dataset.editItem, "edit", item, null);
      return;
    }
    choose(section, null, primaryAction(section.dataset.editSection), null, contextOf(section));
  }, true);

  // Each part is also reached with the keyboard: Enter or Space presses it, Escape lets a picked one go. A wrapper with
  // no box of its own lends its first child.
  for (const section of targets()) {
    const node = getComputedStyle(section).display === "contents" ? section.firstElementChild : section;
    if (!node || node.matches("a,button,input,select,textarea,[tabindex]")) continue;
    node.tabIndex = 0;
    node.dataset.editFocus = "true";
    node.setAttribute("role", "group");
    node.setAttribute("aria-label", sectionNames[section.dataset.editSection] || section.dataset.editSection);
  }
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && picked) {
      const was = picked;
      unpick();
      was.focus();
    }
    if ((event.key !== "Enter" && event.key !== " ") || !event.target.dataset?.editFocus) return;
    event.preventDefault();
    event.target.click();
    if (picked) toolbar.querySelector("button:nth-of-type(2):not(:disabled),button:nth-of-type(3)")?.focus();
  });

  // Links and dialog triggers that are not sections (product cards and Wi-Fi live in sections; this covers the rest) do nothing in the editor.
  document.addEventListener("click", (event) => {
    if (event.target.closest?.("a,[data-md-trigger]")) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener("submit", (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  addEventListener("message", (event) => {
    if (event.origin !== location.origin || event.source !== parent) return;
    const message = event.data;
    if (message?.type === "nextap-editor:arrange" && Array.isArray(message.order) && Array.isArray(message.hidden)) arrange(message.order, message.hidden);
    if (message?.type === "nextap-editor:unpick") unpick();
    if (message?.type === "nextap-editor:panel" && panels.includes(message.panel)) showPanel(message.panel);
  });

  syncStrips();
  // One entry per section id; a section is a sample when any of its elements shows sample content, or when the page has
  // nothing of it (the server's list: the preview draws the page as guests see it, without examples).
  const sampleIds = new Set([...targets().filter((node) => node.dataset.editSample === "true").map((node) => node.dataset.editSection),
    ...(root.dataset.editSamples || "").split(" ").filter(Boolean), ...(exampleOffer && root.dataset.editReal === "true" ? ["catalog-offers"] : [])]);
  const ids = [...new Set([...targets().map((node) => node.dataset.editSection), ...sampleIds])];
  send({
    type: "nextap-editor:ready",
    panel,
    sections: ids.map((id) => ({ id, sample: sampleIds.has(id) })),
  });
  requestAnimationFrame(() => globalThis.scrollTo(0, globalThis.scrollY));
})();

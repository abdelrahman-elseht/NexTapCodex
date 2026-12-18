/* Owner preview editor bridge for the prototype page: edit pills (with their Example and Hidden tags), the section toolbar, and parent messaging.
   Loaded only when html[data-nextap-editor]; it never mutates profile data. The markers it reads are set by
   src/profile-ui/site/site-editor-marks.ts (server) and public/profile-assets/site/editor-marks.js (catalog).
   Message contract: apps/owner/screens/live-editor/bridge-messages.ts (do not change without the owner app). */
/* global document, parent, location, innerWidth, innerHeight, addEventListener, requestAnimationFrame, getComputedStyle, MutationObserver, performance, URLSearchParams */
(() => {
  "use strict";
  // The owner's own app language (the Edit frame's ?ui=en|ar), not the page's: an Arabic owner editing an English page
  // still reads Arabic pills. Without it (an old link), the page language decides as before.
  const ui = new URLSearchParams(location.search).get("ui");
  const ar = (ui === "ar" || ui === "en" ? ui : document.documentElement.lang) === "ar";
  const labels = ar
    ? { edit: "تعديل", add: "+ إضافة", example: "مثال", hidden: "مخفي", up: "لأعلى", down: "لأسفل", hide: "إخفاء", show: "إظهار" }
    : { edit: "Edit", add: "+ Add", example: "Example", hidden: "Hidden", up: "Move up", down: "Move down", hide: "Hide", show: "Show" };
  // Human names for the selection toolbar; a raw section id must never show to the owner.
  const sectionNames = ar
    ? { "profile-hero": "بيانات النشاط", "add-contact": "زر حفظ جهة الاتصال", "contact-actions": "أزرار التواصل", update: "شريط التحديث", services: "الخدمات", "top-picks": "الاختيارات المميزة", reviews: "التقييمات", about: "نبذة عنا", gallery: "معرض الصور", "social-links": "روابط التواصل", "opening-hours": "ساعات العمل", branches: "الفروع", faq: "الأسئلة الشائعة", "payment-options": "طرق الدفع", "profile-footer": "شعار التذييل", wifi: "الواي فاي", "order-charges": "الرسوم والعروض", "order-modes": "نوع الطلب", "visitor-messages": "رسائل الأزرار", "catalog-products": "المنتجات", "catalog-categories": "الفئات", "catalog-offers": "العروض" }
    : { "profile-hero": "Business details", "add-contact": "Save contact button", "contact-actions": "Contact buttons", update: "Update banner", services: "Services", "top-picks": "Top picks", reviews: "Reviews", about: "About", gallery: "Gallery", "social-links": "Social links", "opening-hours": "Opening hours", branches: "Branches", faq: "FAQs", "payment-options": "Payment options", "profile-footer": "Footer logo", wifi: "Wi-Fi", "order-charges": "Charges and offers", "order-modes": "Order type", "visitor-messages": "Button messages", "catalog-products": "Products", "catalog-categories": "Categories", "catalog-offers": "Offers" };
  const movable = new Set(["add-contact", "update", "contact-actions", "services", "top-picks", "reviews", "about", "gallery", "social-links", "opening-hours", "branches", "faq", "payment-options", "wifi"]);
  // Tab index to panel name, as the bottom navigation orders them (shell.js).
  const panels = ["home", "catalog", "cart"];
  const pencil = "M3 17.25V21h3.75L17.8 9.95l-3.75-3.75L3 17.25zM20.7 7.05a1 1 0 0 0 0-1.4l-2.35-2.35a1 1 0 0 0-1.4 0l-1.8 1.8 3.75 3.75z";
  const arrowUp = "M6 15l6-6 6 6";
  const arrowDown = "M6 9l6 6 6-6";
  const rtl = () => document.documentElement.dir === "rtl";
  const send = (message) => parent.postMessage(message, location.origin);
  // Preview reloads must not restore an old horizontal page offset: the 390px prototype canvas can
  // temporarily widen the document during a dialog morph, which otherwise shifts fixed editor pills.
  if ("scrollRestoration" in globalThis.history) globalThis.history.scrollRestoration = "manual";
  globalThis.scrollTo(0, globalThis.scrollY);

  // Each editable section owns one pill (tagged "Example" when it shows sample content). Pills are fixed-position
  // overlays in body, outside the zoomed .app, so they never change the page layout and are measured in screen pixels.
  const marks = new Map();
  let selected = null;
  let frame = 0;
  let following = 0;

  const toolbar = document.createElement("div");
  toolbar.className = "nextap-editor-toolbar";
  toolbar.hidden = true;
  document.body.append(toolbar);

  function svgIcon(path, size) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  function toolbarButton(label, onClick, path) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.title = label;
    if (path) button.innerHTML = svgIcon(path, 15);
    else button.textContent = label;
    button.addEventListener("click", onClick);
    return button;
  }

  // The cart's confirm button is drawn by cart.js after the page loads, so it is tagged here: a tap on it edits the words
  // of the WhatsApp messages (Book now and the order). The empty cart's "Browse the menu" button is not it.
  // The "+ Add" cards (site-editor-marks.ts on the server, editor-marks.js for the catalog) and the example offer are written in
  // English (editor-marks.js has a tight size budget), so they are put in the owner's language here, once each (data-ui marks them done).
  const markWords = ar
    ? { "nextap-editor-add-product": ["إضافة منتج", "+ إضافة"], "nextap-editor-add-chip": ["إضافة فئة", "+ إضافة"], "nextap-editor-add-offer": ["إضافة عرض", "+ إضافة عرض"] }
    : null;
  function localizeMarks() {
    if (!markWords) return;
    for (const node of document.querySelectorAll(".nextap-editor-add-card:not([data-ui]),.nextap-editor-add-chip:not([data-ui])")) {
      node.dataset.ui = "ar";
      const words = markWords[[...node.classList].find((name) => name in markWords)] || ["إضافة", "+ إضافة"];
      node.setAttribute("aria-label", words[0]);
      const text = node.querySelector("span");
      if (text) text.textContent = words[1];
    }
    const sample = document.querySelector(".offer.nextap-editor-sample:not([data-ui])");
    if (sample) {
      sample.dataset.ui = "ar";
      const title = sample.querySelector(".offer-title");
      const detail = sample.querySelector(".offer-detail");
      if (title) title.textContent = "مثال على عرض";
      if (detail) detail.textContent = "يظهر حتى تضيف عرضًا.";
    }
  }
  const tagLate = () => {
    for (const button of document.querySelectorAll("#cart-summary .cart-confirm:not(.cart-browse):not([data-edit-section])")) button.dataset.editSection = "visitor-messages";
    localizeMarks();
  };
  const targets = () => { tagLate(); return [...document.querySelectorAll("[data-edit-section]")]; };
  const sectionOf = (node) => node?.closest?.("[data-edit-section]");
  // Catalog product sections open the add window by default (a product is added to a category).
  const primaryAction = (name) => (name === "catalog-products" ? "add" : "edit");
  const primaryLabel = (name) => (primaryAction(name) === "add" ? labels.add : labels.edit);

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

  function place(element, left, top) {
    const x = Math.max(6, Math.min(innerWidth - element.offsetWidth - 6, left));
    const y = Math.max(6, Math.min(innerHeight - element.offsetHeight - 6, top));
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
  }

  // Try the section corners and top edge, skipping positions that cover its controls or the bottom navigation.
  function pillBox(el, rect, section) {
    if (rect.bottom < 40 || rect.top > innerHeight - 40) return null;
    const nav = document.querySelector(".tabbar")?.getBoundingClientRect();
    // clientWidth excludes the scrollbar, so a pill never sits under it in a narrow frame
    const viewWidth = document.documentElement.clientWidth || innerWidth;
    const right = rtl() ? rect.left + 6 : rect.right - el.offsetWidth - 6;
    const left = rtl() ? rect.right - el.offsetWidth - 6 : rect.left + 6;
    const candidates = [
      { left: right, top: rect.top + 6 },
      { left: right, top: rect.top - el.offsetHeight - 4 },
      { left, top: rect.top + 6 },
      { left, top: rect.top - el.offsetHeight - 4 },
    ];
    const controls = [...(section?.querySelectorAll?.("a,button,input,textarea,select,[role=button]") ?? [])]
      .map((control) => control.getBoundingClientRect())
      .filter((box) => box.width && box.height);
    return candidates.find((candidate) => {
      const { left: x, top: y } = candidate;
      if (x < 6 || x + el.offsetWidth > viewWidth - 6 || y < 6 || y + el.offsetHeight > innerHeight - 6) return false;
      if (nav && nav.height && y + el.offsetHeight > nav.top && y < nav.bottom) return false;
      return !controls.some((control) => x < control.right && x + el.offsetWidth > control.left && y < control.bottom && y + el.offsetHeight > control.top);
    }) ?? null;
  }

  function createMark(section) {
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = "nextap-editor-pill";
    pill.innerHTML = `${svgIcon(pencil, 14)}<span>${primaryLabel(section.dataset.editSection)}</span>`;
    pill.addEventListener("click", (event) => {
      event.stopPropagation();
      choose(section, null, primaryAction(section.dataset.editSection), null, contextOf(section));
    });
    document.body.append(pill);
    const mark = { pill };
    marks.set(section, mark);
    return mark;
  }

  function syncHiddenLabel(mark, section) {
    const label = mark.pill.querySelector(".nextap-editor-hidden");
    const isHidden = section.dataset.editHidden === "true";
    mark.pill.classList.toggle("is-hidden", isHidden);
    if (isHidden && !label) {
      const chip = document.createElement("span");
      chip.className = "nextap-editor-hidden";
      chip.textContent = labels.hidden;
      mark.pill.append(chip);
    } else if (!isHidden && label) label.remove();
  }

  // "Example" sits inside the section's Edit pill (like "Hidden"), so it never floats over the section's own cards.
  function syncSampleLabel(mark, section) {
    const label = mark.pill.querySelector(".nextap-editor-sample-tag");
    const isSample = section.dataset.editSample === "true";
    if (isSample && !label) {
      const tag = document.createElement("span");
      tag.className = "nextap-editor-sample-tag";
      tag.textContent = labels.example;
      mark.pill.append(tag);
    } else if (!isSample && label) label.remove();
  }

  function refresh() {
    frame = 0;
    for (const [section, mark] of marks) {
      if (section.isConnected) continue;
      mark.pill.remove();
      marks.delete(section);
    }
    for (const section of targets()) {
      const mark = marks.get(section) ?? createMark(section);
      // Tags first: the pill's width decides where it fits.
      syncHiddenLabel(mark, section);
      syncSampleLabel(mark, section);
      const rect = rectOf(section);
      const box = isShown(section) ? pillBox(mark.pill, rect, section) : null;
      mark.pill.hidden = !box;
      if (box) place(mark.pill, box.left, box.top);
    }
    if (selected) {
      const rect = rectOf(selected);
      toolbar.hidden = !isShown(selected) || !rect.width;
      if (!toolbar.hidden) place(toolbar, rtl() ? rect.left + 6 : rect.right - toolbar.offsetWidth - 6, rect.top + 6);
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(refresh);
  }

  // A bottom-navigation switch and its slide take about a second; pills follow the moving pages until it settles.
  function follow(ms) {
    const until = performance.now() + ms;
    const step = () => {
      schedule();
      if (performance.now() < until) following = requestAnimationFrame(step);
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
    selected = section;
    const name = section.dataset.editSection;
    const match = item === null ? null : [...section.querySelectorAll("[data-edit-item]")].find((node) => node.dataset.editItem === String(item));
    const anchor = targetNode || match || section;
    const rect = rectOf(anchor);
    const label = document.createElement("span");
    label.className = "nextap-editor-toolbar-label";
    label.textContent = sectionNames[name] || name;
    const buttons = [label, toolbarButton(primaryLabel(name), () => send({ type: "nextap-editor:select", section: name, item: null, action: primaryAction(name), context: contextOf(section) }), pencil)];
    if (movable.has(name)) {
      const toggle = section.dataset.editHidden === "true" ? "show" : "hide";
      buttons.push(
        toolbarButton(labels.up, () => send({ type: "nextap-editor:section", section: name, action: "move-up" }), arrowUp),
        toolbarButton(labels.down, () => send({ type: "nextap-editor:section", section: name, action: "move-down" }), arrowDown),
        toolbarButton(labels[toggle], () => send({ type: "nextap-editor:section", section: name, action: toggle })),
      );
    }
    toolbar.replaceChildren(...buttons);
    toolbar.hidden = false;
    place(toolbar, rtl() ? rect.left + 6 : rect.right - toolbar.offsetWidth - 6, rect.top + 6);
    // Catalog ids are strings; profile list indexes are numbers (bridge-messages.ts).
    const itemValue = item === null ? null : name.startsWith("catalog-") ? String(item) : Number(item);
    send({ type: "nextap-editor:select", section: name, item: itemValue, action, context: context ?? null, rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height } });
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
  // The prototype scrolls inside .stage and its pages (capture catches them). Tab switches slide the pages, so the pills follow for a moment.
  document.addEventListener("click", (event) => {
    if (event.target.closest?.(".tab")) follow(1000);
  });
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });

  // Taps that edit: section clicks and their items. Controls that keep their normal behaviour pass through: the order type
  // segment and the customer inputs, SEE MORE, and the bottom navigation (not inside a section, so it is never intercepted).
  document.addEventListener("click", (event) => {
    if (event.target.closest?.(".nextap-editor-toolbar,.nextap-editor-pill")) return;
    if (event.target.closest?.("input,textarea,select,.cart-seg,.see-more,[data-see-more]")) return;
    const section = sectionOf(event.target);
    if (!section) return;
    const add = event.target.closest?.("[data-editor-action=add]");
    const item = event.target.closest?.("[data-edit-item]");
    event.preventDefault();
    event.stopImmediatePropagation();
    if (add && section.contains(add)) {
      choose(section, null, "add", add, contextOf(add) ?? contextOf(section));
      return;
    }
    if (item && section.contains(item)) {
      choose(section, item.dataset.editItem, "edit", item, null);
      return;
    }
    choose(section, null, primaryAction(section.dataset.editSection), null, contextOf(section));
  }, true);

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
    if (message?.type === "nextap-editor:highlight") {
      const section = targets().find((node) => node.dataset.editSection === message.section);
      if (section) choose(section, message.item ?? null, "edit", null, contextOf(section));
    }
    if (message?.type === "nextap-editor:panel" && panels.includes(message.panel)) showPanel(message.panel);
  });

  schedule();
  // One entry per section id; a section is a sample when any of its elements shows sample content.
  const sampleIds = new Set(targets().filter((node) => node.dataset.editSample === "true").map((node) => node.dataset.editSection));
  const ids = [...new Set(targets().map((node) => node.dataset.editSection))];
  send({
    type: "nextap-editor:ready",
    panel: activePanel(),
    sections: ids.map((id) => ({ id, sample: sampleIds.has(id) })),
  });
  requestAnimationFrame(() => globalThis.scrollTo(0, globalThis.scrollY));
})();

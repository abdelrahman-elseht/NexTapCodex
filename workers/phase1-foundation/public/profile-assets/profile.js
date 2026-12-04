/* global document, Element, fetch, window, gtag */

(() => {
  const catalogPanel = document.querySelector('[data-profile-panel="catalog"]');
  const profilePanels = Array.from(document.querySelectorAll("[data-profile-panel]"));
  const profileNavigation = document.querySelector("[data-profile-navigation]");
  let catalogPromise = null;

  function switchProfileView(view) {
    for (const panel of profilePanels) panel.hidden = panel.dataset.profilePanel !== view;
    for (const tab of profileNavigation?.querySelectorAll("[data-profile-view]") || []) {
      const active = tab.dataset.profileView === view;
      tab.classList.toggle("is-active", active);
      if (active) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
      const image = tab.querySelector("img");
      if (image) image.src = image.src.replace(/nav_(?:tab_[a-z]+_active|icon_[a-z]+)\.svg/, active ? `nav_tab_${view}_active.svg` : `nav_icon_${tab.dataset.profileView}.svg`);
    }
    const activeTab = profileNavigation?.querySelector(`[data-profile-view="${view}"]`);
    const notch = profileNavigation?.querySelector(".bottom-navigation-bar");
    if (notch && activeTab) notch.src = notch.src.replace(/nav_notch_(home|catalog|cart)\.svg/, `nav_notch_${view}.svg`);
    if (view === "catalog") loadCatalogOnce();
  }

  async function loadCatalogOnce() {
    if (!catalogPanel || catalogPromise) return catalogPromise;
    const content = catalogPanel.querySelector("[data-catalog-content]");
    const pageId = catalogPanel.dataset.analyticsPageId || "";
    catalogPromise = (async () => {
      try {
        const referenceResponse = await fetch(catalogPanel.dataset.catalogReference, { credentials: "omit" });
        if (!referenceResponse.ok) throw new Error("Catalog reference unavailable");
        const reference = await referenceResponse.json();
        if (reference.pageId !== pageId || typeof reference.artifactKey !== "string" || !/^catalogs\/[A-Za-z0-9_-]+\/[a-f0-9]{64}\.json$/.test(reference.artifactKey) || reference.artifactKey.split("/").at(-1) !== `${reference.sha256}.json`) throw new Error("Catalog reference invalid");
        const payloadResponse = await fetch(`/${reference.artifactKey}`, { credentials: "omit" });
        if (!payloadResponse.ok) throw new Error("Catalog unavailable");
        const catalog = await payloadResponse.json();
        if (catalog.pageId !== pageId || !Array.isArray(catalog.products)) throw new Error("Catalog payload invalid");
        const selected = new Set(Array.isArray(catalog.tracking?.productIds) ? catalog.tracking.productIds.filter((id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(id)).slice(0, 80) : []);
        const fragment = document.createDocumentFragment();
        const categories = Array.isArray(catalog.categories) ? catalog.categories.filter((category) => category && typeof category.id === "string") : [];
        const categoryNames = new Map(categories.map((category) => [category.id, category.title?.en || Object.values(category.title || {})[0] || "Category"]));
        if (categories.length) {
          const categoryNav = document.createElement("nav"); categoryNav.setAttribute("aria-label", "Catalog categories");
          const categoryList = document.createElement("ul");
          for (const category of categories) { const item = document.createElement("li"); item.textContent = categoryNames.get(category.id); categoryList.append(item); }
          categoryNav.append(categoryList); fragment.append(categoryNav);
        }
        if (!catalog.products.length) {
          const empty = document.createElement("p"); empty.textContent = "No products are available right now."; fragment.append(empty);
        }
        for (const product of catalog.products) {
          if (!product || typeof product.id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(product.id)) continue;
          const title = product.title?.en || Object.values(product.title || {})[0] || product.productCode || "Product";
          const article = document.createElement("article"); article.className = "catalog-item";
          const productCategories = (Array.isArray(product.categoryIds) ? product.categoryIds : []).filter((id) => categoryNames.has(id));
          if (productCategories.length) { const category = document.createElement("p"); category.textContent = productCategories.map((id) => categoryNames.get(id)).join(" · "); article.append(category); }
          if (typeof product.imageAssetId === "string" && product.imageAssetId.length > 0) {
            const image = document.createElement("img"); image.src = `/media/${encodeURIComponent(product.imageAssetId)}.avif`; image.alt = title; image.loading = "lazy"; image.decoding = "async"; article.append(image);
          }
          const heading = document.createElement("h2"); heading.textContent = title; article.append(heading);
          const statuses = Object.values(product.statusLabels || {}).filter((value) => typeof value === "string");
          if (statuses.length) { const status = document.createElement("p"); status.textContent = statuses.join(" · "); article.append(status); }
          if (Number.isSafeInteger(product.priceMinor)) { const price = document.createElement("p"); price.textContent = `${(product.priceMinor / 100).toFixed(2)} EGP`; article.append(price); }
          const description = document.createElement("p");
          const options = Array.isArray(product.options) ? product.options : [];
          description.textContent = options.map((option) => [option?.name?.en || option?.name, ...(Array.isArray(option?.values) ? option.values.map((value) => value?.en || value) : [])].filter(Boolean).join(": ")).filter(Boolean).join(" · ");
          article.append(description);
          const action = document.createElement("button"); action.type = "button";
          const hasDetails = options.length > 0;
          description.hidden = hasDetails;
          action.textContent = hasDetails ? "View details" : "Add";
          action.setAttribute("aria-expanded", "false");
          if (selected.has(product.id)) action.dataset.analyticsProduct = product.id;
          action.addEventListener("click", () => {
            if (hasDetails) {
              const expanded = action.getAttribute("aria-expanded") === "true";
              action.setAttribute("aria-expanded", String(!expanded));
              description.hidden = expanded;
            } else {
              action.textContent = "Added";
            }
          });
          article.append(action); fragment.append(article);
        }
        content.replaceChildren(fragment);
      } catch {
        const retry = document.createElement("button"); retry.type = "button"; retry.textContent = "Try loading again";
        retry.addEventListener("click", () => { catalogPromise = null; loadCatalogOnce(); });
        content.replaceChildren(Object.assign(document.createElement("p"), { textContent: "Catalog could not be loaded." }), retry);
        catalogPromise = null;
      }
    })();
    return catalogPromise;
  }

  profileNavigation?.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const tab = event.target.closest("[data-profile-view]");
    if (!tab) return;
    event.preventDefault();
    switchProfileView(tab.dataset.profileView);
  });

  const searchInput = document.querySelector("#menu-search");
  const catalogItems = Array.from(document.querySelectorAll(".catalog-item"));
  const emptySearch = document.querySelector(".empty-search");
  let selectedCategory = "";

  function filterCatalog() {
    if (!searchInput) return;
    const query = searchInput.value.trim().toLocaleLowerCase();
    let visibleCount = 0;

    for (const item of catalogItems) {
      const matchesSearch = (item.dataset.search || "").includes(query);
      const matchesCategory = !selectedCategory || item.dataset.category === selectedCategory;
      const visible = matchesSearch && matchesCategory;
      item.hidden = !visible;
      if (visible) visibleCount += 1;
    }

    if (emptySearch) emptySearch.hidden = visibleCount > 0;
  }

  searchInput?.addEventListener("input", filterCatalog);
  searchInput?.form?.addEventListener("submit", (event) => event.preventDefault());

  for (const button of document.querySelectorAll("[data-category-filter]")) {
    button.addEventListener("click", () => {
      const category = button.dataset.categoryFilter || "";
      selectedCategory = selectedCategory === category ? "" : category;
      for (const categoryButton of document.querySelectorAll("[data-category-filter]")) {
        categoryButton.setAttribute("aria-pressed", String(categoryButton === button && selectedCategory !== ""));
      }
      filterCatalog();
    });
    button.setAttribute("aria-pressed", "false");
  }

  const filterButton = document.querySelector(".filter-button");
  filterButton?.addEventListener("click", () => {
    const firstCategory = document.querySelector("[data-category-filter]");
    firstCategory?.click();
  });

  const sessionActions = Object.create(null);
  const sessionProducts = Object.create(null);
  let summarySent = false;
  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const actionLink = event.target.closest("a[data-analytics-action]");
    const productLink = event.target.closest("[data-analytics-product]");
    const action = actionLink?.dataset.analyticsAction;
    if (action && ["phone", "whatsapp", "directions"].includes(action)) {
      sessionActions[action] = (sessionActions[action] || 0) + 1;
    }
    const productId = productLink?.dataset.analyticsProduct;
    if (productId && /^[A-Za-z0-9_-]{1,100}$/.test(productId)) {
      sessionProducts[productId] = (sessionProducts[productId] || 0) + 1;
    }
  });

  function sendSessionSummary() {
    if (summarySent || (Object.keys(sessionActions).length === 0 && Object.keys(sessionProducts).length === 0)) return;
    summarySent = true;
    const pageId = document.querySelector("[data-analytics-page-id]")?.dataset.analyticsPageId;
    if (!pageId || typeof gtag !== "function") return;
    const params = { page_id: pageId, items: Object.entries(sessionProducts).slice(0, 80).map(([item_id, quantity]) => ({ item_id, quantity })) };
    for (const action of ["phone", "whatsapp", "directions"]) {
      if (sessionActions[action]) params[`${action}_clicks`] = sessionActions[action];
    }
    try {
      gtag("event", "profile_session_summary", params);
    } catch {
      // The event is best-effort; never interfere with the visitor's navigation.
    }
  }

  window.addEventListener("pagehide", sendSessionSummary, { once: true });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") sendSessionSummary();
  });

  const addButtons = document.querySelectorAll("[data-product]");
  const cartCount = document.querySelector("[data-cart-count]");
  let count = 0;
  for (const button of addButtons) {
    button.addEventListener("click", () => {
      count += 1;
      if (cartCount) cartCount.textContent = String(count);
    });
  }

  let activeOpener = null;
  let activeDialog = document.querySelector(".dialog-backdrop:not([hidden])");
  activeDialog?.querySelector("[role=dialog]")?.focus();

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const serviceLink = event.target.closest("[data-open-service]");
    const productLink = event.target.closest("[data-open-product]");
    const openLink = serviceLink || productLink;

    if (openLink) {
      event.preventDefault();
      const selectedId = openLink.dataset.openService || openLink.dataset.openProduct;
      const dialog = Array.from(document.querySelectorAll(".dialog-backdrop")).find((candidate) =>
        candidate.dataset.serviceDialog === selectedId || candidate.dataset.productDialog === selectedId
      );
      if (!dialog) return;
      activeOpener = openLink;
      activeDialog = dialog;
      dialog.hidden = false;
      dialog.querySelector("[role=dialog]")?.focus();
      return;
    }

    const closeLink = event.target.closest(".dialog-close");
    const backdrop = closeLink?.closest(".dialog-backdrop") || (event.target.matches(".dialog-backdrop") ? event.target : null);
    if (backdrop && activeDialog === backdrop) {
      event.preventDefault();
      backdrop.hidden = true;
      activeOpener?.focus();
      activeOpener = null;
      activeDialog = null;
    }
  });

  document.addEventListener("keydown", (event) => {
    if (!activeDialog) return;
    if (event.key === "Escape") {
      activeDialog.hidden = true;
      activeOpener?.focus();
      activeOpener = null;
      activeDialog = null;
      return;
    }
    if (event.key !== "Tab") return;
    const controls = Array.from(activeDialog.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]), [tabindex='0']"));
    if (!controls.length) {
      event.preventDefault();
      return;
    }
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

})();

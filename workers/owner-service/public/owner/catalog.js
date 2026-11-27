(() => {
  "use strict";

  const MAX_PRODUCTS = 100;
  const activeMounts = new WeakMap();

  function createId(prefix) {
    return `${prefix}_${crypto.randomUUID()}`;
  }

  function normalizeProduct(product) {
    return {
      id: product.id || createId("product"),
      name: String(product.name || ""),
      description: product.description && typeof product.description === "object" ? product.description : {},
      priceMinorUnits: Number(product.priceMinorUnits ?? 0),
      visible: product.visible !== false,
      priceVisible: product.priceVisible !== false,
      options: Array.isArray(product.options) ? product.options : [],
      statusLabels: product.statusLabels && typeof product.statusLabels === "object" ? product.statusLabels : {},
      imageMediaAssetId: typeof product.imageMediaAssetId === "string" ? product.imageMediaAssetId : "",
      categoryIds: Array.isArray(product.categoryIds) ? product.categoryIds : [],
      position: Number(product.position || 0),
    };
  }

  function normalizeCategory(category) {
    return {
      id: category.id || createId("category"),
      name: category.name && typeof category.name === "object" ? category.name : { en: String(category.name || ""), ar: "" },
      active: category.active !== false,
      position: Number(category.position || 0),
    };
  }

  function formatPrice(minorUnits) {
    return (Number(minorUnits || 0) / 100).toFixed(2);
  }

  function parsePrice(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0 || !/^\d{1,8}(?:\.\d{1,2})?$/.test(String(value).trim())) return null;
    return Math.round(amount * 100);
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function field(label, name, value = "", options = {}) {
    const wrapper = element("label", `catalog-field${options.wide ? " catalog-field-wide" : ""}`);
    wrapper.append(element("span", "", label));
    const input = options.multiline ? document.createElement("textarea") : document.createElement("input");
    input.id = name;
    input.name = name;
    input.value = value || "";
    if (options.type) input.type = options.type;
    if (options.required) input.required = true;
    if (options.maxLength) input.maxLength = options.maxLength;
    if (options.inputMode) input.inputMode = options.inputMode;
    wrapper.append(input);
    return wrapper;
  }

  function toggle(label, name, checked) {
    const wrapper = element("label", "catalog-toggle");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.name = name;
    input.checked = Boolean(checked);
    wrapper.append(input, element("span", "", label));
    return wrapper;
  }

  function makeBlankProduct(position) {
    return normalizeProduct({ id: createId("product"), name: "", description: {}, priceMinorUnits: 0, visible: true, priceVisible: true, options: [], statusLabels: {}, categoryIds: [], position });
  }

  function mount({ root, api, getContext, onDirtyChange = () => {} }) {
    if (!(root instanceof HTMLElement) || typeof api !== "function" || typeof getContext !== "function") {
      throw new TypeError("Catalog mount requires a root, API function, and context provider.");
    }
    activeMounts.get(root)?.destroy();

    const state = {
      categories: [], products: [], catalogRevision: 0, selectedProductId: "", draft: null,
      loading: false, saving: false, dirty: false, formDirty: false, loadedFor: "", error: "", notice: "",
      imageUploading: false, imageUploadError: "",
    };
    let destroyed = false;

    function context() {
      const value = getContext();
      return {
        businessId: String(value?.businessId || ""),
        pageId: String(value?.pageId || ""),
        capabilities: new Set(Array.isArray(value?.capabilities) ? value.capabilities : []),
        assignments: value?.assignments && typeof value.assignments === "object" ? value.assignments : {},
        revisions: value?.revisions || {},
      };
    }

    function setDirty(value) {
      state.dirty = value;
      onDirtyChange(value);
      render();
    }

    async function load(force = false) {
      const current = context();
      if (!current.pageId || !current.businessId || destroyed) return;
      const key = `${current.businessId}:${current.pageId}`;
      if (!force && state.loadedFor === key && !state.error) return;
      state.loading = true;
      state.error = "";
      render();
      try {
        const query = new URLSearchParams({ businessId: current.businessId });
        const payload = await api(`/owner/pages/${encodeURIComponent(current.pageId)}/catalog?${query}`);
        if (destroyed || key !== `${context().businessId}:${context().pageId}`) return;
        state.categories = (payload.categories || []).map(normalizeCategory);
        state.products = (payload.products || []).map(normalizeProduct);
        state.catalogRevision = Number(payload.catalogRevision || 0);
        state.revisions = payload.expectedRevisions || payload.revisions || current.revisions;
        state.loadedFor = key;
        state.selectedProductId = state.products.find((product) => product.visible)?.id || state.products[0]?.id || "";
        state.draft = null;
      state.formDirty = false;
        state.dirty = false;
        state.notice = "";
      onDirtyChange(false);
      } catch (error) {
        const code = error?.code || error?.error || "";
        state.error = code === "module_unassigned"
          ? "Catalog access has not been assigned to this page. Contact the NexTap team."
          : code === "forbidden" || error?.status === 403
            ? "Your account cannot edit this catalog."
            : error?.status === 409 || code === "revision_conflict"
              ? "The catalog changed elsewhere. Reload it before saving."
              : "The catalog could not be loaded. Retry to continue.";
      } finally {
        state.loading = false;
        render();
      }
    }

    function selectedProduct() {
      return state.products.find((product) => product.id === state.selectedProductId) || null;
    }

    function startProduct(product) {
      state.selectedProductId = product?.id || "";
      state.draft = product ? structuredClone(product) : makeBlankProduct(state.products.length);
      state.formDirty = false;
      state.error = "";
      state.notice = "";
      render();
        root.querySelector("#catalog-name")?.focus();
    }

    function readDraft() {
      const form = root.querySelector("#catalog-product-form");
      if (!form) return null;
      const fields = new FormData(form);
      const price = parsePrice(fields.get("priceEgp"));
      if (price === null) throw new Error("Enter a non-negative EGP price with up to two decimal places.");
      const options = [...form.querySelectorAll(".catalog-option-row")].map((row) => {
        const nameEn = row.querySelector('[name="optionNameEn"]').value.trim();
        const nameAr = row.querySelector('[name="optionNameAr"]').value.trim();
        const valueEn = row.querySelector('[name="optionValuesEn"]').value.split(",").map((value) => value.trim()).filter(Boolean);
        const valueAr = row.querySelector('[name="optionValuesAr"]').value.split(",").map((value) => value.trim());
        if (!nameEn || !valueEn.length) return null;
        return {
          id: row.dataset.optionId || createId("option"),
          name: { en: nameEn, ar: nameAr },
          choices: valueEn.map((label, index) => ({ id: row.dataset.choiceIds?.split(",")[index] || createId("choice"), label: { en: label, ar: valueAr[index] || "" } })),
        };
      }).filter(Boolean);
      const categoryIds = [...form.querySelectorAll('[name="categoryIds"]:checked')].map((input) => input.value);
      const statusLabels = { en: String(fields.get("statusEn") || "").trim(), ar: String(fields.get("statusAr") || "").trim() };
      return normalizeProduct({
        ...state.draft,
        name: String(fields.get("name") || "").trim(),
        description: { en: String(fields.get("descriptionEn") || "").trim(), ar: String(fields.get("descriptionAr") || "").trim() },
        priceMinorUnits: price,
        visible: Boolean(fields.get("visible")),
        priceVisible: Boolean(fields.get("priceVisible")),
        imageMediaAssetId: state.draft.imageMediaAssetId || "",
        options,
        statusLabels,
        categoryIds,
        position: state.draft.position,
      });
    }

    function validateProduct(product) {
      if (!product.name || product.name.length > 160) return "Enter a product name of 1 to 160 characters.";
      if (product.description.en.length > 4000 || product.description.ar.length > 4000) return "Descriptions must be 4,000 characters or fewer per language.";
      if (product.options.length > 100) return "A product can have up to 100 option groups.";
      if (product.options.some((option) => option.choices.length > 100)) return "An option group can have up to 100 choices.";
      return "";
    }

    function saveDraft(event) {
      event.preventDefault();
      try {
        const product = readDraft();
        const validation = validateProduct(product);
        if (validation) throw new Error(validation);
        const existingIndex = state.products.findIndex((entry) => entry.id === product.id);
        if (existingIndex === -1 && state.products.length >= MAX_PRODUCTS) throw new Error("This catalog already has 100 products. Hide or remove one before adding another.");
        if (existingIndex === -1) state.products.push(product);
        else state.products[existingIndex] = product;
        state.products.sort((left, right) => left.position - right.position);
        state.selectedProductId = product.id;
        state.draft = null;
        state.formDirty = false;
        state.error = "";
        state.notice = "Product added to this draft. Save catalog to keep the changes.";
        setDirty(true);
      } catch (error) {
        state.error = error.message || "Check the product details.";
        render();
        root.querySelector("#catalog-state")?.focus();
      }
    }

    function saveCatalog() {
      const current = context();
      if (state.saving || !state.dirty || !current.pageId) return;
      state.saving = true;
      state.error = "";
      state.notice = "";
      render();
      const operationKey = createId("catalog");
      const payload = {
        businessId: current.businessId,
        expectedRevisions: state.revisions || current.revisions,
        expectedCatalogRevision: state.catalogRevision,
        categories: state.categories.map((category, position) => ({ ...category, position })),
        products: state.products.map((product, position) => ({ ...product, position })),
      };
      api(`/owner/pages/${encodeURIComponent(current.pageId)}/catalog`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "Idempotency-Key": operationKey },
        body: JSON.stringify(payload),
      }).then((response) => {
        state.catalogRevision = Number(response.catalogRevision || state.catalogRevision + 1);
        state.categories = (response.categories || payload.categories).map(normalizeCategory);
        state.products = (response.products || payload.products).map(normalizeProduct);
        state.revisions = response.expectedRevisions || response.revisions || state.revisions;
        state.dirty = false;
        state.notice = "Catalog draft saved. It is not public until the page is published.";
        onDirtyChange(false);
      }).catch((error) => {
        const code = error?.code || error?.error || "";
        state.error = error?.status === 409 || code.includes("revision")
          ? "The catalog changed elsewhere. Reload it before saving. Your draft is still here."
          : error?.status === 403 || code === "forbidden"
            ? "Your catalog editing permission changed. Reload your access before continuing."
            : "The catalog could not be saved. Your changes are still here. Retry when ready.";
      }).finally(() => {
        state.saving = false;
        render();
      });
    }

    function addCategory() {
      const form = root.querySelector("#catalog-category-form");
      const fields = new FormData(form);
      const name = { en: String(fields.get("categoryEn") || "").trim(), ar: String(fields.get("categoryAr") || "").trim() };
      if (!name.en) {
        state.error = "Enter an English category name.";
        render();
        root.querySelector("#catalog-category-en")?.focus();
        return;
      }
      if (state.categories.length >= 100) {
        state.error = "This catalog already has 100 categories.";
        render();
        return;
      }
      state.categories.push(normalizeCategory({ id: createId("category"), name, active: true, position: state.categories.length }));
      state.formDirty = false;
      state.error = "";
      state.notice = "Category added to this draft.";
      setDirty(true);
      render();
      root.querySelector("#catalog-category-en")?.focus();
    }

    function renderCategoryChecks(product) {
      const group = element("fieldset", "catalog-category-picker");
      group.append(element("legend", "", "Categories"));
      const active = state.categories.filter((category) => category.active);
      if (!active.length) group.append(element("p", "catalog-muted", "No categories yet."));
      active.forEach((category) => {
        const label = toggle(category.name.en, "categoryIds", product.categoryIds.includes(category.id));
        label.querySelector("input").value = category.id;
        label.querySelector("input").disabled = !context().capabilities.has("catalog:products_edit");
        group.append(label);
      });
      return group;
    }

    function renderOptionRows(product) {
      const section = element("section", "catalog-options");
      const heading = element("div", "catalog-subheading");
      heading.append(element("h3", "", "Options"));
      const add = element("button", "button button-light button-small", "Add option");
      add.type = "button";
      add.addEventListener("click", () => {
        try {
          state.draft = readDraft();
          state.draft.options.push({ id: createId("option"), name: { en: "", ar: "" }, choices: [] });
          state.error = "";
          render();
          root.querySelector(".catalog-option-row:last-of-type [name=optionNameEn]")?.focus();
        } catch (error) {
          state.error = error.message || "Finish the product details before adding an option.";
          const status = root.querySelector("#catalog-state");
          status.textContent = state.error;
          status.setAttribute("role", "alert");
          status.classList.add("is-error");
        }
      });
      heading.append(add);
      section.append(heading);
      if (!product.options.length) section.append(element("p", "catalog-muted", "No selectable options."));
      product.options.forEach((option) => {
        const row = element("fieldset", "catalog-option-row");
        row.dataset.optionId = option.id || "";
        row.dataset.choiceIds = (option.choices || []).map((choice) => choice.id || "").join(",");
        const legend = element("legend", "", option.name?.en || "Option group");
        row.append(legend);
        row.append(field("Option name (English)", "optionNameEn", option.name?.en || "", { required: true }));
        row.append(field("اسم الخيار", "optionNameAr", option.name?.ar || ""));
        row.append(field("Choices (English, comma separated)", "optionValuesEn", (option.choices || []).map((choice) => choice.label?.en || "").join(", "), { wide: true }));
        row.append(field("الاختيارات (مفصولة بفواصل)", "optionValuesAr", (option.choices || []).map((choice) => choice.label?.ar || "").join(", "), { wide: true }));
        const remove = element("button", "button button-danger button-small", "Remove option");
        remove.type = "button";
        remove.addEventListener("click", () => {
          state.draft.options = state.draft.options.filter((entry) => entry.id !== option.id);
          render();
          root.querySelector("#catalog-add-option")?.focus();
        });
        row.append(remove);
        section.append(row);
      });
      add.id = "catalog-add-option";
      return section;
    }

    function renderProductForm(product) {
      const form = element("form", "catalog-product-form");
      form.id = "catalog-product-form";
      form.noValidate = true;
      form.append(element("h3", "", product.id && state.products.some((entry) => entry.id === product.id) ? "Product details" : "New product"));
      form.append(field("Product name", "name", product.name, { required: true, maxLength: 160 }));
      form.querySelector('[name="name"]').id = "catalog-name";
      form.querySelector('[name="name"]').setAttribute("aria-label", "Product name");
      form.append(field("Description (English)", "descriptionEn", product.description.en || "", { multiline: true, wide: true, maxLength: 4000 }));
      form.querySelector('[name="descriptionEn"]').id = "catalog-description-en";
      form.append(field("الوصف (العربية)", "descriptionAr", product.description.ar || "", { multiline: true, wide: true, maxLength: 4000 }));
      form.querySelector('[name="descriptionAr"]').id = "catalog-description-ar";
      form.append(field("Price (EGP)", "priceEgp", formatPrice(product.priceMinorUnits), { type: "number", inputMode: "decimal", required: true }));
      const priceInput = form.querySelector('[name="priceEgp"]');
      priceInput.id = "catalog-price-egp";
      priceInput.setAttribute("aria-label", "Price (EGP)");
      priceInput.id = "catalog-price-egp";
      priceInput.min = "0";
      priceInput.max = "99999999.99";
      priceInput.step = "0.01";
      const visibility = element("div", "catalog-visibility");
      visibility.append(toggle("Show product", "visible", product.visible), toggle("Show price", "priceVisible", product.priceVisible));
      form.append(visibility);
      form.append(renderProductImageControl(product));
      form.append(field("Status sticker (English)", "statusEn", product.statusLabels.en || "", { maxLength: 80 }));
      form.querySelector('[name="statusEn"]').id = "catalog-status-en";
      form.append(field("شارة الحالة (العربية)", "statusAr", product.statusLabels.ar || "", { maxLength: 80 }));
      form.querySelector('[name="statusAr"]').id = "catalog-status-ar";
      form.append(renderCategoryChecks(product));
      form.append(renderOptionRows(product));
      const actions = element("div", "catalog-form-actions");
      const saveProduct = element("button", "button button-dark", "Add to catalog draft");
      saveProduct.type = "submit";
      const cancel = element("button", "button button-light", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", () => { state.draft = null; state.formDirty = false; state.error = ""; onDirtyChange(state.dirty); render(); });
      actions.append(saveProduct, cancel);
      form.append(actions);
      form.addEventListener("input", () => {
        state.error = "";
        state.formDirty = true;
        onDirtyChange(true);
        saveProduct.textContent = state.products.some((entry) => entry.id === product.id) ? "Update product draft" : "Add to catalog draft";
      });
      form.addEventListener("submit", saveDraft);
      return form;
    }

    function renderProductImageControl(product) {
      const section = element("section", "catalog-product-image");
      section.append(element("h3", "", "Product image"));
      const assetId = typeof product.imageMediaAssetId === "string" ? product.imageMediaAssetId : "";
      section.append(element("p", "catalog-muted", assetId ? "Image attached. It will be public only after the page is published." : "No image attached."));
      const current = context();
      const canUpload = current.capabilities.has("media:upload") && current.capabilities.has("catalog:products_edit")
        && current.assignments.catalog?.assigned === true;
      if (canUpload) {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/jpeg,image/png,image/webp,image/avif";
        input.setAttribute("aria-label", "Upload product image");
        input.id = "catalog-image-input";
        input.disabled = state.saving || state.imageUploading;
        const status = element("p", "catalog-image-status", state.imageUploadError || (state.imageUploading ? "Uploading and validating image…" : ""));
        status.id = "catalog-image-status";
        status.setAttribute("role", state.imageUploadError ? "alert" : "status");
        status.setAttribute("aria-live", "polite");
        section.append(input, status);
        input.addEventListener("change", () => {
          const file = input.files?.[0];
          if (file) void uploadProductImage(file);
        });
      } else {
        section.append(element("p", "catalog-muted", "Image upload permission is not available."));
      }
      if (assetId && canUpload) {
        const remove = element("button", "button button-light button-small", "Remove image");
        remove.type = "button";
        remove.disabled = state.saving || state.imageUploading;
        remove.addEventListener("click", () => {
          state.draft.imageMediaAssetId = "";
          state.formDirty = true;
          state.imageUploadError = "";
          onDirtyChange(true);
          render();
          root.querySelector("#catalog-image-input")?.focus();
        });
        section.append(remove);
      }
      return section;
    }

    async function uploadProductImage(file) {
      const current = context();
      if (!state.draft || state.imageUploading || !file.type.startsWith("image/")) {
        state.imageUploadError = "Choose a supported image file.";
        render();
        root.querySelector("#catalog-image-input")?.focus();
        return;
      }
      const revisions = state.revisions || current.revisions;
      if (!revisions || !["draft", "page", "grant", "assignment"].every((key) => Number.isInteger(Number(revisions[key])))) {
        state.imageUploadError = "Reload the catalog before uploading an image.";
        render();
        return;
      }
      state.imageUploading = true;
      state.imageUploadError = "";
      onDirtyChange(true);
      render();
      try {
        const query = new URLSearchParams({ businessId: current.businessId, moduleId: "catalog" });
        const result = await api(`/owner/pages/${encodeURIComponent(current.pageId)}/media?${query}`, {
          method: "POST",
          headers: {
            "Content-Type": file.type,
            "Idempotency-Key": createId("catalog-image"),
            "x-owner-expected-draft-revision": String(revisions.draft),
            "x-owner-expected-page-revision": String(revisions.page),
            "x-owner-expected-grant-revision": String(revisions.grant),
            "x-owner-expected-assignment-revision": String(revisions.assignment),
          },
          body: file,
        });
        if (typeof result.mediaAsset?.id !== "string" || !result.mediaAsset.id) throw new Error("The upload service returned no media asset.");
        state.draft.imageMediaAssetId = result.mediaAsset.id;
        state.formDirty = true;
        state.imageUploadError = "";
      } catch (error) {
        state.imageUploadError = error?.status === 403 || error?.code === "forbidden"
          ? "You do not have permission to upload catalog images."
          : error?.status === 409 || error?.code === "revision_conflict"
            ? "This page changed elsewhere. Reload the catalog before uploading again."
            : "The image could not be uploaded. Your product draft is still here. Retry when ready.";
      } finally {
        state.imageUploading = false;
        onDirtyChange(state.dirty || state.formDirty);
        render();
        root.querySelector("#catalog-image-input")?.focus();
      }
    }

    function render() {
      if (destroyed) return;
      const current = context();
      const catalogAssigned = current.assignments.catalog?.assigned === true;
      const canEdit = catalogAssigned && current.capabilities.has("catalog:products_edit");
      const canEditTaxonomy = catalogAssigned && current.capabilities.has("catalog:taxonomy_edit");
      root.replaceChildren();
      const heading = element("div", "catalog-heading");
      const headingContent = element("div");
      heading.append(headingContent);
      const title = element("h2", "", "Catalog");
      title.id = "catalog-title";
      headingContent.append(title, element("p", "catalog-subtitle", "Products and categories for this page"));
      const reload = element("button", "button button-light button-small", "Reload catalog");
      reload.type = "button";
      reload.disabled = state.loading || state.saving || state.dirty;
      reload.addEventListener("click", () => load(true));
      heading.append(reload);
      root.append(heading);

      const status = element("div", "catalog-status");
      status.id = "catalog-state";
      status.setAttribute("role", state.error ? "alert" : "status");
      status.setAttribute("aria-live", "polite");
      status.tabIndex = state.error ? -1 : 0;
      if (state.loading) status.textContent = "Loading catalog…";
      else if (state.error) status.textContent = state.error;
      else if (state.notice) status.textContent = state.notice;
      else status.textContent = `${state.products.length} of ${MAX_PRODUCTS} products · Draft ${state.catalogRevision}`;
      status.classList.toggle("is-error", Boolean(state.error));
      root.append(status);

      if (state.loading) return;
      if (!state.loadedFor) return;
      if (!catalogAssigned) {
        root.append(element("p", "catalog-empty", "Catalog is not assigned to this page."));
        return;
      }
      if (!canEdit && !canEditTaxonomy) {
        root.append(element("p", "catalog-empty", "You do not have catalog editing permission for this page."));
        return;
      }

      const layout = element("div", "catalog-layout");
      const rail = element("section", "catalog-rail");
      const railHead = element("div", "catalog-subheading");
      railHead.append(element("h3", "", "Products"));
      const addProduct = element("button", "button button-accent button-small", "Add product");
      addProduct.type = "button";
      addProduct.disabled = !canEdit || state.products.length >= MAX_PRODUCTS || Boolean(state.draft);
      addProduct.addEventListener("click", () => startProduct(makeBlankProduct(state.products.length)));
      railHead.append(addProduct);
      rail.append(railHead);
      const list = element("ul", "catalog-product-list");
      list.id = "catalog-product-list";
      if (!state.products.length) list.append(element("li", "catalog-muted catalog-empty", "No products yet."));
      state.products.forEach((product) => {
        const item = element("li", "catalog-product-choice");
        const select = element("button", `catalog-product-select${product.id === state.selectedProductId ? " is-selected" : ""}`);
        select.type = "button";
        select.setAttribute("aria-pressed", String(product.id === state.selectedProductId));
        const name = element("strong", "", product.name || "Untitled product");
        const summary = element("span", "", `${product.visible ? "Visible" : "Hidden"} · ${product.priceVisible ? `EGP ${formatPrice(product.priceMinorUnits)}` : "Price hidden"}`);
        select.append(name, summary);
        select.addEventListener("click", () => {
          if (state.formDirty && !window.confirm("Discard unsaved product fields?")) return;
          startProduct(product);
        });
        item.append(select);
        list.append(item);
      });
      rail.append(list);

      const editor = element("section", "catalog-editor");
      editor.setAttribute("aria-label", "Product editor");
      if (!canEdit) editor.append(element("p", "catalog-empty", "You do not have product editing permission for this page."));
      else if (state.draft) editor.append(renderProductForm(state.draft));
      else if (selectedProduct()) {
        editor.append(renderProductForm(selectedProduct()));
        const productForm = editor.querySelector("form");
        productForm.querySelector("h3").textContent = "Edit product";
        productForm.querySelector('button[type="submit"]').textContent = "Update product draft";
      } else editor.append(element("p", "catalog-empty", "Choose a product or add one to begin."));

      const categories = element("section", "catalog-categories");
      const categoryHeading = element("div", "catalog-subheading");
      categoryHeading.append(element("h3", "", "Categories"));
      categories.append(categoryHeading);
      const categoryList = element("ul", "catalog-category-list");
      state.categories.forEach((category) => {
        const item = element("li", "catalog-category-row");
        const names = element("div", "catalog-category-names");
        names.append(element("strong", "", category.name.en), element("span", "", category.name.ar || "Arabic name not set"));
        const activeToggle = toggle(category.active ? "Active" : "Inactive", "active", category.active);
        activeToggle.querySelector("input").disabled = !canEditTaxonomy;
        activeToggle.querySelector("input").addEventListener("change", (event) => {
          category.active = event.target.checked;
          activeToggle.querySelector("span").textContent = category.active ? "Active" : "Inactive";
          setDirty(true);
        });
        item.append(names, activeToggle);
        categoryList.append(item);
      });
      if (!state.categories.length) categoryList.append(element("li", "catalog-muted", "No categories yet."));
      categories.append(categoryList);
      if (canEditTaxonomy) {
        const categoryForm = element("form", "catalog-category-form");
        categoryForm.id = "catalog-category-form";
        categoryForm.append(field("Category name", "categoryEn", "", { required: true, maxLength: 160 }));
        categoryForm.querySelector("input").id = "catalog-category-en";
        categoryForm.append(field("اسم الفئة", "categoryAr", "", { maxLength: 160 }));
        const addCategoryButton = element("button", "button button-light", "Add category");
        addCategoryButton.type = "button";
        categoryForm.addEventListener("input", () => {
          state.formDirty = true;
          onDirtyChange(true);
        });
        addCategoryButton.addEventListener("click", addCategory);
        categoryForm.append(addCategoryButton);
        categories.append(categoryForm);
      }
      layout.append(rail, editor);
      root.append(layout, categories);

      const footer = element("div", "catalog-savebar");
      footer.append(element("span", "catalog-muted", state.dirty ? "Unsaved catalog changes" : "Catalog changes stay private until page publication."));
      const save = element("button", "button button-dark", state.saving ? "Saving…" : "Save catalog draft");
      save.type = "button";
      save.disabled = !canEdit && !canEditTaxonomy || !state.dirty || state.saving;
      save.id = "catalog-save";
      save.addEventListener("click", saveCatalog);
      footer.append(save);
      root.append(footer);
    }

    const controller = {
      load,
      destroy() {
        destroyed = true;
        root.replaceChildren();
      },
      get dirty() { return state.dirty || state.formDirty; },
    };
    activeMounts.set(root, controller);
    render();
    void load();
    return controller;
  }

  window.NexTapCatalog = Object.freeze({ mount });
})();

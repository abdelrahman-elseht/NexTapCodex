  // Owner preview only (not part of the public page). Tags the catalog DOM that catalog.js renders, so the
  // editor bridge can address categories, products and offers: data-edit-section, data-edit-item, data-edit-context,
  // "+ Add" cards, and the offers band with an example offer when the catalog has none. Runs after catalog.js; never changes
  // the public markup, and every element it adds carries the nextap-editor- class, which the pixel check hides.
  (() => {
    const root = document.documentElement;
    const sampleCatalog = root.dataset.editSampleCatalog === 'true';
    const { SECTIONS, PRODUCTS } = window.SiteCatalogData.embedded();

    const sectionNodes = [...document.querySelectorAll('#sections > .section')];
    sectionNodes.forEach((node, index) => {
      const category = SECTIONS[index];
      if (!category) return;
      node.dataset.editSection = 'catalog-products';
      node.dataset.editContext = JSON.stringify({ category: category.id });
      if (sampleCatalog) node.dataset.editSample = 'true';
      const row = node.querySelector('.section-row');
      const products = PRODUCTS.filter((product) => product.section === category.id);
      [...row.querySelectorAll('.product')].forEach((card, position) => {
        if (products[position]) card.dataset.editItem = products[position].id;
      });
      // Collapsed, a section shows two items; the add card then sits past the fold, so it appears only when expanded.
      if (products.length >= 2) node.dataset.editFull = 'true';
      const add = document.createElement('div');
      add.className = 'nextap-editor-add-card nextap-editor-add-product';
      add.setAttribute('role', 'button');
      add.setAttribute('aria-label', 'Add product');
      add.dataset.editorAction = 'add';
      add.dataset.editContext = JSON.stringify({ category: category.id });
      add.innerHTML = '<span>+ Add</span>';
      row.append(add);
    });

    const chipsEl = document.getElementById('chips');
    if (chipsEl) {
      // Keep the chip's photo geometry for the selection pill, but avoid an empty src resolving to the preview document.
      chipsEl.querySelectorAll('.chip-photo').forEach((image) => {
        if (!image.getAttribute('src') && !image.dataset.src) image.src = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
      });
      chipsEl.dataset.editSection = 'catalog-categories';
      if (sampleCatalog) chipsEl.dataset.editSample = 'true';
      const add = document.createElement('div');
      add.className = 'nextap-editor-add-chip';
      add.setAttribute('role', 'button');
      add.setAttribute('aria-label', 'Add category');
      add.dataset.editorAction = 'add';
      add.innerHTML = '<span>+ Add</span>';
      chipsEl.append(add);
    }

    const offersBand = document.querySelector('.offers-section');
    const offersEl = document.getElementById('offers');
    if (offersBand && offersEl) {
      offersBand.dataset.editSection = 'catalog-offers';
      // catalog.js hides the band when there are no offers; the editor shows it with an example, so the owner can see where offers go.
      const noOffers = !offersEl.querySelector('.offer');
      if (noOffers) {
        offersBand.style.display = '';
        const hero = offersBand.closest('.hero');
        if (hero) hero.style.height = '';
        offersBand.dataset.editSample = 'true';
        const example = document.createElement('article');
        example.className = 'offer nextap-editor-sample';
        example.innerHTML = `
          <div class="glass"></div>
          <div class="offer-body glass-variant">
            <div class="offer-title-row">
              <p class="offer-title type-sb">Example offer</p>
            </div>
            <div class="offer-detail-row">
              <p class="offer-detail">Shown until you add an offer.</p>
            </div>
          </div>`;
        offersEl.append(example);
      }
      const add = document.createElement('div');
      add.className = 'nextap-editor-add-card nextap-editor-add-offer';
      add.setAttribute('role', 'button');
      add.setAttribute('aria-label', 'Add offer');
      add.dataset.editorAction = 'add';
      add.innerHTML = '<span>+ Add offer</span>';
      offersEl.append(add);
    }
  })();

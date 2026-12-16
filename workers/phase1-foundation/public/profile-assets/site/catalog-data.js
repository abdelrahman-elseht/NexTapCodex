/* Catalog adapter: maps the embedded site data (<script type="application/json" id="nextap-site-data">, built by
   src/profile-ui/site/site-data.ts) to the constants the prototype engine reads: catalog.js DATA (CURRENCY, PRODUCTS,
   SECTIONS, OFFERS, CHIPS). Owns the mapping and the SiteEscape helper; the engine code stays in catalog.js and cart.js.
   Excludes rendering, the demo content (site-data-fixture.ts) and fetching. Runs as a plain script before catalog.js. */
(() => {
  const CHIP_SIZE = 44;
  const OFFER_VARIANT = 'glass';
  // fixed UI copy: the prototype text as written; on an Arabic page the site data's copy map gives the Arabic (site-copy.ts)
  // The embedded block is parsed once per page: every script that reads it (this file, cart.js, windows.js and the
  // others) shares globalThis.__nextapSiteData. Nothing changes the parsed object.
  const SITE_BLOCK = typeof document !== 'undefined' ? document.getElementById('nextap-site-data') : null;
  const siteRaw = () => (globalThis.__nextapSiteData ??= JSON.parse(SITE_BLOCK.textContent));
  const SITE_COPY = SITE_BLOCK ? siteRaw().copy || {} : {};
  const fillCopy = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => (values && values[name] != null ? values[name] : ''));
  globalThis.SiteCopy = { t: (key, values) => fillCopy(SITE_COPY[key] || key, values) };
  // SiteEscape.html: escapes page values for innerHTML text and quoted attributes
  globalThis.SiteEscape = { html: (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) };

  // the page language's text first, then the other language (English pages keep English first)
  let lang = 'en';
  // other: the other language's text first (alt below: a cart line saved on the other language's page is matched by it)
  const text = (value, other) => {
    if (typeof value === 'string') return value.trim();
    const order = (lang === 'ar') === !other ? ['ar', 'en'] : ['en', 'ar'];
    return value?.[order[0]]?.trim() || value?.[order[1]]?.trim() || '';
  };
  const photoUrl = (assetId, media) => (assetId ? media[assetId] ?? `/media/${encodeURIComponent(assetId)}.avif` : '');
  const isLive = (endsAtUtc, now) => Date.parse(endsAtUtc) > now;
  // "Sold out today": the owner's switch, off by itself at soldOutUntilUtc (04:00 the next business day); clock is the page's now
  let clock = 0;
  const soldOut = (product) => typeof product.soldOutUntilUtc === 'string' && Date.parse(product.soldOutUntilUtc) > clock;
  // The item window's photos after its own one: an item's photos list starts with its own photo, and absent means that one photo.
  const morePhotos = (photos) => (Array.isArray(photos) ? photos.slice(1).filter((url) => typeof url === 'string' && url) : []);

  // A choice with productId is another item of the catalog (an add-on, or a pick inside a combo): mapSiteData sets this to
  // find it. The choice shows that item's current name and photo, its price unless the choice sets one (0: included), and
  // reads as sold out while that item is hidden, unpriced or gone.
  let linkedItem = () => null;
  let mediaMap = {};   // the page's media map, for a choice's own photo (mapSiteData sets it)
  // Option groups mirror the item-sheet contract; prices enter this UI in major currency units.
  function mapGroup(group) {
    const rich = group.selection !== undefined || group.max !== undefined || group.required !== undefined
      || (group.values || []).some((value) => typeof value === 'object' && value !== null && Object.prototype.hasOwnProperty.call(value, 'label'));
    const stored = [];   // each choice's saved name: a default saved before a linked item was renamed still matches
    const choices = (group.values || []).map((value) => {
      const record = typeof value === 'object' && value !== null && Object.prototype.hasOwnProperty.call(value, 'label');
      const raw = record ? value.label : value, saved = text(raw);
      const item = record && typeof value.productId === 'string' ? linkedItem(value.productId) : null;
      const label = item?.name || saved;
      stored.push(saved);
      const set = record && Number.isSafeInteger(value.priceMinorDelta);
      return {
        id: label,
        label,
        alt: item?.alt || text(raw, 1),
        price: set ? value.priceMinorDelta / 100 : item?.price || 0,
        soldOut: record ? value.soldOut === true || (typeof value.productId === 'string' && !item?.orderable) : false,
        ...(item?.photo ? { photo: item.photo } : {}),
        // a choice's own photo (Cheesy fries): the item window shows it among its photos and turns to it when picked
        ...(record && typeof value.imageAssetId === 'string' && value.imageAssetId ? { view: photoUrl(value.imageAssetId, mediaMap) } : {}),
      };
    });
    const wanted = group.defaultValue === undefined ? undefined : text(group.defaultValue);
    const selection = group.selection === 'multi' ? 'multi' : 'single';
    const defaultIds = Array.isArray(group.defaultValue) ? group.defaultValue.map(text) : [wanted];
    const defaults = choices.filter((choice, i) => (defaultIds.includes(choice.id) || defaultIds.includes(stored[i])) && !choice.soldOut).map((choice) => choice.id);
    const firstAvailable = choices.find((choice) => !choice.soldOut)?.id;
    // a required choice the owner gave no default is left for the guest to pick, so nobody gets Small unasked (job 7);
    // an old plain list (not rich) still starts on its first choice, as its dropdown did
    const fallback = selection === 'single' && !rich ? firstAvailable : undefined;
    return {
      id: group.id,
      label: text(group.title),
      alt: text(group.title, 1),
      choices,
      defaultId: defaults[0] || fallback,
      defaultIds: defaults.length ? defaults : (selection === 'multi' ? [] : undefined),
      selection,
      max: selection === 'multi' ? (group.max || 1) : undefined,
      required: group.required === true,
      rich,
    };
  }

  const mapLocalizedList = (values) => (values || []).map(text);
  const mapDetails = (details) => details ? {
    tags: mapLocalizedList(details.tags),
    facts: (details.facts || []).map((fact) => ({ label: text(fact.label), value: text(fact.value) })),
    includes: mapLocalizedList(details.includes),
  } : undefined;

  // A live product offer: priceMinor is the before price, priceMinorAfter the offer price (the owner's schedule keeps both).
  // The card shows the after price with the before price struck through, and the sticker only when a before price exists.
  function mapProduct(product, sectionId, media, live) {
    const options = (product.options || []).map(mapGroup);
    const after = live && Number.isSafeInteger(live.priceMinorAfter) ? live.priceMinorAfter : product.priceMinor;
    const before = live && Number.isSafeInteger(live.priceMinorBefore) ? live.priceMinorBefore : null;
    return {
      id: product.id,
      section: sectionId,
      name: text(product.title) || product.productCode,
      price: after / 100,
      ...(before !== null ? { was: before / 100, badge: live.badge || null, stickerLabel: live.stickerText ? text(live.stickerText) : '' } : {}),
      desc: product.summary || text(product.description),
      longDesc: text(product.description),
      photo: photoUrl(product.imageAssetId, media),
      windowPhoto: product.imageWindowSrc,
      morePhotos: [...new Set([...morePhotos(product.photos), ...options.flatMap((group) => group.choices.map((choice) => choice.view).filter((view) => view && view !== product.imageWindowSrc))])],
      options,
      details: mapDetails(product.details),
      enhanced: product.details !== undefined || options.some((group) => group.rich),
      ...(soldOut(product) ? { soldOut: true } : {}),
    };
  }

  /* Maps one embedded site data object to the prototype constants. now (ms) decides which offers are live. */
  function mapSiteData(data, now) {
    const editorMode = typeof document !== 'undefined' && document.documentElement.dataset.nextapEditor === 'true';
    lang = data.language === 'ar' ? 'ar' : 'en';
    clock = now;
    const currency = data.currency;
    const money = (minor) => `${(minor / 100).toFixed(2)} ${currency}`;
    const media = data.media || {};
    mediaMap = media;
    const categories = [...(data.catalog.categories || [])].sort((a, b) => a.position - b.position);
    const allProducts = [...(data.catalog.products || [])].sort((a, b) => a.position - b.position);
    const shown = allProducts.filter((p) => p.visible !== false && p.priceVisible !== false && Number.isSafeInteger(p.priceMinor));
    const byId = new Map(allProducts.map((p) => [p.id, p]));
    const liveOffers = data.liveOffers || null;
    linkedItem = (id) => {
      const p = byId.get(id);
      if (!p) return null;
      const live = liveProductOffer(p);
      const minor = live && Number.isSafeInteger(live.priceMinorAfter) ? live.priceMinorAfter : p.priceMinor;
      const orderable = p.visible !== false && p.priceVisible !== false && Number.isSafeInteger(minor) && !soldOut(p);
      return { name: text(p.title), alt: text(p.title, 1), orderable, price: orderable ? minor / 100 : 0, photo: photoUrl(p.imageAssetId, media) };
    };

    // a product appears in each category it belongs to; categories without products get no section
    // a product's live offer (null when none is live); the owner's schedule supplies it per product
    const liveProductOffer = (product) => {
      const live = liveOffers ? liveOffers.products?.[product.id] : product.offer;
      return live && isLive(live.endsAtUtc, now) ? live : null;
    };
    const sections = [];
    const products = [];
    for (const category of categories) {
      const members = shown.filter((p) => (p.categoryIds || []).includes(category.id));
      if (members.length === 0 && !editorMode) continue;
      // the owner's heading for this category when the page sets one (final-next: Combos has no "Recommended in" prefix)
      const heading = data.presentation?.sectionHeadings?.[category.id];
      // lead + name: the heading's two lines ("Recommended in" beside SEE MORE, the category name under it)
      sections.push(heading
        ? { id: category.id, title: text(heading) }
        : { id: category.id, title: SiteCopy.t('Recommended in {category}', { category: text(category.title) }), lead: SiteCopy.t('Recommended in'), name: text(category.title) });
      for (const member of members) products.push(mapProduct(member, category.id, media, liveProductOffer(member)));
    }
    if (editorMode) {
      const uncategorised = shown.filter((p) => !(p.categoryIds || []).length);
      if (uncategorised.length) {
        sections.push({ id: '__uncategorised__', title: SiteCopy.t('Uncategorised (hidden from customers)') });
        for (const member of uncategorised) products.push(mapProduct(member, '__uncategorised__', media, liveProductOffer(member)));
      }
    }

    const offer = (fields) => ({ variant: OFFER_VARIANT, cta: SiteCopy.t('GET OFFER'), ...fields });
    const offers = [];
    // Product offers are deals on their product cards (mapProduct); the offers row lists bundle offers only, as final-next does.
    // a bundle offer is one fixed price over its products; use its saved image when set, else its first product's photo
    const bundles = (liveOffers ? liveOffers.offers : data.catalog.offers) || [];
    for (const [bundleIndex, bundle] of bundles.entries()) {
      if (!isLive(bundle.endsAtUtc, now)) continue;
      const members = bundle.productIds.map((id) => byId.get(id)).filter(Boolean);
      if (members.length === 0) continue;
      const groups = (bundle.options || []).map(mapGroup);
      const details = mapDetails(bundle.details);
      offers.push(offer({
        cartProductId: `__bundle_offer_${bundleIndex}`,
        priceMinor: bundle.priceMinor,
        ...(Number.isSafeInteger(bundle.priceMinorBefore) ? { was: bundle.priceMinorBefore / 100 } : {}),
        ...(bundle.badge && { badge: bundle.badge }),
        ...(bundle.stickerText && { stickerLabel: text(bundle.stickerText) }),
        ...(bundle.stickerAssetId ? { stickerImage: photoUrl(bundle.stickerAssetId, media) } : {}),
        title: bundle.title || members.map((m) => text(m.title)).join(' + '),
        price: money(bundle.priceMinor),
        detail: bundle.description || '',
        // the items it includes: the bundle's own list when it sets one (an empty list hides the Includes line), else its products
        includes: bundle.details?.includes ? details.includes : members.map((m) => text(m.title)),
        image: photoUrl(bundle.imageAssetId || members[0].imageAssetId, media),
        morePhotos: morePhotos(bundle.photos),
        // the bundle's own tags, facts and option groups (the item window); enhanced like a product with options
        details,
        options: groups,
        enhanced: groups.some((group) => group.rich),
        // a bundle with an item sold out today can't be ordered either
        ...(members.some(soldOut) ? { soldOut: true } : {}),
      }));
    }

    // the chip bar: the page's presentation list when given, else All plus one chip per category. A chip's photo: the
    // category's own, else the first photo of any of its products (shown or not), else none (catalog.js letters the chip)
    const firstPhoto = (members) => photoUrl(members.find((p) => p.imageAssetId)?.imageAssetId, media);
    const chips = data.presentation?.chips
      ? data.presentation.chips.map((chip) => ({ label: chip.label, image: photoUrl(chip.imageAssetId, media), size: CHIP_SIZE, category: chip.category }))
      : [{ label: SiteCopy.t('All'), image: firstPhoto(allProducts), size: CHIP_SIZE, category: null },
        ...categories.map((category) => ({
          label: text(category.title),
          image: photoUrl(category.imageAssetId, media) || firstPhoto(allProducts.filter((p) => (p.categoryIds || []).includes(category.id))),
          size: CHIP_SIZE,
          category: category.id,
        }))];

    return { CURRENCY: currency, PRODUCTS: products, SECTIONS: sections, OFFERS: offers, CHIPS: chips };
  }

  // reads the embedded block; a page without one has no catalog to show
  function embedded() {
    if (!SITE_BLOCK) throw new Error('nextap-site-data block missing');
    return mapSiteData(siteRaw(), Date.now());
  }

  globalThis.SiteCatalogData = { map: mapSiteData, embedded };
})();

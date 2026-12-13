/* Cart order helpers (slice 3a): order types, charge amounts, line validity against the catalog, the stored-cart codec,
   and the WhatsApp order text. Pure functions, no DOM. Charge arithmetic and the WhatsApp URL come from
   profile-cart-routing.js (profileCartRouting), the same code the old public cart used.
   Excludes rendering (cart.js), catalog loading (catalog.js) and the embedded data (catalog-data.js). Exposes window.SiteCartOrder. */
(() => {
  const ICONS = { dine_in: 'knife', delivery: 'moped', pickup: 'bag' };
  // profile-view order type -> charge key (the same mapping as the old cart)
  const CHARGE_KEYS = { dine_in: 'onsite', delivery: 'delivery', pickup: 'pickup' };
  const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;   // the old cart kept a saved cart for a week
  const MAX_LINE_QUANTITY = 1000;               // storage limit of the old cart
  // Words of the WhatsApp text, copied from the old public cart (profile.js), so the message reads the same. The page's
  // site data "messages" (the owner's wording, or these same defaults from site-messages.ts) is laid over them.
  const WORDS = {
    en: {
      hello: 'Hello, I would like to ask about:', mode: 'Fulfilment', dine_in: 'Dine-in', delivery: 'Delivery', pickup: 'Pickup',
      orderNo: 'Order number', details: 'Details', name: 'Name', instructions: 'Delivery instructions', note: 'Note', confirms: 'The business confirms final price and availability.',
      service: 'Service', taxes: 'Taxes', deliveryFees: 'Delivery Fees', total: 'Total',
      free_delivery: 'Free delivery', buy_get: 'Buy {b} get {g} free',
    },
    ar: {
      hello: 'مرحبًا، أود الاستفسار عن:', mode: 'طريقة الاستلام', dine_in: 'داخل المكان', delivery: 'توصيل', pickup: 'استلام',
      orderNo: 'رقم الطلب', details: 'التفاصيل', name: 'الاسم', instructions: 'تعليمات التوصيل', note: 'ملاحظة', confirms: 'يؤكد النشاط التجاري السعر النهائي والتوفر.',
      service: 'رسوم الخدمة', taxes: 'الضرائب', deliveryFees: 'رسوم التوصيل', total: 'الإجمالي',
      free_delivery: 'توصيل مجاني', buy_get: 'اشترِ {b} واحصل على {g} مجانًا',
    },
  };

  // The order types the page offers, in cart order, with their localized label and icon.
  const segments = (orderModes, language) => orderModes.map((mode) => ({
    id: mode.id,
    label: mode.label[language] ?? mode.label.en ?? mode.label.ar ?? '',
    icon: ICONS[mode.id],
  }));

  const chargeSettings = (charges, modeId) => (charges && charges[CHARGE_KEYS[modeId]]) || {};

  // The owner's checkout offers live on the phone's date (domain/order-deals.ts dealIsLive): on, inside from/to, on a listed week day.
  const liveDeals = (deals, now) => {
    const day = new Date(now - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    return (deals || []).filter((deal) => deal.on && !(deal.from > day) && !(deal.to < day) && (!deal.days || deal.days.includes(now.getDay())));
  };

  // Charge amounts in minor units over the given lines ({ productId, priceMinor, qty }), as the old cart computed them, after the
  // live offers: buy X get Y makes the cheapest covered units free (before service and tax); free delivery drops the delivery fee
  // once the subtotal after item offers reaches its minimum. deals lists what applied ({ kind, buy, get, minor }); hint is what is
  // left to add for free delivery.
  const amounts = (lines, charges, modeId, now = new Date()) => {
    const live = liveDeals(charges?.deals, now), deals = [], used = new Set();
    const gross = lines.reduce((sum, line) => sum + line.priceMinor * line.qty, 0);
    let off = 0, hint = 0;
    for (const deal of live) {
      if (deal.kind !== 'buy_get' || gross < (deal.minSubtotalMinor || 0)) continue;
      const units = lines.filter((line) => !used.has(line) && deal.productIds.includes(line.productId))
        .flatMap((line) => (used.add(line), Array(line.qty).fill(line.priceMinor))).sort((a, b) => a - b);
      const minor = units.slice(0, Math.floor(units.length / (deal.buy + deal.get)) * deal.get).reduce((sum, price) => sum + price, 0);
      if (minor) { off += minor; deals.push({ ...deal, minor }); }
    }
    const computed = profileCartRouting.calculateOrderCharges(
      [...lines.map((line) => ({ amountMinor: line.priceMinor, quantity: line.qty })), ...(off ? [{ amountMinor: -off }] : [])],
      chargeSettings(charges, modeId),
    );
    const fee = modeId === 'delivery' ? computed.deliveryFeeMinor : 0;
    const free = live.filter((deal) => fee && deal.kind === 'free_delivery');
    const hit = free.find((deal) => computed.subtotalMinor >= (deal.minSubtotalMinor || 0));
    if (hit) {
      deals.push({ id: hit.id, kind: 'free_delivery', minor: fee });
      computed.totalMinor -= fee;
    } else if (free.length) hint = Math.min(...free.map((deal) => deal.minSubtotalMinor)) - computed.subtotalMinor;
    return { ...computed, deals, hint };
  };

  // An applied offer's name in the page language: "Free delivery" or "Buy 1 get 1 free".
  const dealLabel = (deal, words) => words[deal.kind].replace('{b}', deal.buy).replace('{g}', deal.get);

  // The rows a mode shows: tax, service (on-site, percent or flat) and delivery fee (delivery). A charge the page does not set is null.
  const chargeRows = (charges, modeId, computed) => {
    const settings = chargeSettings(charges, modeId);
    return {
      tax: settings.taxPercent ? { percent: settings.taxPercent, minor: computed.taxMinor } : null,
      // a percent service shows its rate; a flat service (serviceFeeMinor) shows only the amount
      service: settings.servicePercent ? { percent: settings.servicePercent, minor: computed.serviceMinor }
        : settings.serviceFeeMinor ? { minor: computed.serviceMinor } : null,
      deliveryFee: settings.deliveryFeeMinor ? { minor: computed.deliveryFeeMinor } : null,
      deals: computed.deals || [],
    };
  };

  // A line is valid when its product is still in the catalog at the same price, not sold out today, and every option matches a group title and value.
  const isValidLine = (line, products) => {
    const product = products.find((candidate) => candidate.id === line.productId);
    return Boolean(product) && !product.soldOut
      && line.priceMinor === Math.round(product.price * 100)
      && line.options.every((option) => product.options.some((group) => group.label === option.name
        && group.choices.some((choice) => choice.label === option.value)));
  };

  // A catalog key is the product id followed by one choice id per option group (a choice id is its label): options are read by group order.
  const optionsFromKey = (key, products) => {
    const [productId, ...values] = key.split('|');
    const product = products.find((candidate) => candidate.id === productId);
    const options = product ? product.options.map((group, index) => ({ name: group.label, value: values[index] ?? '' })) : [];
    return { productId, options };
  };

  // A cart item (what cart.js paints) from a stored line. Price and photo come from the catalog when the product still exists.
  // Option labels are the page language's: a line saved on the other language's page is matched by that language's
  // labels (alt, from catalog-data.js), so it still counts after a language switch. Its name follows the page language too.
  const itemFromLine = (line, products) => {
    const product = products.find((candidate) => candidate.id === line.productId), groups = product?.options || [];
    const options = line.options.map((option) => {
      const group = groups.find((g) => g.alt === option.name), choice = group?.choices.find((c) => c.alt === option.value);
      return !choice || groups.some((g) => g.label === option.name) ? option : { ...option, name: group.label, value: choice.label };
    });
    const values = options.map((option) => option.value);
    return {
      key: [line.productId, ...values].join('|'),
      productId: line.productId,
      name: product?.name || line.name,
      desc: values.join(' · '),
      price: line.priceMinor / 100,
      photo: product ? product.photo : '',
      qty: line.qty,
      options,
      priceMinor: line.priceMinor,
    };
  };

  // The stored cart: the old runtime's format under the same key, so a cart saved by either page is read by both.
  const toStored = (items, now) => ({
    updatedAt: now,
    lines: items.map((item) => ({ productId: item.productId, name: item.name, quantity: item.qty, options: item.options, priceMinor: item.priceMinor })),
  });

  // Returns the stored lines as cart lines, or null when the saved cart is missing, expired or malformed (the caller clears it).
  const fromStored = (saved, now) => {
    if (!saved || !Number.isFinite(saved.updatedAt) || now - saved.updatedAt > MAX_AGE_MS || !Array.isArray(saved.lines)) return null;
    return saved.lines
      .filter((line) => line && typeof line.productId === 'string' && Number.isSafeInteger(line.quantity)
        && line.quantity > 0 && line.quantity <= MAX_LINE_QUANTITY && Number.isSafeInteger(line.priceMinor)
        && Array.isArray(line.options) && line.options.every((option) => typeof option?.name === 'string' && typeof option?.value === 'string'))
      .map((line) => ({ productId: line.productId, name: String(line.name ?? ''), qty: line.quantity, options: line.options.map(({ name, value }) => ({ name, value })), priceMinor: line.priceMinor }));
  };

  // The Details line of an order: the address for delivery, otherwise the old cart's wording for the order type.
  const DETAILS = {
    en: { dine_in: 'Served at your table', pickup: 'The business will confirm pickup time.' },
    ar: { dine_in: 'تُقدَّم على طاولتك', pickup: 'سيؤكد النشاط التجاري وقت الاستلام.' },
  };
  // delivery: the address; pickup: "Pickup, <time>" once the customer has entered a time (the business note until then); on-site: the table note
  const PICKUP_LABEL = { en: 'Pickup', ar: 'استلام' };
  const detailsText = (modeId, language, address, pickupTime = '', words = {}) => {
    if (modeId === 'delivery') return address;
    if (modeId === 'pickup' && pickupTime) return `${words.pickupLabel || (PICKUP_LABEL[language] ?? PICKUP_LABEL.en)}, ${pickupTime}`;
    return (modeId === 'dine_in' ? words.tableNote : words.pickupNote) || (DETAILS[language] ?? DETAILS.en)[modeId];
  };

  // The WhatsApp destination must be an https wa.me or api.whatsapp.com link (the old cart's rule).
  const isHandoffDestination = (destination) => /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(destination);

  const whatsappUrl = (destination, text) => profileCartRouting.whatsappHandoffUrl(destination, text);

  // The order text the customer sends: greeting, order type, number, details, the customer's name and delivery
  // instructions and note (each when written), valid lines, the business note, charges and total.
  const orderMessage = ({ language, modeId, details, name = '', instructions = '', note = '', orderNo, items, rows, totalMinor, currency, words }) => {
    const w = { ...(WORDS[language] ?? WORDS.en), ...words };
    const money = (minor) => `${(minor / 100).toFixed(2)} ${currency}`;
    const itemLines = items.map((item) => `• ${item.name} × ${item.qty}${item.options.length ? ` (${item.options.map((option) => `${option.name}: ${option.value}`).join(', ')})` : ''} — ${money(item.priceMinor * item.qty)}`);
    const chargeLines = [
      rows.service && `${w.service}${rows.service.percent ? ` (${rows.service.percent}%)` : ''}: ${money(rows.service.minor)}`,
      rows.tax && `${w.taxes} (${rows.tax.percent}%): ${money(rows.tax.minor)}`,
      rows.deliveryFee && `${w.deliveryFees}: ${money(rows.deliveryFee.minor)}`,
      ...(rows.deals || []).map((deal) => `${dealLabel(deal, w)}: -${money(deal.minor)}`),
    ].filter(Boolean);
    return [
      `${w.hello}\n${w.mode}: ${w[modeId]}`,
      `${w.orderNo}: #${orderNo}`,
      `${w.details}: ${details}`,
      ...(name ? [`${w.name}: ${name}`] : []),
      ...(instructions ? [`${w.instructions}: ${instructions}`] : []),
      ...(note ? [`${w.note}: ${note}`] : []),
      ...itemLines,
      w.confirms,
      ...chargeLines,
      `${w.total}: ${money(totalMinor)}`,
    ].join('\n');
  };

  // A line's choices under their option names, groups in order: "Warm it up: No · Add-ons: Butter, Jam".
  // A bare value such as "No" says nothing on its own, so the name always comes first (when the option has one).
  const optionSummary = (options, { valueSeparator = ', ', groupSeparator = ' · ', valueText = (option) => option.value } = {}) => {
    const groups = new Map();
    for (const option of options || []) {
      const name = option.name || '';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(valueText(option));
    }
    return [...groups].map(([name, values]) => (name ? `${name}: ${values.join(valueSeparator)}` : values.join(valueSeparator))).join(groupSeparator);
  };

  globalThis.SiteCartOrder = Object.freeze({
    optionSummary,
    segments, chargeSettings, amounts, chargeRows, dealLabel, words: (language) => WORDS[language] ?? WORDS.en, isValidLine, optionsFromKey, itemFromLine,
    toStored, fromStored, detailsText, isHandoffDestination, whatsappUrl, orderMessage,
  });
})();

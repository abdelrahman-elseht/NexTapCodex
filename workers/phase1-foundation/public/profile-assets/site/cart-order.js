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
      free_delivery: 'Free delivery', buy_get: 'Buy {b} get {g} free', order_off: 'Discount',
    },
    ar: {
      hello: 'مرحبًا، أود الاستفسار عن:', mode: 'طريقة الاستلام', dine_in: 'داخل المكان', delivery: 'توصيل', pickup: 'استلام',
      orderNo: 'رقم الطلب', details: 'التفاصيل', name: 'الاسم', instructions: 'تعليمات التوصيل', note: 'ملاحظة', confirms: 'يؤكد النشاط التجاري السعر النهائي والتوفر.',
      service: 'رسوم الخدمة', taxes: 'الضرائب', deliveryFees: 'رسوم التوصيل', total: 'الإجمالي',
      free_delivery: 'توصيل مجاني', buy_get: 'اشترِ {b} واحصل على {g} مجانًا', order_off: 'خصم',
    },
  };

  // The order types the page offers, in cart order, with their localized label and icon.
  const segments = (orderModes, language) => orderModes.map((mode) => ({
    id: mode.id,
    label: mode.label[language] ?? mode.label.en ?? mode.label.ar ?? '',
    icon: ICONS[mode.id],
  }));

  const chargeSettings = (charges, modeId) => charges?.[CHARGE_KEYS[modeId]] || {};

  // The owner's checkout offers live on the phone's clock (domain/order-deals.ts dealIsLive): on, inside from/to, on a listed
  // week day, inside the hour window [start, end) (a start after the end runs past midnight, and the hours after it still count
  // as the day it started on), for a listed order type.
  const liveDeals = (deals, now, mode) => {
    const m = now.getHours() * 60 + now.getMinutes(), eve = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
    return (deals || []).filter(({ on, from, to, days, hours: h, modes }) => {
      const over = h && h[0] > h[1], date = over && m < h[1] ? eve : now, day = date.toLocaleDateString('sv');
      return on && !(from > day) && !(to < day) && (!days || days.includes(date.getDay()))
        && (!modes || modes.includes(mode)) && (!h || (over ? h[0] <= m || m < h[1] : h[0] <= m && m < h[1]));
    });
  };

  // Charge amounts in minor units over the given lines ({ productId, priceMinor, qty }), as the old cart computed them, after the
  // live offers, all before service and tax: buy X get Y gives the cheapest units of the same items (or of freeIds) free or pct
  // off (buy 0: up to get units, every unit when get is 0); then order_off takes pct or amountMinor off what is left once the cart after item
  // offers reaches its minimum (each in turn, or only the biggest when charges.best); free delivery drops the delivery fee once the subtotal after offers reaches its minimum. deals lists
  // what applied (the deal with its minor); hint is what is left to add for free delivery. An item offer's minimum counts the cart
  // before item offers, or after the item offers before it when the owner ticked minAfterOffers (the page data lists those last,
  // domain/order-deals.ts minAfterOffersLast, so every other item offer counts first). A line's priceMinor may be a fraction
  // (a percentage offer's line total, rounded once, over its qty: cart.js minorOf); a line's total is rounded back to whole minor.
  const amounts = (lines, charges, modeId, now = new Date()) => {
    const live = liveDeals(charges?.deals, now, modeId), deals = [];
    const gross = lines.reduce((sum, p) => sum + Math.round(p.priceMinor * p.qty), 0);
    let off = 0, hint = 0;
    // one entry per unit (its line), cheapest first; a deal takes out only the units it uses: the ones it makes free and
    // the dearest ones that paid for them, so what is left still counts for the next deal
    const pool = lines.flatMap((line) => Array(line.qty).fill(line)).sort((a, b) => a.priceMinor - b.priceMinor);
    const units = (ids) => pool.filter((unit) => ids.includes(unit.productId));
    const take = (deal, minor) => { if (minor > 0) { off += minor; deals.push({ ...deal, minor }); } };
    for (const deal of live) {
      const { buy, get, freeIds, pct } = deal;
      if (deal.kind === 'buy_get' && gross - (deal.minAfterOffers ? off : 0) >= (deal.minSubtotalMinor || 0)) {
        const got = units(freeIds || deal.productIds), paid = freeIds ? units(deal.productIds) : got;
        const k = Math.floor(paid.length / (freeIds ? buy : buy + get)), free = got.slice(0, buy ? k * get : get || got.length);
        [...free, ...paid.reverse().slice(0, k * buy)].map((unit) => pool.splice(pool.indexOf(unit), 1));
        // the percentage is rounded once over the free units' sum, not per unit (20 x 20.05 at 50% is 200.50, not 200.60)
        take(deal, Math.round(free.reduce((sum, unit) => sum + unit.priceMinor, 0) * (pct || 100) / 100));
      }
    }
    // every whole-order minimum is checked against the cart after item offers (what the guest sees), not after earlier discounts
    let best = [, 0], base = gross - off;
    for (const deal of live) {
      const rest = gross - off, minor = Math.min(rest, deal.pct ? Math.round(rest * deal.pct / 100) : deal.amountMinor);
      if (deal.kind === 'order_off' && base >= (deal.minSubtotalMinor || 0)) charges.best ? minor > best[1] && (best = [deal, minor]) : take(deal, minor);
    }
    take(...best);
    const computed = profileCartRouting.calculateOrderCharges(
      [...lines.map((line) => ({ amountMinor: Math.round(line.priceMinor * line.qty) })), { amountMinor: -off }],
      chargeSettings(charges, modeId),
    );
    const fee = modeId === 'delivery' ? computed.deliveryFeeMinor : 0;
    const free = fee ? live.filter((deal) => deal.kind === 'free_delivery') : [];
    const hit = free.find((deal) => computed.subtotalMinor >= (deal.minSubtotalMinor || 0));
    if (hit) {
      deals.push({ id: hit.id, kind: 'free_delivery', minor: fee });
      computed.totalMinor -= fee;
    } else if (free.length) hint = Math.min(...free.map((deal) => deal.minSubtotalMinor)) - computed.subtotalMinor;
    return { ...computed, deals, hint };
  };

  // An applied offer's name: the owner's own, else "Free delivery", "Buy 1 get 1 free" or "Discount 20%" in the page language
  // (domain/order-deals.ts dealLabel).
  const dealLabel = (deal, words) => deal.name || (deal.kind === 'free_delivery' || deal.buy && !deal.pct
    ? words[deal.kind].replace('{b}', deal.buy).replace('{g}', deal.get) : words.order_off + (deal.pct ? ` ${deal.pct}%` : ''));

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

  // A line is valid when its product is still in the catalog, not sold out today, and every option matches a group title and
  // value. Its price is not asked: the line takes today's (itemFromLine), so a reprice never leaves it out of the total.
  // The line carries the product's name (itemFromLine and the item window give it): a bundle offer's id is its place in the
  // offers list, where another offer may stand now, and a line kept for the old offer keeps the old name.
  // The guest's own note on an item (catalog.js, the item window) travels as one more choice named Note, so two lines with different
  // notes stay apart and staff, the receipt, WhatsApp and a friend's code all carry it; it has no price (domain/order-pricing.ts).
  const isNote = (option) => option.name === 'Note' || option.name === 'ملاحظة';
  const isValidLine = (line, products) => {
    const product = products.find((product) => product.id === line.productId);
    return Boolean(product) && !product.soldOut
      && line.name === product.name
      && line.options.every((option) => isNote(option) || product.options.some((group) => group.label === option.name
        && group.choices.some((choice) => choice.label === option.value)));
  };

  // A catalog key is the product id followed by one choice id per option group (a choice id is its label): options are read by group order.
  const optionsFromKey = (key, products) => {
    const [productId, ...values] = key.split('|');
    const options = products.find((product) => product.id === productId)?.options.map((group, index) => ({ name: group.label, value: values[index] ?? '' })) || [];
    return { options, productId };
  };

  // A cart item (what cart.js paints) from a stored line. A line the catalog still offers as it was chosen takes today's price
  // (price, and the whole priceMinor that is stored); any other keeps its stored one. Photo and name come from the catalog.
  // A bundle offer (id __bundle_offer_N) saved under another name is the same offer only at the same price (it may have been
  // saved on the other language's page): otherwise it keeps its saved name, and so stays invalid.
  // Option labels are the page language's: a line saved on the other language's page is matched by that language's
  // labels (alt, from catalog-data.js), so it still counts after a language switch. Its name follows the page language too.
  const itemFromLine = (line, products) => {
    const product = products.find((product) => product.id === line.productId), groups = product?.options || [];
    const options = line.options.map((option) => {
      const group = groups.find((g) => g.alt === option.name), choice = group?.choices.find((c) => c.alt === option.value);
      return !choice || groups.some((g) => g.label === option.name) ? option : { ...option, name: group.label, value: choice.label };
    });
    const item = {
      desc: '',   // a line with choices lists them; one with none has nothing to say
      key: [line.productId, ...options.map((option) => option.name + option.value)].join('|'),
      productId: line.productId,
      name: line.productId[0] !== '_' && product?.name || line.priceMinor === Math.round(product?.price * 100) && product.name || line.name,
      price: line.priceMinor / 100,
      photo: product?.photo ?? '',
      qty: line.qty,
      options,
      priceMinor: line.priceMinor,
    };
    if (isValidLine(item, products)) item.priceMinor = Math.round((item.price = product.price) * 100);
    return item;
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
      .filter((line) => typeof line?.productId === 'string' && Number.isSafeInteger(line.quantity)
        && line.quantity > 0 && line.quantity <= MAX_LINE_QUANTITY && Number.isSafeInteger(line.priceMinor)
        && Array.isArray(line.options) && line.options.every((option) => typeof option?.name === 'string' && typeof option?.value === 'string'))
      .map((line) => ({ productId: line.productId, name: `${line.name ?? ''}`, qty: line.quantity, options: line.options.map(({ name, value }) => ({ name, value })), priceMinor: line.priceMinor }));
  };

  // The Details line of an order: the address for delivery, otherwise the old cart's wording for the order type.
  const DETAILS = {
    en: { dine_in: 'Served at your table', pickup: 'The business will confirm pickup time.', at: 'Pickup,' },
    ar: { dine_in: 'تُقدَّم على طاولتك', pickup: 'سيؤكد النشاط التجاري وقت الاستلام.', at: 'استلام،' },
  };
  // delivery: the address; pickup: "Pickup, <time>" (the label carries its language's comma, here and in site-messages.ts) once the customer has entered a time (the business note until then); on-site: the table note
  const detailsText = (modeId, language, address, pickupTime = '', words = {}) => {
    if (modeId === 'delivery') return address;
    if (modeId === 'pickup' && pickupTime) return `${words.pickupLabel || (DETAILS[language] || DETAILS.en).at} ${pickupTime}`;
    return (modeId === 'dine_in' ? words.tableNote : words.pickupNote) || (DETAILS[language] ?? DETAILS.en)[modeId];
  };

  // The WhatsApp destination must be an https wa.me or api.whatsapp.com link (the old cart's rule).
  const isHandoffDestination = (destination) => /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(destination);

  const whatsappUrl = (destination, text) => profileCartRouting.whatsappHandoffUrl(destination, text);

  // The order text the customer sends: greeting, order type, number, details, the customer's name and delivery
  // instructions and note (each when written), valid lines, the business note, charges and total.
  const orderMessage = ({ language, modeId, details, name = '', instructions = '', note = '', orderNo, items, rows, totalMinor, currency, words }) => {
    const w = { ...(WORDS[language] ?? WORDS.en), ...words };
    const money = (minor) => (minor / 100).toFixed(2) + ' ' + currency;
    const itemLines = items.map((item) => `• ${item.name} × ${item.qty}${item.options.length ? ` (${item.options.map((option) => `${option.name}: ${option.value}`).join(', ')})` : ''} — ${money(item.priceMinor * item.qty)}`);
    // in the order they are worked out, as the receipt lists them (cart.js dealRows): the offers, service, tax, delivery fee, free delivery
    const offers = (free) => (rows.deals || []).filter((deal) => deal.kind === 'free_delivery' === free).map((deal) => `${dealLabel(deal, w)}: -${money(deal.minor)}`);
    const chargeLines = [
      ...offers(false),
      rows.service && `${w.service}${rows.service.percent ? ` (${rows.service.percent}%)` : ''}: ${money(rows.service.minor)}`,
      rows.tax && `${w.taxes} (${rows.tax.percent}%): ${money(rows.tax.minor)}`,
      rows.deliveryFee && `${w.deliveryFees}: ${money(rows.deliveryFee.minor)}`,
      ...offers(true),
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
    for (const option of options || []) groups.set(option.name || '', [...(groups.get(option.name || '') || []), valueText(option)]);
    return [...groups].map(([name, values]) => (name ? `${name}: ${values.join(valueSeparator)}` : values.join(valueSeparator))).join(groupSeparator);
  };

  globalThis.SiteCartOrder = Object.freeze({
    optionSummary,
    segments, chargeSettings, amounts, chargeRows, dealLabel, words: (language) => WORDS[language] ?? WORDS.en, isValidLine, isNote, optionsFromKey, itemFromLine,
    toStored, fromStored, detailsText, isHandoffDestination, whatsappUrl, orderMessage,
  });
})();

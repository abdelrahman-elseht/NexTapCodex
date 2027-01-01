/* A group order's bill, person by person (owner, Dec 29): each friend's items under their own name, also when two people chose the same
   thing, with their subtotal and what they pay once offers, service, tax and delivery are in, so friends can split the bill. Only for the
   guests: the cart itself keeps one line of 2, and the sums under it, the order, the waiter's code and the receipt are the usual ones.
   Loaded by cart.js once a friend's code was added (group-cart.js), never for a guest who orders alone.
   Who has how many comes from the group's record ('nextap:group:<pageId>', 6 hours): from[friend].lines, [[line key, qty]]; what is left of a
   line is this phone's own. Excludes the cart's lines and prices (cart.js, cart-order.js) and what a friend's
   gift takes off (friend-gifts.js, asked for here once a friend has one). Exposes window.SiteSplit: rows, the lines to draw; add, a change to one
   person's line; pay, the amounts; own, one person's units (this phone's, or a friend's by id); people, who they are;
   gifts, the friends' gifts as the order carries them (friend-gifts.js, once it is in, leaves out those that cannot be used). */
(() => {
  const KEY = `nextap:group:${globalThis.__nextapSiteData.catalog.pageId}`, esc = SiteEscape.html, t = SiteCopy.t;
  const keyOf = it => JSON.stringify([it.productId, (it.options || []).map(o => [o.name, o.value])]);
  const read = () => { try { const g = JSON.parse(localStorage.getItem(KEY)); return Date.now() - g.at < 6 * 3600e3 && g.from ? g : null; } catch { return null; } };
  const sum = list => list.reduce((all, n) => all + n, 0);

  let cart, people = [];   // the cart's lines; { id ('' for this phone's own), name, rows, and a friend's gift (its code) with t, their code's time }
  const rows = (items, lineOf) => {
    const g = read(), left = new Map(items.map(it => [it, it.qty]));
    cart = items;
    people = [];
    const person = (id, name, phone, count, gift, t) => {
      const list = [];
      for (const it of items) {
        const qty = Math.min(left.get(it), count(it));
        if (!(qty > 0)) continue;
        // a line's total is rounded once and its parts add up to it
        const minor = Math.round(lineOf(it) * 100), upTo = n => Math.round(minor * n / it.qty), was = it.qty - left.get(it);
        left.set(it, left.get(it) - qty);
        list.push({ it, qty, who: id, id: id + name + phone, amt: (upTo(was + qty) - upTo(was)) / 100 });
      }
      if (!list.length) return;
      people.push({ id, name, gift, t, rows: list });
      list.at(-1).tail = `<p class="cart-from" data-gift="${esc(id)}" hidden></p>`;
      list[0].head = `<p class="cart-from"><b><bdi>${esc(name)}</bdi>${phone ? ` <a href="tel:${esc(phone)}" dir="ltr">${esc(phone)}</a>` : ''}</b><span data-pay="${esc(id)}"></span></p>`;
    };
    for (const [id, { lines = [], g: gift, t: at }] of Object.entries(g?.from || {}).sort((a, b) => a[1].n - b[1].n)) {
      const { name, phone } = Array.isArray(g.members) && g.members.find(m => m.id === id) || {};
      person(id, name || t('A friend'), phone || '', it => sum(lines.map(([k, qty]) => (k === keyOf(it) ? qty : 0))), gift, at);
    }
    if (!people.length) return;
    person('', t('You'), '', it => left.get(it));
    if (!people.at(-1).id) people.unshift(people.pop());
    if (people.some(p => p.gift) && !window.SiteFriendGifts) setTimeout(Cart.gift, 0, true);   // once this paint is done
    return people.flatMap(p => p.rows);
  };

  /** n more (or fewer) of a line for a friend; this phone's own are what is left of the line, so nothing is kept for them. */
  const add = (who, it, n) => {
    const g = who && read(), lines = g && g.from[who]?.lines, key = lines && keyOf(it);
    if (!lines) return;
    const has = sum(lines.map(([k, qty]) => (k === key ? qty : 0))) + n;
    g.from[who].lines = [...lines.filter(([k]) => k !== key), ...(has > 0 ? [[key, has]] : [])];
    try { localStorage.setItem(KEY, JSON.stringify(g)); } catch { /* storage is optional */ }
  };

  /** What each person pays, in minor units: { sub, total } a person, whose totals add up to the bill's exactly. plain: the bill without the
      gift (cart-order.js amounts), fees: its rows, total: the bill's. An offer on items goes to those whose items it is about, by their
      price; an order discount, a percent service and the tax follow what each one has; a fixed fee is shared equally; each gift
      (`who`: a friend's id) comes off its person's part with the service and tax it saves (gift.js never takes more; what rounding leaves over
      comes off everyone's). */
  const shares = (list, plain, fees, total, gifts = [{ minor: 1 }]) => {
    const sub = list.map(p => sum(p.rows.map(r => (r.valid ? Math.round(r.amt * 100) : 0)))), even = sub.map(n => (n > 0 ? 1 : 0));
    let net = [...sub];
    const spread = (minor, by) => { const all = sum(by) > 0 ? by : even, whole = sum(all) || 1; net = net.map((n, i) => n + minor * all[i] / whole); };
    let fee = plain.deliveryFeeMinor;
    for (const deal of plain.deals) {
      const ids = [...(deal.productIds || []), ...(deal.freeIds || [])];
      if (deal.kind === 'free_delivery') fee -= deal.minor;
      else spread(-deal.minor, deal.kind === 'buy_get' ? list.map(p => sum(p.rows.map(r => (r.valid && ids.includes(r.it.productId) ? r.amt : 0)))) : net);
    }
    spread(plain.serviceMinor, fees.service?.percent ? net : even);
    spread(plain.taxMinor, net);
    spread(fee, even);
    let left = plain.totalMinor - total;
    const onItems = sum(gifts.map(g => (g.fee ? 0 : g.minor))), more = left - sum(gifts.map(g => g.minor));
    for (const { who = '', fee: ofFee, minor } of gifts) {
      const i = list.findIndex(p => p.id === who), off = i < 0 ? 0 : Math.min(minor + (ofFee ? 0 : more * minor / onItems), net[i]);
      net[i] -= off;
      left -= off;
    }
    spread(-left, net);
    let run = 0, told = 0;
    return net.map((n, i) => { run += n; const minor = Math.round(run + 1e-6) - told; told += minor; return { sub: sub[i], total: minor }; });
  };

  /** How many of each line are one person's (this phone's own, or a friend's by id), for their loyalty gift: of these lines, or of the cart's
      as they are sent (none that is out); nothing when no friend has any. */
  const own = (items = cart.filter(it => !it.out), who = '') => people[0] && items.map(it => sum(people.flatMap(p => p.rows).map(r => (r.who === who && r.it.key === it.key ? r.qty : 0))));

  const gifts = (list = people.filter(p => p.gift)) => (list.length ? { friendGifts: list.map(p => ({ code: p.gift, own: own(undefined, p.id) })) } : undefined);

  const num = minor => (minor / 100).toFixed(2);
  const pay = (host, plain, fees, computed) => {
    for (const p of people) for (const r of p.rows) r.valid = !r.it.out && SiteCartOrder.isValidLine(r.it, PRODUCTS);
    const given = computed.deals.filter(d => d.kind === 'gift'), parts = people.length ? shares(people, plain, fees, computed.totalMinor, given) : [];
    // with one person's items only there is nothing to split
    const split = parts.filter(p => p.sub).length > 1;
    people.forEach((p, i) => {
      const { sub, total } = parts[i], el = host.querySelector(`[data-pay="${p.id}"]`);
      if (el) Cart.roll(el, split && sub ? `${sub === total ? '' : `${esc(t('Subtotal'))} ${Cart.rolled(num(sub))} · `}<b>${esc(t('Total'))} ${Cart.rolled(num(total))} ${esc(CURRENCY)}</b>` : '');
      const line = host.querySelector(`[data-gift="${p.id}"]`), gift = given.find(g => (g.who || '') === p.id);
      if (!line) return;
      line.hidden = !split || !gift;
      if (!line.hidden) Cart.roll(line, `<span>${esc(gift.name)}</span><span dir="ltr">-${Cart.rolled(num(gift.minor))}</span>`);
    });
  };

  window.SiteSplit = { rows, add, pay, shares, own, gifts, people: () => people };
  window.Cart?.sync();
})();

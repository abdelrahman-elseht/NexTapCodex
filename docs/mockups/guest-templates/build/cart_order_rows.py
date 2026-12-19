# Mockup patch (Sara, Dec 19): in the cart summary, the receipt and the WhatsApp order text, the offers come right after
# the items and before taxes and fees, and free delivery sits under the delivery fee it takes off. The amounts are the
# page's own (cart-order.js already applies offers before service and tax); only the order of the rows changes.
# Applied to the built copies of cart.js and cart-order.js; the real app needs the same change in its sources.
def patch(site):
    p = f'{site}/cart.js'; x = open(p).read()
    a = ("          <div class=\"cart-sum-row\" data-tax>")
    b = "          <div class=\"cart-sum-deals\" data-deals></div>\n" + a
    assert x.count(a) == 1; x = x.replace(a, b, 1)
    a = "          <div class=\"cart-sum-deals\" data-deals></div>\n          <div class=\"cart-sum-total\">"
    b = "          <div class=\"cart-sum-deals\" data-deals-fee></div>\n          <div class=\"cart-sum-total\">"
    assert x.count(a) == 1; x = x.replace(a, b, 1)
    a = ("      summaryEl.querySelector('[data-deals]').innerHTML = rows.deals.map(d => `<div class=\"cart-sum-row\"><span>${esc(dealText(d))}</span><span class=\"cart-sum-price\">-${esc(money(d.minor / 100))}</span></div>`).join('')\n")
    b = ("      const dealRow = d => `<div class=\"cart-sum-row\"><span>${esc(dealText(d))}</span><span class=\"cart-sum-price\">-${esc(money(d.minor / 100))}</span></div>`;\n"
         "      summaryEl.querySelector('[data-deals]').innerHTML = rows.deals.filter(d => d.kind !== 'free_delivery').map(dealRow).join('');\n"
         "      summaryEl.querySelector('[data-deals-fee]').innerHTML = rows.deals.filter(d => d.kind === 'free_delivery').map(dealRow).join('')\n")
    assert x.count(a) == 1; x = x.replace(a, b, 1)
    a = "        + rows.deals.map(d => `<div><dt>${esc(dealText(d))}</dt><dd>-${esc(money(d.minor / 100))}</dd></div>`).join('');"
    b = ("        + rows.deals.filter(d => d.kind === 'free_delivery').map(d => `<div><dt>${esc(dealText(d))}</dt><dd>-${esc(money(d.minor / 100))}</dd></div>`).join('');\n"
         "      const offHTML = rows.deals.filter(d => d.kind !== 'free_delivery').map(d => `<div><dt>${esc(dealText(d))}</dt><dd>-${esc(money(d.minor / 100))}</dd></div>`).join('');")
    assert x.count(a) == 1; x = x.replace(a, b, 1)
    a = "                ${taxHTML}\n                ${feeHTML}"
    b = "                ${offHTML}\n                ${taxHTML}\n                ${feeHTML}"
    assert x.count(a) == 1; x = x.replace(a, b, 1)
    open(p, 'w').write(x)
    p = f'{site}/cart-order.js'; x = open(p).read()
    a = ("    const chargeLines = [\n"
         "      rows.service && `${w.service}${rows.service.percent ? ` (${rows.service.percent}%)` : ''}: ${money(rows.service.minor)}`,\n"
         "      rows.tax && `${w.taxes} (${rows.tax.percent}%): ${money(rows.tax.minor)}`,\n"
         "      rows.deliveryFee && `${w.deliveryFees}: ${money(rows.deliveryFee.minor)}`,\n"
         "      ...(rows.deals || []).map((deal) => `${dealLabel(deal, w)}: -${money(deal.minor)}`),\n")
    b = ("    const dealLine = (deal) => `${dealLabel(deal, w)}: -${money(deal.minor)}`;\n"
         "    const chargeLines = [\n"
         "      ...(rows.deals || []).filter((deal) => deal.kind !== 'free_delivery').map(dealLine),\n"
         "      rows.service && `${w.service}${rows.service.percent ? ` (${rows.service.percent}%)` : ''}: ${money(rows.service.minor)}`,\n"
         "      rows.tax && `${w.taxes} (${rows.tax.percent}%): ${money(rows.tax.minor)}`,\n"
         "      rows.deliveryFee && `${w.deliveryFees}: ${money(rows.deliveryFee.minor)}`,\n"
         "      ...(rows.deals || []).filter((deal) => deal.kind === 'free_delivery').map(dealLine),\n")
    assert x.count(a) == 1; x = x.replace(a, b, 1)
    open(p, 'w').write(x)

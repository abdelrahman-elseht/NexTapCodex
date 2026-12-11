/* global URL */
/* Public cart URL construction and quantity arithmetic; excludes persistence and catalog validation. */
globalThis.profileCartRouting = Object.freeze({
  quantityAfterStep(current, step) {
    return Math.max(1, Number(current || 1) + Number(step));
  },
  calculateOrderCharges(lines, charges = {}) {
    const subtotalMinor = lines.reduce((sum, line) => sum + line.amountMinor * (line.quantity ?? 1), 0);
    const round = (amount) => Math.floor(amount + 0.5);
    const percentServiceMinor = charges.servicePercent ? round(subtotalMinor * charges.servicePercent / 100) : 0;
    const serviceMinor = charges.servicePercent ? percentServiceMinor : (charges.serviceFeeMinor ?? 0);
    const taxMinor = charges.taxPercent ? round((subtotalMinor + percentServiceMinor) * charges.taxPercent / 100) : 0;
    const deliveryFeeMinor = charges.deliveryFeeMinor ?? 0;
    return { subtotalMinor, serviceMinor, taxMinor, deliveryFeeMinor, totalMinor: subtotalMinor + serviceMinor + taxMinor + deliveryFeeMinor };
  },
  whatsappHandoffUrl(destination, message) {
    const target = new URL(destination);
    const handoff = target.hostname === "wa.me"
      ? new URL("https://api.whatsapp.com/send")
      : new URL(target.pathname.endsWith("/send") ? target.href : `${target.href.replace(/\/+$/, "")}/send`);
    if (target.hostname === "wa.me") handoff.searchParams.set("phone", target.pathname.replace(/^\/+/, ""));
    else if (target.searchParams.has("phone")) handoff.searchParams.set("phone", target.searchParams.get("phone"));
    handoff.searchParams.set("text", message);
    return handoff.href;
  },
});

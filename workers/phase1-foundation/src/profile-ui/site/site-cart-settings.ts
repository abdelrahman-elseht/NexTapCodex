// Maps a BusinessProfileViewModel to the cart settings embedded in the site data (order types, charges, WhatsApp destination, receipt shop).
// Owns that mapping only. Excludes the cart and receipt behaviour (public/profile-assets/site/cart.js, cart-order.js) and catalog data.
import { orderRemoteOr, ORDER_REMOTE_DEFAULT } from "../../domain/order-later";
import { isBookingType } from "../../domain/business-type-wording";
import { dealHasEnded, minAfterOffersLast, resolveDealItems } from "../../domain/order-deals";
import type { BusinessProfileViewModel } from "../profile-view-model";
import type { LocalizedText, SiteCartSettings, SiteOrderModeId } from "./site-data";

// Prototype labels (EN/AR). Order types the page does not offer are left out; a page without a presentation offers all three.
const ORDER_MODE_ORDER: readonly SiteOrderModeId[] = ["dine_in", "delivery", "pickup"];
const ORDER_MODE_LABELS: Record<SiteOrderModeId, LocalizedText> = {
  dine_in: { en: "On-site", ar: "داخل المكان" },
  delivery: { en: "Delivery", ar: "توصيل" },
  pickup: { en: "Pickup", ar: "استلام" },
};
// A booking type (salon, clinic) sends its cart as a booking request through pickup (business-type-wording.ts).
const BOOKING_LABEL: LocalizedText = { en: "Booking request", ar: "طلب حجز" };

/** menu: the products the page is drawn with, for offers on the whole menu or on categories. */
export function siteCartSettings(model: BusinessProfileViewModel, menu: ReadonlyArray<{ id: string; categoryIds?: readonly string[] }> = []): SiteCartSettings {
  // presentation.preset.fulfilmentModes is already the owner's selection intersected with the business-type preset
  const offered: ReadonlyArray<string> = model.presentation?.preset.fulfilmentModes ?? ORDER_MODE_ORDER;
  // switched-on deals that have not ended ride with the charges; the phone checks dates and week days at checkout.
  // Item offers counted "after other discounts" go last: cart-order.js applies deals in this order.
  const deals = resolveDealItems(minAfterOffersLast((model.orderDeals ?? []).filter((deal) => deal.on && !dealHasEnded(deal, new Date()))), menu);
  // best: 1 when the owner unticked "whole-order discounts add up" (cart-order.js then keeps only the biggest one)
  // tz: the café's time zone, so an offer's days and hours follow the café's clock, not the guest's phone (cart.js cafeNow)
  const charges: SiteCartSettings["charges"] = deals.length ? { ...model.orderCharges, deals, ...(model.orderDealsBestOnly ? { best: 1 as const } : {}),
    ...(model.pageTimeZone ? { tz: model.pageTimeZone } : {}) } : model.orderCharges ?? null;
  const whatsapp = (model.contact.whatsapp ?? "").trim();
  // Delivery and pickup are sent by WhatsApp (cart.js), so without a WhatsApp link they could never be sent (job 7: a branch
  // with WhatsApp off showed them and Confirm did nothing). They are left out then, unless nothing else is offered, where the
  // cart's own "no WhatsApp number yet" line explains it. Same test as cart-order.js isHandoffDestination.
  const handoff = /^https:\/\/(?:wa\.me|api\.whatsapp\.com)\//.test(whatsapp);
  const modes = ORDER_MODE_ORDER.filter((id) => offered.includes(id));
  const booking = isBookingType(model.presentation?.preset.id);
  // The order plan without its publish time: two publishes of an unchanged page keep the same bytes and menu version.
  const plan = model.orderPlan;
  const times = plan ? { on: plan.on, tz: plan.tz, m: plan.m, ...(plan.o ? { o: plan.o } : {}) } : null;
  const { via, days } = orderRemoteOr(model.orderRemote);
  const remote = { ...(via === "whatsapp" ? { wa: 1 as const } : {}), ...(days === ORDER_REMOTE_DEFAULT.days ? {} : { days }) };
  const sendable = handoff ? modes : modes.filter((id) => id === "dine_in");
  return {
    orderModes: (sendable.length ? sendable : modes).map((id) => ({ id, label: booking && id === "pickup" ? BOOKING_LABEL : ORDER_MODE_LABELS[id] })),
    ...(booking ? { booking: 1 as const } : {}),
    charges,
    whatsapp,
    // the receipt's area is the first branch's address (the view model has no page-level address)
    business: { name: model.businessName, area: model.branches?.[0]?.address ?? "" },
    ...(times ? { times } : {}),
    ...(Object.keys(remote).length ? { remote } : {}),
  };
}

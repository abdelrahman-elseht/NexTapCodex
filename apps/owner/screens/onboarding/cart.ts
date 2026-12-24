// Owns the cart step's rules over the profile-view `orderCharges` (the page's tax, on-site service charge and delivery fee, the same
// shape the live editor's order charges editor and the Worker's domain/order-charges.ts use): the form with its Egyptian defaults (14% tax, 12%
// service charge when the owner wants one, asked on every page), reading the saved charges back, and writing the form for the order types the page offers.
// Dine-in-only pages are never asked about delivery. Pure: no DOM, no network.
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { readHundredths } from "@/apps/owner/number-text";
import type { OrderMode } from "./api";

export const DEFAULT_TAX = 14;
export const DEFAULT_SERVICE = 12;
export type TaxChoice = "keep" | "edit" | "none";
export type CartForm = { tax: TaxChoice; taxPercent: string; service: boolean; servicePercent: string; deliveryFee: string };

export const defaultCart = (): CartForm => ({ tax: "keep", taxPercent: String(DEFAULT_TAX), service: false, servicePercent: String(DEFAULT_SERVICE), deliveryFee: "" });

export function readCart(model: ProfileModel): CartForm {
  const charges = model.orderCharges as OrderCharges | undefined;
  if (!charges || !Object.keys(charges).length) return defaultCart();
  const tax = [charges.onsite, charges.delivery, charges.pickup].map((mode) => mode?.taxPercent).find((value) => value !== undefined);
  const service = charges.onsite?.servicePercent;
  const fee = charges.delivery?.deliveryFeeMinor;
  return { tax: tax === undefined ? "none" : tax === DEFAULT_TAX ? "keep" : "edit", taxPercent: String(tax ?? DEFAULT_TAX),
    service: service !== undefined, servicePercent: String(service ?? DEFAULT_SERVICE), deliveryFee: fee === undefined ? "" : String(fee / 100) };
}

/** A percent up to 100 with at most two decimals, as the Worker takes it; undefined for 0 (no charge), null for an empty box or anything else. */
const percentOf = (text: string): number | null | undefined => { const value = readHundredths(text); return value === 0 ? undefined : typeof value === "number" && value <= 10_000 ? value / 100 : null; };
/** The fee in minor units; undefined for an empty box or 0 (no charge), null when the text is not an amount. */
const feeOf = (text: string): number | null | undefined => { const value = readHundredths(text); return value === null || value === 0 ? undefined : value !== undefined && value <= 100_000_000 ? value : null; };

export type CartProblem = "tax" | "service" | "delivery";
export function cartProblem(form: CartForm, modes: readonly OrderMode[]): CartProblem | null {
  if (form.tax === "edit" && percentOf(form.taxPercent) === null) return "tax";
  if (form.service && percentOf(form.servicePercent) === null) return "service";
  if (modes.includes("delivery") && feeOf(form.deliveryFee) === null) return "delivery";
  return null;
}

/** The charges: tax on each order type the page offers, the fee on delivery only, and the service charge on the on-site charges (the only place the Worker takes it), kept even while the page offers no on-site orders yet so the owner's choice is not lost when they turn them on. */
export function chargesOf(form: CartForm, modes: readonly OrderMode[]): OrderCharges {
  const tax = form.tax === "none" ? undefined : form.tax === "keep" ? DEFAULT_TAX : percentOf(form.taxPercent) ?? undefined;
  const service = form.service ? percentOf(form.servicePercent) ?? undefined : undefined;
  const fee = feeOf(form.deliveryFee) ?? undefined;
  const charges: OrderCharges = {};
  const onsite = { ...(modes.includes("onsite") && tax !== undefined ? { taxPercent: tax } : {}), ...(service !== undefined ? { servicePercent: service } : {}) };
  if (Object.keys(onsite).length) charges.onsite = onsite;
  if (modes.includes("delivery") && (tax !== undefined || fee !== undefined)) charges.delivery = { ...(tax !== undefined ? { taxPercent: tax } : {}), ...(fee !== undefined ? { deliveryFeeMinor: fee } : {}) };
  if (modes.includes("pickup") && tax !== undefined) charges.pickup = { taxPercent: tax };
  return charges;
}

/** The model with the form's charges; unchanged while the form has a problem. */
export function writeCart(model: ProfileModel, form: CartForm, modes: readonly OrderMode[]): ProfileModel {
  return cartProblem(form, modes) ? model : { ...model, orderCharges: chargesOf(form, modes) };
}
/** The service charge is always asked (default 12%, editable); `serviceNote` is true while the page offers no on-site orders, where it would apply. */
export const serviceNote = (modes: readonly OrderMode[]) => !modes.includes("onsite");
export const asksDelivery = (modes: readonly OrderMode[]) => modes.includes("delivery");
